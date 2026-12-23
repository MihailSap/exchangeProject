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
export type DisplayNotification = ServerNotification;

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
export function notificationText(item: ServerNotification): { title: string; text: string } {
  return { title: item.title, text: item.type === "ACCOUNT_FROZEN" ? item.text.replace(/\s*Для разморозки обратитесь в поддержку\.?\s*$/i, "") : item.text };
}
export function notificationHref(item: ServerNotification): string {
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

  if (/^\/users\/[1-9]\d*#review-[1-9]\d*$/.test(link)) return `/profile?section=reviews${link.slice(link.indexOf("#"))}`;

  const review = link.match(/^\/reviews\/([1-9]\d*)$/);
  if (review) return `/profile?section=reviews#review-${review[1]}`;

  if (/^\/offers(?:\/[1-9]\d*(?:\/(?:success|closed))?)?$/.test(link)) return link;

  return "/profile";
}
