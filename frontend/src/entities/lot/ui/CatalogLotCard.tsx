import Link from "next/link";

import styles from "./CatalogLotCard.module.scss";

import type { CatalogItem } from "../model/discovery";

import { AssetImage } from "@/src/shared/ui/asset-image";

export function CatalogLotCard({
  item,
  spacious = false,
  eager = false,
  exchange = false,
  href,
}: {
  item: Pick<CatalogItem, "id" | "title"> & Partial<Pick<CatalogItem, "image" | "category" | "region" | "cost">>;
  spacious?: boolean;
  eager?: boolean;
  exchange?: boolean;
  href?: string;
}) {
  const content = (
    <>
      {item.image ? (
        <AssetImage
          src={item.image}
          alt={exchange ? "" : item.title}
          width={600}
          height={284}
          className={styles.photo}
          eager={eager}
        />
      ) : <span className={styles.photo}>Фотографий пока нет</span>}
      <span className={styles.body}>
        <strong className={styles.title}>{item.title}</strong>
        {(item.category || item.region) && (
          <span className={styles.meta}>{[item.category, item.region].filter(Boolean).join(" · ")}</span>
        )}
        {item.cost !== undefined && <strong className={styles.price}>{item.cost.toLocaleString("ru-RU")} ₽</strong>}
      </span>
    </>
  );

  if (exchange && !href) return <article className={`${styles.card} ${styles.exchange} ${styles.staticCard}`}>{content}</article>;

  return (
    <Link
      href={href ?? `/lots/${encodeURIComponent(item.id)}`}
      className={`${styles.card} ${exchange ? styles.exchange : spacious ? styles.spacious : ""}`}
      aria-label={`Посмотреть лот: ${item.title}`}
    >
      {content}
    </Link>
  );
}
