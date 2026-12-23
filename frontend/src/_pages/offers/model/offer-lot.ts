import type { Lot } from "@/src/entities/lot";
import type { Offer, OfferLotPreview } from "@/src/entities/offer";

import { getLot } from "@/src/entities/lot";
import { offerStage } from "@/src/entities/offer";
import { ApiError } from "@/src/shared/api/client";

export type ExchangeLotItem = OfferLotPreview | { id: string; title: string };

export function offerLotFromEntity(lot: Lot) {
  if (!lot.category || lot.estimated_cost === null) throw new ApiError("Лот не заполнен.", 409);

  return {
    id: String(lot.id),
    title: lot.title,
    category: lot.category.name,
    region: lot.region,
    image: lot.photos[0]?.name ?? "",
    cost: lot.estimated_cost,
  };
}

export async function loadActiveOfferLots(offer: Pick<Offer, "status" | "targetLotId" | "offeredLotIds">) {
  const cards = new Map<number, OfferLotPreview>();
  const exchanged = offerStage(offer.status) === "success";

  const ids = new Set([offer.targetLotId, ...offer.offeredLotIds]);
  const results = await Promise.allSettled([...ids].map((id) => getLot(id, { fresh: true })));
  let error: unknown;
  for (const result of results) {
    if (result.status === "fulfilled") {
      if (result.value.status === "ACTIVE" || exchanged)
        cards.set(result.value.id, offerLotFromEntity(result.value));
    } else if (!(result.reason instanceof ApiError && [403, 404].includes(result.reason.status))) {
      error ??= result.reason;
    }
  }

  return { cards, error };
}
