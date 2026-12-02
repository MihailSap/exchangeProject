"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import styles from "./ReviewsPanel.module.scss";
import { formatDate } from "../model/demo-data";

import type { UserProfile } from "@/src/entities/profile";
import type { ReceivedReview } from "@/src/entities/review";

import { getReceivedReviewPage } from "@/src/entities/review";
import { readSession } from "@/src/entities/session";
import { ApiError } from "@/src/shared/api/client";
import { LoadMore } from "@/src/shared/ui/load-more";
import { Loading } from "@/src/shared/ui/loading";
import { Stars } from "@/src/shared/ui/stars";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

const initial = { items: [] as ReceivedReview[], loading: true, error: "", hasMore: false };

export function ServerReviewsPanel({ profile, viewerId, ready }: { profile: UserProfile; viewerId?: number; ready: boolean }) {
  const { notify } = useToast();
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!ready) return;

    if (viewerId === undefined) {
      router.replace("/login");

      return;
    }

    if (readSession()?.user.id !== viewerId) return;

    let active = true;
    void getReceivedReviewPage(profile.id, page).then((response) => {
      if (!active || readSession()?.user.id !== viewerId) return;

      setState((previous) => ({
        items: [...new Map([...previous.items, ...response.items].map((item) => [item.id, item])).values()],
        loading: false,
        error: "",
        hasMore: response.hasMore,
      }));
    }).catch((cause: unknown) => {
      if (!active || readSession()?.user.id !== viewerId) return;

      if (cause instanceof ApiError && cause.status === 401) router.replace("/login");

      if (cause instanceof ApiError && cause.status === 403) router.replace("/");

      const message = cause instanceof Error ? cause.message : "Не удалось загрузить отзывы.";
      setState((previous) => ({ ...previous, loading: false, error: message }));
      notify({ kind: "error", title: message });
    });

    return () => {
      active = false;
    };
  }, [notify, page, profile.id, ready, retry, router, viewerId]);

  function fetchNext() {
    if (state.loading) return;

    setState({ ...state, loading: true, error: "" });
    if (state.error) setRetry((value) => value + 1);
    else setPage((value) => value + 1);
  }

  const rating = profile.review_statistics?.rating ?? null;
  const count = profile.review_statistics?.reviews_count ?? 0;

  return (
    <section aria-labelledby="reviews-heading" className={styles.panel} aria-busy={state.loading}>
      <h2 id="reviews-heading" className={styles.title}>Отзывы и рейтинг</h2>
      <div className={styles.summary}>
        <div className={styles.average}>
          <strong>{rating?.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) ?? "—"}</strong>
          <Stars value={rating} />
          <p>Полученные отзывы: {count}</p>
        </div>
      </div>
      <div className={styles.list}>
        {state.items.map((review) => (
          <article key={review.id} id={`review-${review.id}`} className={styles.review}>
            <div className={styles.author}>
              <div className={styles.authorDetails}>
                <Link className={styles.reference} href={`/users/${review.authorId}`}>Профиль автора</Link>
                <time dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
              </div>
              <span className={styles.reviewStars}>
                <Stars value={review.rating} />
              </span>
            </div>
            {review.text && <p>{review.text}</p>}
            <Link className={styles.reference} href={`/lots/${review.lotId}`}>Лот из обмена</Link>
          </article>
        ))}
        {state.loading && !state.items.length && <Loading label="Загружаем отзывы…" />}
        {!state.items.length && !state.loading && !state.error && <p className={styles.empty}>Пока нет полученных отзывов.</p>}
        {state.error && <p className={styles.empty} role="status">{state.error}</p>}
        {(state.hasMore || state.error) && <LoadMore busy={state.loading} retry={Boolean(state.error)} onClick={fetchNext} />}
      </div>
    </section>
  );
}
