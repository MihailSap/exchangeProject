import { ExchangeLot, ExchangeLots, ExchangePrice, ExchangeTotal } from "./ExchangeLots";
import styles from "./Offers.module.scss";

import type { ExchangeLotItem } from "../model/offer-lot";
import type { ReactNode } from "react";

type Props = {
  incoming: boolean;
  offeredLabel: string;
  offered: ExchangeLotItem[];
  target: ExchangeLotItem;
  lotHref: (id: string) => string;
  partner: ReactNode;
  message?: string | null;
  contact?: ReactNode;
  actions?: ReactNode;
  loading?: boolean;
};

export function OfferLotSections({
  incoming, offeredLabel, offered, target, lotHref, partner, message, contact, actions, loading,
}: Props) {
  const canTotal = offered.length > 0 && offered.every((lot) => "cost" in lot);

  return (
    <div className={styles.composition} aria-busy={loading}>
      <section className={styles.panel}>
        <div className={styles.sectionHead}>
          <h2>{offeredLabel}</h2>
          <span className={styles.pill}>Лотов: {offered.length}</span>
        </div>
        {incoming && partner}
        <ExchangeLots lots={offered} lotHref={lotHref} />
        {canTotal && <ExchangeTotal lots={offered} />}
        {message && (
          <div className={styles.message}>
            <small>{incoming ? "Комментарий к предложению" : "Ваш комментарий"}</small>
            <p>«{message}»</p>
          </div>
        )}
        {contact}
      </section>
      <aside className={styles.panel}>
        <h2>{incoming ? "Вы отдаёте" : "Вы получаете"}</h2>
        <p className={styles.caption}>{incoming ? "Ваш лот в этом обмене" : "Лот в обмен на ваш набор"}</p>
        <ExchangeLot lot={target} eager href={lotHref(target.id)} />
        {!incoming && partner}
        {canTotal && "cost" in target && <ExchangePrice offered={offered} target={target} />}
        {actions}
      </aside>
    </div>
  );
}
