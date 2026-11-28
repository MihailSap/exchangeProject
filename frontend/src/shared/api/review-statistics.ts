import { isRecord } from "@/src/shared/lib/validation";

export type ReviewStatistics = { rating: number | null; reviews_count: number };

export function isReviewStatistics(value: unknown): value is ReviewStatistics {
  if (!isRecord(value)) return false;

  const { rating, reviews_count: count } = value;

  return (
    (rating === null || (typeof rating === "number" && rating >= 1 && rating <= 5)) &&
    typeof count === "number" && Number.isSafeInteger(count) && count >= 0
  );
}
