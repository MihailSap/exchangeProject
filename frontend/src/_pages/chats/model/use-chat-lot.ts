import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { discussionForLot } from "./chat-lot";

import type { Chat } from "@/src/entities/chat";

import { findChatByLot } from "@/src/entities/chat";
import { getLot } from "@/src/entities/lot";
import { ApiError } from "@/src/shared/api/client";

export function useChatLot(account: number, lotId: string | null) {
  const router = useRouter();
  const [result, setResult] = useState<{ key: string; chat?: Chat; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!lotId) return;

    if (!/^[1-9]\d*$/.test(lotId)) {
      router.replace("/");

      return;
    }

    let active = true;
    void (async () => {
      const existing = await findChatByLot(lotId, account);
      if (existing) {
        if (active) setResult({ key: lotId, chat: existing });

        return;
      }

      const lot = await getLot(Number(lotId));
      if (!active) return;

      if (lot.owner.id === account || lot.status !== "ACTIVE") {
        router.replace("/");

        return;
      }

      setResult({ key: lotId, chat: discussionForLot(lot) });
    })().catch((failure: unknown) => {
      if (!active) return;

      if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) router.replace(failure.status === 401 ? "/login" : "/");
      else setResult({ key: lotId, error: failure instanceof Error ? failure.message : "Не удалось открыть лот" });
    });

    return () => {
      active = false;
    };
  }, [account, lotId, router, attempt]);

  return { result: result?.key === lotId ? result : undefined, retry: () => setAttempt((value) => value + 1) };
}
