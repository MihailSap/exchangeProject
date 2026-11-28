import { offerDirection } from "./offer";

import type { Offer } from "./offer";

const targetLot = { title: "Ноутбук ASUS Zenbook", cost: 31_000, image: "/images/offers/laptop.png" };

const lots = [
  { title: "Камера Fujifilm X-T30", cost: 28_000, image: "/images/offers/camera.png" },
  { title: "Штатив для камеры", cost: 3_000, image: "/images/offers/tripod.png" },
  { title: "Монстера в керамическом кашпо", cost: 3_000, image: "/images/discovery/plant.png" },
  { title: "Кресло в скандинавском стиле", cost: 14_500, image: "/images/profile/chair.png" },
  { title: "Кофемашина для эспрессо", cost: 18_000, image: "/images/profile/coffee.svg" },
];

const partners = [
  { name: "Александр Петров", rating: "4,9", reviews: 16, tone: "green" },
  { name: "Мария Смирнова", rating: "5,0", reviews: 8, tone: "peach" },
  { name: "Дмитрий Волков", rating: "4,7", reviews: 11, tone: "blue" },
];

export const exampleMessage = "Здравствуйте! Предлагаю обмен и готов обсудить детали. Могу показать лоты перед встречей.";

export function previewLot(id: number, target = false) {
  const lot = target ? targetLot : lots[(id - 1) % lots.length];

  return { ...lot, id: String(id), category: "Электроника", region: "Москва" };
}

export function previewPartner(id: number) {
  return partners[(id - 1) % partners.length];
}

export function previewOffer(offer: Offer, viewerId: number) {
  const incoming = offerDirection(offer, viewerId) === "INCOMING";
  const target = previewLot(offer.targetLotId, true);
  const bundle = [...new Set(offer.offeredLotIds)].map((id) => previewLot(id));

  return {
    incoming,
    target,
    bundle,
    mine: incoming ? [target] : bundle,
    theirs: incoming ? bundle : [target],
    partner: previewPartner(incoming ? offer.initiatorId : offer.recipientId),
    date: offer.createdAt ?? new Date(Date.UTC(2026, 10, 20 + (offer.id % 7), 11, 42)).toISOString(),
  };
}

export type OfferLotPreview = ReturnType<typeof previewLot>;
export type OfferPartnerPreview = ReturnType<typeof previewPartner>;
