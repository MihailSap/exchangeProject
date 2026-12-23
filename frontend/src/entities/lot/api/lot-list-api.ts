import { LOT_STATUSES } from "../model/lot";
import { isLot } from "../model/validation";

import type { Lot, LotStatus, LotStatusCounts } from "../model/lot";

import { ApiError, apiRequest } from "@/src/shared/api/client";
import { isRecord } from "@/src/shared/lib/validation";

export type LotListRequest = {
  q?: string;
  category_id?: string;
  region?: string;
  type?: "PRODUCT" | "SERVICE" | "";
  delivery?: boolean;
  pickup?: boolean;
  min_cost?: string;
  max_cost?: string;
  by_user?: number;
  is_mine?: boolean;
  statuses: readonly [LotStatus, ...LotStatus[]];
  sort?: "date_desc" | "date_asc" | "cost_asc" | "cost_desc" | "rating";
  page: number;
  per_page: number;
};

type LotListPage = { lots: Lot[]; total: number; statusCounts?: LotStatusCounts };

function isStatusCounts(value: unknown): value is LotStatusCounts {
  return isRecord(value) && LOT_STATUSES.every((status) =>
    Number.isSafeInteger(value[status]) && Number(value[status]) >= 0,
  );
}

const cache = new Map<string, { expires: number; promise: Promise<LotListPage> }>();

export function invalidateLotLists(): void {
  cache.clear();
}

export function getLotList(
  { statuses, ...request }: LotListRequest,
  viewerId?: number,
  recommendations = false,
): Promise<LotListPage> {
  if (request.is_mine !== undefined && viewerId === undefined)
    return Promise.reject(new ApiError("Войдите в аккаунт.", 401));

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(request))
    if (value !== undefined && value !== "") params.set(key, String(value));

  params.set("status", statuses.join("|"));
  const key = `${viewerId ?? "public"}:${recommendations}:${params}`;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.promise;

  const promise = apiRequest(`/lots${recommendations ? "/recommendations" : ""}?${params}`, {
    authenticated: viewerId !== undefined,
    cache: "no-store",
    fallbackMessage: "Не удалось загрузить лоты. Попробуйте ещё раз.",
  }).then((payload) => {
    if (
      !isRecord(payload) || !Array.isArray(payload.data) || !payload.data.every(isLot) ||
      !isRecord(payload.meta) || payload.meta.page !== request.page ||
      payload.meta.per_page !== request.per_page ||
      !Number.isSafeInteger(payload.meta.total) || Number(payload.meta.total) < 0 ||
      payload.data.length > request.per_page ||
      new Set(payload.data.map((lot) => lot.id)).size !== payload.data.length ||
      payload.data.some((lot) => !statuses.includes(lot.status) ||
        (request.by_user !== undefined && lot.owner.id !== request.by_user) ||
        (request.is_mine === true && lot.owner.id !== viewerId) ||
        (request.is_mine === false && lot.owner.id === viewerId))
    ) throw new ApiError("Сервер вернул некорректный список лотов", 502);

    const statusCounts = payload.meta.status_counts;
    if (request.is_mine === true && statusCounts !== undefined && !isStatusCounts(statusCounts))
      throw new ApiError("Сервер вернул некорректные счётчики лотов", 502);

    return {
      lots: payload.data.map((lot): Lot => ({
        ...lot,
        photos: lot.photos,
      })),
      total: Number(payload.meta.total),
      ...(request.is_mine === true && isStatusCounts(statusCounts) ? { statusCounts } : {}),
    };
  }).catch((error: unknown) => {
    if (cache.get(key)?.promise === promise) cache.delete(key);

    throw error;
  });

  if (cache.size >= 50) cache.delete(cache.keys().next().value ?? "");

  cache.set(key, { expires: Date.now() + 60_000, promise });

  return promise;
}
