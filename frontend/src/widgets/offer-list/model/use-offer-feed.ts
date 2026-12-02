"use client";

import { useEffect, useState } from "react";

import type { Offer, OfferDirection, OfferStatus, ServerOffer } from "@/src/entities/offer";

import { loadOfferPage, offerDirection } from "@/src/entities/offer";
import { useOfferFeedback } from "@/src/features/offer-flow";

type FeedState = { offers: (Offer | ServerOffer)[]; hasMore: boolean; loading: boolean; error: string | null };

const initial: FeedState = { offers: [], hasMore: false, loading: true, error: null };

export function useOfferFeed(viewerId: number, statuses: readonly OfferStatus[], direction?: OfferDirection) {
  const report = useOfferFeedback();
  const [state, setState] = useState(initial);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void loadOfferPage(viewerId, { statuses, direction }, page).then((data) => {
      if (!active) return;

      setState((previous) => {
        const offers = new Map((page === 1 ? [] : previous.offers).map((offer) => [offer.id, offer]));
        for (const offer of data.offers) {
          const side = offerDirection(offer, viewerId);
          if (side && (!direction || side === direction) && statuses.includes(offer.status))
            offers.set(offer.id, offer);
        }

        return { offers: [...offers.values()], hasMore: data.hasMore, loading: false, error: null };
      });
    }).catch((error: unknown) => {
      if (!active) return;

      const message = report(error, "Не удалось загрузить предложения.");
      setState((previous) => ({ ...previous, loading: false, error: message }));
    });

    return () => {
      active = false;
    };
  }, [attempt, page, viewerId, direction, statuses, report]);

  function fetchNext() {
    if (state.loading) return;

    setState({ ...state, loading: true, error: null });
    if (state.error) setAttempt((value) => value + 1);
    else setPage((value) => value + 1);
  }

  return { ...state, fetchNext };
}
