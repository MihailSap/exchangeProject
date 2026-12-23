"use client";

import Link from "next/link";
import { useCallback, useState } from "react";

import styles from "./LotCard.module.scss";
import { LOT_STATUS_LABELS } from "../model/profile-display";

import type { Lot } from "@/src/entities/lot";

import { canDeleteLot, getLotPath } from "@/src/entities/lot";
import { useDismissable } from "@/src/shared/lib/use-dismissable";
import { AssetImage } from "@/src/shared/ui/asset-image";
import { Icon } from "@/src/shared/ui/icon";

export type LotAction = "edit" | "delete" | "republish" | "view";
export function LotCard({
  lot,
  own,
  canManage,
  onAction,
  eager = false,
  path = lot.status === "DRAFT" ? `${getLotPath(lot)}/edit` : getLotPath(lot),
}: {
  lot: Lot;
  eager?: boolean;
  path?: string;
  own: boolean;
  canManage: boolean;
  onAction: (action: LotAction, lot: Lot) => void;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismissable<HTMLDivElement>(open, close);
  const editable =
    canManage && (lot.status === "ACTIVE" || lot.status === "DRAFT" || lot.status === "REJECTED" || lot.status === "MODERATION");

  const choose = (action: LotAction) => {
    setOpen(false);
    onAction(action, lot);
  };

  return (
    <article className={styles.card}>
      <Link
        className={styles.imageButton}
        href={path}
        aria-label={`Посмотреть лот: ${lot.title}`}
      >
        <AssetImage
          src={lot.photos[0]?.name ?? "/images/profile/camera.svg"}
          alt={lot.title}
          width={130}
          height={126}
          eager={eager}
        />
      </Link>
      <div className={styles.copy}>
        <Link className={styles.title} href={path}>
          {lot.title || "Без названия"}
        </Link>
        <p>
          {lot.category?.name ?? "Категория не выбрана"} · {lot.region}
        </p>
        <strong>{lot.estimated_cost === null ? "Стоимость не указана" : `${lot.estimated_cost.toLocaleString("ru-RU")} ₽`}</strong>
        <span className={`${styles.status} ${styles[lot.status]}`}>
          {LOT_STATUS_LABELS[lot.status]}
        </span>
        {own && ["REJECTED", "HIDDEN"].includes(lot.status) && lot.reject_reason && <p className={styles.rejection}>{lot.reject_reason}</p>}
      </div>
      <div className={styles.actions}>
        {own ? (
          <>
            {lot.status === "ARCHIVED" ? (
              <button
                type="button"
                disabled={!canManage}
                className={styles.action}
                onClick={() => choose("republish")}
              >
                Опубликовать заново
                {" "}
                <Icon name="arrow" />
              </button>
            ) : editable ? (
              <Link className={styles.action} href={`${getLotPath(lot)}/edit`}>
                Редактировать
                {" "}
                <Icon name="arrow" />
              </Link>
            ) : (
              <button
                type="button"
                className={styles.action}
                disabled
                title="Редактирование недоступно для текущего статуса лота или аккаунта"
              >
                Редактировать
                {" "}
                <Icon name="arrow" />
              </button>
            )}
            <div className={styles.menuWrap} ref={ref}>
              <button
                type="button"
                className={styles.more}
                aria-label={`Действия с лотом: ${lot.title}`}
                aria-expanded={open}
                aria-controls={`lot-menu-${lot.id}`}
                onClick={() => setOpen((value) => !value)}
              >
                •••
              </button>
              {open && (
                <div
                  id={`lot-menu-${lot.id}`}
                  className={styles.menu}
                  aria-label="Действия с лотом"
                >
                  {editable ? (
                    <Link href={`${getLotPath(lot)}/edit`}>Редактировать</Link>
                  ) : (
                    <button type="button" disabled>
                      Редактировать
                    </button>
                  )}
                  {lot.status === "ARCHIVED" && (
                    <button type="button" disabled={!canManage} onClick={() => choose("republish")}>
                      Опубликовать заново
                    </button>
                  )}
                  <button type="button" className={styles.danger} disabled={!canManage || !canDeleteLot(lot.status)} onClick={() => choose("delete")}>
                    Удалить
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <Link className={styles.action} href={path}>
            Посмотреть лот
            {" "}
            <Icon name="arrow" />
          </Link>
        )}
      </div>
    </article>
  );
}
