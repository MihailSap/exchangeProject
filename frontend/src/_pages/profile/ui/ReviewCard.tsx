"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import styles from "./ReviewsPanel.module.scss";
import { formatDate } from "../model/profile-display";

import type { UserProfile } from "@/src/entities/profile";
import type { ReceivedReview } from "@/src/entities/review";

import { getPublicProfile } from "@/src/entities/profile";
import { createReviewComment, deleteReview, updateReview } from "@/src/entities/review";
import { useSession } from "@/src/entities/session";
import { Avatar } from "@/src/shared/ui/avatar";
import { FormField } from "@/src/shared/ui/form-field";
import { Modal } from "@/src/shared/ui/modal";
import { RatingPicker, Stars } from "@/src/shared/ui/stars";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function ReviewCard({ review, viewerId, sent }: { review: ReceivedReview; viewerId?: number; sent: boolean }) {
  const { user } = useSession();
  const { notify } = useToast();
  const [person, setPerson] = useState<UserProfile>();
  const [mode, setMode] = useState<"reply" | "edit" | "delete">();
  const [text, setText] = useState("");
  const [rating, setRating] = useState(review.rating);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const personId = sent ? review.recipientId : review.authorId;
  const canAct = user?.id === viewerId && user?.status === "ACTIVE" && user?.emailConfirmed;
  const deadline = review.lockedAt ? Date.parse(review.lockedAt) : Date.parse(review.createdAt) + 86400_000;
  const editable = canAct && sent && review.authorId === viewerId && deadline > Date.now();
  const canReply = canAct && !sent && review.recipientId === viewerId;
  const directionLabel = sent
    ? "Вы оставили отзыв"
    : review.recipientId === viewerId
      ? "Вы получили отзыв"
      : "Отзыв участнику";

  useEffect(() => {
    let active = true;
    void getPublicProfile(personId).then((profile) => {
      if (active) setPerson(profile);
    }).catch(() => undefined);

    return () => {
      active = false;
    };
  }, [personId]);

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
      if (mode === "delete") await deleteReview(review.id);
      else if (mode === "edit") await updateReview(review.id, rating, text.trim());
      else if (mode === "reply") await createReviewComment(review.id, text.trim());

      window.dispatchEvent(new Event("exchange:reviews"));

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
      <p className={styles.direction}>{directionLabel}</p>
      <div className={styles.author}>
        <Avatar name={name} src={person?.avatarUrl} small />
        <div className={styles.authorDetails}>
          <h3>
            <Link className={styles.reference} href={`/users/${personId}`}>{name}</Link>
          </h3>
          <time dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
        </div>
        <span className={styles.reviewStars}>
          <Stars value={review.rating} />
        </span>
      </div>
      {review.text && <p>{review.text}</p>}
      <div className={styles.reviewLots}>
        {review.lotIds.map((id) => <Link className={styles.lot} key={id} href={`/lots/${id}`}>{review.lotTitles?.[id] ?? `Лот №${id}`}</Link>)}
      </div>
      {review.comments.map((comment) => (
        <div className={styles.reply} data-own={comment.authorId === viewerId} key={comment.id}>
          <strong>{comment.authorId === viewerId ? "Ваш ответ" : "Ответ получателя"}</strong>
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
