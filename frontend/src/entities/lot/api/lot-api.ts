import { invalidateLotLists } from "./lot-list-api";
import { canDeleteLot } from "../model/lot";
import { isLot } from "../model/validation";
import { sameWants, wantKey } from "../model/wants";

import type { Lot } from "../model/lot";

import { apiRequest, ApiError } from "@/src/shared/api/client";
import { readTokens } from "@/src/shared/lib/session-storage";
import { isRecord } from "@/src/shared/lib/validation";

export type LotUpdate = {
  title: string;
  description: string;
  category_id: number;
  region: string;
  type: Lot["type"];
  delivery_method: Lot["delivery_method"];
  estimated_cost: number;
};
export type LotCategory = { id: number; name: string; depth?: number; parentId?: number | null };
const cache = new Map<string, { lot: Lot; expires: number }>();

export function invalidateLots(): void {
  cache.clear();
  invalidateLotLists();
}

function parseLot(value: unknown): Lot {
  if (!isRecord(value) || !isLot(value.data))
    throw new ApiError("Сервер вернул некорректные данные лота", 0);

  return value.data;
}

export async function getLot(id: number, { fresh = false }: { fresh?: boolean } = {}): Promise<Lot> {
  const key = `${readTokens()?.refreshToken ?? "guest"}:${id}`;
  const saved = cache.get(key);
  if (!fresh && saved && saved.expires > Date.now()) return saved.lot;

  const lot = parseLot(
    await apiRequest(`/lots/${id}`, {
      authenticated: true,
      cache: fresh ? "no-store" : undefined,
      fallbackMessage: "Не удалось загрузить лот",
    }),
  );

  if (lot.id !== id) throw new ApiError("Сервер вернул данные другого лота", 0);

  cache.set(key, { lot, expires: Date.now() + 60_000 });
  if (cache.size > 30) cache.delete(cache.keys().next().value ?? "");

  return lot;
}
export async function createLot(body: FormData): Promise<Lot> {
  const lot = parseLot(
    await apiRequest("/lots", {
      method: "POST",
      body,
      authenticated: true,
      fallbackMessage: "Не удалось отправить лот на модерацию",
    }),
  );

  cache.clear();
  invalidateLotLists();

  return lot;
}
export async function saveLotDraft(body: FormData, draft?: Lot | null): Promise<Lot> {
  if (draft) body.set("revision", String(draft.revision ?? 0));

  const result = parseLot(await apiRequest(draft ? `/lots/drafts/${draft.id}` : "/lots/drafts", {
    method: draft ? "PATCH" : "POST", authenticated: true, body, fallbackMessage: "Не удалось сохранить черновик",
  }));

  invalidateLots();

  return result;
}

export async function submitLotDraft(draft: Lot): Promise<Lot> {
  const result = parseLot(await apiRequest(`/lots/drafts/${draft.id}/submit`, {
    method: "POST", authenticated: true, body: { revision: draft.revision }, fallbackMessage: "Не удалось отправить лот на модерацию",
  }));

  invalidateLots();

  return result;
}

