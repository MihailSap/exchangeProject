"use client";

import { useEffect, useState } from "react";

import styles from "./Offers.module.scss";
import { offerLotFromEntity } from "../model/offer-lot";

import type { Lot } from "@/src/entities/lot";

import { getLotList } from "@/src/entities/lot";
import { useOfferFeedback } from "@/src/features/offer-flow";
import { AssetImage } from "@/src/shared/ui/asset-image";
import { EmptyState } from "@/src/shared/ui/empty-state";
import { Icon } from "@/src/shared/ui/icon";
import { Loading } from "@/src/shared/ui/loading";
import { Modal } from "@/src/shared/ui/modal";

const perPage = 12;

export function OfferLotPicker({ viewerId, chosen, onSelect, onClose }: {
  viewerId: number;
  chosen: number[];
  onSelect: (lot: Lot) => void;
  onClose: () => void;
}) {
  const report = useOfferFeedback();
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState({ lots: [] as Lot[], hasMore: false, loading: true, error: "" });

  useEffect(() => {
    let active = true;
    void getLotList({ is_mine: true, statuses: ["ACTIVE"], page, per_page: perPage }, viewerId).then(({ lots, total }) => {
      if (!active) return;

      setState((previous) => ({
        lots: [...new Map([...previous.lots, ...lots].map((lot) => [lot.id, lot])).values()],
        hasMore: page * perPage < total,
        loading: false,
        error: "",
      }));
    }).catch((error: unknown) => {
      if (!active) return;

      const message = report(error, "Не удалось загрузить ваши лоты.");
      setState((previous) => ({ ...previous, loading: false, error: message }));
    });

    return () => {
      active = false;
    };
  }, [viewerId, page, retry, report]);

  const available = state.lots.filter(({ id }) => !chosen.includes(id));

  function loadMore() {
    setState({ ...state, loading: true, error: "" });
    if (state.error) setRetry((value) => value + 1);
    else setPage((value) => value + 1);
  }

  return (
    <Modal title="Выберите свой лот" onClose={onClose}>
      {available.length > 0 && (
        <ul className={styles.picker}>
          {available.map((item) => {
            const lot = offerLotFromEntity(item);

            return (
              <li key={item.id}>
                <button type="button" onClick={() => onSelect(item)}>
                  <AssetImage src={lot.image} alt="" width={64} height={48} />
                  <span>
                    <strong>{lot.title}</strong>
                    <small>{lot.cost.toLocaleString("ru-RU")} ₽</small>
                  </span>
                  <Icon name="plus" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {state.loading && <Loading label="Загружаем ваши лоты…" />}
      {state.error && <p className={styles.empty} role="status">{state.error}</p>}
      {!state.loading && !state.error && !available.length && (
        <EmptyState compact title="Нет доступных лотов для выбора." icon="lots" action={state.hasMore ? { label: "Загрузить ещё", onClick: loadMore } : undefined} />
      )}
      {(state.error || (state.hasMore && available.length > 0)) && (
        <button
          className={styles.secondary}
          type="button"
          disabled={state.loading}
          onClick={loadMore}
        >
          {state.error ? "Повторить" : "Загрузить ещё"}
        </button>
      )}
    </Modal>
  );
}
