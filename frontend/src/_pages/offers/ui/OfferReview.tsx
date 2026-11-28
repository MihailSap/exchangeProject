"use client";

import Image from "next/image";
import { useState } from "react";

import styles from "./Offers.module.scss";

import type { OfferPartnerPreview } from "@/src/entities/offer";
import type { FormEvent } from "react";

import { submitLocalOfferReview } from "@/src/entities/offer";
import { useOfferFeedback } from "@/src/features/offer-flow";
import { FormField } from "@/src/shared/ui/form-field";
import { Icon } from "@/src/shared/ui/icon";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";
import { OfferPartner } from "@/src/widgets/offer-list";

const limit = 1_000;
const scores = [1, 2, 3, 4, 5];

export function OfferReview({ offerId, viewerId, alreadyReviewed, partner, partnerHref }: {
  offerId: number;
  viewerId: number;
  alreadyReviewed: boolean;
  partner: OfferPartnerPreview;
  partnerHref: string;
}) {
  const report = useOfferFeedback();
  const { notify } = useToast();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState<number>();
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(alreadyReviewed);
  const error = text.length > limit ? `Не более ${limit} символов.` : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rating || error || busy || submitted) return;

    setBusy(true);
    try {
      await submitLocalOfferReview(viewerId, offerId, rating, text.trim());
      setSubmitted(true);
      notify({ kind: "success", title: "Отзыв опубликован" });
    } catch (cause: unknown) {
      report(cause, "Не удалось отправить отзыв.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={`${styles.panel} ${styles.review}`} onSubmit={(event) => void submit(event)}>
      <h2>Как прошёл обмен?</h2>
      <p className={styles.caption}>Ваш опыт поможет другим участникам выбрать, с кем меняться.</p>
      <div className={styles.partnerPanel}>
        <OfferPartner partner={partner} href={partnerHref} />
      </div>
      {submitted ? (
        <p className={styles.published} role="status">
          <Icon name="check" />
          Ваш отзыв опубликован.
        </p>
      ) : (
        <>
          <fieldset className={styles.rating} disabled={busy}>
            <legend>Ваша оценка</legend>
            <div className={styles.stars} onPointerLeave={() => setHover(undefined)}>
              {scores.map((score) => (
                <label className={styles.star} key={score} onPointerEnter={() => setHover(score)}>
                  <input
                    type="radio"
                    name="rating"
                    value={score}
                    checked={rating === score}
                    onChange={() => setRating(score)}
                    aria-label={`Оценка ${score} из 5`}
                    required
                  />
                  <span aria-hidden="true">
                    {score <= (hover ?? rating)
                      ? <Icon name="star" />
                      : <Image src="/images/offers/review-star.svg" alt="" width={28} height={28} />}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <FormField
            label="Расскажите об обмене"
            optional
            name="review"
            placeholder="Легко ли было договориться? Соответствовал ли лот описанию?"
            value={text}
            multiline
            maxLength={limit}
            disabled={busy}
            onChange={setText}
            onBlur={() => setTouched(true)}
            error={touched ? error : undefined}
          />
          <button className={styles.primary} type="submit" disabled={!rating || busy || Boolean(error)}>
            {busy ? "Отправляем…" : "Отправить отзыв"}
          </button>
        </>
      )}
    </form>
  );
}
