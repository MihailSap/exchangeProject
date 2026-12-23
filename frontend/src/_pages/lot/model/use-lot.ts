"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { Lot } from "@/src/entities/lot";

import { getFixtureLot, getLot } from "@/src/entities/lot";
import { useSession, updateSessionProfile } from "@/src/entities/session";
import { ApiError } from "@/src/shared/api/client";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function useLot(id?: number, edit = false, localLot?: Lot, fixture = false, showNotFound = false) {
  const { user, ready } = useSession();
  const userId = user?.id;
  const router = useRouter();
  const { notify } = useToast();
  const [lot, setLot] = useState<Lot | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (localLot || !ready) return;

    if (!userId && (edit || !id)) {
      router.replace("/login");

      return;
    }

    let active = true;
    setLoaded(false);
    setError("");
    setMissing(false);
    const request = async () => {
      const profile = userId ? await updateSessionProfile() : null;
      const next = id
        ? fixture
          ? getFixtureLot(id) ?? null
          : await getLot(id).catch((error: unknown) => {
            if (showNotFound && error instanceof ApiError && error.status === 404) return null;

            throw error;
          })
        : null;

      return { profile, next };
    };

    request()
      .then(({ profile, next }) => {
        if (!active) return;

        if (id && !next) {
          if (showNotFound) setMissing(true);
          else router.replace("/");

          return;
        }

        if (
          (edit || !id) &&
          (!profile || profile.status !== "ACTIVE" ||
            !profile.emailConfirmed ||
            (next &&
              (next.owner.id !== profile.id ||
                !["DRAFT", "ACTIVE", "REJECTED", "MODERATION"].includes(next.status))))
        ) {
          router.replace("/");

          return;
        }

        if (
          profile?.role !== "ADMIN" &&
          (next?.status === "DELETED" ||
            (next &&
              ["DRAFT", "MODERATION", "REJECTED"].includes(next.status) &&
              next.owner.id !== profile?.id))
        ) {
          router.replace("/");

          return;
        }

        setLot(next);
        setLoaded(true);
      })
      .catch((error: unknown) => {
        if (!active) return;

        if (error instanceof ApiError && [401, 403, 404].includes(error.status))
          router.replace(error.status === 401 ? "/login" : "/");
        else setError(error instanceof Error ? error.message : "Не удалось загрузить страницу");

        notify({
          kind: "error",
          title: error instanceof Error ? error.message : "Не удалось загрузить страницу",
        });
      });

    return () => {
      active = false;
    };
  }, [ready, userId, id, edit, localLot, fixture, showNotFound, router, notify, attempt]);

  return {
    lot: localLot ?? lot,
    setLot,
    loaded: Boolean(localLot) || loaded,
    error,
    missing,
    retry: () => setAttempt((current) => current + 1),
    user,
    router,
  };
}
