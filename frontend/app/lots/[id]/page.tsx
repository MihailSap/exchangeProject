import { redirect } from "next/navigation";

import { chatLotReference } from "../../chat-references";

import type { Metadata } from "next";

import { LotPage } from "@/src/_pages/lot";
import { NotFoundPage } from "@/src/_pages/not-found";
import { getCatalogLot } from "@/src/entities/lot";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;

  return { title: chatLotReference(id)?.lot.title ?? getCatalogLot(id)?.title ?? "Информация о лоте" };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const chatLot = chatLotReference(id);
  if (chatLot) return (
    <LotPage id={chatLot.lot.id} localLot={chatLot.lot} ownerPath={chatLot.ownerPath} discussionPath={`/chats?lot=${id}`} />
  );

  const localLot = getCatalogLot(id);
  if (localLot) return <LotPage id={localLot.id} localLot={localLot} />;

  const fixtureId = id.startsWith("demo-") ? id.slice(5) : null;
  if (fixtureId && /^\d+$/.test(fixtureId) && Number.isSafeInteger(Number(fixtureId)) && Number(fixtureId) > 0)
    return <LotPage id={Number(fixtureId)} fixture />;

  if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) < 1) redirect("/");

  return <LotPage id={Number(id)} notFoundContent={<NotFoundPage />} />;
}
