import { LOT_STATUSES } from "./lot";

import type { Lot } from "./lot";

import { isReviewStatistics } from "@/src/shared/api/review-statistics";
import { isRecord } from "@/src/shared/lib/validation";

const nullableString = (value: unknown) => value === null || typeof value === "string";
const nullableDate = (value: unknown) =>
  value === null || (typeof value === "string" && Number.isFinite(Date.parse(value)));

const category = (value: unknown) =>
  isRecord(value) &&
  Number.isSafeInteger(value.id) &&
  Number(value.id) > 0 &&
  typeof value.name === "string";

export function isLot(value: unknown): value is Lot {
  return (
    isRecord(value) &&
    Number.isSafeInteger(value.id) &&
    Number(value.id) > 0 &&
    typeof value.title === "string" &&
    typeof value.description === "string" &&
    ["PRODUCT", "SERVICE"].includes(String(value.type)) &&
    ["DELIVERY", "PICKUP", "BOTH"].includes(String(value.delivery_method)) &&
    ((typeof value.estimated_cost === "number" && Number.isFinite(value.estimated_cost)) || (value.status === "DRAFT" && value.estimated_cost === null)) &&
    (category(value.category) || (value.status === "DRAFT" && value.category === null)) &&
    typeof value.region === "string" &&
    Array.isArray(value.photos) &&
    value.photos.every(
      (photo) =>
        isRecord(photo) && typeof photo.name === "string" && Number.isSafeInteger(photo.id) && Number(photo.id) > 0,
    ) &&
    new Set(value.photos.map((photo) => photo.id)).size === value.photos.length &&
    isRecord(value.owner) &&
    Number.isSafeInteger(value.owner.id) &&
    Number(value.owner.id) > 0 &&
    typeof value.owner.name === "string" &&
    isReviewStatistics(value.owner.review_statistics) &&
    Array.isArray(value.wants) &&
    value.wants.every(
      (want) =>
        isRecord(want) &&
        (want.id === undefined || (Number.isSafeInteger(want.id) && Number(want.id) > 0)) &&
        ["LOT", "KEYWORDS", "CATEGORY", "ANY"].includes(String(want.want_type)) &&
        nullableString(want.keywords) &&
        nullableString(want.target_lot) &&
        (want.target_category === null || category(want.target_category)),
    ) &&
    LOT_STATUSES.some((status) => status === value.status) &&
    nullableDate(value.published_at) &&
    nullableDate(value.expires_at)
  );
}
