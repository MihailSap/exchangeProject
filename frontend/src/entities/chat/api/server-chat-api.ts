import type { Chat, ChatLot, ChatMessage, ChatOffer, ChatPhoto } from "../model/chat";

import { publishAccountRefresh } from "@/src/shared/api/account-events";
import { ApiError, apiRequest } from "@/src/shared/api/client";
import { isRecord } from "@/src/shared/lib/validation";

function invalid(): never {
  throw new ApiError("Сервер вернул некорректные данные переписки", 502);
}

function id(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) return invalid();

  return value;
}

function date(value: unknown): number {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return invalid();

  return Date.parse(value);
}

function lot(value: unknown): ChatLot {
  if (!isRecord(value) || typeof value.title !== "string" || typeof value.status !== "string") return invalid();

  const statuses = ["ACTIVE", "ARCHIVED", "DELETED", "COMPLETED", "MODERATION", "IN_EXCHANGE", "DRAFT", "REJECTED", "HIDDEN"];
  if (!statuses.includes(value.status)) return invalid();

  const first = Array.isArray(value.photos) ? value.photos[0] : null;

  return { id: String(id(value.id)), title: value.title, status: value.status as ChatLot["status"], image: isRecord(first) && typeof first.name === "string" ? first.name : undefined, cost: typeof value.estimated_cost === "number" ? value.estimated_cost : undefined };
}

function offerLot(value: unknown, status: ChatLot["status"]): ChatLot {
  if (!isRecord(value) || typeof value.title !== "string") return invalid();

  return { id: String(id(value.id)), title: value.title, status: status === "ACTIVE" && typeof value.status === "string" && ["ACTIVE", "ARCHIVED", "DELETED", "COMPLETED", "MODERATION", "IN_EXCHANGE", "DRAFT", "REJECTED", "HIDDEN"].includes(value.status) ? value.status as ChatLot["status"] : status, image: typeof value.image === "string" ? value.image : undefined, cost: typeof value.cost === "number" ? value.cost : undefined };
}

function parseOffer(value: unknown, viewer: number): ChatOffer | undefined {
  if (value === null || value === undefined) return undefined;

  if (!isRecord(value) || !isRecord(value.initiator) || !isRecord(value.recipient) || !Array.isArray(value.offer_lots)) return invalid();

  const incoming = id(value.recipient.id) === viewer;
  if (!incoming && id(value.initiator.id) !== viewer) return invalid();

  const status = value.status === "SENT" || value.status === "VIEWED" ? "pending" : value.status === "ACCEPTED" || value.status === "HALF_COMPLETED" ? "accepted" : value.status === "CANCELLED" ? "cancelled" : value.status === "REJECTED" ? "rejected" : value.status === "COMPLETED" ? "completed" : invalid();
  const lotStatus = status === "accepted" ? "IN_EXCHANGE" : status === "completed" ? "COMPLETED" : "ACTIVE";
  const target = offerLot(value.target_lot, lotStatus);
  const offered = value.offer_lots.map((item) => offerLot(item, lotStatus));

  return { reference: id(value.id), direction: incoming ? "incoming" : "outgoing", status, myLots: incoming ? [target] : offered, partnerLots: incoming ? offered : [target], selfConfirmed: incoming ? value.recipientCompleted === true : value.initiatorCompleted === true, partnerConfirmed: incoming ? value.initiatorCompleted === true : value.recipientCompleted === true };
}

export function parseChat(value: unknown, viewer: number): Chat {
  if (!isRecord(value) || !isRecord(value.interlocutor) || typeof value.interlocutor.name !== "string" || typeof value.unread_count !== "number" || !Number.isSafeInteger(value.unread_count) || value.unread_count < 0 || !isRecord(value.interlocutor.review_statistics)) return invalid();

  const person = value.interlocutor;
  const stats = value.interlocutor.review_statistics;
  const last = isRecord(value.last_message) ? value.last_message : undefined;

  return { id: String(id(value.id)), lot: lot(value.lot), partner: { id: String(id(person.id)), name: person.name as string, avatar: typeof person.avatar_url === "string" ? person.avatar_url : undefined, rating: typeof stats.rating === "number" ? stats.rating : null, reviews: typeof stats.reviews_count === "number" ? stats.reviews_count : 0 }, messages: [], unreadTotal: value.unread_count, ownsLot: isRecord(value.lot) && isRecord(value.lot.owner) && value.lot.owner.id === viewer, archived: value.status === "ARCHIVED", canSend: value.can_send === true, offer: parseOffer(value.offer, viewer), offerIds: Array.isArray(value.offer_ids) ? value.offer_ids.map(id) : [], lastMessage: last ? { id: "last", author: "partner", text: typeof last.text === "string" && last.text ? last.text : last.has_photos === true ? "Фотография" : "", at: date(last.created_at), photos: [] } : undefined };
}

