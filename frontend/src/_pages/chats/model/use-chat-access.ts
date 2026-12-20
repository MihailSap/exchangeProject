import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { updateSessionProfile, useSession } from "@/src/entities/session";
import { ApiError } from "@/src/shared/api/client";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function useChatAccess() {
  const { ready, user } = useSession();
  const router = useRouter();
  const { notify } = useToast();
  const [verified, setVerified] = useState<number>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const userId = user?.id;
  const forbidden = Boolean(user && user.status !== "FROZEN" && (user.status !== "ACTIVE" || user.emailConfirmed === false));

  useEffect(() => {
    if (!ready) return;

    if (!userId || forbidden) {
      router.replace(userId ? "/" : "/login");

      return;
    }

    let active = true;

    function verify() {
      void updateSessionProfile().then((profile) => {
        if (!active) return;

        if (profile.status === "FROZEN" || (profile.status === "ACTIVE" && profile.emailConfirmed)) {
          setVerified(profile.id);
          setError("");
        } else {
          router.replace("/");
        }
      }).catch((cause: unknown) => {
        if (!active) return;

        if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) {
          setVerified(undefined);
          router.replace(cause.status === 401 ? "/login" : "/");

          return;
        }

        const message = cause instanceof Error ? cause.message : "Не удалось проверить доступ.";
        setError(message);
        notify({ kind: "error", title: message });
      });
    }

    verify();
    window.addEventListener("focus", verify);

    return () => {
      active = false;
      window.removeEventListener("focus", verify);
    };
  }, [ready, userId, forbidden, attempt, notify, router]);

  return {
    account: ready && user && (user.status === "FROZEN" || (user.status === "ACTIVE" && user.emailConfirmed === true)) && verified === userId ? userId : undefined,
    error,
    retry: () => {
      setError("");
      setAttempt((value) => value + 1);
    },
  };
}
