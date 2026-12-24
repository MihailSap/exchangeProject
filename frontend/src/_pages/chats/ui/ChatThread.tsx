import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { ChatComposer } from "./ChatComposer";
import { ChatDetails, ChatLotThumbnail, ChatStatus, actionLabels } from "./ChatDetails";
import { ChatHistory } from "./ChatHistory";
import styles from "./ChatWorkspace.module.scss";
import { useChatHistory } from "../model/use-chat-history";

import type { Chat, ChatAction } from "@/src/entities/chat";

import { describeChat, markServerChatRead, sendServerMessage } from "@/src/entities/chat";
import { changeOffer } from "@/src/entities/offer";
import { readSession, useSession } from "@/src/entities/session";
import { publishAccountRefresh } from "@/src/shared/api/account-events";
import { Avatar } from "@/src/shared/ui/avatar";
import { Icon } from "@/src/shared/ui/icon";
import { Modal } from "@/src/shared/ui/modal";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function ChatThread({ account, chat, mobileOpen, backHref, messageId }: {
  account: number;
  chat: Chat;
  mobileOpen: boolean;
  backHref: string;
  messageId?: string;
}) {
  const { notify } = useToast();
  const router = useRouter();
  const history = useChatHistory(account, chat.id, messageId);
  const { user } = useSession();
  const writable = user?.id === account && user.status === "ACTIVE" && user.emailConfirmed === true;
  const [detailsOpen, setDetailsOpen] = useState(false);
  const title = useRef<HTMLAnchorElement>(null);
  const state = describeChat(chat);
  const { id } = chat;

  useEffect(() => {
    const phone = window.matchMedia("(max-width: 600px)");
    if (mobileOpen && phone.matches) title.current?.focus();
  }, [mobileOpen]);

  const readVisible = useCallback(async (ids: string[]) => {
    try {
      await markServerChatRead(id, ids);

      return true;
    } catch (cause) {
      notify({ kind: "error", title: cause instanceof Error ? cause.message : "Не удалось отметить сообщения прочитанными." });

      return false;
    }
  }, [id, notify]);

  function checkSession(finish = false) {
    const user = readSession()?.user;
    if (user?.id !== account || (user.status !== "ACTIVE" && !(finish && user.status === "FROZEN")) || !user.emailConfirmed)
      throw new Error("У вас нет доступа к переписке.");
  }

  async function act(action: ChatAction) {
    try {
      checkSession(action === "confirm" || action === "fail");
      if (!chat.offer?.reference) return false;

      await changeOffer(chat.offer.reference, action === "confirm" ? "complete" : action);
      publishAccountRefresh();
      notify({ kind: "success", title: "Статус обмена обновлён" });

      return true;
    } catch (cause: unknown) {
      notify({ kind: "error", title: cause instanceof Error ? cause.message : actionLabels[action] });

      return false;
    }
  }

  const details = (
    <ChatDetails
      chat={chat}
      writable={writable}
      onAction={act}
    />
  );

  return (
    <>
      <section className={styles.thread} aria-label="Открытый чат">
        <header className={styles.threadHeader}>
          <Link href={backHref} scroll={false} className={`${styles.iconButton} ${styles.mobileBack}`} aria-label="К списку переписок">
            <Icon name="back" />
          </Link>
          <Link className={styles.partner} href={`/users/${encodeURIComponent(chat.partner.id)}`} ref={title}>
            <Avatar name={chat.partner.name} src={chat.partner.avatar} small />
            <span>
              <strong>{chat.partner.name}</strong>
              {chat.partner.rating !== null && (
                <span className={styles.rating}>
                  <Icon name="star" />
                  {chat.partner.rating.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                  {chat.partner.reviews > 0 && ` · Отзывов: ${chat.partner.reviews}`}
                </span>
              )}
            </span>
          </Link>
          <span className={styles.headerStatus}>
            <ChatStatus chat={chat} />
          </span>
          <button className={`${styles.iconButton} ${styles.openDetails}`} type="button" aria-label="Детали обмена" aria-haspopup="dialog" onClick={() => setDetailsOpen(true)}>
            <Icon name="swap" />
          </button>
        </header>
        {chat.lot.status === "DELETED" ? (
          <div className={styles.contextLot} data-inactive="true">
            <ChatLotThumbnail lot={chat.lot} eager />
            <span>
              <span className={styles.contextLabel}>Лот</span>
              <strong>{chat.lot.title}</strong>
            </span>
          </div>
        ) : (
          <Link className={styles.contextLot} href={`/lots/${encodeURIComponent(chat.lot.id)}`}>
            <ChatLotThumbnail lot={chat.lot} eager />
            <span>
              <span className={styles.contextLabel}>Лот</span>
              <strong>{chat.lot.title}</strong>
            </span>
            <Icon name="arrowUpRight" />
          </Link>
        )}
        <ChatHistory chat={{ ...chat, messages: history.messages }} messageId={messageId} hasMore={history.hasMore} onOlder={history.older} hasNewer={history.hasNewer} onNewer={history.newer} mobileOpen={mobileOpen} onRead={readVisible} />
        {history.error && <button type="button" className={styles.secondary} onClick={history.retry}>{history.error} Повторить</button>}
        {(state.archived || !writable || chat.canSend === false) ? (
          <div className={styles.readOnly}>
            <Icon name="chat" />
            <span>{state.archived ? "Переписка в архиве. История сообщений доступна для чтения." : "История сообщений доступна для чтения."}</span>
          </div>
        ) : <ChatComposer onSend={(text, photos) => {
          checkSession();

          return sendServerMessage(chat, text, photos, account).then((chatId) => {
            if (chatId !== chat.id) router.replace(`/chats?chat=${chatId}`);
          });
        }}
        />}
      </section>
      <aside className={styles.details} aria-label="Детали обмена">
        <header className={styles.detailsHeader}>
          <Icon name="swap" />
          <h2>Обмен</h2>
        </header>
        {details}
      </aside>
      {detailsOpen && <Modal title="Детали обмена" onClose={() => setDetailsOpen(false)}>{details}</Modal>}
    </>
  );
}
