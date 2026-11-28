"use client";

import Image from "next/image";
import Link from "next/link";

import styles from "./Offers.module.scss";
import { OfferShell } from "./OfferShell";

import type { OfferDirection, OfferStatus } from "@/src/entities/offer";

import { acceptedOfferStatuses, archiveOfferStatuses, pendingOfferStatuses } from "@/src/entities/offer";
import { useLocalOfferCounts } from "@/src/features/offer-flow";
import { Breadcrumbs } from "@/src/shared/ui/breadcrumbs";
import { OfferFeed } from "@/src/widgets/offer-list";

type Tab = "incoming" | "outgoing" | "accepted" | "archive";

const tabs: { id: Tab; label: string; statuses: readonly OfferStatus[]; direction?: OfferDirection; empty: string }[] = [
  { id: "incoming", label: "Входящие", statuses: pendingOfferStatuses, direction: "INCOMING", empty: "Входящих предложений пока нет." },
  { id: "outgoing", label: "Отправленные", statuses: pendingOfferStatuses, direction: "OUTGOING", empty: "Отправленных предложений пока нет." },
  { id: "accepted", label: "Принятые", statuses: acceptedOfferStatuses, empty: "Принятых предложений пока нет." },
  { id: "archive", label: "Архив", statuses: archiveOfferStatuses, empty: "Архив предложений пока пуст." },
];

const summary: { id: Exclude<Tab, "archive">; label: string }[] = [
  { id: "incoming", label: "Входящие" },
  { id: "outgoing", label: "Ожидают ответа" },
  { id: "accepted", label: "Принятые" },
];

function OffersContent({ viewerId, selectedTab }: { viewerId: number; selectedTab?: string | string[] }) {
  const counts = useLocalOfferCounts(viewerId);
  const tab = tabs.find(({ id }) => id === selectedTab) ?? tabs[0];

  return (
    <>
      <Breadcrumbs items={[{ label: "Главная", href: "/" }, { label: "Предложения" }]} />
      <h1 className={styles.title}>Предложения обмена</h1>
      <div className={styles.stats}>
        {summary.map(({ id, label }) => (
          <Link key={id} href={`/offers?tab=${id}`} scroll={false} className={styles.stat} aria-current={tab.id === id ? "page" : undefined}>
            <Image src={`/images/offers/stat-${id}.svg`} alt="" width={36} height={36} />
            <span>
              {label}
              <strong>{counts?.[id] ?? "—"}</strong>
            </span>
          </Link>
        ))}
      </div>
      <nav className={styles.tabs} aria-label="Статусы предложений">
        {tabs.map(({ id, label }) => (
          <Link key={id} href={`/offers?tab=${id}`} scroll={false} aria-current={tab.id === id ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
      <OfferFeed key={`${viewerId}:${tab.id}`} viewerId={viewerId} statuses={tab.statuses} direction={tab.direction} empty={tab.empty} />
    </>
  );
}

export function OffersPage({ selectedTab }: { selectedTab?: string | string[] }) {
  return <OfferShell>{(user) => <OffersContent key={user.id} viewerId={user.id} selectedTab={selectedTab} />}</OfferShell>;
}
