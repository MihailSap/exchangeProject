import { acceptedOfferStatuses, archiveOfferStatuses, offerDirection, pendingOfferStatuses } from "../model/offer";

import type { Offer, OfferAction, OfferDirection, OfferStatus } from "../model/offer";

import { ApiError } from "@/src/shared/api/client";
import { isRecord } from "@/src/shared/lib/validation";

type LocalOffer = Offer & {
  message?: string;
  confirmedByViewer?: boolean;
  partnerConfirmsAt?: number;
  review?: { rating: number; text: string };
};

type OfferQuery = {
  statuses: readonly OfferStatus[];
  direction?: OfferDirection;
};

const pageSize = 6;
const offerStatuses = new Set<unknown>([...pendingOfferStatuses, ...acceptedOfferStatuses, ...archiveOfferStatuses]);
const seed: readonly [OfferStatus, OfferDirection][] = [
  ...Array.from({ length: 8 }, (_, index): [OfferStatus, OfferDirection] =>
    [index % 3 === 1 ? "VIEWED" : "SENT", "INCOMING"]),
  ["SENT", "OUTGOING"],
  ["VIEWED", "OUTGOING"],
  ["ACCEPTED", "INCOMING"],
  ["HALF_COMPLETED", "OUTGOING"],
  ["COMPLETED", "INCOMING"],
  ["COMPLETED", "OUTGOING"],
  ["COMPLETED", "INCOMING"],
  ["REJECTED", "INCOMING"],
  ["CANCELLED", "OUTGOING"],
];

function seedOffers(viewerId: number): LocalOffer[] {
  const partners = [90100, 90101, 90102, 90103].filter((id) => id !== viewerId);

  return seed.map(([status, direction], index) => {
    const id = seed.length - index;
    const partner = partners[index % partners.length];
    const incoming = direction === "INCOMING";

    return {
      id,
      status,
      initiatorId: incoming ? partner : viewerId,
      recipientId: incoming ? viewerId : partner,
      targetLotId: 91000 + id,
      offeredLotIds: index % 3 === 1 ? [91031, 91032] : [91031 + index % 5],
      hasMessage: index % 3 !== 2,
      completedAt: status === "COMPLETED" ? new Date(Date.UTC(2026, 10, 20 - index)).toISOString() : undefined,
      closedAt: status === "REJECTED" || status === "CANCELLED" ? new Date(Date.UTC(2026, 10, 20 - index)).toISOString() : undefined,
    };
  });
}

function storageKey(viewerId: number): string {
  return `exchange.offers.v1.${viewerId}`;
}

function positiveId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isLocalOffer(value: unknown): value is LocalOffer {
  if (!isRecord(value)) return false;

  return positiveId(value.id) && positiveId(value.initiatorId) && positiveId(value.recipientId) &&
    positiveId(value.targetLotId) && Array.isArray(value.offeredLotIds) && value.offeredLotIds.every(positiveId) &&
    offerStatuses.has(value.status) && typeof value.hasMessage === "boolean" &&
    (value.createdAt === undefined || (typeof value.createdAt === "string" && Number.isFinite(Date.parse(value.createdAt)))) &&
    (value.message === undefined || typeof value.message === "string") &&
    (value.confirmedByViewer === undefined || typeof value.confirmedByViewer === "boolean") &&
    (value.partnerConfirmsAt === undefined || positiveId(value.partnerConfirmsAt)) &&
    (value.review === undefined || (isRecord(value.review) && positiveId(value.review.rating) &&
      value.review.rating <= 5 && typeof value.review.text === "string"));
}

function saveOffers(viewerId: number, offers: LocalOffer[]) {
  try {
    window.localStorage.setItem(storageKey(viewerId), JSON.stringify(offers));
  } catch {
    throw new ApiError("Не удалось сохранить изменения.", 500);
  }
}

function readOffers(viewerId: number): LocalOffer[] {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(storageKey(viewerId));
  } catch {
    throw new ApiError("Не удалось загрузить предложения.", 500);
  }

  let parsed: unknown;
  try {
    parsed = raw === null ? null : JSON.parse(raw);
  } catch {
    parsed = null;
  }

  if (!Array.isArray(parsed) || !parsed.every(isLocalOffer)) return seedOffers(viewerId);

  const now = Date.now();
  const offers = parsed.map((offer): LocalOffer =>
    offer.status === "HALF_COMPLETED" && offer.partnerConfirmsAt && offer.partnerConfirmsAt <= now
      ? { ...offer, status: "COMPLETED", completedAt: new Date(offer.partnerConfirmsAt).toISOString(), partnerConfirmsAt: undefined }
      : offer,
  );

  if (offers.some((offer, index) => offer !== parsed[index])) saveOffers(viewerId, offers);

  return offers;
}

function findOffer(offers: LocalOffer[], viewerId: number, id: number): LocalOffer {
  const offer = offers.find((item) => item.id === id && offerDirection(item, viewerId));
  if (!offer) throw new ApiError("Предложение не найдено.", 404);

  return offer;
}

