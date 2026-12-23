import { ApiError, apiRequest } from "@/src/shared/api/client";
import { isRecord } from "@/src/shared/lib/validation";

export type ReviewComment = { id: number; authorId: number; text: string; createdAt: string };
export type ReceivedReview = {
  id: number;
  authorId: number;
  recipientId: number;
  lotId: number;
  lotIds: number[];
  offerId?: number;
  offerSource?: "local" | "server";
  rating: number;
  text: string | null;
  createdAt: string;
  lockedAt?: string;
  comments: ReviewComment[];
  authorName?: string;
  recipientName?: string;
  lotTitle?: string;
  lotTitles?: Record<number, string>;
};

const perPage = 10;
const validDate = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));

function isId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function readComment(value: unknown): ReviewComment {
  const authorId = isRecord(value) ? value.author_id ?? value.authorId : undefined;
  if (!isRecord(value) || !isId(value.id) || !isId(authorId) || typeof value.text !== "string" || !validDate(value.createdAt))
    throw new ApiError("Сервер вернул некорректный комментарий.", 502);

  return { id: value.id, authorId, text: value.text, createdAt: value.createdAt };
}

export function readReview(value: unknown, recipientId?: number): ReceivedReview {
  if (!isRecord(value) || !isId(value.id) || !isId(value.authorId) || !isId(value.recipientId) ||
    !isId(value.lotId) || (recipientId !== undefined && value.recipientId !== recipientId) ||
    typeof value.rating !== "number" || !Number.isInteger(value.rating) || value.rating < 1 || value.rating > 5 ||
    (value.text !== null && typeof value.text !== "string") || !validDate(value.createdAt))
    throw new ApiError("Сервер вернул некорректный отзыв.", 502);

  const lots = Array.isArray(value.lots) ? value.lots.flatMap((lot) => isRecord(lot) && isId(lot.id) && typeof lot.title === "string" ? [{ id: lot.id, title: lot.title }] : []) : [];
  if (Array.isArray(value.lots) && lots.length !== value.lots.length) throw new ApiError("Некорректные данные лотов отзыва.", 502);

  return {
    id: value.id, authorId: value.authorId, recipientId: value.recipientId, lotId: value.lotId,
    lotIds: lots.length ? lots.map((lot) => lot.id) : Array.isArray(value.lotIds) && value.lotIds.every(isId) ? value.lotIds : [value.lotId],
    lotTitles: Object.fromEntries(lots.map((lot) => [lot.id, lot.title])),
    authorName: typeof value.authorName === "string" ? value.authorName : undefined,
    recipientName: typeof value.recipientName === "string" ? value.recipientName : undefined,
    offerId: isId(value.offerId) ? value.offerId : undefined, rating: value.rating, text: value.text,
    createdAt: value.createdAt, lockedAt: validDate(value.lockedAt) ? value.lockedAt : undefined,
    comments: Array.isArray(value.comments) ? value.comments.map(readComment) : [],
  };
}

export async function getReceivedReviewPage(recipientId: number, page: number) {
  const params = new URLSearchParams({ page: String(page), per_page: String(perPage), sort: "date_desc" });
  const payload = await apiRequest(`/users/${recipientId}/reviews?${params}`, {
    authenticated: true, cache: "no-store", fallbackMessage: "Не удалось загрузить отзывы.",
  });

  const data = isRecord(payload) ? payload.data : null;
  if (!isRecord(data) || !Array.isArray(data.content) || data.content.length > perPage ||
    data.number !== page - 1 || data.size !== perPage || typeof data.totalElements !== "number" ||
    !Number.isSafeInteger(data.totalElements) || data.totalElements < data.content.length)
    throw new ApiError("Сервер вернул некорректный список отзывов.", 502);

  return { items: data.content.map((review) => readReview(review, recipientId)), hasMore: page * perPage < data.totalElements };
}

export async function getReview(id: number) {
  const payload = await apiRequest(`/reviews/${id}`, { authenticated: true, cache: "no-store", fallbackMessage: "Не удалось загрузить отзыв." });
  const review = readReview(isRecord(payload) ? payload.data : null);
  if (review.id !== id) throw new ApiError("Сервер вернул другой отзыв.", 502);

  return review;
}

export async function updateReview(id: number, rating: number, text: string) {
  const payload = await apiRequest(`/reviews/${id}`, { method: "PATCH", authenticated: true, body: { rating, text }, fallbackMessage: "Не удалось изменить отзыв." });
  const review = readReview(isRecord(payload) ? payload.data : null);
  if (review.id !== id) throw new ApiError("Сервер вернул другой отзыв.", 502);

  return review;
}

export async function deleteReview(id: number) {
  await apiRequest(`/reviews/${id}`, { method: "DELETE", authenticated: true, fallbackMessage: "Не удалось удалить отзыв." });
}

export async function createReviewComment(id: number, text: string) {
  const payload = await apiRequest(`/reviews/${id}/comments`, { method: "POST", authenticated: true, body: { text }, fallbackMessage: "Не удалось отправить комментарий." });

  return readComment(isRecord(payload) ? payload.data : null);
}

export async function getWrittenReviewPage(authorId: number, page: number) {
  const payload = await apiRequest(`/users/me/reviews/written?page=${page}&per_page=${perPage}`, { authenticated: true, cache: "no-store", fallbackMessage: "Не удалось загрузить оставленные отзывы." });
  const data = isRecord(payload) ? payload.data : null;
  if (!isRecord(data) || !Array.isArray(data.content) || typeof data.totalElements !== "number" || !Number.isSafeInteger(data.totalElements) || data.totalElements < data.content.length || data.number !== page - 1 || data.size !== perPage)
    throw new ApiError("Сервер вернул некорректный список отзывов.", 502);

  const items = data.content.map((review) => readReview(review));
  if (items.some((item) => item.authorId !== authorId)) throw new ApiError("Сервер вернул отзывы другого автора.", 502);

  return { items, hasMore: page * perPage < data.totalElements };
}

export async function getReviewDistribution(userId: number): Promise<Record<number, number>> {
  const payload = await apiRequest(`/users/${userId}/reviews/distribution`, { cache: "no-store", fallbackMessage: "Не удалось загрузить распределение оценок." });
  const data = isRecord(payload) ? payload.data : null;
  const scores = [1, 2, 3, 4, 5];
  if (!isRecord(data) || !scores.every((score) => typeof data[score] === "number" && Number.isSafeInteger(data[score]) && Number(data[score]) >= 0))
    throw new ApiError("Сервер вернул некорректное распределение оценок.", 502);

  return Object.fromEntries(scores.map((score) => [score, Number(data[score])]));
}
