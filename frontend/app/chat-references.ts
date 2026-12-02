import type { ChatLot, ChatPartner } from "@/src/entities/chat";
import type { Lot } from "@/src/entities/lot";

import { getChatLot, getChatPartner, getPartnerLots } from "@/src/entities/chat";

function referenceLot(lot: ChatLot, partner: ChatPartner, id: number): Lot {
  return {
    id,
    title: lot.title,
    description: "Уточнить состояние, комплект и условия передачи можно у владельца.",
    type: "PRODUCT",
    delivery_method: "BOTH",
    estimated_cost: lot.cost ?? 0,
    category: { id: 1, name: "Товары" },
    region: "Москва",
    photos: lot.image ? [{ id: 1, name: lot.image }] : [],
    owner: {
      id: 90_000,
      name: partner.name,
      review_statistics: { rating: partner.rating, reviews_count: partner.reviews },
    },
    wants: [{ want_type: "ANY", keywords: null, target_category: null, target_lot: null }],
    status: lot.status,
    published_at: null,
    expires_at: null,
  };
}

export function chatLotReference(slug: string) {
  const match = getChatLot(slug);

  return match && {
    lot: referenceLot(match.lot, match.partner, 91_000),
    ownerPath: `/users/${match.partner.id}`,
  };
}

export function chatProfileReference(slug: string) {
  const partner = getChatPartner(slug);
  if (!partner) return undefined;

  return {
    profile: {
      id: 90_000,
      name: partner.name,
      region: "Москва",
      emailConfirmed: true,
      review_statistics: { rating: partner.rating, reviews_count: partner.reviews },
    },
    lots: getPartnerLots(slug).map((lot, index) => ({
      lot: referenceLot(lot, partner, 91_000 + index),
      path: `/lots/${lot.id}`,
    })),
  };
}
