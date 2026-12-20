"use client";

import { useEffect, useState } from "react";

import styles from "./Offers.module.scss";

import type { Offer, OfferPartnerPreview, ServerOffer } from "@/src/entities/offer";
import type { FormEvent } from "react";

import { previewOffer, submitLocalOfferReview, submitOfferReview } from "@/src/entities/offer";
import { readReview, readReviewBook, rememberReview, subscribeReviews } from "@/src/entities/review";
import { readSession } from "@/src/entities/session";
import { useOfferFeedback } from "@/src/features/offer-flow";
import { dataSources } from "@/src/shared/config/data-sources";
import { FormField } from "@/src/shared/ui/form-field";
import { Icon } from "@/src/shared/ui/icon";
import { RatingPicker } from "@/src/shared/ui/stars";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";
import { OfferPartner } from "@/src/widgets/offer-list";

const limit = 1_000;

export function OfferReview({ offer, viewerId, alreadyReviewed, partner, partnerHref, local = false }: {
  offer: Offer | ServerOffer;
  local?: boolean;
  viewerId: number;
  alreadyReviewed: boolean;
  partner: Pick<OfferPartnerPreview, "name" | "tone"> & Partial<Pick<OfferPartnerPreview, "rating" | "reviews">>;
  partnerHref: string;
}) {
  const report = useOfferFeedback();
  const { notify } = useToast();
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const source = local ? "mock" : dataSources.reviews;
  const [submitted, setSubmitted] = useState(alreadyReviewed);
  const scopeId = offer.id;
  useEffect(() => {
    const sync = () => {
      const book = readReviewBook(source, viewerId);
      setSubmitted(alreadyReviewed || book.reviews.some((review) => review.authorId === viewerId && review.offerId === scopeId && (review.offerSource ?? (source === "api" ? "server" : "local")) === (local ? "local" : "server") && !book.deleted.includes(review.id)));
    };

    sync();

    return subscribeReviews(sync);
  }, [source, viewerId, scopeId, alreadyReviewed, local]);
  const error = text.length > limit ? `Не более ${limit} символов.` : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rating || error || busy || submitted) return;

    setBusy(true);
    try {
      if (source === "api") {
        const response = await submitOfferReview(offer.id, rating, text.trim());
        rememberReview("api", viewerId, readReview(response));
      } else {
        if (local) await submitLocalOfferReview(viewerId, offer.id, rating, text.trim());

        const incoming = offer.recipientId === viewerId;
        const lotIds = incoming ? offer.offeredLotIds : [offer.targetLotId];
        const lotTitles = "server" in offer
          ? Object.fromEntries((incoming ? offer.server.offered : [offer.server.target]).map((lot) => [lot.id, lot.label]))
          : Object.fromEntries(previewOffer(offer, viewerId).theirs.map((lot) => [Number(lot.id), lot.title]));

        const now = new Date();
        rememberReview("mock", viewerId, {
          id: now.getTime(), authorId: viewerId, recipientId: incoming ? offer.initiatorId : offer.recipientId,
          lotId: lotIds[0], lotIds, offerId: offer.id, offerSource: local ? "local" : "server", rating, text: text.trim() || null,
          createdAt: now.toISOString(), lockedAt: new Date(now.getTime() + 86400_000).toISOString(),
          authorName: readSession()?.user.name, recipientName: partner.name, lotTitles, comments: [],
        });
      }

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
