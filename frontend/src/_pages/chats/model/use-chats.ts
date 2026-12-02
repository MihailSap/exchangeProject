import { useEffect, useRef, useState } from "react";

import type { Chat } from "@/src/entities/chat";

import { deliverReply, listChats, subscribeToChats } from "@/src/entities/chat";
import { useNotifications } from "@/src/features/notifications";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function useChats(account: number) {
  const { notify } = useToast();
  const [chats, setChats] = useState<Chat[]>();
  const [failure, setFailure] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let request = 0;

    function load() {
      const ticket = ++request;
      void listChats(account).then((result) => {
        if (!active || ticket !== request) return;

        setChats(result);
        setFailure("");
      }).catch((cause: unknown) => {
        if (!active || ticket !== request) return;

        const message = cause instanceof Error ? cause.message : "Не удалось открыть переписки.";
        setFailure(message);
        notify({ kind: "error", title: message });
      });
    }

    const unsubscribe = subscribeToChats(account, load);
    load();

    return () => {
      active = false;
      unsubscribe();
    };
  }, [account, attempt, notify]);

  useEffect(() => {
    const timers = chats?.flatMap((chat) => chat.pendingReply ? [window.setTimeout(() => {
      void deliverReply(account, chat.id).catch((cause: unknown) => notify({
        kind: "error", title: cause instanceof Error ? cause.message : "Не удалось обновить переписку.",
      }));
    }, Math.max(0, chat.pendingReply.at - Date.now()))] : []) ?? [];

    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [account, chats, notify]);

  return { chats, failure, retry: () => setAttempt((value) => value + 1) };
}

export function useChatAlerts(chats: Chat[] | undefined, selected: string | undefined, mobileOpen: boolean) {
  const { notify } = useToast();
  const { settings } = useNotifications();
  const previous = useRef<Chat[] | undefined>(undefined);

  useEffect(() => {
    if (!chats || previous.current === chats) return;

    const before = previous.current;
    previous.current = chats;
    if (!before || settings?.messages === false || document.visibilityState !== "visible") return;

    const open = mobileOpen || !window.matchMedia("(max-width: 600px)").matches ? selected : undefined;
    const updated = chats.filter((chat) => {
      if (chat.id === open) return false;

      const former = before.find((item) => item.id === chat.id);
      if (!former) return false;

      const known = new Set(former.messages.map((message) => message.id));

      return chat.messages.some((message) =>
        message.author === "partner" && message.at > chat.readThrough && !known.has(message.id),
      );
    });

    if (updated.length > 0) notify({
      kind: "info",
      title: updated.length === 1 ? "Новое сообщение" : "Новые сообщения",
      description: updated.map((chat) => chat.partner.name).join(", "),
    });
  }, [chats, selected, mobileOpen, settings?.messages, notify]);
}
