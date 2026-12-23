"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getNotificationPage, getPendingWarnings, readServerNotifications, removeServerNotification, acknowledgeServerWarning } from "../api/notifications-api";

import type { ServerNotification } from "./notifications";

import { readSession } from "@/src/entities/session";
import { subscribeAccountEvents } from "@/src/shared/api/account-events";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

const emptyItems: ServerNotification[] = [];

type Page = Awaited<ReturnType<typeof getNotificationPage>>;

type Feed = Page & { warnings: ServerNotification[]; page: number; error: string; loading: boolean };

const initial: Feed = { items: emptyItems, warnings: emptyItems, unreadCount: 0, page: 0, error: "", loading: true, hasMore: false };

export function useServerNotifications(userId?: number) {
  const { notify } = useToast();
  const scope = useRef<{ userId: number; busy: boolean; polling: boolean; revision: number; feed: Feed } | null>(null);
  const [snapshot, setSnapshot] = useState<{ userId: number; feed: Feed }>();
  const feed = snapshot?.userId === userId ? snapshot?.feed ?? initial : initial;

  const load = useCallback(async (mode: "refresh" | "next" | "mark" | "poll" | "remove" | "acknowledge", id?: string) => {
    const current = scope.current;
    if (!current || current.userId !== userId || readSession()?.user.id !== userId || current.busy) return false;

    const before = current.feed;
    const mark = mode === "mark";
    const mutation = mark || mode === "remove" || mode === "acknowledge";
    const item = id === undefined ? undefined : before.items.find((item) => item.id === id);
    if (mark && (id === undefined ? !before.unreadCount : !item?.unread)) return true;

    const page = mode === "next" ? before.page + 1 : 1;
    const publish = (next: Feed) => {
      if (scope.current !== current) return;

      current.feed = next;
      setSnapshot({ userId: current.userId, feed: next });
    };

    if (mode === "poll" && before.page > 0) {
      if (current.polling) return false;

      current.polling = true;
      const revision = current.revision;
      try {
        const [pages, warnings] = await Promise.all([
          Promise.all(Array.from({ length: before.page }, (_, index) => getNotificationPage(index + 1))),
          getPendingWarnings(),
        ]);

        if (scope.current !== current || current.revision !== revision || readSession()?.user.id !== userId) return false;

        publish({ ...pages[0], warnings, items: [...new Map(pages.flatMap((page) => page.items).map((item) => [item.id, item])).values()],
          page: before.page, hasMore: pages.at(-1)?.hasMore === true, error: "", loading: false });

        return true;
      } catch {
        return false;
      } finally {
        current.polling = false;
      }
    }

    current.revision++;
    current.busy = true;
    publish({ ...before, loading: true, error: "" });
    try {
      if (mode === "remove") {
        if (id !== undefined && !item) return false;

        await removeServerNotification(item?.serverId);
      } else if (mode === "acknowledge") {
        const warning = before.warnings.find((row) => row.id === id);
        if (!warning) return false;

        await acknowledgeServerWarning(warning.serverId);
      } else if (mark) {
        await readServerNotifications(item?.serverId);
        if (scope.current !== current || readSession()?.user.id !== userId) return false;

        publish({
          ...before,
          items: before.items.map((row) => id === undefined || row.id === id ? { ...row, unread: false } : row),
          unreadCount: id === undefined ? 0 : Math.max(0, before.unreadCount - 1),
          loading: false,
        });

        return true;
      }

      const [response, warnings] = await Promise.all([getNotificationPage(page), getPendingWarnings()]);
      if (scope.current !== current || readSession()?.user.id !== userId) return false;

      const items = mode === "next"
        ? [...new Map([...before.items, ...response.items].map((row) => [row.id, row])).values()]
        : response.items;

      publish({ ...response, items, warnings, page, loading: false, error: "" });

      return true;
    } catch (cause: unknown) {
      if (scope.current !== current) return false;

      const message = cause instanceof Error ? cause.message : "Не удалось загрузить уведомления.";
      if (mutation) {
        publish({ ...before, loading: false });
        notify({ kind: "error", title: message });
      } else {
        publish({ ...before, loading: false, error: message });
      }

      return false;
    } finally {
      current.busy = false;
    }
  }, [notify, userId]);

  useEffect(() => {
    if (userId === undefined) return;

    const current = { userId, busy: false, polling: false, revision: 0, feed: initial };
    scope.current = current;
    void load("refresh");
    const focus = () => {
      if (document.visibilityState === "visible") void load("poll");
    };

    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    const timer = window.setInterval(focus, 15_000);
    const unsubscribe = subscribeAccountEvents(focus);

    return () => {
      unsubscribe();
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
      window.clearInterval(timer);
      if (scope.current === current) scope.current = null;
    };
  }, [load, userId]);

  return { feed, load };
}
