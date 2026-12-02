import styles from "./Offers.module.scss";

import type { ExchangeLotItem } from "../model/offer-lot";
import type { OfferLotPreview } from "@/src/entities/offer";

import { CatalogLotCard } from "@/src/entities/lot/ui";
import { Icon } from "@/src/shared/ui/icon";

export function ExchangeLot({ lot, eager, href }: { lot: ExchangeLotItem; eager?: boolean; href?: string }) {
  if ("cost" in lot) return <CatalogLotCard item={lot} exchange eager={eager} href={href} />;

  return <p className={styles.lotName}>{lot.title}</p>;
}

export function ExchangeLots({ lots, onRemove, lotHref }: { lots: ExchangeLotItem[]; onRemove?: (id: string) => void; lotHref?: (id: string) => string }) {
  if (!lots.length) return <p className={styles.empty}>Выберите лоты, которые хотите предложить.</p>;

  return (
    <div className={styles.lotGrid}>
      {lots.map((lot, index) => (
        <div className={styles.lotItem} key={lot.id}>
          <ExchangeLot lot={lot} eager={index < 2} href={lotHref?.(lot.id)} />
          {onRemove && (
            <button type="button" className={styles.remove} onClick={() => onRemove(lot.id)} aria-label={`Убрать лот «${lot.title}»`}>
              <Icon name="close" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function offerTotal(lots: OfferLotPreview[]): string {
  return `${lots.reduce((sum, lot) => sum + lot.cost, 0).toLocaleString("ru-RU")} ₽`;
}

export function ExchangeTotal({ lots }: { lots: OfferLotPreview[] }) {
  return (
    <div className={styles.total}>
      <div>
        <strong>{lots.length === 1 ? "Один лот в предложении" : "Все лоты в одном предложении"}</strong>
        {lots.length > 1 && <small>Передаются вместе в рамках одного обмена</small>}
      </div>
      <strong>{offerTotal(lots)}</strong>
    </div>
  );
}

export function ExchangePrice({ offered, target }: { offered: OfferLotPreview[]; target: OfferLotPreview }) {
  return (
    <>
      <div className={styles.comparison}>
        <strong>Стоимость лотов</strong>
        <strong>
          <span>{offerTotal(offered)}</span>
          <Icon name="swap" />
          <span>{offerTotal([target])}</span>
        </strong>
      </div>
      <p className={styles.priceNote}>Оценки ориентировочные. Финальное решение остаётся за вами.</p>
    </>
  );
}