function updateOffer(viewerId: number, offers: LocalOffer[], updated: LocalOffer): LocalOffer {
  saveOffers(viewerId, offers.map((offer) => offer.id === updated.id ? updated : offer));

  return updated;
}

function matchingStatus(statuses: readonly OfferStatus[], status: OfferStatus): boolean {
  return statuses.includes(status);
}

export function getLocalOfferCounts(viewerId: number) {
  const offers = readOffers(viewerId).filter((offer) => offerDirection(offer, viewerId));

  return {
    incoming: offers.filter((offer) => offer.recipientId === viewerId && matchingStatus(pendingOfferStatuses, offer.status)).length,
    outgoing: offers.filter((offer) => offer.initiatorId === viewerId && matchingStatus(pendingOfferStatuses, offer.status)).length,
    accepted: offers.filter((offer) => matchingStatus(acceptedOfferStatuses, offer.status)).length,
    completed: offers.filter((offer) => offer.status === "COMPLETED").length,
  };
}

export async function getLocalOfferPage(viewerId: number, query: OfferQuery, page: number) {
  const matching = readOffers(viewerId).filter((offer) => {
    const direction = offerDirection(offer, viewerId);

    return direction && (!query.direction || query.direction === direction) && query.statuses.includes(offer.status);
  });

  const offset = (page - 1) * pageSize;

  return { offers: matching.slice(offset, offset + pageSize), hasMore: page * pageSize < matching.length };
}

export async function getLocalOffer(viewerId: number, id: number): Promise<LocalOffer> {
  const offers = readOffers(viewerId);
  const offer = findOffer(offers, viewerId, id);

  return offer.status === "SENT" && offer.recipientId === viewerId
    ? updateOffer(viewerId, offers, { ...offer, status: "VIEWED" })
    : offer;
}

export async function createLocalOffer(viewerId: number, recipientId: number, targetLotId: number, offeredLotIds: number[], message: string): Promise<LocalOffer> {
  if (viewerId === recipientId || !offeredLotIds.length || offeredLotIds.includes(targetLotId) ||
    offeredLotIds.length !== new Set(offeredLotIds).size || message.length > 500)
    throw new ApiError("Проверьте состав предложения.", 400);

  const offers = readOffers(viewerId);
  const id = offers.reduce((max, offer) => Math.max(max, offer.id), 0) + 1;
  const created: LocalOffer = {
    id, initiatorId: viewerId, recipientId, targetLotId, offeredLotIds, status: "SENT",
    hasMessage: Boolean(message), message, createdAt: new Date().toISOString(),
  };

  saveOffers(viewerId, [created, ...offers]);

  return created;
}

export async function changeLocalOffer(viewerId: number, id: number, action: OfferAction): Promise<LocalOffer> {
  const offers = readOffers(viewerId);
  const offer = findOffer(offers, viewerId, id);
  const pending = matchingStatus(pendingOfferStatuses, offer.status);
  const accepted = matchingStatus(acceptedOfferStatuses, offer.status);
  const incoming = offer.recipientId === viewerId;

  if (pending && incoming && action === "accept")
    return updateOffer(viewerId, offers, { ...offer, status: "ACCEPTED" });

  if (pending && incoming && action === "reject")
    return updateOffer(viewerId, offers, { ...offer, status: "REJECTED", closedAt: new Date().toISOString() });

  if ((pending && !incoming && action === "cancel") || (accepted && action === "fail"))
    return updateOffer(viewerId, offers, { ...offer, status: "CANCELLED", closedAt: new Date().toISOString(), partnerConfirmsAt: undefined });

  if (accepted && action === "complete" && !offer.confirmedByViewer) {
    const partnerConfirmed = offer.status === "HALF_COMPLETED";

    return updateOffer(viewerId, offers, {
      ...offer,
      status: partnerConfirmed ? "COMPLETED" : "HALF_COMPLETED",
      completedAt: partnerConfirmed ? new Date().toISOString() : undefined,
      confirmedByViewer: true,
      partnerConfirmsAt: partnerConfirmed ? undefined : Date.now() + 3_000,
    });
  }

  throw new ApiError("Предложение уже изменилось.", 409);
}

export async function submitLocalOfferReview(viewerId: number, id: number, rating: number, text: string): Promise<void> {
  const offers = readOffers(viewerId);
  const offer = findOffer(offers, viewerId, id);
  if (offer.status !== "COMPLETED" || offer.review) throw new ApiError("Отзыв нельзя опубликовать.", 409);

  if (!positiveId(rating) || rating > 5 || text.length > 1_000) throw new ApiError("Проверьте оценку и текст отзыва.", 400);

  updateOffer(viewerId, offers, { ...offer, review: { rating, text } });
}

export async function changeLocalOfferReview(viewerId: number, id: number, review?: LocalOffer["review"]) {
  const offers = readOffers(viewerId);
  const offer = findOffer(offers, viewerId, id);
  updateOffer(viewerId, offers, { ...offer, review });
}

export type { LocalOffer };
