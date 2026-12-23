import { Fragment, useLayoutEffect, useRef, useState } from "react";

import { ChatPhotoImage, ChatPhotoView } from "./ChatPhotoView";
import styles from "./ChatWorkspace.module.scss";
import { chatDay, chatTime } from "../model/chat-time";

import type { Chat, ChatPhoto } from "@/src/entities/chat";

import { ReportButton } from "@/src/features/report";
import { Icon } from "@/src/shared/ui/icon";

export function ChatHistory({ chat, messageId }: { chat: Chat; messageId?: string }) {
  const history = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const focused = useRef<string | undefined>(undefined);
  const [hasNew, setHasNew] = useState(false);
  const [gallery, setGallery] = useState<{ photos: ChatPhoto[]; index: number }>();
  const last = chat.messages.at(-1);

  useLayoutEffect(() => {
    const element = history.current;
    if (!element || !last) return;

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
  }, [last?.id, last?.author, messageId]);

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
        {chat.messages.length ? chat.messages.map((message, index) => {
          const previous = chat.messages[index - 1];
          const newDay = !previous || new Date(previous.at).toDateString() !== new Date(message.at).toDateString();

          return (
            <Fragment key={message.id}>
              {newDay && <p className={styles.day}>{chatDay(message.at)}</p>}
              {message.author === "system" ? (
                <p className={styles.systemMessage}>{message.text}</p>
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
                    {message.author === "self" && <Icon name="check" />}
                    {message.author === "partner" && <ReportButton
                      variant="icon"
                      target={{
                        type: "MESSAGE", id: `${chat.id}:${message.id}`, label: message.text || "Фотография",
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
            <Icon name="chat" />
            <strong>Начните переписку</strong>
            <p>Задайте вопрос о лоте или договоритесь об обмене.</p>
          </div>
        )}
      </div>
      {hasNew && (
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
