"use client";

import { OfferShell } from "./OfferShell";
import { ServerOfferDetails } from "./ServerOfferDetails";

import type { offerStage } from "@/src/entities/offer";

export function OfferDetailPage({ id, stage }: { id: number; stage: ReturnType<typeof offerStage> }) {
  return <OfferShell>{(user) => <ServerOfferDetails key={`${user.id}:${id}:${stage}`} id={id} stage={stage} user={user} />}</OfferShell>;
}
