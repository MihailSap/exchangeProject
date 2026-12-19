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

  return {
    id: value.id, authorId: value.authorId, recipientId: value.recipientId, lotId: value.lotId,
    lotIds: Array.isArray(value.lotIds) && value.lotIds.every(isId) ? value.lotIds : [value.lotId],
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
