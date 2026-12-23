import { useEffect, useState } from "react";

import type { Chat } from "@/src/entities/chat";

import { getChatPage } from "@/src/entities/chat";
import { subscribeAccountEvents } from "@/src/shared/api/account-events";

export function useChats(account: number, query: string, archived: boolean) {
  const [chats, setChats] = useState<Chat[]>();
  const [failure, setFailure] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    setPage(1);
    setChats(undefined);
  }, [account, query, archived]);

  useEffect(() => {
    let active = true;
    let pending = false;
    let dirty = false;

    function load() {
      if (pending) {
        dirty = true;

        return;
      }

      pending = true;
      void Promise.all(Array.from({ length: page }, (_, index) => getChatPage(account, index + 1, query, archived))).then((results) => {
        if (!active) return;

        setChats([...new Map(results.flatMap((result) => result.items).map((chat) => [chat.id, chat])).values()]);
        setHasMore(results.at(-1)?.hasMore === true);
        setUnread(results[0].unread);
        setFailure("");
      }).catch((failure: unknown) => {
        if (active) setFailure(failure instanceof Error ? failure.message : "Не удалось загрузить переписки.");
      }).finally(() => {
        pending = false;
        if (active && dirty) {
          dirty = false;
          load();
        }
      });
    }

    const timer = window.setTimeout(load, 250);
    const refresh = () => {
      if (document.visibilityState === "visible") load();
    };

    const poll = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    const unsubscribe = subscribeAccountEvents(refresh);

    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearInterval(poll);
      window.removeEventListener("focus", refresh);
      unsubscribe();
    };
  }, [account, query, archived, attempt, page]);

  return { chats, failure, unread, hasMore, next: () => setPage((value) => value + 1), retry: () => setAttempt((value) => value + 1) };
}
