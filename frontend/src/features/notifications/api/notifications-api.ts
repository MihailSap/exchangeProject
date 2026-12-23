import { normalizeServerNotificationType } from "../model/notifications";

import type { NotificationCategory, NotificationSettings, ServerNotification } from "../model/notifications";

import { ApiError, apiRequest } from "@/src/shared/api/client";
import { isNonEmptyString, isRecord } from "@/src/shared/lib/validation";

const settingsKeys = {
  offers: "newOffers",
  messages: "chatMessages",
  reviews: "reviews",
  information: "info",
} as const;

function parseSettings(payload: unknown): NotificationSettings {
  const data = isRecord(payload) ? payload.data : null;
  if (!isRecord(data) || typeof data.newOffers !== "boolean" ||
    typeof data.chatMessages !== "boolean" || typeof data.reviews !== "boolean" ||
    typeof data.info !== "boolean")
    throw new ApiError("Сервер вернул некорректные настройки уведомлений.", 502);

  return { offers: data.newOffers, messages: data.chatMessages, reviews: data.reviews, information: data.info };
}

export async function getNotificationSettings(): Promise<NotificationSettings> {
  return parseSettings(await apiRequest("/notifications/settings", {
    authenticated: true,
    cache: "no-store",
    fallbackMessage: "Не удалось загрузить настройки уведомлений.",
  }));
}

export async function updateNotificationSetting(category: NotificationCategory, enabled: boolean): Promise<NotificationSettings> {
  return parseSettings(await apiRequest("/notifications/settings", {
    method: "PATCH",
    authenticated: true,
    body: { [settingsKeys[category]]: enabled },
    fallbackMessage: "Не удалось сохранить настройку уведомлений.",
  }));
}

export async function getNotificationPage(page: number) {
  const perPage = 20;
  const payload = await apiRequest(`/notifications?page=${page}&per_page=${perPage}`, {
    authenticated: true,
    cache: "no-store",
    fallbackMessage: "Не удалось загрузить уведомления.",
  });

  const unreadCount = isRecord(payload) && isRecord(payload.meta) ? payload.meta.unread_count : null;
  if (!isRecord(payload) || !Array.isArray(payload.data) || payload.data.length > perPage ||
    typeof unreadCount !== "number" || !Number.isSafeInteger(unreadCount) || unreadCount < 0)
    throw new ApiError("Сервер вернул некорректный список уведомлений.", 502);

  const items = payload.data.map(parseNotification);

  return { items, unreadCount, hasMore: isRecord(payload.meta) && typeof payload.meta.has_more === "boolean" ? payload.meta.has_more : items.length === perPage };
}

export async function readServerNotifications(id?: number): Promise<void> {
  await apiRequest("/notifications/read", {
    method: "POST",
    authenticated: true,
    body: id === undefined ? { all: true } : { notification_ids: [id] },
    fallbackMessage: "Не удалось отметить уведомления прочитанными.",
  });
}

function parseNotification(value: unknown): ServerNotification {
  if (!isRecord(value) || typeof value.id !== "number" || !Number.isSafeInteger(value.id) || value.id < 1 ||
    typeof value.created_at !== "string" || !Number.isFinite(Date.parse(value.created_at)) ||
    typeof value.is_read !== "boolean")
    throw new ApiError("Сервер вернул некорректное уведомление.", 502);

  return {
    id: String(value.id),
    serverId: value.id,
    type: normalizeServerNotificationType(value.type),
    createdAt: value.created_at,
    unread: !value.is_read,
    title: isNonEmptyString(value.title) ? value.title : "Уведомление",
    text: typeof value.text === "string" ? value.text : "",
    href: typeof value.link === "string" ? value.link : null,
    acknowledged: typeof value.acknowledged === "boolean" ? value.acknowledged : undefined,
    priority: typeof value.priority === "string" ? value.priority.toUpperCase() : undefined,
  };
}

export async function getPendingWarnings(): Promise<ServerNotification[]> {
  const payload = await apiRequest("/notifications/warnings/pending", { authenticated: true, cache: "no-store", fallbackMessage: "Не удалось загрузить предупреждения." });
  if (!isRecord(payload) || !Array.isArray(payload.data)) throw new ApiError("Сервер вернул некорректные предупреждения.", 502);

  return payload.data.map(parseNotification);
}

export async function removeServerNotification(id?: number): Promise<void> {
  await apiRequest(id === undefined ? "/notifications" : `/notifications/${id}`, { method: "DELETE", authenticated: true, fallbackMessage: "Не удалось удалить уведомления." });
}

export async function acknowledgeServerWarning(id: number): Promise<void> {
  await apiRequest(`/notifications/${id}/acknowledge`, { method: "POST", authenticated: true, fallbackMessage: "Не удалось подтвердить ознакомление." });
}
