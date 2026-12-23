import { getLotList } from "./lot-list-api";

import type { LotListRequest } from "./lot-list-api";
import type { CatalogItem } from "../model/discovery";

import { ApiError } from "@/src/shared/api/client";
import { readStoredSession } from "@/src/shared/lib/session-storage";
import { isRecord } from "@/src/shared/lib/validation";

export type CatalogRequest = Omit<LotListRequest, "statuses" | "by_user" | "is_mine"> & {
  sort: NonNullable<LotListRequest["sort"]>;
};

export async function getCatalogPage(request: CatalogRequest, viewerId?: number, recommendations = false) {
  if (viewerId !== undefined) {
    const session = readStoredSession();
    if (!isRecord(session) || !isRecord(session.user) || session.user.id !== viewerId)
      throw new ApiError("Сессия изменилась. Обновите каталог.", 401);
  }

  const { lots, total } = await getLotList({
    ...request,
    statuses: ["ACTIVE"],
    is_mine: viewerId === undefined ? undefined : false,
  }, viewerId, recommendations);

  return {
    total,
    hasMore: lots.length > 0 && request.page * request.per_page < total,
    items: lots.map((lot): CatalogItem => ({
      id: String(lot.id),
      title: lot.title,
      description: lot.description,
      category: lot.category?.name ?? "",
      categoryId: String(lot.category?.id ?? ""),
      region: lot.region,
      image: lot.photos[0]?.name ?? "",
      cost: lot.estimated_cost ?? 0,
      type: lot.type,
      delivery: lot.delivery_method,
      rating: lot.owner.review_statistics.rating,
      publishedAt: lot.published_at ?? "",
      recommended: false,
    })),
  };
}
