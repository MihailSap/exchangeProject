"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import styles from "./NotificationsProvider.module.scss";
import {
  DEFAULT_SETTINGS,
  categoryOf,
  initialNotifications,
  isImportant,
  isNotificationEvent,
  isNotificationItem,
  mergeNotification,
  notificationText,
  retainNotifications,
} from "../model/notifications";
import { useNotificationSettings } from "../model/use-notification-settings";
import { useServerNotifications } from "../model/use-server-notifications";

import type {
  DisplayNotification,
  NotificationEvent,
  NotificationItem,
} from "../model/notifications";
import type { ReactNode } from "react";

import { useSession, updateSessionProfile } from "@/src/entities/session";
import { dataSources } from "@/src/shared/config/data-sources";
import { isRecord } from "@/src/shared/lib/validation";
import { Modal } from "@/src/shared/ui/modal";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

type State = { userId: number; items: NotificationItem[] };

type Context = ReturnType<typeof useNotificationSettings> & {
  items: DisplayNotification[];
  unread: number;
  serverFeed: boolean;
  loading: boolean;
  error: string;
  hasMore: boolean;
  refresh: () => void;
  next: () => void;
  markRead: (id?: string) => void;
  remove: (id: string) => void;
  clear: () => void;
  receive: (event: NotificationEvent) => void;
};

const serverFeed = dataSources.notifications === "api";

const NotificationsContext = createContext<Context | null>(null);
const keyFor = (id: number) => `exchange.notifications.v1.${id}`;

