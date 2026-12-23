"use client";

import { useEffect, useState } from "react";

import { ReviewCard } from "./ReviewCard";
import styles from "./ReviewsPanel.module.scss";

import type { UserProfile } from "@/src/entities/profile";
import type { ReceivedReview } from "@/src/entities/review";

import { getReceivedReviewPage, getWrittenReviewPage, getReviewDistribution, subscribeReviews } from "@/src/entities/review";
import { EmptyState } from "@/src/shared/ui/empty-state";
import { LoadMore } from "@/src/shared/ui/load-more";
import { Loading } from "@/src/shared/ui/loading";
import { Stars } from "@/src/shared/ui/stars";

type Tab = "received" | "sent";

type Feed = { items: ReceivedReview[]; page: number; hasMore: boolean; loading: boolean; error: string };

const initial: Feed = { items: [], page: 0, hasMore: false, loading: true, error: "" };

export function ReviewsPanel({ profile, viewerId }: { profile: UserProfile; viewerId?: number }) {
  const own = profile.id === viewerId;
  const [tab, setTab] = useState<Tab>("received");
  const [feed, setFeed] = useState<Feed>(initial);
  const [requested, setRequested] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [distribution, setDistribution] = useState<Record<number, number>>();

  useEffect(() => subscribeReviews(() => {
    setRequested(1);
    setAttempt((value) => value + 1);
  }), []);

  useEffect(() => {
    let active = true;
    setFeed((previous) => ({ ...previous, loading: true, error: "" }));
    const request = tab === "sent" && own ? getWrittenReviewPage(profile.id, requested) : getReceivedReviewPage(profile.id, requested);
    void request.then((result) => {
      if (!active) return;

      setFeed((previous) => ({
        items: requested === 1 ? result.items : [...new Map([...previous.items, ...result.items].map((item) => [item.id, item])).values()],
        loading: false, error: "", hasMore: result.hasMore, page: requested,
      }));
    }).catch((failure: unknown) => {
      if (active) setFeed((previous) => ({ ...previous, loading: false, error: failure instanceof Error ? failure.message : "Не удалось загрузить отзывы." }));
    });

    return () => {
      active = false;
    };
  }, [profile.id, requested, attempt, tab, own]);

  useEffect(() => {
    let active = true;
    void getReviewDistribution(profile.id).then((value) => {
      if (active) setDistribution(value);
    }).catch(() => {
      if (active) setDistribution(undefined);
    });

    return () => {
      active = false;
    };
  }, [profile.id, attempt]);

  function selectTab(next: Tab) {
    if (tab === next) return;

    setFeed(initial);
    setRequested(1);
    setTab(next);
  }

  const rows = feed.items;
  const count = distribution ? Object.values(distribution).reduce((sum, total) => sum + total, 0) : profile.review_statistics?.reviews_count ?? 0;
  const rating = distribution ? count ? Object.entries(distribution).reduce((sum, [score, total]) => sum + Number(score) * total, 0) / count : null : profile.review_statistics?.rating ?? null;
  const { loading, error } = feed;

  useEffect(() => {
    if (!window.location.hash.startsWith("#review-") || tab !== "received") return;

    const target = document.getElementById(window.location.hash.slice(1));
    if (target) target.scrollIntoView({ block: "center" });
    else if (!loading && !error && feed.hasMore) setRequested((value) => value + 1);
  }, [tab, loading, error, feed.hasMore, feed.page, rows.length]);

  return (
    <section aria-labelledby="reviews-heading" className={styles.panel} aria-busy={loading}>
      <h2 id="reviews-heading" className={styles.title}>Отзывы и рейтинг</h2>
      <div className={styles.summary}>
        <div className={styles.average}>
          <strong>{rating?.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) ?? "—"}</strong>
          <Stars value={rating} />
          <p>Полученные отзывы: {count}</p>
        </div>
        <div className={styles.distribution} aria-label="Распределение полученных оценок">
          {[5, 4, 3, 2, 1].map((score) => {
            const total = distribution?.[score];

            return (
              <div key={score}>
                <span>{score} ★</span>
                <progress max={Math.max(1, count)} value={total ?? 0} />
                <span>{total ?? "—"}</span>
              </div>
            );
          })}
        </div>
      </div>
      {own && (
        <div className={styles.tabs} role="tablist" aria-label="Отзывы участника">
          <button type="button" role="tab" aria-selected={tab === "received"} onClick={() => selectTab("received")}>Полученные ({count})</button>
          <button type="button" role="tab" aria-selected={tab === "sent"} onClick={() => selectTab("sent")}>Оставленные</button>
        </div>
      )}
      <div className={styles.list}>
        {rows.map((review) => <ReviewCard key={review.id} review={review} viewerId={viewerId} sent={tab === "sent"} />)}
        {loading && !rows.length && <Loading label="Загружаем отзывы…" />}
        {!rows.length && !loading && !error && <EmptyState title={tab === "received" ? "Пока нет полученных отзывов." : "Пока нет оставленных отзывов."} icon="star" />}
        {error && <p className={styles.empty} role="status">{error}</p>}
        {(feed.hasMore || error) && <LoadMore
          busy={loading}
          retry={Boolean(error)}
          onClick={() => {
            if (error) setAttempt((value) => value + 1);
            else setRequested((value) => value + 1);
          }}
        />}
      </div>
    </section>
  );
}
