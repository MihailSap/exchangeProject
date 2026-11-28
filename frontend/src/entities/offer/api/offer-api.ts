import { acceptedOfferStatuses, archiveOfferStatuses, pendingOfferStatuses } from "../model/offer";

import type { Offer, OfferAction, OfferDirection, OfferStatus } from "../model/offer";

import { ApiError, apiRequest } from "@/src/shared/api/client";
import { readTokens } from "@/src/shared/lib/session-storage";
import { isRecord } from "@/src/shared/lib/validation";

type OfferQuery = {
  statuses: readonly OfferStatus[];
  direction?: OfferDirection;
};

type OfferPage = { offers: Offer[]; hasMore: boolean };

const statuses = new Set<unknown>([...pendingOfferStatuses, ...acceptedOfferStatuses, ...archiveOfferStatuses]);
const cache = new Map<string, { expires: number; promise: Promise<OfferPage> }>();
const pageSize = 6;

function positiveId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function referenceId(value: unknown): number | null {
  return isRecord(value) && positiveId(value.id) ? value.id : null;
}

function isOfferStatus(value: unknown): value is OfferStatus {
  return statuses.has(value);
}

function parseOffer(value: unknown): Offer {
  if (!isRecord(value) || !positiveId(value.id) || !isOfferStatus(value.status) ||
    !Array.isArray(value.offer_lots))
    throw new ApiError("Некорректный ответ о предложении обмена.", 502);

  const initiatorId = referenceId(value.initiator);
  const recipientId = referenceId(value.recipient);
  const targetLotId = referenceId(value.target_lot);
  const offeredLotIds = value.offer_lots.map(referenceId);
  if (!initiatorId || !recipientId || !targetLotId || !offeredLotIds.every((id) => id !== null))
    throw new ApiError("Некорректный ответ о предложении обмена.", 502);

  return {
    id: value.id, initiatorId, recipientId, targetLotId, offeredLotIds, status: value.status,
    hasMessage: typeof value.message === "string" && Boolean(value.message.trim()),
  };
}

function offerEnvelope(payload: unknown): Offer {
  return parseOffer(isRecord(payload) ? payload.data : null);
}

export function getOfferPage(query: OfferQuery, page: number): Promise<OfferPage> {
  const token = readTokens()?.refreshToken;
  if (!token) return Promise.reject(new ApiError("Войдите в аккаунт.", 401));

  const params = new URLSearchParams({
    page: String(page),
    per_page: String(pageSize),
    status: query.statuses.join("|"),
  });

  if (query.direction) params.set("direction", query.direction);

  const key = `${token}:${params}`;
  const previous = cache.get(key);
  if (previous && previous.expires > Date.now()) return previous.promise;

  const promise = apiRequest(`/offers?${params}`, {
    authenticated: true,
    cache: "no-store",
    fallbackMessage: "Не удалось загрузить предложения.",
  }).then((payload) => {
    const data = isRecord(payload) ? payload.data : null;
    if (!isRecord(data) || !Array.isArray(data.content) || data.number !== page - 1 ||
      data.size !== pageSize || data.content.length > pageSize ||
      typeof data.totalElements !== "number" || !Number.isSafeInteger(data.totalElements) ||
      data.totalElements < data.content.length)
      throw new ApiError("Некорректный ответ списка предложений.", 502);

    return {
      offers: data.content.map(parseOffer),
      hasMore: page * pageSize < data.totalElements,
    };
  }).catch((error: unknown) => {
    if (cache.get(key)?.promise === promise) cache.delete(key);

    throw error;
  });

  if (cache.size >= 40) cache.delete(cache.keys().next().value ?? "");

  cache.set(key, { expires: Date.now() + 30_000, promise });

  return promise;
}

export async function getOffer(id: number): Promise<Offer> {
  const offer = offerEnvelope(await apiRequest(`/offers/${id}`, {
    authenticated: true,
    cache: "no-store",
    fallbackMessage: "Не удалось открыть предложение.",
  }));

  if (offer.id !== id) throw new ApiError("Сервер вернул другое предложение.", 502);

  return offer;
}

export async function createOffer(targetLotId: number, offeredLotIds: number[], message: string): Promise<Offer> {
  const payload = await apiRequest("/offers", {
    method: "POST",
    authenticated: true,
    body: { target_lot_id: targetLotId, offer_lot_ids: offeredLotIds, message: message || null },
    fallbackMessage: "Не удалось отправить предложение.",
  });

  cache.clear();

  return offerEnvelope(payload);
}

export async function changeOffer(id: number, action: OfferAction): Promise<Offer> {
  const payload = await apiRequest(`/offers/${id}/${action}`, {
    method: "POST",
    authenticated: true,
    fallbackMessage: "Не удалось изменить предложение.",
  });

  cache.clear();
  const offer = offerEnvelope(payload);
  if (offer.id !== id) throw new ApiError("Сервер вернул другое предложение.", 502);

  return offer;
}

export async function submitOfferReview(offerId: number, rating: number, text: string): Promise<void> {
  const payload = await apiRequest("/reviews", {
    method: "POST",
    authenticated: true,
    body: { offerId, rating, text: text || null },
    fallbackMessage: "Не удалось отправить отзыв.",
  });

  const data = isRecord(payload) ? payload.data : null;
  if (!isRecord(data) || !positiveId(data.id) || data.offerId !== offerId)
    throw new ApiError("Сервер не подтвердил публикацию отзыва.", 502);
}
