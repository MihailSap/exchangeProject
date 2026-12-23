import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";

import { ChatPhotoImage, ChatPhotoView } from "./ChatPhotoView";
import styles from "./ChatWorkspace.module.scss";
import { chatDay, chatTime } from "../model/chat-time";

import type { Chat, ChatPhoto } from "@/src/entities/chat";

import { ReportButton } from "@/src/features/report";
import { EmptyState } from "@/src/shared/ui/empty-state";
import { Icon } from "@/src/shared/ui/icon";

export function ChatHistory({ chat, messageId, hasMore, onOlder, hasNewer, onNewer, mobileOpen, onRead }: { chat: Chat; messageId?: string; hasMore?: boolean; onOlder?: () => Promise<void>; hasNewer?: boolean; onNewer?: () => Promise<void>; mobileOpen: boolean; onRead: (ids: string[]) => Promise<boolean> }) {
  const history = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const olderHeight = useRef<number | undefined>(undefined);
  const focused = useRef<string | undefined>(undefined);
  const [hasNew, setHasNew] = useState(false);
  const [gallery, setGallery] = useState<{ photos: ChatPhoto[]; index: number }>();
  const last = chat.messages.at(-1);
  const unread = chat.messages.filter((message) => (message.incoming ?? message.author === "partner") && !message.readAt).map((message) => message.id).join(",");
  const reported = useRef(new Set<string>());

  useEffect(() => {
    const root = history.current;
    if (!root || !unread) return;

    const phone = window.matchMedia("(max-width: 600px)");
    const ids = unread.split(",");
    let observer: IntersectionObserver | undefined;

    function observe() {
      observer?.disconnect();
      if ((phone.matches && !mobileOpen) || document.visibilityState !== "visible") return;

      observer = new IntersectionObserver((entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting).map((entry) => entry.target.id.slice("message-".length)).filter((id) => !reported.current.has(id));
        if (!visible.length) return;

        visible.forEach((id) => reported.current.add(id));
        void onRead(visible).then((success) => {
          if (!success) visible.forEach((id) => reported.current.delete(id));
        });
      }, { root, threshold: 0.1 });
      ids.forEach((id) => {
        const target = document.getElementById(`message-${id}`);
        if (target && root?.contains(target) && !reported.current.has(id)) observer?.observe(target);
      });
    }

    observe();
    phone.addEventListener("change", observe);
    document.addEventListener("visibilitychange", observe);

    return () => {
      observer?.disconnect();
      phone.removeEventListener("change", observe);
      document.removeEventListener("visibilitychange", observe);
    };
  }, [unread, mobileOpen, onRead]);

  useLayoutEffect(() => {
    const element = history.current;
    if (!element || !last) return;

    if (olderHeight.current !== undefined) {
      element.scrollTop += element.scrollHeight - olderHeight.current;
      olderHeight.current = undefined;

      return;
    }

    if (messageId && focused.current !== messageId) {
      const target = document.getElementById(`message-${messageId}`);
      if (target && element.contains(target)) {
        target.scrollIntoView({ block: "center" });
        focused.current = messageId;
        pinned.current = false;

        return;
      }
    }

    if (pinned.current || last.author === "self" || last.author === "system") {
      element.scrollTop = element.scrollHeight;
      setHasNew(false);
    } else setHasNew(true);
  }, [last?.id, last?.author, messageId, chat.messages.length]);

  return (
    <div className={styles.historyFrame}>
      <div
        className={styles.history}
        role="log"
        aria-label={`Переписка с участником ${chat.partner.name}`}
        ref={history}
        tabIndex={0}
        onScroll={(event) => {
          const element = event.currentTarget;
          pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
          if (pinned.current) setHasNew(false);
        }}
      >
        {hasMore && (
          <button
            className={styles.secondary}
            type="button"
            onClick={() => {
              olderHeight.current = history.current?.scrollHeight;
              void onOlder?.();
            }}
          >
            Загрузить предыдущие
          </button>
        )}
        {chat.messages.length ? chat.messages.map((message, index) => {
          const previous = chat.messages[index - 1];
          const newDay = !previous || new Date(previous.at).toDateString() !== new Date(message.at).toDateString();

          return (
            <Fragment key={message.id}>
              {newDay && <p className={styles.day}>{chatDay(message.at)}</p>}
              {message.author === "system" ? (
                <p id={`message-${message.id}`} className={styles.systemMessage}>{message.text}</p>
              ) : (
                <article id={`message-${message.id}`} data-highlighted={message.id === messageId} className={`${styles.bubble} ${message.author === "self" ? styles.mine : ""}`}>
                  <span className={styles.visuallyHidden}>{message.author === "self" ? "Вы" : chat.partner.name}</span>
                  {message.photos.length > 0 && (
                    <div className={`${styles.messagePhotos} ${message.photos.length === 1 ? styles.singlePhoto : ""}`}>
                      {message.photos.map((photo, photoIndex) => (
                        <button
                          key={photo.id}
                          type="button"
                          aria-label={`Открыть фотографию ${photoIndex + 1}`}
                          onClick={() => setGallery({ photos: message.photos, index: photoIndex })}
                        >
                          <ChatPhotoImage photo={photo} alt={`Фотография ${photoIndex + 1} из сообщения`} />
                        </button>
                      ))}
                    </div>
                  )}
                  {message.text && <p>{message.text}</p>}
                  <footer>
                    <time dateTime={new Date(message.at).toISOString()}>{chatTime(message.at)}</time>
                    {message.author === "self" && (
                      <span aria-label={message.readAt ? "Прочитано" : "Отправлено"}>
                        <Icon name="check" />
                        {message.readAt && <Icon name="check" />}
                      </span>
                    )}
                    {message.author === "partner" && <ReportButton
                      variant="icon"
                      target={{
                        type: "MESSAGE", id: message.id, label: message.text || "Фотография",
                        subject: { id: chat.partner.id, name: chat.partner.name }, detail: chat.lot.title, messageAt: message.at,
                        photos: message.photos.map((photo) => ({ ...photo, name: "Фотография из сообщения" })),
                      }}
                    />}
                  </footer>
                </article>
              )}
            </Fragment>
          );
        }) : (
          <div className={styles.threadEmpty}>
            <EmptyState compact title="Начните переписку" description="Задайте вопрос о лоте или договоритесь об обмене." icon="chat" />
          </div>
        )}
        {hasNewer && <button className={styles.secondary} type="button" onClick={() => void onNewer?.()}>Загрузить следующие</button>}
      </div>
      {hasNew && !hasNewer && (
        <button
          className={styles.newMessage}
          type="button"
          onClick={() => {
            if (history.current) history.current.scrollTop = history.current.scrollHeight;

            setHasNew(false);
          }}
        >
          Новые сообщения
          <Icon name="down" />
        </button>
      )}
      {gallery && (
        <ChatPhotoView photos={gallery.photos} initialIndex={gallery.index} onClose={() => setGallery(undefined)} />
      )}
    </div>
  );
}