function parseMessage(value: unknown, viewer: number): ChatMessage {
  if (!isRecord(value) || typeof value.text !== "string" && value.text !== null || !Array.isArray(value.photos)) return invalid();

  const photos = value.photos.map((source, index) => {
    if (typeof source !== "string" || !/^\/chats\/[1-9]\d*\/messages\/[1-9]\d*\/photos\/\d+$/.test(source)) return invalid();

    return { id: String(index), source };
  });

  return { id: String(id(value.id)), author: typeof value.changed_lot_id === "number" ? "system" : id(value.sender_id) === viewer ? "self" : "partner", text: typeof value.text === "string" ? value.text : "", at: date(value.created_at), photos, readAt: value.read_at ? date(value.read_at) : undefined, incoming: id(value.sender_id) !== viewer };
}

export async function getChatPage(viewer: number, page: number, q: string, archived: boolean) {
  const query = new URLSearchParams({ page: String(page), per_page: "20", q, archived: String(archived) });
  const response = await apiRequest(`/chats/page?${query}`, { authenticated: true, cache: "no-store", fallbackMessage: "Не удалось загрузить переписки" });
  const data = isRecord(response) ? response.data : null;
  if (!isRecord(data) || !Array.isArray(data.items) || typeof data.total !== "number" || typeof data.unread_count !== "number") return invalid();

  return { items: data.items.map((item) => parseChat(item, viewer)), total: data.total, unread: data.unread_count, hasMore: page * 20 < data.total };
}

export async function getServerChat(chatId: string, viewer: number) {
  const response = await apiRequest(`/chats/${chatId}`, { authenticated: true, cache: "no-store", fallbackMessage: "Не удалось открыть переписку" });

  return parseChat(isRecord(response) ? response.data : null, viewer);
}

export async function findChatByLot(lotId: string, viewer: number) {
  const response = await apiRequest(`/chats/by-lot/${lotId}`, { authenticated: true, cache: "no-store", fallbackMessage: "Не удалось открыть переписку" });
  if (!isRecord(response)) return invalid();

  return response.data === null ? undefined : parseChat(response.data, viewer);
}

export async function getChatHistory(chatId: string, viewer: number, before?: string, around?: string, after?: string) {
  const query = new URLSearchParams();
  if (before) query.set("before", before);

  if (around) query.set("around_message_id", around);

  if (after) query.set("after", after);

  const response = await apiRequest(`/chats/${chatId}/history?${query}`, { authenticated: true, cache: "no-store", fallbackMessage: "Не удалось загрузить историю" });
  const data = isRecord(response) ? response.data : null;
  if (!isRecord(data) || !Array.isArray(data.items) || typeof data.has_more !== "boolean") return invalid();

  return { items: data.items.map((item) => parseMessage(item, viewer)), hasMore: data.has_more, hasNewer: data.has_newer === true };
}

export async function sendServerMessage(chat: Chat, text: string, photos: ChatPhoto[], viewer: number) {
  const body = new FormData();
  body.set("text", text);
  const existing = /^[1-9]\d*$/.test(chat.id);
  if (!existing) body.set("lot_id", chat.lot.id);

  for (const [index, photo] of photos.entries()) {
    if (!(photo.source instanceof Blob)) throw new Error("Выберите фотографию повторно");

    body.append("photos", photo.source, photo.source instanceof File ? photo.source.name : `photo-${index}`);
  }

  const result = await apiRequest(existing ? `/chats/${chat.id}/messages` : "/chats", { method: "POST", authenticated: true, body, fallbackMessage: "Не удалось отправить сообщение" });
  publishAccountRefresh();

  return existing ? chat.id : parseChat(isRecord(result) ? result.data : null, viewer).id;
}

export async function markServerChatRead(chatId: string, ids: string[]) {
  if (!ids.length) return;

  await apiRequest(`/chats/${chatId}/read`, { method: "POST", authenticated: true, body: { ids: ids.map(Number) }, fallbackMessage: "Не удалось отметить сообщения прочитанными" });
  publishAccountRefresh();
}
