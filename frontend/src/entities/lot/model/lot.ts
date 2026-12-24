import type { ReviewStatistics } from "@/src/shared/api/review-statistics";

export const LOT_STATUSES = [
  "DRAFT", "MODERATION", "REJECTED", "ACTIVE",
  "ARCHIVED", "IN_EXCHANGE", "COMPLETED", "DELETED", "HIDDEN",
] as const;

export type LotStatus = (typeof LOT_STATUSES)[number];
export type LotStatusCounts = Record<LotStatus, number>;

export function canDeleteLot(status: LotStatus): boolean {
  return status === "ACTIVE" || status === "MODERATION" || status === "DRAFT" || status === "ARCHIVED";
}

export type Lot = {
  id: number;
  title: string;
  description: string;
  type: "PRODUCT" | "SERVICE";
  delivery_method: "DELIVERY" | "PICKUP" | "BOTH";
  estimated_cost: number | null;
  category: { id: number; name: string } | null;
  revision?: number;
  region: string;
  photos: { id: number; name: string }[];
  owner: { id: number; name: string; avatar_url?: string | null; review_statistics: ReviewStatistics };
  wants: {
    id?: number;
    want_type: "LOT" | "KEYWORDS" | "CATEGORY" | "ANY";
    keywords: string | null;
    target_category: { id: number; name: string } | null;
    target_lot: string | null;
  }[];
  status: LotStatus;
  reject_reason?: string | null;
  published_at: string | null;
  expires_at: string | null;
};

export function getLotPath(lot: Lot): string {
  return `/lots/${lot.id}`;
}
