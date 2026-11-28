"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import styles from "./Offers.module.scss";

import type { AuthUser } from "@/src/entities/session";
import type { ReactNode } from "react";

import { updateSessionProfile, useSession } from "@/src/entities/session";
import { useOfferFeedback } from "@/src/features/offer-flow";
import { Loading } from "@/src/shared/ui/loading";
import { SiteFooter, SiteHeader } from "@/src/widgets/site-chrome";

export function OfferShell({ children, write = false }: {
  children: (user: AuthUser) => ReactNode;
  write?: boolean;
}) {
  const { user, ready } = useSession();
  const router = useRouter();
  const report = useOfferFeedback();
  const userId = user?.id;
  const [checked, setChecked] = useState<number>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!ready) return;

    if (!userId) {
      router.replace("/login");

      return;
    }

    let active = true;
    void updateSessionProfile().then((profile) => {
      if (!active) return;

      if (write && (profile.status !== "ACTIVE" || !profile.emailConfirmed)) router.replace("/");
      else setChecked(profile.id);
    }).catch((cause: unknown) => {
      if (active) setError(report(cause, "Не удалось проверить доступ."));
    });

    return () => {
      active = false;
    };
  }, [ready, userId, write, router, report, attempt]);

  const permitted = ready && user && checked === user.id &&
    (!write || (user.status === "ACTIVE" && user.emailConfirmed));

  return (
    <div className="sitePage">
      <SiteHeader />
      <main className={styles.main}>
        {permitted ? children(user) : error ? (
          <div className={styles.empty} role="status">
            <p>{error}</p>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => {
                setError(undefined);
                setAttempt((value) => value + 1);
              }}
            >
              Повторить
            </button>
          </div>
        ) : <Loading label="Загружаем предложения…" />}
      </main>
      <SiteFooter />
    </div>
  );
}
