import type { ReviewStatistics } from "@/src/shared/api/review-statistics";

export type LotStatus =
  | "DRAFT"
  | "MODERATION"
  | "REJECTED"
  | "ACTIVE"
  | "ARCHIVED"
  | "IN_EXCHANGE"
  | "COMPLETED"
  | "DELETED";
export type Lot = {
  source?: "server" | "fixture";
  id: number;
  title: string;
  description: string;
  type: "PRODUCT" | "SERVICE";
  delivery_method: "DELIVERY" | "PICKUP" | "BOTH";
  estimated_cost: number;
  category: { id: number; name: string };
  region: string;
  photos: { id: number; name: string }[];
  owner: { id: number; name: string; review_statistics: ReviewStatistics };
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
