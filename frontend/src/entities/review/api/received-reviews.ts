import { ApiError, apiRequest } from "@/src/shared/api/client";
import { isRecord } from "@/src/shared/lib/validation";

export type ReceivedReview = {
  id: number;
  authorId: number;
  lotId: number;
  rating: number;
  text: string | null;
  createdAt: string;
};

const perPage = 10;

function isId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function readReview(value: unknown, recipientId: number): ReceivedReview {
  if (!isRecord(value) || !isId(value.id) || !isId(value.authorId) || !isId(value.lotId) ||
    value.recipientId !== recipientId || typeof value.rating !== "number" ||
    !Number.isInteger(value.rating) || value.rating < 1 || value.rating > 5 ||
    (value.text !== null && typeof value.text !== "string") ||
    typeof value.createdAt !== "string" || !Number.isFinite(Date.parse(value.createdAt)))
    throw new ApiError("Сервер вернул некорректный отзыв.", 502);

  return { id: value.id, authorId: value.authorId, lotId: value.lotId, rating: value.rating, text: value.text, createdAt: value.createdAt };
}

export async function getReceivedReviewPage(recipientId: number, page: number) {
  const params = new URLSearchParams({ page: String(page), per_page: String(perPage), sort: "date_desc" });
  const payload = await apiRequest(`/users/${recipientId}/reviews?${params}`, {
    authenticated: true,
    cache: "no-store",
    fallbackMessage: "Не удалось загрузить отзывы.",
  });

  const data = isRecord(payload) ? payload.data : null;
  if (!isRecord(data) || !Array.isArray(data.content) || data.content.length > perPage ||
    data.number !== page - 1 || data.size !== perPage || typeof data.totalElements !== "number" ||
    !Number.isSafeInteger(data.totalElements) || data.totalElements < data.content.length)
    throw new ApiError("Сервер вернул некорректный список отзывов.", 502);

  const items = data.content.map((review) => readReview(review, recipientId));

  return { items, hasMore: page * perPage < data.totalElements };
}
