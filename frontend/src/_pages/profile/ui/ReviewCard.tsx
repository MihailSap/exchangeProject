"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import styles from "./ReviewsPanel.module.scss";
import { formatDate } from "../model/demo-data";

import type { UserProfile } from "@/src/entities/profile";
import type { ReceivedReview } from "@/src/entities/review";

import { getLot } from "@/src/entities/lot";
import { changeLocalOfferReview } from "@/src/entities/offer";
import { getPublicProfile } from "@/src/entities/profile";
import { createReviewComment, deleteReview, forgetReview, rememberComment, rememberReview, updateReview } from "@/src/entities/review";
import { useSession } from "@/src/entities/session";
import { Avatar } from "@/src/shared/ui/avatar";
import { FormField } from "@/src/shared/ui/form-field";
import { Modal } from "@/src/shared/ui/modal";
import { RatingPicker, Stars } from "@/src/shared/ui/stars";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function ReviewCard({ review, viewerId, source, sent }: { review: ReceivedReview; viewerId?: number; source: "mock" | "api"; sent: boolean }) {
  const { user } = useSession();
  const { notify } = useToast();
  const [person, setPerson] = useState<UserProfile>();
  const [lots, setLots] = useState<Record<number, string>>({});
  const [mode, setMode] = useState<"reply" | "edit" | "delete">();
  const [text, setText] = useState("");
  const [rating, setRating] = useState(review.rating);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const personId = sent ? review.recipientId : review.authorId;
  const lotsKey = review.lotIds.join(",");
  const canAct = user?.id === viewerId && user?.status === "ACTIVE" && user?.emailConfirmed;
  const deadline = review.lockedAt ? Date.parse(review.lockedAt) : Date.parse(review.createdAt) + 86400_000;
  const editable = canAct && sent && review.authorId === viewerId && deadline > Date.now();
  const canReply = canAct && !sent && review.recipientId === viewerId;

  useEffect(() => {
    if (source !== "api") return;

    let active = true;
    void getPublicProfile(personId).then((profile) => {
      if (active) setPerson(profile);
    }).catch(() => undefined);
    void Promise.all(review.lotIds.map(async (id) => {
      try {
        return [id, (await getLot(id)).title] as const;
      } catch {
        return [id, `Лот №${id}`] as const;
      }
    })).then((rows) => {
      if (active) setLots(Object.fromEntries(rows));
    });

    return () => {
      active = false;
    };
  }, [personId, lotsKey, source]);

  function open(next: NonNullable<typeof mode>) {
    setText(next === "edit" ? review.text ?? "" : "");
    setRating(review.rating);
    setTouched(false);
    setMode(next);
  }

  async function save() {
    if (!viewerId || !canAct || busy || (mode === "reply" && (!canReply || !text.trim())) || (mode !== "reply" && !editable)) return;

    setBusy(true);
    try {
      if (mode === "delete") {
        if (source === "api") await deleteReview(review.id);
        else if (review.offerSource === "local" && review.offerId) await changeLocalOfferReview(viewerId, review.offerId);

        forgetReview(source, viewerId, review.id);
      } else if (mode === "edit") {
        const updated = source === "api" ? await updateReview(review.id, rating, text.trim()) : { ...review, rating, text: text.trim() };
        if (source === "mock" && review.offerSource === "local" && review.offerId)
          await changeLocalOfferReview(viewerId, review.offerId, { rating, text: text.trim() });

        rememberReview(source, viewerId, updated);
      } else if (mode === "reply") {
        const comment = source === "api" ? await createReviewComment(review.id, text.trim()) : { id: Date.now(), authorId: viewerId, text: text.trim(), createdAt: new Date().toISOString() };
        rememberComment(source, viewerId, review.id, comment);
      }

      notify({ kind: "success", title: mode === "delete" ? "Отзыв удалён" : mode === "reply" ? "Комментарий опубликован" : "Отзыв обновлён" });
      setMode(undefined);
    } catch (error) {
      notify({ kind: "error", title: error instanceof Error ? error.message : "Не удалось сохранить изменения" });
    } finally {
      setBusy(false);
    }
  }

  const name = person?.name ?? (sent ? review.recipientName : review.authorName) ?? `Пользователь №${personId}`;

  return (
    <article id={`review-${review.id}`} className={styles.review}>
      <div className={styles.author}>
        <Avatar name={name} src={person?.avatarUrl} small />
        <div className={styles.authorDetails}>
          <h3>{source === "api" ? <Link className={styles.reference} href={`/users/${personId}`}>{name}</Link> : name}</h3>
          <time dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
        </div>
        <span className={styles.reviewStars}>
          <Stars value={review.rating} />
        </span>
      </div>
      {review.text && <p>{review.text}</p>}
      <div className={styles.reviewLots}>
        {review.lotIds.map((id) => source === "api" ? <Link className={styles.lot} key={id} href={`/lots/${id}`}>{lots[id] ?? `Лот №${id}`}</Link> : <span className={styles.lot} key={id}>{review.lotTitles?.[id] ?? review.lotTitle ?? `Лот №${id}`}</span>)}
      </div>
      {review.comments.map((comment) => (
        <div className={styles.reply} key={comment.id}>
          <strong>Ответ получателя</strong>
          <time dateTime={comment.createdAt}>{formatDate(comment.createdAt)}</time>
          <p>{comment.text}</p>
        </div>
      ))}
      {(editable || canReply) && (
        <div className={styles.reviewActions}>
          {canReply && <button type="button" onClick={() => open("reply")}>Ответить</button>}
          {editable && (
            <>
              <button type="button" onClick={() => open("edit")}>Редактировать</button>
              <button type="button" onClick={() => open("delete")}>Удалить</button>
            </>
          )}
        </div>
      )}
      {mode && (
        <Modal title={mode === "delete" ? "Удалить отзыв?" : mode === "edit" ? "Редактировать отзыв" : "Ответить на отзыв"} onClose={() => setMode(undefined)} busy={busy}>
          <div className={styles.reviewEditor}>
            {mode === "delete" ? <p>Отзыв и его комментарии будут удалены.</p> : (
              <>
                {mode === "edit" && (
                  <RatingPicker rating={rating} onChange={setRating} disabled={busy} label="Оценка" />
                )}
                <FormField name="review-text" label={mode === "reply" ? "Комментарий" : "Текст отзыва"} value={text} onChange={setText} onBlur={() => setTouched(true)} maxLength={1000} multiline required={mode === "reply"} disabled={busy} error={touched && mode === "reply" && !text.trim() ? "Введите комментарий" : undefined} />
              </>
            )}
            <div className={styles.reviewActions}>
              <button type="button" disabled={busy} onClick={() => setMode(undefined)}>Отмена</button>
              <button type="button" disabled={busy || (mode === "reply" && !text.trim())} onClick={() => void save()}>{mode === "delete" ? "Удалить" : "Сохранить"}</button>
            </div>
          </div>
        </Modal>
      )}
    </article>
  );
}
