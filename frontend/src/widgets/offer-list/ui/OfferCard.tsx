import Link from "next/link";

import styles from "./OfferList.module.scss";

import type { Offer, OfferLotPreview, OfferPartnerPreview, OfferStatus } from "@/src/entities/offer";

import { localOfferPath, offerReferenceLinks, previewOffer } from "@/src/entities/offer";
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
  lots: OfferLotPreview[];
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
              <b>{lot.cost.toLocaleString("ru-RU")} ₽</b>
            </li>
          ))}
        </ul>
      ) : <small>Нет лотов</small>}
    </div>
  );
}

export function OfferPartner({ partner, children, href }: {
  partner: OfferPartnerPreview;
  children?: React.ReactNode;
  href?: string;
}) {
  const content = (
    <>
      <span className={styles.initial} data-tone={partner.tone} aria-hidden="true">{partner.name[0]}</span>
      <div>
        <strong>{partner.name}</strong>
        <small>★ {partner.rating} · {partner.reviews} отзывов</small>
        {children}
      </div>
    </>
  );

  return href ? <Link className={styles.partner} href={href}>{content}</Link>
    : <div className={styles.partner}>{content}</div>;
}

export function OfferCard({ offer, viewerId }: { offer: Offer; viewerId: number }) {
  const preview = previewOffer(offer, viewerId);
  const badge = badges[offer.status];
  const links = offerReferenceLinks(offer, viewerId);

  return (
    <article className={styles.card}>
      <div className={styles.head}>
        <OfferPartner partner={preview.partner} href={links.partner}>
          <time dateTime={preview.date}>
            {new Date(preview.date).toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "UTC" })}
          </time>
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
        <Link className={styles.details} href={localOfferPath(offer.id, offer.status)}>Подробнее</Link>
      </div>
    </article>
  );
}
