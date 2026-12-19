import { availableComplaintActions, complaintCommentError, complaintPhotoError, complaintReasons, complaintTypes, COMPLAINT_COMMENT_LIMIT } from "../model/complaint";

import type { Complaint, ComplaintInput, ComplaintDecision, ComplaintPerson, ComplaintPhoto, ComplaintReason, ComplaintTarget } from "../model/complaint";

import { ApiError, apiRequest } from "@/src/shared/api/client";
import { isNonEmptyString, isRecord } from "@/src/shared/lib/validation";

const pageSize = 100;

function invalid(): never {
  throw new ApiError("Сервер вернул некорректные данные жалоб", 502);
}

function serverId(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) return invalid();

  return value;
}

function requestId(value: string) {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))
    throw new ApiError("Объект недоступен для подачи или рассмотрения жалобы", 400);

  return Number(value);
}

function person(value: unknown): ComplaintPerson {
  if (!isRecord(value) || !isNonEmptyString(value.name)) return invalid();

  return { id: String(serverId(value.id)), name: value.name };
}

function timestamp(value: unknown): number {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return invalid();

  return Date.parse(value);
}

function photos(value: unknown, key: "name" | "url"): ComplaintPhoto[] {
  if (!Array.isArray(value)) return invalid();

  return value.map((photo) => {
    if (!isRecord(photo) || !isNonEmptyString(photo[key])) return invalid();

    return { id: String(serverId(photo.id)), name: "Фотография", source: photo[key] };
  });
}

function target(value: Record<string, unknown>): ComplaintTarget {
  if (value.targetType === "USER") {
    const subject = person(value.targetUser);

    return { type: "USER", id: subject.id, label: subject.name, href: `/users/${subject.id}`, subject };
  }

  if (value.targetType === "LOT") {
    const lot = value.targetLot;
    if (!isRecord(lot) || !isNonEmptyString(lot.title)) return invalid();

    const id = String(serverId(lot.id));

    return {
      type: "LOT", id, label: lot.title, href: `/lots/${id}`, subject: person(lot.user),
      photos: photos(lot.lotPhotoList ?? [], "name"),
    };
  }

  return invalid();
}

function parseComplaint(value: unknown): Complaint {
  if (!isRecord(value) || !complaintReasons.some(({ value: reason }) => reason === value.reason)) return invalid();

  const status = value.status === "IN_PROGRESS" ? "PENDING" : value.status;
  if (status !== "PENDING" && status !== "ACCEPTED" && status !== "REJECTED" && status !== "DUPLICATE") return invalid();

  const reason = value.reason as ComplaintReason;
  const comment = typeof value.comment === "string" ? value.comment : "";
  const customReason = typeof value.customReason === "string" ? value.customReason : "";
  const decision: Complaint["decision"] = (status === "ACCEPTED" || status === "REJECTED") ? {
    status, moderator: person(value.moderator), at: timestamp(value.processedAt),
    note: typeof value.moderatorComment === "string" ? value.moderatorComment : "",
  } : undefined;

  return {
    id: String(serverId(value.id)), reporter: person(value.author), target: target(value), status, decision,
    reason, comment: reason === "OTHER" ? [...new Set([customReason, comment].filter(Boolean))].join("\n") : comment,
    photos: photos(value.attachments, "url"), createdAt: timestamp(value.createdAt),
  };
}

export async function listServerComplaints(): Promise<Complaint[]> {
  const complaints = new Map<string, Complaint>();
  let totalPages = 1;

  for (let page = 1; page <= totalPages; page++) {
    const payload = await apiRequest(`/moderation/complaints?page=${page}&per_page=${pageSize}`, {
      authenticated: true, cache: "no-store", fallbackMessage: "Не удалось загрузить жалобы",
    });

    if (!isRecord(payload) || !Array.isArray(payload.content) || payload.content.length > pageSize ||
      payload.number !== page - 1 || typeof payload.totalPages !== "number" || !Number.isSafeInteger(payload.totalPages) || payload.totalPages < 0)
      return invalid();

    payload.content.map(parseComplaint).forEach((item) => complaints.set(item.id, item));
    totalPages = page === 1 ? payload.totalPages : Math.min(totalPages, payload.totalPages);
  }

  return [...complaints.values()].sort((a, b) => b.createdAt - a.createdAt);
}

export async function submitServerComplaint(input: ComplaintInput): Promise<void> {
  const id = requestId(input.target.id);
  if (!complaintTypes.some(({ value }) => value === input.target.type) ||
    !complaintReasons.some(({ value }) => value === input.reason)) return invalid();

  if (input.reporter.id === input.target.subject.id) throw new Error("Нельзя подать жалобу на себя");

  const error = complaintCommentError(input.reason, input.comment) || complaintPhotoError(input.photos);
  if (error) throw new Error(error);

  if (input.photos.length) throw new Error("Не удалось прикрепить фотографии. Попробуйте позже.");

  const comment = input.comment.trim();
  const response = await apiRequest("/complaints", {
    method: "POST", authenticated: true, fallbackMessage: "Не удалось отправить жалобу",
    body: {
      target_type: input.target.type,
      target_lot_id: input.target.type === "LOT" ? id : null,
      target_user_id: input.target.type === "USER" ? id : null,
      target_message_id: input.target.type === "MESSAGE" ? id : null,
      reason: input.reason,
      custom_reason: input.reason === "OTHER" ? comment : null,
      comment,
      attachment_urls: [],
    },
  });

  if (!isRecord(response) || !isRecord(response.data) || response.data.status !== "PENDING") return invalid();

  serverId(response.data.id);
}

export async function resolveServerComplaint(complaint: Complaint, decision: ComplaintDecision): Promise<void> {
  const id = requestId(complaint.id);
  if (complaint.status !== "PENDING") throw new Error("Жалоба уже рассмотрена или недоступна");

  if (decision.note.length > COMPLAINT_COMMENT_LIMIT) throw new Error("Причина решения должна содержать не более 500 символов");

  const allowed = availableComplaintActions(complaint.target.type);
  if (decision.status === "ACCEPTED" && (!decision.note.trim() || !decision.actions.length || decision.actions.some((action) => !allowed.some(({ value }) => value === action))))
    throw new Error("Укажите меры и причину решения");

  const actions = decision.status === "ACCEPTED" ? decision.actions.map((type) => ({
    type,
    lot_id: type === "HIDE_LOT" ? requestId(complaint.target.id) : null,
    user_id: type !== "HIDE_LOT" ? requestId(complaint.target.subject.id) : null,
  })) : [];

  await apiRequest(`/moderation/complaints/${id}/process`, {
    method: "POST", authenticated: true, fallbackMessage: "Не удалось сохранить решение",
    body: { action: decision.status === "ACCEPTED" ? "ACCEPT" : "REJECT", moderator_comment: decision.note.trim(), actions },
  });
}
