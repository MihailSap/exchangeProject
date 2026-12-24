"use client";

import { useEffect, useState } from "react";

import styles from "./Offers.module.scss";

import type { OfferPartnerPreview, ServerOffer } from "@/src/entities/offer";
import type { FormEvent } from "react";

import { submitOfferReview } from "@/src/entities/offer";
import { getReview, readReview } from "@/src/entities/review";
import { useOfferFeedback } from "@/src/features/offer-flow";
import { FormField } from "@/src/shared/ui/form-field";
import { Icon } from "@/src/shared/ui/icon";
import { RatingPicker, Stars } from "@/src/shared/ui/stars";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";
import { OfferPartner } from "@/src/widgets/offer-list";

const limit = 1_000;

export function OfferReview({ offer, alreadyReviewed, partner, partnerHref }: {
  offer: ServerOffer;
  alreadyReviewed: boolean;
  partner: Pick<OfferPartnerPreview, "name" | "tone"> & Partial<Pick<OfferPartnerPreview, "rating" | "reviews" | "avatar">>;
  partnerHref: string;
}) {
  const report = useOfferFeedback();
  const { notify } = useToast();
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(alreadyReviewed);
  const [published, setPublished] = useState<ReturnType<typeof readReview>>();
  const myReviewId = offer.server.myReviewId;
  useEffect(() => {
    setSubmitted(Boolean(myReviewId) || alreadyReviewed);
    if (!myReviewId) return;

    let active = true;
    void getReview(myReviewId).then((review) => {
      if (active) setPublished(review);
    }).catch(() => undefined);

    return () => {
      active = false;
    };
  }, [myReviewId, alreadyReviewed]);
  const error = text.length > limit ? `Не более ${limit} символов.` : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rating || error || busy || submitted) return;

    setBusy(true);
    try {
      const response = await submitOfferReview(offer.id, rating, text.trim());
      setPublished(readReview(response));
      window.dispatchEvent(new Event("exchange:reviews"));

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
        <div className={styles.publishedReview}>
          <p className={styles.published} role="status">
            <Icon name="check" />
            Ваш отзыв опубликован.
          </p>
          {published && (
            <>
              <Stars value={published.rating} />
              {published.text && <p>{published.text}</p>}
            </>
          )}
        </div>
      ) : (
        <>
          <RatingPicker rating={rating} onChange={setRating} disabled={busy} />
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