function load(id: number): State {
  try {
    const raw = localStorage.getItem(keyFor(id));
    if (!raw) return { userId: id, items: initialNotifications() };

    const value: unknown = JSON.parse(raw);
    if (isRecord(value) && Array.isArray(value.items))
      return { userId: id, items: retainNotifications(value.items.filter(isNotificationItem)) };
  } catch {
    return { userId: id, items: [] };
  }

  return { userId: id, items: [] };
}

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user, ready } = useSession();
  const userId = user?.id;
  const status = user?.status;
  const settings = useNotificationSettings(ready ? userId : undefined);
  const remote = useServerNotifications(serverFeed && ready ? userId : undefined);
  const { notify } = useToast();
  const [state, setState] = useState<State | null>(null);
  const stateRef = useRef(state);
  const [frozenOpen, setFrozenOpen] = useState(false);
  const lastStatus = useRef<{ id: number; status: string } | null>(null);
  const commit = useCallback((next: State) => {
    stateRef.current = next;
    setState(next);
    try {
      localStorage.setItem(keyFor(next.userId), JSON.stringify(next));
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    if (!ready || serverFeed) return;

    if (!userId) {
      stateRef.current = null;
      setState(null);
      setFrozenOpen(false);
      lastStatus.current = null;

      return;
    }

    commit(load(userId));
    const sync = (event: StorageEvent) => {
      if (event.key === keyFor(userId)) {
        const next = load(userId);
        stateRef.current = next;
        setState(next);
      }
    };

    const timer = window.setInterval(() => {
      const current = stateRef.current;
      if (current) commit({ ...current, items: retainNotifications(current.items) });
    }, 60_000);

    window.addEventListener("storage", sync);

    return () => {
      clearInterval(timer);
      window.removeEventListener("storage", sync);
    };
  }, [ready, userId, commit]);
  const receive = useCallback(
    (event: NotificationEvent) => {
      const current = stateRef.current;
      if (serverFeed || !current || current.userId !== userId || !isNotificationEvent(event)) return;

      const category = categoryOf(event.type);
      if (category && !(settings.settings ?? DEFAULT_SETTINGS)[category]) return;

      if (current.items.some((item) => item.id === event.id)) return;

      const items = mergeNotification(current.items, event);
      if (!items.some((item) => item.id === event.id)) return;

      commit({ ...current, items });
      if (event.type === "ACCOUNT_FROZEN") setFrozenOpen(true);

      if (event.type === "ACCOUNT_FROZEN" || event.type === "ACCOUNT_UNFROZEN")
        void updateSessionProfile().catch(() => undefined);

      if (
        isImportant(event.type) &&
        event.type !== "MODERATOR_WARNING" &&
        event.type !== "ACCOUNT_FROZEN"
      ) {
        const text = notificationText(items.find((item) => item.id === event.id) ?? event);
        notify({
          kind: event.type === "LOT_REJECTED" ? "error" : "success",
          title: event.type === "LOT_REJECTED" ? `! ${text.title}` : text.title,
          description: text.text,
          duration: 10000,
        });
      }
    },
    [commit, notify, settings.settings, userId],
  );

  useEffect(() => {
    if (!userId || !status) {
      lastStatus.current = null;
      setFrozenOpen(false);

      return;
    }

    const previous = lastStatus.current;
    if (status === "FROZEN" && (!previous || previous.id !== userId || previous.status !== status))
      setFrozenOpen(true);

    if (status !== "FROZEN") setFrozenOpen(false);

    if (
      previous?.id === userId &&
      previous.status === "FROZEN" &&
      status !== "FROZEN" &&
      !stateRef.current?.items.some(
        (item) =>
          item.type === "ACCOUNT_UNFROZEN" && Date.parse(item.createdAt) > Date.now() - 5000,
      )
    )
      receive({
        id: `unfrozen:${Date.now()}`,
        type: "ACCOUNT_UNFROZEN",
        createdAt: new Date().toISOString(),
      });

    lastStatus.current = { id: userId, status };
  }, [userId, status, receive]);
  useEffect(() => {
    if (serverFeed) return;

    const listener = (event: Event) => {
      if (event instanceof CustomEvent && isNotificationEvent(event.detail)) receive(event.detail);
    };

    window.addEventListener("exchange:notification", listener);

    return () => window.removeEventListener("exchange:notification", listener);
  }, [receive]);
  const mutate = useCallback(
    (change: (current: State) => State) => {
      const current = stateRef.current;
      if (current?.userId === userId && current) commit(change(current));
    },
    [commit, userId],
  );

  const localItems = state?.userId === userId ? state?.items : undefined;
  const value = useMemo<Context>(
    () => ({
      ...settings,
      items: serverFeed ? remote.feed.items : localItems ?? [],
      unread: serverFeed ? remote.feed.unreadCount : localItems?.filter((item) => item.unread).length ?? 0,
      serverFeed,
      loading: serverFeed && remote.feed.loading,
      error: serverFeed ? remote.feed.error : "",
      hasMore: serverFeed && remote.feed.hasMore,
      refresh: () => {
        if (serverFeed) void remote.load("refresh");
      },
      next: () => {
        if (serverFeed) void remote.load("next");
      },
      receive,
      markRead: (id) => {
        if (serverFeed) {
          void remote.load("mark", id);

          return;
        }

        mutate((current) => ({
          ...current,
          items: current.items.map((item) =>
            !id || item.id === id ? { ...item, unread: false } : item,
          ),
        }));
      },
      remove: (id) =>
        mutate((current) => ({
          ...current,
          items: current.items.filter((item) => item.id !== id),
        })),
      clear: () =>
        mutate((current) => ({
          ...current,
          items: current.items.filter(
            (item) => item.type === "MODERATOR_WARNING" && !item.acknowledged,
          ),
        })),
    }),
    [localItems, mutate, receive, remote, settings],
  );

  const warning = localItems?.find(
    (item) => item.type === "MODERATOR_WARNING" && !item.acknowledged,
  );

  const frozen = localItems?.find((item) => item.type === "ACCOUNT_FROZEN");
  const frozenText = frozen
    ? notificationText(frozen).text
    : user?.frozenReason
      ? `Ваш аккаунт заморожен. Причина: ${user.frozenReason}. Для разморозки обратитесь в поддержку.`
      : "Ваш аккаунт заморожен. Для разморозки обратитесь в поддержку.";

  return (
    <NotificationsContext.Provider value={value}>
      {children}
      {warning ? (
        <Modal title="Предупреждение модератора" onClose={() => undefined} dismissable={false}>
          <p className={styles.copy}>{notificationText(warning).text}</p>
          <button
            className={styles.accept}
            type="button"
            onClick={() =>
              mutate((current) => ({
                ...current,
                items: current.items.map((item) =>
                  item.id === warning.id ? { ...item, acknowledged: true, unread: false } : item,
                ),
              }))
            }
          >
            Ознакомлен
          </button>
        </Modal>
      ) : (
        frozenOpen && (
          <Modal title="Аккаунт заморожен" onClose={() => setFrozenOpen(false)}>
            <p className={styles.copy}>{frozenText}</p>
            <button className={styles.accept} type="button" onClick={() => setFrozenOpen(false)}>
              Понятно
            </button>
          </Modal>
        )
      )}
      {status === "FROZEN" && !frozenOpen && (
        <aside className={styles.frozen} role="status">
          {frozenText}
        </aside>
      )}
    </NotificationsContext.Provider>
  );
}
export function useNotifications(): Context {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error("NotificationsProvider is missing");

  return context;
}
