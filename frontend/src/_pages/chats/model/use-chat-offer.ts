import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { getOffer } from "@/src/entities/offer";
import { ApiError } from "@/src/shared/api/client";

export function useChatOffer(account: number, offerId: string | null) {
  const router = useRouter();
  const [selection, setSelection] = useState<{ offerId: string; chatId: string }>();
  const [failure, setFailure] = useState<{ offerId: string; message: string }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!offerId) return;

    if (!/^[1-9]\d*$/.test(offerId)) {
      router.replace("/");

      return;
    }

    let active = true;
    void getOffer(Number(offerId)).then((offer) => {
      if (!active) return;

      if (offer.server.chatId === undefined || (offer.initiatorId !== account && offer.recipientId !== account)) {
        router.replace("/");

        return;
      }

      setSelection({ offerId, chatId: String(offer.server.chatId) });
    }).catch((cause: unknown) => {
      if (!active) return;

      if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) router.replace(cause.status === 401 ? "/login" : "/");
      else setFailure({ offerId, message: cause instanceof Error ? cause.message : "Не удалось загрузить предложение" });
    });

    return () => {
      active = false;
    };
  }, [account, offerId, router, attempt]);

  return { chatId: selection?.offerId === offerId ? selection.chatId : undefined, error: failure?.offerId === offerId ? failure.message : undefined, retry: () => setAttempt((value) => value + 1) };
}
