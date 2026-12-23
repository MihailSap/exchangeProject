"use client";

import { OfferCard } from "./OfferCard";
import styles from "./OfferList.module.scss";
import { useOfferFeed } from "../model/use-offer-feed";

import type { OfferDirection, OfferStatus } from "@/src/entities/offer";

import { EmptyState } from "@/src/shared/ui/empty-state";
import { LoadMore } from "@/src/shared/ui/load-more";
import { Loading } from "@/src/shared/ui/loading";

export function OfferFeed({ viewerId, statuses, direction, empty }: {
  viewerId: number;
  statuses: readonly OfferStatus[];
  direction?: OfferDirection;
  empty: string;
}) {
  const { offers, hasMore, loading, error, fetchNext } = useOfferFeed(viewerId, statuses, direction);

  return (
    <div className={styles.feed} aria-busy={loading}>
      {offers.map((offer) => <OfferCard key={offer.id} offer={offer} viewerId={viewerId} />)}
      {loading && !offers.length && <Loading label="Загружаем предложения…" />}
      {!loading && !error && !offers.length && <EmptyState title={empty} icon="swap" />}
      {error && <p className={styles.empty} role="status">{error}</p>}
      {(hasMore || error) && <LoadMore busy={loading} retry={Boolean(error)} onClick={fetchNext} />}
    </div>
  );
}