export async function updateLot(
  lot: Lot,
  body: LotUpdate,
  wants: Lot["wants"],
  newFiles: File[] = [],
  photoOrder?: (number | null)[],
): Promise<Lot> {

  const wantsChanged = !sameWants(lot.wants, wants);
  const reconcile = wantsChanged || photoOrder !== undefined;
  cache.clear();
  invalidateLotLists();
  const current = reconcile ? await readServerLot(lot.id) : lot;
  const retainedWants = new Set(wants.map(wantKey));
  const currentWants = new Set(current.wants.map(wantKey));
  if (current.wants.some((want) => !retainedWants.has(wantKey(want))))
    throw new ApiError("Удаляйте сохранённые варианты обмена отдельно перед изменением формы.", 409);

  const retainedPhotos = photoOrder?.filter((id) => id !== null) ?? current.photos.map((photo) => photo.id);
  const retainedPhotoIds = new Set(retainedPhotos);
  const removedPhotoIds = current.photos.filter((photo) => !retainedPhotoIds.has(photo.id)).map((photo) => photo.id);
  if (photoOrder) {
    const currentIds = current.photos.map((photo) => photo.id);
    if (currentIds.length !== lot.photos.length || currentIds.some((id, index) => id !== lot.photos[index].id))
      throw new ApiError("Фотографии лота изменились. Обновите страницу.", 409);

    const orderedRetained = currentIds.filter((id) => retainedPhotoIds.has(id));
    if (retainedPhotos.length !== orderedRetained.length ||
      orderedRetained.some((id, index) => retainedPhotos[index] !== id) ||
      photoOrder.slice(0, retainedPhotos.length).some((id) => id === null) ||
      photoOrder.length !== retainedPhotos.length + newFiles.length)
      throw new ApiError("Новые фото добавляются в конец, порядок сохранённых фото изменить нельзя.", 409);
  }

  const finalPhotoCount = retainedPhotos.length + newFiles.length;
  if (finalPhotoCount < 1 || finalPhotoCount > 10)
    throw new ApiError("Для отправки лота нужно от 1 до 10 фотографий.", 409);

  const multipart = new FormData();
  multipart.set("title", body.title);
  multipart.set("description", body.description);
  multipart.set("categoryId", String(body.category_id));
  multipart.set("region", body.region);
  multipart.set("type", body.type);
  multipart.set("deliveryMethod", body.delivery_method);
  multipart.set("estimatedCost", String(body.estimated_cost));
  newFiles.forEach((file) => multipart.append("photos", file));
  removedPhotoIds.forEach((id, index) => multipart.set(`removedPhotoIds[${index}]`, String(id)));
  if (wantsChanged) {
    wants.filter((want) => !currentWants.has(wantKey(want))).forEach((want, index) => {
      multipart.set(`wants[${index}].wantType`, want.want_type);
      if (want.keywords !== null) multipart.set(`wants[${index}].keywords`, want.keywords);

      if (want.target_category !== null)
        multipart.set(`wants[${index}].targetCategoryId`, String(want.target_category.id));

      if (want.target_lot !== null) multipart.set(`wants[${index}].targetLot`, want.target_lot);
    });
  }

  const updated = parseLot(
    await apiRequest(`/lots/${lot.id}`, {
      method: "PATCH",
      body: multipart,
      authenticated: true,
      fallbackMessage: "Не удалось сохранить лот",
    }),
  );

  cache.clear();
  invalidateLotLists();

  if (updated.id !== lot.id) throw new ApiError("Сервер вернул данные другого лота", 502);

  if (!reconcile) return updated;

  const saved = await readServerLot(lot.id);
  const photosMatch = !photoOrder || (
    saved.photos.length === photoOrder.length &&
    photoOrder.every((id, index) => id === null || saved.photos[index]?.id === id)
  );

  if (!photosMatch || (wantsChanged && !sameWants(saved.wants, wants)))
    throw new ApiError("Сервер сохранил изменения лота не полностью. Обновите страницу и проверьте фотографии и варианты обмена.", 502);

  return saved;
}

export async function deleteLotAttachment(lot: Lot, kind: "photo" | "want", id: number): Promise<void> {
  const items = kind === "photo" ? lot.photos : lot.wants;
  if (!Number.isSafeInteger(id) || !items.some((item) => item.id === id) || (items.length <= 1 && (kind === "want" || lot.status !== "DRAFT")))
    throw new ApiError("Нужно оставить хотя бы одно фото и один вариант обмена.", 409);

  if (["IN_EXCHANGE", "COMPLETED", "DELETED"].includes(lot.status))
    throw new ApiError("Текущее состояние лота не позволяет удалить вложение.", 409);

  try {
    await apiRequest(`/lots/${lot.id}/${kind}/${id}`, {
      method: "DELETE",
      authenticated: true,
      fallbackMessage: kind === "photo" ? "Не удалось удалить фотографию" : "Не удалось удалить вариант обмена",
    });
  } finally {
    cache.clear();
    invalidateLotLists();
  }
}

