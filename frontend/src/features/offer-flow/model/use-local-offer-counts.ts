"use client";

import { useEffect, useState } from "react";

import { getLocalOfferCounts } from "@/src/entities/offer";

export function useLocalOfferCounts(viewerId?: number) {
  const [snapshot, setSnapshot] = useState<{ viewerId: number; counts: ReturnType<typeof getLocalOfferCounts> }>();

  useEffect(() => {
    if (viewerId === undefined) return;

    try {
      setSnapshot({ viewerId, counts: getLocalOfferCounts(viewerId) });
    } catch {
      setSnapshot(undefined);
    }
  }, [viewerId]);

  return snapshot && snapshot.viewerId === viewerId ? snapshot.counts : undefined;
}
