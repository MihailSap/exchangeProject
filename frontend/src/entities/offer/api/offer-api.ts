import { acceptedOfferStatuses, archiveOfferStatuses, pendingOfferStatuses } from "../model/offer";

import type { OfferAction, OfferDirection, OfferReference, OfferStatus, ServerOffer } from "../model/offer";

import { ApiError, apiRequest } from "@/src/shared/api/client";
import { readTokens } from "@/src/shared/lib/session-storage";
import { isNonEmptyString, isRecord } from "@/src/shared/lib/validation";

type OfferQuery = {
  statuses: readonly OfferStatus[];
  direction?: OfferDirection;
};

type OfferPage = { offers: ServerOffer[]; total: number; hasMore: boolean };

const statuses = new Set<unknown>([...pendingOfferStatuses, ...acceptedOfferStatuses, ...archiveOfferStatuses]);
const cache = new Map<string, { expires: number; promise: Promise<OfferPage> }>();
const pageSize = 6;

function positiveId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function parseReference(value: unknown, key: "name" | "title"): OfferReference {
  if (!isRecord(value) || !positiveId(value.id) || !isNonEmptyString(value[key]))
    throw new ApiError("Некорректный ответ о предложении обмена.", 502);

  return { id: value.id, label: value[key],
    image: typeof value.image === "string" ? value.image : undefined,
    avatar: typeof value.avatar_url === "string" ? value.avatar_url : undefined,
    cost: typeof value.cost === "number" && Number.isFinite(value.cost) ? value.cost : undefined,
    category: typeof value.category === "string" ? value.category : undefined,
    region: typeof value.region === "string" ? value.region : undefined,
  };
}

function isOfferStatus(value: unknown): value is OfferStatus {
  return statuses.has(value);
}

function parseOffer(value: unknown): ServerOffer {
  if (!isRecord(value) || !positiveId(value.id) || !isOfferStatus(value.status) ||
    !Array.isArray(value.offer_lots))
    throw new ApiError("Некорректный ответ о предложении обмена.", 502);

  const initiator = parseReference(value.initiator, "name");
  const recipient = parseReference(value.recipient, "name");
  const target = parseReference(value.target_lot, "title");
  const offered = value.offer_lots.map((lot) => parseReference(lot, "title"));
  const message = isNonEmptyString(value.message) ? value.message : null;

  return {
    id: value.id,
    initiatorId: initiator.id,
    recipientId: recipient.id,
    targetLotId: target.id,
    offeredLotIds: offered.map(({ id }) => id),
    status: value.status,
    hasMessage: message !== null,
    createdAt: typeof value.created_at === "string" && Number.isFinite(Date.parse(value.created_at))
      ? value.created_at : undefined,
    completedAt: typeof value.completedAt === "string" && Number.isFinite(Date.parse(value.completedAt)) ? value.completedAt : undefined,
    respondedAt: typeof value.respondedAt === "string" && Number.isFinite(Date.parse(value.respondedAt)) ? value.respondedAt : undefined,
    closedAt: typeof value.closed_at === "string" && Number.isFinite(Date.parse(value.closed_at)) ? value.closed_at : undefined,
    server: {
      initiator, recipient, target, offered, message,
      myReviewId: positiveId(value.my_review_id) ? value.my_review_id : value.my_review_id === null ? null : undefined,
      chatId: positiveId(value.chat_id) ? value.chat_id : undefined,
      initiatorCompleted: value.initiatorCompleted === true,
      recipientCompleted: value.recipientCompleted === true,
    },
  };
}

function offerEnvelope(payload: unknown): ServerOffer {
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
      total: data.totalElements,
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

export async function getOffer(id: number): Promise<ServerOffer> {
  const offer = offerEnvelope(await apiRequest(`/offers/${id}`, {
    authenticated: true,
    cache: "no-store",
    fallbackMessage: "Не удалось открыть предложение.",
  }));

  if (offer.id !== id) throw new ApiError("Сервер вернул другое предложение.", 502);

  return offer;
}

export async function createOffer(targetLotId: number, offeredLotIds: number[], message: string): Promise<ServerOffer> {
  const payload = await apiRequest("/offers", {
    method: "POST",
    authenticated: true,
    body: { target_lot_id: targetLotId, offer_lot_ids: offeredLotIds, message: message || null },
    fallbackMessage: "Не удалось отправить предложение.",
  });

  cache.clear();

  return offerEnvelope(payload);
}

export async function changeOffer(id: number, action: OfferAction): Promise<ServerOffer> {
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

export async function submitOfferReview(offerId: number, rating: number, text: string) {
  const payload = await apiRequest("/reviews", {
    method: "POST",
    authenticated: true,
    body: { offerId, rating, text: text || null },
    fallbackMessage: "Не удалось отправить отзыв.",
  });

  const data = isRecord(payload) ? payload.data : null;
  if (!isRecord(data) || !positiveId(data.id) || data.offerId !== offerId)
    throw new ApiError("Сервер не подтвердил публикацию отзыва.", 502);

  return data;
}

export async function markOfferViewed(id: number): Promise<ServerOffer> {
  const offer = offerEnvelope(await apiRequest(`/offers/${id}/view`, { method: "POST", authenticated: true, fallbackMessage: "Не удалось отметить просмотр предложения." }));
  cache.clear();

  return offer;
}

export async function getOfferCounts() {
  const payload = await apiRequest("/offers/counts", { authenticated: true, cache: "no-store", fallbackMessage: "Не удалось загрузить количество предложений." });
  const data = isRecord(payload) ? payload.data : null;
  if (!isRecord(data) || !["incoming", "outgoing", "accepted", "archive", "completed"].every((key) => typeof data[key] === "number" && Number.isSafeInteger(data[key]) && Number(data[key]) >= 0))
    throw new ApiError("Некорректные данные количества предложений.", 502);

  return { incoming: Number(data.incoming), outgoing: Number(data.outgoing), accepted: Number(data.accepted), archive: Number(data.archive), completed: Number(data.completed) };
}
