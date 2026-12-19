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
  resume: "Возобновить переписку",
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

function LotGroup({ title, lots }: { title: string; lots: ChatLot[] }) {
  return (
    <section className={styles.lotGroup}>
      <h3>{title}</h3>
      <ul>
        {lots.map((lot) => (
          <li key={lot.id}>
            <Link href={`/lots/${encodeURIComponent(lot.id)}`} className={styles.detailLot}>
              <ChatLotThumbnail lot={lot} eager={lots.length === 1} />
              <span>
                <strong>{lot.title}</strong>
                {lot.cost !== undefined && <span className={styles.cost}>{lot.cost.toLocaleString("ru-RU")} ₽</span>}
              </span>
              <Icon name="arrowUpRight" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const confirmationText = {
  reject: "Предложение будет отклонено, а переписка перенесена в архив.",
  cancel: "Предложение будет отменено, а переписка перенесена в архив.",
  fail: "Обмен будет отменён, а переписка перенесена в архив.",
  confirm: "Подтвердите, что вы передали и получили согласованные лоты.",
};

function needsConfirmation(action: ChatAction): action is keyof typeof confirmationText {
  return action in confirmationText;
}

export function ChatDetails({ chat, onAction, onPropose, writable = true }: {
  chat: Chat;
  writable?: boolean;
  onAction: (action: ChatAction) => Promise<boolean>;
  onPropose: () => void;
}) {
  const { offer, lot } = chat;
  const state = describeChat(chat);
  const [confirm, setConfirm] = useState<keyof typeof confirmationText>();
  const [busy, setBusy] = useState(false);
  const showProgress = offer?.status === "accepted" || offer?.status === "completed";
  const confirmed = Number(offer?.selfConfirmed) + Number(offer?.partnerConfirmed);
  const visibleActions = state.actions.filter((action) => !offer?.reference || action === "resume");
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
          <LotGroup title="Лоты собеседника" lots={offer.partnerLots} />
          <LotGroup title="Ваши лоты" lots={offer.myLots} />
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
        {canPropose(chat) && (lot.id.startsWith("chat-") ? (
          <button type="button" className={styles.primary} disabled={!writable} onClick={onPropose}>Предложить обмен</button>
        ) : (
          writable ? <Link className={styles.primary} href={`/offers/new/${encodeURIComponent(lot.id)}`}>Предложить обмен</Link> : <button type="button" className={styles.primary} disabled>Предложить обмен</button>
        ))}
        {offer?.reference && (
          <Link className={styles.secondary} href={offerPath(offer.reference, serverStatus)}>Открыть предложение</Link>
        )}
        {visibleActions.map((action) => (
          <button
            key={action}
            type="button"
            disabled={busy || (!writable && action !== "confirm" && action !== "fail")}
            className={action === "accept" || action === "confirm" || action === "resume" ? styles.primary : styles.danger}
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
