import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { getOffer } from "@/src/entities/offer";
import { syncOfferConversation } from "@/src/features/chat-offer";
import { ApiError } from "@/src/shared/api/client";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function useChatOffer(account: number, offerId: string | null, savedId: number | undefined) {
  const router = useRouter();
  const { notify } = useToast();
  const [selection, setSelection] = useState<{ offerId: string; chatId: string }>();
  const [failure, setFailure] = useState<{ offerId: string; message: string }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!offerId && savedId === undefined) return;

    const id = offerId ? Number(offerId) : savedId;
    if (!id || !Number.isSafeInteger(id) || id < 1 || (offerId && String(id) !== offerId)) {
      router.replace("/");

      return;
    }

    let active = true;
    const reference = id;

    function load() {
      void getOffer(reference).then(async (offer) => {
        if (!active) return;

        const chatId = await syncOfferConversation(offer, account);
        if (active && offerId) setSelection({ offerId, chatId });
      }).catch((cause: unknown) => {
        if (!active) return;

        if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) {
          router.replace(cause.status === 401 ? "/login" : "/");

          return;
        }

        const message = cause instanceof Error ? cause.message : "Не удалось загрузить предложение.";
        if (offerId) setFailure({ offerId, message });

        notify({ kind: "error", title: message });
      });
    }

    load();
    window.addEventListener("focus", load);

    return () => {
      active = false;
      window.removeEventListener("focus", load);
    };
  }, [account, offerId, savedId, attempt, router, notify]);

  return {
    chatId: selection?.offerId === offerId ? selection.chatId : undefined,
    error: failure?.offerId === offerId ? failure.message : undefined,
    retry: () => {
      setFailure(undefined);
      setAttempt((value) => value + 1);
    },
  };
}
