"use client";

import { useEffect, useState } from "react";

import { getOfferCounts } from "@/src/entities/offer";

type Counts = Partial<Awaited<ReturnType<typeof getOfferCounts>>>;

export function useOfferCounts(viewerId?: number, completedOnly = false) {
  const [snapshot, setSnapshot] = useState<{ viewerId: number; counts: Counts }>();

  useEffect(() => {
    if (viewerId === undefined) return;

    let active = true;
    const refresh = () => {
      void getOfferCounts().then((counts) => {
        if (active) setSnapshot({ viewerId, counts });
      }).catch(() => undefined);
    };

    refresh();
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 15_000);

    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [completedOnly, viewerId]);

  return snapshot?.viewerId === viewerId ? snapshot?.counts : undefined;
}
