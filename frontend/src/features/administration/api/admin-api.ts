import { parseCategories, parseModerationPage, parseUsersPage } from "../model/contracts";

import type { AdminUser, CategoryInput } from "../model/contracts";

import { clearCategoryCache } from "@/src/entities/category";
import { invalidateLotCategories, invalidateLots } from "@/src/entities/lot";
import { ApiError, apiRequest } from "@/src/shared/api/client";
import { isRecord } from "@/src/shared/lib/validation";

export async function getAdminUsers(page: number, filter: string, status = "") {
  const query = new URLSearchParams({ page: String(page + 1), per_page: "20" });
  if (filter.trim()) query.set("q", filter.trim());

  if (status) query.set("status", status);

  return parseUsersPage(
    await apiRequest(`/admin/users?${query}`, {
      authenticated: true,
      cache: "no-store",
      fallbackMessage: "Не удалось загрузить пользователей",
    }),
  );
}
export async function getModerationLots(page: number) {
  return parseModerationPage(await apiRequest(`/moderation/lots?page=${page + 1}&per_page=20`, {
    authenticated: true,
    cache: "no-store",
    fallbackMessage: "Не удалось загрузить очередь модерации",
  }));
}

export async function moderateLot(id: number, action: "approve" | "reject", reason?: string, revision?: number) {
  await apiRequest(`/moderation/lots/${id}/${action}`, {
    method: "POST",
    authenticated: true,
    body: action === "reject" ? { reason: reason?.trim(), revision } : { revision },
    fallbackMessage: "Не удалось изменить статус лота",
  });
  invalidateLots();
}
export async function setUserFrozen(id: number, frozen: boolean, reason: string) {
  await apiRequest(`/admin/users/${id}/${frozen ? "freeze" : "unfreeze"}`, {
    method: "PATCH",
    authenticated: true,
    body: frozen ? { reason: reason.trim() } : undefined,
    fallbackMessage: frozen
      ? "Не удалось заморозить пользователя"
      : "Не удалось разморозить пользователя",
  });
}

export async function setUserRole(id: number, role: AdminUser["role"]) {
  await apiRequest(`/admin/users/${id}/role`, {
    method: "PATCH",
    body: { role },
    authenticated: true,
    fallbackMessage: "Не удалось изменить роль пользователя",
  });
}
export async function getAdminCategories() {
  return parseCategories(
    await apiRequest("/categories", {
      authenticated: true,
      cache: "no-store",
      fallbackMessage: "Не удалось загрузить категории",
    }),
  );
}
export async function saveAdminCategory(id: number | undefined, body: CategoryInput) {
  await apiRequest(`/categories${id === undefined ? "" : `/${id}`}`, {
    method: id === undefined ? "POST" : "PUT",
    body,
    authenticated: true,
    fallbackMessage: "Не удалось сохранить категорию",
  });
  invalidateLotCategories();
  clearCategoryCache();
}
export async function hideAdminCategory(id: number) {
  await apiRequest(`/categories/${id}/soft`, {
    method: "DELETE",
    authenticated: true,
    fallbackMessage: "Не удалось скрыть категорию",
  });
  invalidateLotCategories();
  clearCategoryCache();
}

export async function deleteAdminCategory(id: number) {
  await apiRequest(`/categories/${id}`, {
    method: "DELETE",
    authenticated: true,
    fallbackMessage: "Не удалось удалить категорию",
  });
  invalidateLotCategories();
  clearCategoryCache();
}

export async function warnUser(id: number, reason: string) {
  await apiRequest(`/admin/users/${id}/warn`, { method: "POST", authenticated: true, body: { reason: reason.trim() }, fallbackMessage: "Не удалось отправить предупреждение" });
}

export async function getDecisionPage(page: number, q: string, action: string, from: string, to: string) {
  const params = new URLSearchParams({ page: String(page + 1), per_page: "10", q, action });
  if (from) params.set("from", new Date(`${from}T00:00:00`).toISOString());

  if (to) params.set("to", new Date(`${to}T23:59:59`).toISOString());

  const payload = await apiRequest(`/moderation/decisions?${params}`, { authenticated: true, cache: "no-store", fallbackMessage: "Не удалось загрузить журнал решений" });
  const data = isRecord(payload) ? payload.data : null;
  if (!isRecord(data) || !Array.isArray(data.content) || typeof data.totalElements !== "number" || !Number.isSafeInteger(data.totalElements)) throw new ApiError("Некорректный ответ журнала решений", 502);

  const entries = data.content.map((item) => {
    if (!isRecord(item) || typeof item.id !== "number" || typeof item.action !== "string" || typeof item.target !== "string" || typeof item.moderator !== "string" || typeof item.createdAt !== "string" || !Number.isFinite(Date.parse(item.createdAt))) throw new ApiError("Некорректная запись журнала решений", 502);

    return { id: String(item.id), action: item.action, target: item.target, moderator: item.moderator, at: Date.parse(item.createdAt), href: typeof item.href === "string" ? item.href : undefined, reason: typeof item.reason === "string" ? item.reason : undefined };
  });

  return { entries, total: data.totalElements };
}
