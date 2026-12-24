import Link from "next/link";
import { useState } from "react";

import styles from "./ChatWorkspace.module.scss";

import type { Chat, ChatAction, ChatLot } from "@/src/entities/chat";

import { canPropose, describeChat } from "@/src/entities/chat";
import { offerPath } from "@/src/entities/offer";
import { AssetImage } from "@/src/shared/ui/asset-image";
import { Icon } from "@/src/shared/ui/icon";
import { Modal } from "@/src/shared/ui/modal";

export const actionLabels = {
  accept: "Принять предложение",
  reject: "Отклонить предложение",
  cancel: "Отменить предложение",
  confirm: "Обмен состоялся",
  fail: "Обмен не состоялся",
} satisfies Record<ChatAction, string>;

export function ChatStatus({ chat }: { chat: Chat }) {
  const { label, tone } = describeChat(chat);

  return <span className={styles.status} data-tone={tone}>{label}</span>;
}

export function ChatLotThumbnail({ lot, eager = false }: { lot: ChatLot; eager?: boolean }) {
  return lot.image ? (
    <AssetImage key={lot.image} src={lot.image} alt="" width={300} height={180} className={styles.lotImage} eager={eager} />
  ) : (
    <span className={styles.lotImage}>
      <Icon name="lots" />
    </span>
  );
}

function LotGroup({ title, lots, deletedLotId }: { title: string; lots: ChatLot[]; deletedLotId?: string }) {
  return (
    <section className={styles.lotGroup}>
      <h3>{title}</h3>
      <ul>
        {lots.map((lot) => {
          const deleted = lot.status === "DELETED" || lot.id === deletedLotId;
          const contents = (
            <>
              <ChatLotThumbnail lot={lot} eager={lots.length === 1} />
              <span>
                <strong>{lot.title}</strong>
                {lot.cost !== undefined && <span className={styles.cost}>{lot.cost.toLocaleString("ru-RU")} ₽</span>}
              </span>
              {!deleted && <Icon name="arrowUpRight" />}
            </>
          );

          return (
            <li key={lot.id}>
              {deleted ? (
                <div className={styles.detailLot} data-inactive="true">{contents}</div>
              ) : (
                <Link href={`/lots/${encodeURIComponent(lot.id)}`} className={styles.detailLot}>{contents}</Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const confirmationText = {
  reject: "Предложение будет отклонено. История переписки сохранится.",
  cancel: "Предложение будет отменено. История переписки сохранится.",
  fail: "Обмен будет отменён. Если лот доступен, вы сможете снова общаться.",
  confirm: "Подтвердите, что вы передали и получили согласованные лоты.",
};

function needsConfirmation(action: ChatAction): action is keyof typeof confirmationText {
  return action in confirmationText;
}

export function ChatDetails({ chat, onAction, writable = true }: {
  chat: Chat;
  writable?: boolean;
  onAction: (action: ChatAction) => Promise<boolean>;
}) {
  const { offer, lot } = chat;
  const state = describeChat(chat);
  const [confirm, setConfirm] = useState<keyof typeof confirmationText>();
  const [busy, setBusy] = useState(false);
  const showProgress = offer?.status === "accepted" || offer?.status === "completed";
  const confirmed = Number(offer?.selfConfirmed) + Number(offer?.partnerConfirmed);
  const visibleActions = offer?.reference ? state.actions : [];
  const serverStatus = offer?.status === "pending" ? "SENT"
    : offer?.status === "accepted" ? "ACCEPTED"
      : offer?.status === "completed" ? "COMPLETED" : "CANCELLED";

  async function perform(action: ChatAction) {
    if (busy) return;

    setBusy(true);
    try {
      if (await onAction(action)) setConfirm(undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.detailsBody}>
      <div className={styles.detailsSummary}>
        <ChatStatus chat={chat} />
        <p>{state.description}</p>
      </div>
      {offer ? (
        <>
          <LotGroup title="Лоты собеседника" lots={offer.partnerLots} deletedLotId={lot.status === "DELETED" ? lot.id : undefined} />
          <LotGroup title="Ваши лоты" lots={offer.myLots} deletedLotId={lot.status === "DELETED" ? lot.id : undefined} />
        </>
      ) : <LotGroup title="Лот" lots={[lot]} />}
      {showProgress && offer && (
        <section className={styles.progress}>
          <div className={styles.progressHeading}>
            <h3>Подтверждения</h3>
            <span>{confirmed} из 2</span>
          </div>
          <div className={styles.progressTrack} aria-hidden="true">
            <span data-confirmed={offer.selfConfirmed} />
            <span data-confirmed={offer.partnerConfirmed} />
          </div>
          <ul>
            <li>{offer.selfConfirmed ? "Вы подтвердили" : "Вы ещё не подтвердили"}</li>
            <li>{offer.partnerConfirmed ? "Собеседник подтвердил" : "Ожидаем собеседника"}</li>
          </ul>
        </section>
      )}
      <div className={styles.actions}>
        {canPropose(chat) && (writable ? <Link className={styles.primary} href={`/offers/new/${encodeURIComponent(lot.id)}`}>Предложить обмен</Link> : <button type="button" className={styles.primary} disabled>Предложить обмен</button>)}
        {offer?.reference && (
          <Link className={styles.secondary} href={offerPath(offer.reference, serverStatus)}>Открыть предложение</Link>
        )}
        {visibleActions.map((action) => (
          <button
            key={action}
            type="button"
            disabled={busy || (!writable && action !== "confirm" && action !== "fail")}
            className={action === "accept" || action === "confirm" ? styles.primary : styles.danger}
            onClick={() => needsConfirmation(action) ? setConfirm(action) : void perform(action)}
          >
            {actionLabels[action]}
          </button>
        ))}
        {state.archived && <Link href="/catalog" className={styles.secondary}>Найти другой обмен</Link>}
      </div>
      {confirm && (
        <Modal title={actionLabels[confirm]} onClose={() => setConfirm(undefined)} busy={busy}>
          <p className={styles.dialogCopy}>{confirmationText[confirm]}</p>
          <div className={styles.dialogActions}>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => setConfirm(undefined)}>Назад</button>
            <button type="button" className={confirm === "confirm" ? styles.primary : styles.danger} disabled={busy} onClick={() => void perform(confirm)}>
              {busy ? "Сохраняем…" : actionLabels[confirm]}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
