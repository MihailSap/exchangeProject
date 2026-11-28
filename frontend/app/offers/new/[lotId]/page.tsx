import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { OfferComposePage } from "@/src/_pages/offers";

export const metadata: Metadata = { title: "Предложить обмен" };

export default async function Page({ params }: { params: Promise<{ lotId: string }> }) {
  const raw = (await params).lotId;
  const id = Number(raw);
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(id)) redirect("/");

  return <OfferComposePage lotId={id} />;
}
