import Link from "next/link";

import styles from "./OfferList.module.scss";

import type { Offer, OfferPartnerPreview, OfferStatus, ServerOffer } from "@/src/entities/offer";

import { offerDirection, offerPath, localOfferPath, offerReferenceLinks, offerResultDate, previewOffer } from "@/src/entities/offer";
import { Icon } from "@/src/shared/ui/icon";

const badges: Record<OfferStatus, { label: string; tone: string }> = {
  SENT: { label: "Новое", tone: "green" },
  VIEWED: { label: "Просмотрено", tone: "blue" },
  ACCEPTED: { label: "Принято", tone: "blue" },
  HALF_COMPLETED: { label: "Ждёт подтверждения", tone: "blue" },
  COMPLETED: { label: "Обмен завершён", tone: "green" },
  REJECTED: { label: "Отклонено", tone: "red" },
  CANCELLED: { label: "Отменено", tone: "red" },
};

function LotSummary({ title, lots, lotHref, counterpart = false }: {
  title: string;
  lots: { id: string; title: string; cost?: number }[];
  counterpart?: boolean;
  lotHref: (id: string) => string;
}) {
  return (
    <div className={`${styles.summary} ${counterpart ? styles.counterpart : ""}`}>
      <span>{title}</span>
      {lots.length ? (
        <ul>
          {lots.map((lot) => (
            <li key={lot.id}>
              <Link href={lotHref(lot.id)}>{lot.title}</Link>
              {lot.cost !== undefined && <b>{lot.cost.toLocaleString("ru-RU")} ₽</b>}
            </li>
          ))}
        </ul>
      ) : <small>Нет лотов</small>}
    </div>
  );
}

export function OfferPartner({ partner, children, href }: {
  partner: Pick<OfferPartnerPreview, "name" | "tone"> & Partial<Pick<OfferPartnerPreview, "rating" | "reviews">>;
  children?: React.ReactNode;
  href?: string;
}) {
  const content = (
    <>
      <span className={styles.initial} data-tone={partner.tone} aria-hidden="true">{partner.name[0]}</span>
      <div>
        <strong>{partner.name}</strong>
        {partner.rating && <small>★ {partner.rating} · {partner.reviews} отзывов</small>}
        {children}
      </div>
    </>
  );

  return href ? <Link className={styles.partner} href={href}>{content}</Link>
    : <div className={styles.partner}>{content}</div>;
}

export function OfferCard({ offer, viewerId }: { offer: Offer | ServerOffer; viewerId: number }) {
  const incoming = offerDirection(offer, viewerId) === "INCOMING";
  const href = "server" in offer ? offerPath(offer.id, offer.status) : localOfferPath(offer.id, offer.status);
  const preview = "server" in offer ? {
    incoming,
    partner: { name: (incoming ? offer.server.initiator : offer.server.recipient).label, tone: "blue" },
    mine: (incoming ? [offer.server.target] : offer.server.offered).map(({ id, label }) => ({ id: String(id), title: label })),
    theirs: (incoming ? offer.server.offered : [offer.server.target]).map(({ id, label }) => ({ id: String(id), title: label })),
    date: offerResultDate(offer) ?? offer.createdAt,
  } : previewOffer(offer, viewerId);

  const resultDate = offerResultDate(offer);
  const date = resultDate ?? preview.date;
  const resultLabel = resultDate ? (offer.status === "COMPLETED" ? "Завершено" : offer.status === "REJECTED" ? "Отклонено" : "Отменено") : undefined;
  const badge = badges[offer.status];
  const links = offerReferenceLinks(offer, viewerId);

  return (
    <article className={styles.card}>
      <div className={styles.head}>
        <OfferPartner partner={preview.partner} href={links.partner}>
          {date && (
            <time dateTime={date}>
              {resultLabel && `${resultLabel} `}
              {new Date(date).toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "UTC" })}
            </time>
          )}
        </OfferPartner>
        <span className={styles.badge} data-tone={badge.tone}>
          {offer.status === "SENT" && !preview.incoming ? "Ожидает ответа" : badge.label}
        </span>
      </div>
      <div className={styles.content}>
        <LotSummary title={preview.mine.length === 1 ? "Ваш лот" : "Ваши лоты"} lots={preview.mine} lotHref={links.lot} />
        <span className={styles.swap}>
          <Icon name="swap" />
        </span>
        <LotSummary title={preview.incoming ? "Предлагают" : "Вы получаете"} lots={preview.theirs} lotHref={links.lot} counterpart />
        <Link className={styles.details} href={href}>Подробнее</Link>
      </div>
    </article>
  );
}
