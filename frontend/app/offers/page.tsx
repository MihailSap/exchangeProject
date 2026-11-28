import type { Metadata } from "next";

import { OffersPage } from "@/src/_pages/offers";

export const metadata: Metadata = { title: "Предложения обмена" };

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  return <OffersPage selectedTab={(await searchParams).tab} />;
}
