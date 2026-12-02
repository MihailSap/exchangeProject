import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { discussionForLot } from "./chat-lot";

import type { Chat } from "@/src/entities/chat";

import { getChatLot, updateChatLot } from "@/src/entities/chat";
import { getLot } from "@/src/entities/lot";
import { ApiError } from "@/src/shared/api/client";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function useChatLot(account: number, lotId: string | null, existing: Chat | undefined) {
  const router = useRouter();
  const { notify } = useToast();
  const [result, setResult] = useState<{ key: string; chat?: Chat; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const knownId = existing?.id;

  useEffect(() => {
    if (!lotId || knownId) return;

    let active = true;
    void (async () => {
      const fixture = getChatLot(lotId);
      if (fixture) {
        const { lot, partner } = fixture;
        if (lot.status !== "ACTIVE") {
          router.replace("/");

          return;
        }

        setResult({ key: lotId, chat: { id: `lot-${lotId}-${partner.id}`, lot, partner, messages: [], readThrough: 0 } });

        return;
      }

      const numericId = Number(lotId);
      if (!/^[1-9]\d*$/.test(lotId) || !Number.isSafeInteger(numericId)) {
        router.replace("/");

        return;
      }

      const lot = await getLot(numericId);
      if (!active) return;

      if (lot.owner.id === account || lot.status !== "ACTIVE") {
        router.replace("/");

        return;
      }

      const chat = discussionForLot(lot);
      setResult({ key: lotId, chat });
    })().catch((cause: unknown) => {
      if (!active) return;

      if (cause instanceof ApiError && [401, 403, 404].includes(cause.status))
        router.replace(cause.status === 401 ? "/login" : "/");
      else {
        const error = cause instanceof Error ? cause.message : "Не удалось открыть лот.";
        setResult({ key: lotId, error });
        notify({ kind: "error", title: error });
      }
    });

    return () => {
      active = false;
    };
  }, [account, lotId, knownId, router, notify, attempt]);

  return {
    result: result?.key === lotId ? result : undefined,
    retry: () => {
      setResult(undefined);
      setAttempt((value) => value + 1);
    },
  };
}

export function useChatLotUpdates(account: number, chat: Chat | undefined) {
  const { notify } = useToast();
  const id = chat?.id;
  const lotId = chat?.lot.id;

  useEffect(() => {
    if (!id || !lotId || !/^[1-9]\d*$/.test(lotId)) return;

    const chatId = id;
    const targetId = lotId;
    let active = true;

    function refresh() {
      void getLot(Number(targetId), { fresh: true }).then((lot) => {
        if (active) return updateChatLot(account, chatId, discussionForLot(lot).lot);

        return undefined;
      }).catch((cause: unknown) => {
        if (!active) return;

        if (cause instanceof ApiError && cause.status === 404) {
          void updateChatLot(account, chatId, null).catch(() => {
            if (active) notify({ kind: "error", title: "Не удалось обновить состояние лота." });
          });
        } else if (!(cause instanceof ApiError && cause.status === 403)) {
          notify({ kind: "error", title: cause instanceof Error ? cause.message : "Не удалось обновить состояние лота." });
        }
      });
    }

    refresh();
    window.addEventListener("focus", refresh);

    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, [account, id, lotId, notify]);
}
