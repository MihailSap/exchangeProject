import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { OfferDetailPage } from "@/src/_pages/offers";
import { readOfferRouteId } from "@/src/entities/offer";

export const metadata: Metadata = { title: "Просмотр предложения" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = readOfferRouteId((await params).id);
  if (id === null) redirect("/offers");

  return <OfferDetailPage id={id} stage="pending" />;
}
