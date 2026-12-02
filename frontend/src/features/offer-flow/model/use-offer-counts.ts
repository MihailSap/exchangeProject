"use client";

import { useEffect, useState } from "react";

import type { OfferDirection, OfferStatus } from "@/src/entities/offer";

import { acceptedOfferStatuses, getLocalOfferCounts, getOfferPage, pendingOfferStatuses, serverOffers } from "@/src/entities/offer";

type Counts = Partial<ReturnType<typeof getLocalOfferCounts>>;

export function useOfferCounts(viewerId?: number, completedOnly = false) {
  const [snapshot, setSnapshot] = useState<{ viewerId: number; counts: Counts }>();

  useEffect(() => {
    if (viewerId === undefined) return;

    if (!serverOffers) {
      try {
        setSnapshot({ viewerId, counts: getLocalOfferCounts(viewerId) });
      } catch {
        setSnapshot(undefined);
      }

      return;
    }

    let active = true;
    const queries: readonly { key: keyof Counts; statuses: readonly OfferStatus[]; direction?: OfferDirection }[] = completedOnly
      ? [{ key: "completed", statuses: ["COMPLETED"] }]
      : [
        { key: "incoming", statuses: pendingOfferStatuses, direction: "INCOMING" },
        { key: "outgoing", statuses: pendingOfferStatuses, direction: "OUTGOING" },
        { key: "accepted", statuses: acceptedOfferStatuses },
      ] as const;

    const readTotals = queries.map(async (query) => {
      const result = await getOfferPage({
        statuses: query.statuses,
        direction: query.direction,
      }, 1);

      return { key: query.key, total: result.total };
    });

    void Promise.allSettled(readTotals).then((results) => {
      if (!active) return;

      const counts: Counts = {};
      for (const result of results)
        if (result.status === "fulfilled") counts[result.value.key] = result.value.total;

      setSnapshot({ viewerId, counts });
    });

    return () => {
      active = false;
    };
  }, [completedOnly, viewerId]);

  return snapshot?.viewerId === viewerId ? snapshot?.counts : undefined;
}
