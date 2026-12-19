import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ChatComposer } from "./ChatComposer";
import { ChatDetails, ChatLotThumbnail, ChatStatus, actionLabels } from "./ChatDetails";
import { ChatHistory } from "./ChatHistory";
import { ChatProposal } from "./ChatProposal";
import styles from "./ChatWorkspace.module.scss";

import type { Chat, ChatAction, ChatLot } from "@/src/entities/chat";

import { changeChatOffer, describeChat, markChatRead, proposeExchange, sendMessage, unreadCount } from "@/src/entities/chat";
import { readSession, useSession } from "@/src/entities/session";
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
  const { user } = useSession();
  const writable = user?.id === account && user.status === "ACTIVE" && user.emailConfirmed === true;
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [proposing, setProposing] = useState(false);
  const title = useRef<HTMLAnchorElement>(null);
  const state = describeChat(chat);
  const lastUnread = unreadCount(chat) ? chat.messages.findLast((message) => message.author === "partner")?.at : undefined;
  const { id } = chat;

  useEffect(() => {
    const phone = window.matchMedia("(max-width: 600px)");
    if (mobileOpen && phone.matches) title.current?.focus();
  }, [mobileOpen]);

  useEffect(() => {
    if (lastUnread === undefined) return;

    const through = lastUnread;
    const phone = window.matchMedia("(max-width: 600px)");

    function read() {
      if ((phone.matches && !mobileOpen) || document.visibilityState !== "visible") return;

      void markChatRead(account, id, through).catch((cause: unknown) => notify({
        kind: "error", title: cause instanceof Error ? cause.message : "Не удалось отметить сообщения прочитанными.",
      }));
    }

    read();
    phone.addEventListener("change", read);
    document.addEventListener("visibilitychange", read);

    return () => {
      phone.removeEventListener("change", read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [account, id, lastUnread, mobileOpen, notify]);

  function checkSession(finish = false) {
    const user = readSession()?.user;
    if (user?.id !== account || (user.status !== "ACTIVE" && !(finish && user.status === "FROZEN")) || !user.emailConfirmed)
      throw new Error("У вас нет доступа к переписке.");
  }

  async function act(action: ChatAction) {
    try {
      checkSession(action === "confirm" || action === "fail");
      await changeChatOffer(account, id, action);
      notify({ kind: "success", title: action === "resume" ? "Переписка возобновлена" : "Статус обмена обновлён" });

      return true;
    } catch (cause: unknown) {
      notify({ kind: "error", title: cause instanceof Error ? cause.message : actionLabels[action] });

      return false;
    }
  }

  async function propose(lots: ChatLot[]) {
    try {
      checkSession();
      await proposeExchange(account, id, lots);
      notify({ kind: "success", title: "Предложение отправлено" });

      return true;
    } catch (cause: unknown) {
      notify({ kind: "error", title: cause instanceof Error ? cause.message : "Не удалось отправить предложение." });

      return false;
    }
  }

  const details = (
    <ChatDetails
      chat={chat}
      writable={writable}
      onAction={act}
      onPropose={() => {
        setDetailsOpen(false);
        setProposing(true);
      }}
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
                  {chat.partner.rating.toLocaleString("ru-RU", { minimumFractionDigits: 1 })}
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
        <Link className={styles.contextLot} href={`/lots/${encodeURIComponent(chat.lot.id)}`}>
          <ChatLotThumbnail lot={chat.lot} eager />
          <span>
            <span className={styles.contextLabel}>Лот</span>
            <strong>{chat.lot.title}</strong>
          </span>
          <Icon name="arrowUpRight" />
        </Link>
        <ChatHistory chat={chat} messageId={messageId} />
        {(state.archived || !writable) ? (
          <div className={styles.readOnly}>
            <Icon name="chat" />
            <span>{state.archived ? "Переписка в архиве. История сообщений доступна для чтения." : "История сообщений доступна для чтения."}</span>
          </div>
        ) : <ChatComposer onSend={(text, photos) => {
          checkSession();

          return sendMessage(account, chat, { id: crypto.randomUUID(), author: "self", text, photos, at: Date.now() });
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
      {proposing && <ChatProposal account={account} onClose={() => setProposing(false)} onPropose={propose} />}
    </>
  );
}