async function readServerLot(id: number): Promise<Lot> {
  const lot = parseLot(await apiRequest(`/lots/${id}`, {
    authenticated: true,
    cache: "no-store",
    fallbackMessage: "Не удалось проверить сохранённый лот",
  }));

  if (lot.id !== id) throw new ApiError("Сервер вернул данные другого лота", 502);

  return lot;
}

export async function deleteLot(lot: Lot): Promise<void> {
  if (!canDeleteLot(lot.status))
    throw new ApiError("Текущее состояние лота не позволяет удалить его.", 409);

  await apiRequest(`/lots/${lot.id}`, {
    method: "DELETE",
    authenticated: true,
    fallbackMessage: "Не удалось удалить лот",
  });
  cache.clear();
  invalidateLotLists();
}
export async function republishLot(lot: Lot): Promise<Lot> {

  const updated = parseLot(
    await apiRequest(`/lots/${lot.id}/republicate`, {
      method: "PATCH",
      authenticated: true,
      fallbackMessage: "Не удалось опубликовать лот заново",
    }),
  );

  cache.clear();
  invalidateLotLists();

  return updated;
}
let categoryCache: { promise: Promise<LotCategory[]>; expires: number } | null = null;

export function invalidateLotCategories(): void {
  categoryCache = null;
}

export function getLotCategories(): Promise<LotCategory[]> {
  if (categoryCache && categoryCache.expires > Date.now()) return categoryCache.promise;

  const promise = fetchLotCategories().catch((error: unknown) => {
    if (categoryCache?.promise === promise) categoryCache = null;

    throw error;
  });

  categoryCache = { promise, expires: Date.now() + 600_000 };

  return promise;
}

async function fetchLotCategories(): Promise<LotCategory[]> {
  const payload = await apiRequest("/categories/active", {
    fallbackMessage: "Не удалось загрузить категории. Попробуйте ещё раз.",
  });

  if (!isRecord(payload) || !Array.isArray(payload.data))
    throw new ApiError("Сервер вернул некорректный список категорий", 0);

  const flatten = (nodes: unknown[], depth = 0, parentId: number | null = null): LotCategory[] =>
    nodes.flatMap((node) => {
      if (!isRecord(node) || !Number.isSafeInteger(node.id) || typeof node.name !== "string")
        throw new ApiError("Сервер вернул некорректную категорию", 0);

      return [
        { id: Number(node.id), name: node.name, depth, parentId },
        ...(Array.isArray(node.children) ? flatten(node.children, depth + 1, Number(node.id)) : []),
      ];
    });

  const categories = new Map<number, LotCategory>();
  for (const category of flatten(payload.data)) {
    const previous = categories.get(category.id);
    if (!previous || (category.depth ?? 0) > (previous.depth ?? 0))
      categories.set(category.id, category);
  }

  const ordered: LotCategory[] = [];
  const visited = new Set<number>();

  function visit(category: LotCategory) {
    if (visited.has(category.id)) return;

    visited.add(category.id);
    ordered.push(category);
    for (const child of categories.values()) if (child.parentId === category.id) visit(child);
  }

  for (const category of categories.values()) if (category.parentId == null || !categories.has(category.parentId)) visit(category);

  for (const category of categories.values()) visit(category);

  return ordered;
}

export async function restoreHiddenLot(lot: Lot): Promise<Lot> {
  await apiRequest(`/moderation/lots/${lot.id}/restore`, { method: "POST", authenticated: true, body: { revision: lot.revision }, fallbackMessage: "Не удалось вернуть лот на модерацию" });
  invalidateLots();

  return getLot(lot.id, { fresh: true });
}
