"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";

import styles from "./NotificationsProvider.module.scss";
import { isServerNotificationImportant, notificationHref, notificationText } from "../model/notifications";
import { useNotificationSettings } from "../model/use-notification-settings";
import { useServerNotifications } from "../model/use-server-notifications";

import type { ServerNotification } from "../model/notifications";
import type { ReactNode } from "react";

import { useSession, updateSessionProfile } from "@/src/entities/session";
import { subscribeAccountEvents } from "@/src/shared/api/account-events";
import { Modal } from "@/src/shared/ui/modal";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

type Context = ReturnType<typeof useNotificationSettings> & {
  items: ServerNotification[];
  unread: number;
  loading: boolean;
  error: string;
  hasMore: boolean;
  refresh: () => void;
  next: () => void;
  markRead: (id?: string) => void;
  remove: (id: string) => void;
  clear: () => void;
};

const NotificationsContext = createContext<Context | null>(null);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user, ready } = useSession();
  const userId = user?.id;
  const status = user?.status;
  const settings = useNotificationSettings(ready ? userId : undefined);
  const remote = useServerNotifications(ready ? userId : undefined);
  const seen = useRef<{ userId: number; newest: number; latestId: number } | undefined>(undefined);
  const lastStatus = useRef<{ id: number; status: string } | undefined>(undefined);
  const [frozenOpen, setFrozenOpen] = useState(false);
  const { notify } = useToast();

  useEffect(() => {
    if (!ready || !userId) return;

    const refresh = () => {
      if (document.visibilityState === "visible") void updateSessionProfile().catch(() => undefined);
    };

    const unsubscribe = subscribeAccountEvents(refresh);
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 15000);

    return () => {
      unsubscribe();
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [ready, userId]);

  useEffect(() => {
    if (!userId) {
      seen.current = undefined;

      return;
    }

    if (remote.feed.loading || remote.feed.error || !remote.feed.page || document.visibilityState !== "visible") return;

    const previous = seen.current;
    const items = remote.feed.items;
    const newest = Math.max(previous?.userId === userId ? previous.newest : 0, ...items.map((item) => Date.parse(item.createdAt)));
    const latestId = Math.max(previous?.userId === userId && previous.newest === newest ? previous.latestId : 0, ...items.filter((item) => Date.parse(item.createdAt) === newest).map((item) => item.serverId));
    seen.current = { userId, newest, latestId };
    if (!previous || previous.userId !== userId) return;

    const fresh = items.filter((item) => Date.parse(item.createdAt) > previous.newest || (Date.parse(item.createdAt) === previous.newest && item.serverId > previous.latestId));
    fresh.filter((item) => item.unread && isServerNotificationImportant(item)).slice(0, 3).reverse().forEach((item) => {
      const text = notificationText(item);
      notify({
        kind: item.type === "LOT_REJECTED" ? "error" : item.type === "ACCOUNT_UNFROZEN" ? "success" : "info",
        title: text.title,
        description: text.text,
        duration: 10000,
        href: notificationHref(item),
        onClick: () => remote.load("remove", item.id),
      });
    });
  }, [remote.feed, userId, notify]);

  useEffect(() => {
    if (!userId || !status) {
      lastStatus.current = undefined;
      setFrozenOpen(false);

      return;
    }

    const previous = lastStatus.current;
    if (status === "FROZEN" && (!previous || previous.id !== userId || previous.status !== status)) setFrozenOpen(true);

    if (status !== "FROZEN") setFrozenOpen(false);

    lastStatus.current = { id: userId, status };
  }, [userId, status]);

  const value: Context = { ...settings, items: remote.feed.items, unread: remote.feed.unreadCount, loading: remote.feed.loading, error: remote.feed.error, hasMore: remote.feed.hasMore,
    refresh: () => {
      void remote.load("refresh");
    }, next: () => {
      void remote.load("next");
    }, markRead: (id) => {
      void remote.load("mark", id);
    }, remove: (id) => {
      void remote.load("remove", id);
    }, clear: () => {
      void remote.load("remove");
    },
  };

  const warning = remote.feed.warnings.find((item) => !item.acknowledged);
  const frozenText = user?.frozenReason ? `Ваш аккаунт заморожен. Причина: ${user.frozenReason}.` : "Ваш аккаунт заморожен.";

  return (
    <NotificationsContext.Provider value={value}>
      {children}
      {warning ? (
        <Modal title="Предупреждение модератора" onClose={() => undefined} dismissable={false}>
          <p className={styles.copy}>{notificationText(warning).text}</p>
          <button className={styles.accept} type="button" disabled={remote.feed.loading} onClick={() => void remote.load("acknowledge", warning.id)}>Ознакомлен</button>
        </Modal>
      ) : frozenOpen && (
        <Modal title="Аккаунт заморожен" onClose={() => setFrozenOpen(false)}>
          <p className={styles.copy}>{frozenText}</p>
          <button className={styles.accept} type="button" onClick={() => setFrozenOpen(false)}>Понятно</button>
        </Modal>
      )}
      {status === "FROZEN" && !frozenOpen && <aside className={styles.frozen} role="status">{frozenText}</aside>}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): Context {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error("NotificationsProvider is missing");

  return context;
}
