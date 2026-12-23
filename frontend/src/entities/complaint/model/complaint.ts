export const complaintTypes = [
  { value: "LOT", label: "Лот" },
  { value: "USER", label: "Пользователь" },
  { value: "MESSAGE", label: "Сообщение" },
] as const;

export const complaintReasons = [
  { value: "FRAUD", label: "Мошенничество" },
  { value: "FORBIDDEN_CONTENT", label: "Запрещённый контент" },
  { value: "ABUSE", label: "Оскорбления или грубость" },
  { value: "SPAM", label: "Спам" },
  { value: "DESCRIPTION_MISMATCH", label: "Несоответствие описанию" },
  { value: "OTHER", label: "Другое" },
] as const;

export const complaintActions = [
  { value: "HIDE_LOT", label: "Скрыть лот" },
  { value: "FREEZE_ACCOUNT", label: "Заморозить аккаунт" },
  { value: "WARN_USER", label: "Предупредить пользователя" },
] as const;

export type ComplaintType = typeof complaintTypes[number]["value"];
export type ComplaintReason = typeof complaintReasons[number]["value"];
export type ComplaintAction = typeof complaintActions[number]["value"];
export type ComplaintStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "DUPLICATE";
export type ComplaintPerson = { id: string; name: string };
export type ComplaintPhoto = { id: string; name: string; source: Blob | string };
export type ComplaintTarget = {
  type: ComplaintType;
  id: string;
  label: string;
  href?: string;
  subject: ComplaintPerson;
  detail?: string;
  messageAt?: number;
  photos?: ComplaintPhoto[];
};
export type ComplaintInput = {
  target: ComplaintTarget;
  reporter: ComplaintPerson;
  reason: ComplaintReason;
  comment: string;
  photos: ComplaintPhoto[];
};
export type ComplaintDecision = {
  moderator: ComplaintPerson;
  at: number;
  status: "ACCEPTED" | "REJECTED";
  actions: ComplaintAction[];
  note: string;
};
export type Complaint = ComplaintInput & {
  id: string;
  createdAt: number;
  status: ComplaintStatus;
  decision?: Omit<ComplaintDecision, "actions"> & { actions?: ComplaintAction[] };
};
export type ComplaintWarning = {
  id: string;
  recipientId: string;
  createdAt: number;
  reason: string;
  unread: boolean;
  acknowledged: boolean;
};

export const complaintStatuses: Record<ComplaintStatus, string> = {
  PENDING: "На рассмотрении",
  ACCEPTED: "Удовлетворена",
  REJECTED: "Отклонена",
  DUPLICATE: "Дубликат",
};

export const COMPLAINT_COMMENT_LIMIT = 500;
export const COMPLAINT_PHOTO_LIMIT = 5;
export const COMPLAINT_PHOTO_SIZE = 10 * 1024 * 1024;
export const COMPLAINT_REVIEW_TIME = 48 * 60 * 60 * 1000;
export const WARNING_RETENTION_TIME = 7 * 24 * 60 * 60 * 1000;

export function complaintReasonLabel(reason: ComplaintReason) {
  return complaintReasons.find((item) => item.value === reason)?.label ?? reason;
}

export function availableComplaintActions(type: ComplaintType) {
  return complaintActions.filter((action) => type === "LOT" || action.value !== "HIDE_LOT");
}

export function complaintCommentError(reason: string, value: string) {
  if (value.length > COMPLAINT_COMMENT_LIMIT) return "Не более 500 символов";

  if (reason === "OTHER" && !value.trim()) return "Укажите причину жалобы";

  return "";
}

export function complaintPhotoError(files: ComplaintPhoto[]) {
  if (files.length > COMPLAINT_PHOTO_LIMIT) return "Можно прикрепить до 5 фотографий";

  if (files.some(({ source }) => typeof source !== "string" && !["image/jpeg", "image/png"].includes(source.type)))
    return "Допустимые форматы — JPG и PNG";

  if (files.some(({ source }) => typeof source !== "string" && source.size > COMPLAINT_PHOTO_SIZE))
    return "Размер фотографии не должен превышать 10 МБ";

  return "";
}
