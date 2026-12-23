import type { LotStatus } from "@/src/entities/lot";

export const LOT_STATUS_LABELS: Record<LotStatus, string> = {
  ACTIVE: "Активен",
  MODERATION: "На модерации",
  ARCHIVED: "Архив",
  COMPLETED: "Обмен завершён",
  DRAFT: "Черновик",
  REJECTED: "Отклонён",
  IN_EXCHANGE: "В обмене",
  HIDDEN: "Скрыт модератором",
  DELETED: "Удалён",
};
export function formatDate(date: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(date));
}
