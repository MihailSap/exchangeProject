import { useEffect, useRef, useState } from "react";

import type { ChatMessage } from "@/src/entities/chat";

import { getChatHistory } from "@/src/entities/chat";
import { subscribeAccountEvents } from "@/src/shared/api/account-events";

export function useChatHistory(account: number, chatId: string, messageId?: string) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [hasNewer, setHasNewer] = useState(false);
  const gap = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const existing = /^[1-9]\d*$/.test(chatId);
  useEffect(() => {
    if (!existing) return;

    let active = true;
    let pending = false;
    let dirty = false;
    let initial = true;
    const load = () => {
      if (pending) {
        dirty = true;

        return;
      }

      pending = true;
      void getChatHistory(chatId, account, undefined, initial || gap.current ? messageId : undefined).then((result) => {
        if (!active) return;

        setMessages((current) => [...new Map([...current, ...result.items].map((item) => [item.id, item])).values()].sort((a, b) => Number(a.id) - Number(b.id)));
        if (initial) {
          setHasMore(result.hasMore);
          gap.current = result.hasNewer;
          setHasNewer(result.hasNewer);
        }

        initial = false;
        setError("");
      }).catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : "Не удалось загрузить историю");
      }).finally(() => {
        pending = false;
        if (active && dirty) {
          dirty = false;
          load();
        }
      });
    };

    load();
    const unsubscribe = subscribeAccountEvents(load);

    return () => {
      active = false;
      unsubscribe();
    };
  }, [account, chatId, existing, messageId, attempt]);

  async function older() {
    if (!existing || loading || !messages.length) return;

    setLoading(true);
    try {
      const result = await getChatHistory(chatId, account, messages[0].id);
      setMessages((current) => [...new Map([...result.items, ...current].map((item) => [item.id, item])).values()]);
      setHasMore(result.hasMore);
      setError("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Не удалось загрузить историю");
    } finally {
      setLoading(false);
    }
  }

  async function newer() {
    if (!existing || loading || !messages.length) return;

    setLoading(true);
    try {
      const result = await getChatHistory(chatId, account, undefined, undefined, messages[messages.length - 1].id);
      setMessages((current) => [...new Map([...current, ...result.items].map((item) => [item.id, item])).values()].sort((a, b) => Number(a.id) - Number(b.id)));
      gap.current = result.hasNewer;
      setHasNewer(result.hasNewer);
      setError("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Не удалось загрузить историю");
    } finally {
      setLoading(false);
    }
  }

  return { messages, hasMore, hasNewer, loading, error, older, newer, retry: () => setAttempt((value) => value + 1) };
}
