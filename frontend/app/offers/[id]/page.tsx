import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { OfferDetailPage } from "@/src/_pages/offers";
import { readLocalOfferId } from "@/src/entities/offer";

export const metadata: Metadata = { title: "Просмотр предложения" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = readLocalOfferId((await params).id);
  if (id === null) redirect("/offers");

  return <OfferDetailPage id={id} stage="pending" />;
}
