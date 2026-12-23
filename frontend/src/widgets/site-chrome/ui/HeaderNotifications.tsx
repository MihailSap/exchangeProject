"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import styles from "./HeaderDropdowns.module.scss";

import type { NotificationCategory } from "@/src/features/notifications";

import { useNotifications, notificationHref, notificationText } from "@/src/features/notifications";
import { useDismissable } from "@/src/shared/lib/use-dismissable";
import { EmptyState } from "@/src/shared/ui/empty-state";
import { Icon } from "@/src/shared/ui/icon";
import { Loading } from "@/src/shared/ui/loading";

const CATEGORIES: { id: NotificationCategory; label: string }[] = [
  { id: "offers", label: "Новые предложения" },
  { id: "messages", label: "Сообщения в чате" },
  { id: "reviews", label: "Отзывы" },
  { id: "information", label: "Информационные" },
];

export function HeaderNotifications({
  open,
  onToggle,
  onClose,
}: {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const {
    items, settings, settingsError, savingSettings, retrySettings, setCategory,
    unread, loading, error, hasMore, refresh, next, markRead, remove, clear,
  } = useNotifications();

  const [preferences, setPreferences] = useState(false);
  const ref = useDismissable<HTMLDivElement>(open, onClose);

  return (
    <div className={styles.anchor} ref={ref}>
      <button
        type="button"
        className={styles.bell}
        aria-label={`Уведомления${unread ? `, непрочитанных: ${unread}` : ""}`}
        aria-expanded={open}
        aria-controls="header-notifications"
        onClick={() => {
          if (!open) refresh();

          onToggle();
        }}
      >
        <Image src="/images/profile/bell.svg" alt="" width={34} height={34} />
        {unread > 0 && (
          <span className={styles.badge} aria-hidden="true">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <section
          id="header-notifications"
          className={`${styles.dropdown} ${styles.notifications}`}
          aria-labelledby="notifications-heading"
        >
          <div className={styles.heading}>
            <h2 id="notifications-heading">Уведомления</h2>
            <button
              type="button"
              aria-label="Настройки уведомлений"
              aria-expanded={preferences}
              onClick={() => setPreferences((value) => !value)}
            >
              <Icon name="settings" />
            </button>
          </div>
          {preferences ? (
            <div className={styles.preferences}>
              <h3>Какие уведомления получать</h3>
              {settingsError && (
                <div role="status">
                  <p>{settingsError}</p>
                  <button type="button" onClick={retrySettings}>Повторить загрузку</button>
                </div>
              )}
              {!settings && !settingsError && <Loading compact label="Загружаем настройки…" />}
              {settings && CATEGORIES.map((category) => (
                <label key={category.id}>
                  <span>{category.label}</span>
                  <input
                    type="checkbox"
                    checked={settings[category.id]}
                    disabled={savingSettings}
                    onChange={(event) => void setCategory(category.id, event.currentTarget.checked)}
                  />
                </label>
              ))}
              {savingSettings && <p role="status">Сохраняем настройки…</p>}
              <p>Важные сообщения об ограничениях аккаунта и модерации приходят всегда.</p>
              <button type="button" onClick={() => setPreferences(false)}>
                Вернуться к уведомлениям
              </button>
            </div>
          ) : (
            <>
              <div className={styles.tools}>
                <button type="button" disabled={!unread || loading} onClick={() => markRead()}>
                  Прочитать все
                </button>
                {(
                  <button type="button" disabled={!items.length || loading} onClick={clear}>
                    <Icon name="trash" />
                    Очистить
                  </button>
                )}
              </div>
              <div className={styles.notificationList} aria-busy={loading}>
                {items.length ? (
                  items.map((item) => {
                    const text = notificationText(item);

                    return (
                      <article
                        key={item.id}
                        className={`${styles.notification} ${item.unread ? styles.unread : ""}`}
                      >
                        <Link
                          href={notificationHref(item)}
                          onClick={() => {
                            if (item.type === "MODERATOR_WARNING") {
                              if (item.unread) markRead(item.id);

                              onClose();

                              return;
                            }

                            remove(item.id);
                            onClose();
                          }}
                        >
                          <span
                            className={`${styles.indicator} ${item.type === "LOT_REJECTED" ? styles.criticalIndicator : ""}`}
                            aria-label={item.unread ? "Не прочитано" : "Прочитано"}
                          >
                            {item.type === "LOT_REJECTED" ? "!" : ""}
                          </span>
                          <div>
                            <strong>{text.title}</strong>
                            <p>{text.text}</p>
                            <time dateTime={item.createdAt}>
                              {new Intl.DateTimeFormat("ru-RU", {
                                day: "numeric",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              }).format(new Date(item.createdAt))}
                            </time>
                          </div>
                        </Link>
                        {(item.unread || item.type !== "MODERATOR_WARNING") && (
                          <div className={styles.notificationActions}>
                            {item.unread && (
                              <button
                                type="button"
                                className={styles.readButton}
                                aria-label={`Отметить прочитанным: ${text.title}`}
                                disabled={loading}
                                onClick={() => markRead(item.id)}
                              >
                                <Icon name="check" />
                              </button>
                            )}
                            {item.type !== "MODERATOR_WARNING" && (
                              <button type="button" className={styles.readButton} aria-label={`Удалить уведомление: ${text.title}`} disabled={loading} onClick={() => remove(item.id)}>
                                <Icon name="trash" />
                              </button>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })
                ) : !loading && !error && (
                  <div className={styles.emptyNotifications}>
                    <EmptyState compact title="Уведомлений пока нет" description="Здесь появятся новости о ваших лотах и обменах." icon="check" />
                  </div>
                )}
                {loading && <Loading compact label="Загружаем уведомления…" />}
                {error && <p role="status">{error}</p>}
              </div>
              {(hasMore || error) && (
                <div className={styles.tools}>
                  <button type="button" disabled={loading} onClick={error ? refresh : next}>
                    {error ? "Повторить" : "Загрузить ещё"}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
