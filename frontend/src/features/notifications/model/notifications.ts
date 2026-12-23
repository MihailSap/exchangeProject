import { configuredOfferPath } from "@/src/entities/offer";
import { isRecord } from "@/src/shared/lib/validation";

export const NOTIFICATION_TYPES = [
  "ACCOUNT_FROZEN",
  "MODERATOR_WARNING",
  "LOT_REJECTED",
  "NEW_OFFER",
  "OFFER_ACCEPTED",
  "OFFER_DECLINED",
  "CHAT_MESSAGE",
  "NEW_REVIEW",
  "ACCOUNT_UNFROZEN",
  "LOT_EXPIRING",
  "LOT_APPROVED",
  "LOT_REPUBLISHED",
  "EXCHANGE_COMPLETED",
  "EXCHANGE_CANCELLED",
  "LOT_UPDATED",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
export type NotificationCategory = "offers" | "messages" | "reviews" | "information";
export type NotificationSettings = Record<NotificationCategory, boolean>;
export type NotificationEvent = {
  id: string;
  type: NotificationType;
  createdAt: string;
  lotId?: number;
  lotPath?: string;
  lotTitle?: string;
  offerId?: number;
  chatId?: number;
  messageId?: string;
  reviewId?: number;
  reason?: string;
};
export type NotificationItem = NotificationEvent & {
  unread: boolean;
  count: number;
  acknowledged: boolean;
};
export type ServerNotification = {
  id: string;
  serverId: number;
  type: string | null;
  createdAt: string;
  unread: boolean;
  title: string;
  text: string;
  href: string | null;
  acknowledged?: boolean;
  priority?: string | null;
};
export type DisplayNotification = NotificationItem | ServerNotification;

const serverNotificationTypes: Partial<Record<string, NotificationType>> = {
  ACCOUNT_FREEZE: "ACCOUNT_FROZEN",
  ACCOUNT_UNFREEZE: "ACCOUNT_UNFROZEN",
  MODERATOR_ALARM: "MODERATOR_WARNING",
  REJECT_LOT_MODERATOR: "LOT_REJECTED",
  OFFER_REJECTED: "OFFER_DECLINED",
  NEW_MESSAGE: "CHAT_MESSAGE",
  LOT_ARCHIVED: "LOT_EXPIRING",
  APPROVE_LOT_MODERATOR: "LOT_APPROVED",
  LOT_REPUBLICATED: "LOT_REPUBLISHED",
  OFFER_COMPLETED: "EXCHANGE_COMPLETED",
  OFFER_CANCELLED: "EXCHANGE_CANCELLED",
};

export function normalizeServerNotificationType(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const type = value.toUpperCase();

  return serverNotificationTypes[type] ?? type;
}

export function isServerNotificationImportant(item: ServerNotification): boolean {
  if (item.type === "ACCOUNT_FROZEN" || item.type === "MODERATOR_WARNING") return false;

  const type = NOTIFICATION_TYPES.find((type) => type === item.type);

  return type ? isImportant(type) : item.priority === "IMPORTANT" || item.priority === "CRITICAL";
}

export const DEFAULT_SETTINGS: NotificationSettings = {
  offers: true,
  messages: true,
  reviews: true,
  information: true,
};
export const RETENTION_MS = 7 * 86400_000;
export function isNotificationEvent(value: unknown): value is NotificationEvent {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    value.id.length <= 200 &&
    NOTIFICATION_TYPES.some((type) => type === value.type) &&
    typeof value.createdAt === "string" &&
    Number.isFinite(Date.parse(value.createdAt)) &&
    (value.lotPath === undefined || (typeof value.lotPath === "string" && /^\/lots\/(?:demo-)?[1-9]\d{0,15}$/.test(value.lotPath))) &&
    ["lotId", "offerId", "chatId", "reviewId"].every(
      (key) =>
        value[key] === undefined || (Number.isSafeInteger(value[key]) && Number(value[key]) > 0),
    ) &&
    (value.messageId === undefined || (typeof value.messageId === "string" && /^[a-zA-Z0-9-]+$/.test(value.messageId))) &&
    ["lotTitle", "reason"].every(
      (key) =>
        value[key] === undefined || (typeof value[key] === "string" && value[key].length <= 3000),
    )
  );
}
export function isNotificationItem(value: unknown): value is NotificationItem {
  return (
    isRecord(value) &&
    typeof value.unread === "boolean" &&
    typeof value.acknowledged === "boolean" &&
    Number.isSafeInteger(value.count) &&
    Number(value.count) > 0 &&
    isNotificationEvent(value)
  );
}
export function categoryOf(type: NotificationType): NotificationCategory | null {
  if (["NEW_OFFER", "OFFER_ACCEPTED", "OFFER_DECLINED"].includes(type)) return "offers";

  if (type === "CHAT_MESSAGE") return "messages";

  if (type === "NEW_REVIEW") return "reviews";

  if (
    [
      "LOT_EXPIRING",
      "LOT_APPROVED",
      "LOT_REPUBLISHED",
      "EXCHANGE_COMPLETED",
      "EXCHANGE_CANCELLED",
    ].includes(type)
  )
    return "information";

  return null;
}
export function isImportant(type: NotificationType): boolean {
  return categoryOf(type) !== "information";
}
export function retainNotifications(
  items: NotificationItem[],
  now = Date.now(),
): NotificationItem[] {
  return items
    .filter(
      (item) =>
        Date.parse(item.createdAt) > now - RETENTION_MS &&
        Date.parse(item.createdAt) <= now + 60_000,
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
export function mergeNotification(
  items: NotificationItem[],
  event: NotificationEvent,
): NotificationItem[] {
  const retained = retainNotifications(items);
  if (retained.some((item) => item.id === event.id)) return retained;

  const previous =
    event.type === "CHAT_MESSAGE" && event.chatId
      ? retained.find((item) => item.type === event.type && item.chatId === event.chatId)
      : undefined;

  return retainNotifications([
    { ...event, count: (previous?.count ?? 0) + 1, unread: true, acknowledged: false },
    ...retained.filter((item) => item !== previous),
  ]);
}
export function notificationText(item: (NotificationEvent & { count?: number }) | ServerNotification): {
  title: string;
  text: string;
} {
  if ("serverId" in item) return {
    title: item.title,
    text: item.type === "ACCOUNT_FROZEN"
      ? item.text.replace(/\s*Для разморозки обратитесь в поддержку\.?\s*$/i, "")
      : item.text,
  };

  const lot = item.lotTitle ? `«${item.lotTitle}»` : "";
  const reason = item.reason || "Причина не указана";
  const texts: Record<NotificationType, [string, string]> = {
    ACCOUNT_FROZEN: [
      "Аккаунт заморожен",
      `Ваш аккаунт заморожен. Причина: ${reason}.`,
    ],
    MODERATOR_WARNING: [
      "Предупреждение модератора",
      `Вы получили предупреждение от модератора. Причина: ${reason}. Повторное нарушение может привести к заморозке аккаунта.`,
    ],
    LOT_REJECTED: [
      "Лот отклонён",
      `Ваше объявление ${lot} было отклонено модератором. Причина: ${reason}. Вы можете изменить объявление согласно правилам площадки и отправить снова.`,
    ],
    NEW_OFFER: ["Новое предложение обмена", "Вам поступило новое предложение обмена"],
    OFFER_ACCEPTED: ["Предложение принято", `Ваше предложение по лоту ${lot} принято`],
    OFFER_DECLINED: ["Предложение отклонено", `Ваше предложение по лоту ${lot} отклонено`],
    CHAT_MESSAGE: [
      "Новое сообщение",
      (item.count ?? 1) > 1 ? "Пришло несколько новых сообщений" : "Пришло новое сообщение",
    ],
    NEW_REVIEW: ["Новый отзыв", "На Вас оставили новый отзыв"],
    ACCOUNT_UNFROZEN: [
      "Аккаунт разморожен",
      "Ваш аккаунт был разморожен. Все функции сайта снова доступны Вам",
    ],
    LOT_EXPIRING: [
      "Скоро в архив",
      `Лот ${lot} будет архивирован через 3 дня. Хотите опубликовать его снова?`,
    ],
    LOT_APPROVED: ["Лот опубликован", `Ваш лот ${lot} опубликован`],
    LOT_REPUBLISHED: ["Лот снова активен", `Лот ${lot} снова активен`],
    EXCHANGE_COMPLETED: ["Обмен завершён", "Обмен завершен. Вы можете оставить отзыв"],
    EXCHANGE_CANCELLED: ["Обмен отменён", "Обмен отменен. Лоты возвращены в активные"],
    LOT_UPDATED: ["Лот обновлён", `Лот ${lot} обновлён`],
  };

  const [title, text] = texts[item.type];

  return { title, text };
}
export function notificationHref(item: NotificationEvent | ServerNotification): string {
  if ("serverId" in item) {
    const link = item.href;
    if (!link) {
      if (item.type === "CHAT_MESSAGE" || item.type === "LOT_UPDATED") return "/chats";

      if (item.type === "NEW_REVIEW") return "/profile?section=reviews";

      if (["NEW_OFFER", "OFFER_ACCEPTED", "OFFER_DECLINED", "EXCHANGE_COMPLETED", "EXCHANGE_CANCELLED"].includes(item.type ?? ""))
        return "/offers";

      return "/profile";
    }

    if (link.includes("\\") || /\s/.test(link)) return "/profile";

    if (/^\/(?:lots|users)\/[1-9]\d*$/.test(link) || link === "/profile") return link;

    const chat = link.match(/^\/chats\/([a-zA-Z0-9-]+)(?:[#?](?:message[-=])([a-zA-Z0-9-]+))?$/);
    if (chat) return chat[2] ? `/chats?chat=${chat[1]}&message=${chat[2]}` : link;

    if (/^\/chats\?chat=[a-zA-Z0-9-]+(?:&message=[a-zA-Z0-9-]+)?$/.test(link)) return link;

    if (/^\/profile\?section=reviews(?:#review-[1-9]\d*)?$/.test(link)) return link;

    const review = link.match(/^\/reviews\/([1-9]\d*)$/);
    if (review) return `/profile?section=reviews#review-${review[1]}`;

    if (/^\/offers(?:\/[1-9]\d*(?:\/(?:success|closed))?)?$/.test(link)) return link;

    return "/profile";
  }

  if (item.type === "CHAT_MESSAGE" && item.chatId) return item.messageId ? `/chats?chat=${item.chatId}&message=${encodeURIComponent(item.messageId)}` : `/chats/${encodeURIComponent(item.chatId)}`;

  if (["NEW_OFFER", "OFFER_ACCEPTED", "OFFER_DECLINED", "EXCHANGE_COMPLETED", "EXCHANGE_CANCELLED"].includes(item.type) && item.offerId)
    return configuredOfferPath(item.offerId, item.type === "EXCHANGE_COMPLETED" ? "COMPLETED" : item.type === "EXCHANGE_CANCELLED" ? "CANCELLED" : item.type === "OFFER_DECLINED" ? "REJECTED" : item.type === "OFFER_ACCEPTED" ? "ACCEPTED" : "SENT");

  if (item.type === "NEW_REVIEW")
    return `/profile?section=reviews${item.reviewId ? `#review-${item.reviewId}` : ""}`;

  if (item.lotPath) return item.lotPath;

  if (item.lotId) return `/lots/${item.lotId}`;

  return "/profile";
}
export function initialNotifications(now = Date.now()): NotificationItem[] {
  return [
    {
      id: "welcome-review",
      type: "NEW_REVIEW",
      createdAt: new Date(now - 15 * 60_000).toISOString(),
      unread: true,
      count: 1,
      acknowledged: true,
    },
    {
      id: "welcome-published",
      type: "LOT_APPROVED",
      lotTitle: "Камера Fujifilm X-T30",
      createdAt: new Date(now - 3 * 3600_000).toISOString(),
      unread: true,
      count: 1,
      acknowledged: true,
    },
    {
      id: "welcome-exchange",
      type: "EXCHANGE_COMPLETED",
      createdAt: new Date(now - 86400_000).toISOString(),
      unread: false,
      count: 1,
      acknowledged: true,
    },
  ];
}
