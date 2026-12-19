"use client";

import { useEffect, useMemo, useState } from "react";

import { ReviewCard } from "./ReviewCard";
import styles from "./ReviewsPanel.module.scss";

import type { Review } from "../model/demo-data";
import type { UserProfile } from "@/src/entities/profile";
import type { ReceivedReview } from "@/src/entities/review";

import { getReceivedReviewPage, getReview, readReviewBook, subscribeReviews } from "@/src/entities/review";
import { ApiError } from "@/src/shared/api/client";
import { dataSources } from "@/src/shared/config/data-sources";
import { LoadMore } from "@/src/shared/ui/load-more";
import { Loading } from "@/src/shared/ui/loading";
import { Stars } from "@/src/shared/ui/stars";

type Tab = "received" | "sent";

type Feed = { items: ReceivedReview[]; page: number; hasMore: boolean; loading: boolean; error: string };

const initial: Feed = { items: [], page: 0, hasMore: false, loading: true, error: "" };
const source = dataSources.reviews;

export function ReviewsPanel({ profile, viewerId, reviews, sentReviews }: { profile: UserProfile; viewerId?: number; reviews: Review[]; sentReviews: Review[] }) {
  const own = profile.id === viewerId;
  const [tab, setTab] = useState<Tab>("received");
  const [feed, setFeed] = useState<Feed>(initial);
  const [book, setBook] = useState(() => readReviewBook(source, viewerId ?? 0));
  const [requested, setRequested] = useState(1);
  const [attempt, setAttempt] = useState(0);

  const mockRows = useMemo(() => {
    const convert = (review: Review, sent: boolean): ReceivedReview => ({
      id: review.id, lotId: review.lotId, lotIds: [review.lotId], lotTitle: review.lotTitle,
      authorId: sent ? profile.id : review.authorId, recipientId: sent ? review.id + 100000 : profile.id,
      authorName: review.authorName, recipientName: review.recipientName, rating: review.score, text: review.text,
      createdAt: review.createdAt, comments: [],
    });

    return { received: reviews.map((item) => convert(item, false)), sent: sentReviews.map((item) => convert(item, true)) };
  }, [profile.id, reviews, sentReviews]);

  useEffect(() => {
    const sync = () => setBook(readReviewBook(source, viewerId ?? 0));
    sync();

    return subscribeReviews(sync);
  }, [viewerId, profile.id]);

  useEffect(() => {
    if (source !== "api") return;

    let active = true;
    setFeed((previous) => ({ ...previous, loading: true, error: "" }));
    void getReceivedReviewPage(profile.id, requested).then((result) => {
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
  }, [profile.id, requested, attempt]);

  const [knownSent, setKnownSent] = useState<{ book: typeof book; rows: ReceivedReview[] }>();
  useEffect(() => {
    if (source !== "api" || tab !== "sent" || !own) return;

    let active = true;
    void Promise.all(book.reviews.filter((item) => item.authorId === viewerId).map((review) =>
      getReview(review.id).catch((error: unknown) => error instanceof ApiError && error.status === 404 ? undefined : review),
    )).then((rows) => {
      if (active) setKnownSent({ book, rows: rows.filter((row): row is ReceivedReview => Boolean(row)) });
    });

    return () => {
      active = false;
    };
  }, [tab, own, viewerId, book]);

  function withChanges(rows: ReceivedReview[]) {
    return rows.filter((item) => !book.deleted.includes(item.id)).map((item) => {
      const updated = source === "mock" ? book.reviews.find((review) => review.id === item.id) ?? item : item;
      const comments = [...new Map([...updated.comments, ...(book.replies[item.id] ?? [])].map((comment) => [comment.id, comment])).values()];

      return { ...updated, comments };
    });
  }

  const received = withChanges(source === "mock" ? [...mockRows.received, ...book.reviews.filter((review) => review.recipientId === profile.id)] : feed.items);
  const cachedSent = book.reviews.filter((review) => review.authorId === profile.id);
  const sentBase = source === "mock" ? [...mockRows.sent, ...cachedSent] : knownSent?.book === book ? knownSent.rows : cachedSent;
  const sent = withChanges([...new Map(sentBase.map((item) => [item.id, item])).values()]);
  const rows = (tab === "received" ? received : sent).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const rating = source === "mock" ? received.length ? received.reduce((sum, item) => sum + item.rating, 0) / received.length : null : profile.review_statistics?.rating ?? null;
  const count = source === "mock" ? received.length : profile.review_statistics?.reviews_count ?? 0;
  const distributionReady = source === "mock" || (!feed.loading && !feed.error && !feed.hasMore && feed.page > 0);
  const loading = source === "api" && tab === "received" && feed.loading;
  const error = source === "api" && tab === "received" ? feed.error : "";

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
            const total = distributionReady ? received.filter((review) => review.rating === score).length : undefined;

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
          <button type="button" role="tab" aria-selected={tab === "received"} onClick={() => setTab("received")}>Полученные ({count})</button>
          <button type="button" role="tab" aria-selected={tab === "sent"} onClick={() => setTab("sent")}>Оставленные</button>
        </div>
      )}
      <div className={styles.list}>
        {rows.map((review) => <ReviewCard key={review.id} review={review} source={source} viewerId={viewerId} sent={tab === "sent"} />)}
        {loading && !rows.length && <Loading label="Загружаем отзывы…" />}
        {!rows.length && !loading && !error && <p className={styles.empty}>{tab === "received" ? "Пока нет полученных отзывов." : "Пока нет оставленных отзывов."}</p>}
        {error && <p className={styles.empty} role="status">{error}</p>}
        {source === "api" && tab === "received" && (feed.hasMore || error) && <LoadMore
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
