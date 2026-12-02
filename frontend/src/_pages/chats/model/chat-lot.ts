import type { Chat, ChatLot } from "@/src/entities/chat";
import type { Lot } from "@/src/entities/lot";

import { getLotPath } from "@/src/entities/lot";

export function toChatLot(lot: Lot): ChatLot {
  return {
    id: getLotPath(lot).split("/").at(-1) ?? String(lot.id),
    title: lot.title,
    image: lot.photos[0]?.name,
    cost: lot.estimated_cost,
    status: lot.status,
  };
}

export function discussionForLot(lot: Lot): Chat {
  const target = toChatLot(lot);
  const partner = {
    id: String(lot.owner.id),
    name: lot.owner.name,
    rating: lot.owner.review_statistics.rating,
    reviews: lot.owner.review_statistics.reviews_count,
  };

  return {
    id: `lot-${target.id}-${partner.id}`,
    lot: target, partner, messages: [], readThrough: 0,
  };
}
