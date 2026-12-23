import type { Chat, ChatAction, ChatMessage } from "./chat";

const active = {
  label: "Обсуждение лота",
  description: "Уточните детали в переписке или предложите свои лоты для обмена.",
  tone: "neutral",
  archived: false,
  actions: [],
} as const;

const lotStates = {
  ACTIVE: active,
  ARCHIVED: { label: "Лот в архиве", description: "Владелец снял лот с публикации. История переписки сохранена.", archived: true },
  HIDDEN: { label: "Лот скрыт", description: "Лот скрыт модератором. История переписки сохранена.", archived: true },
  DELETED: { label: "Лот удалён", description: "Лот больше недоступен. История переписки сохранена.", archived: true },
  COMPLETED: { label: "Обмен по лоту завершён", description: "По этому лоту уже состоялся обмен. История переписки сохранена.", archived: true },
  MODERATION: { label: "Лот на модерации", description: "Предложение можно будет отправить после публикации лота.", archived: false },
  IN_EXCHANGE: { label: "Лот в другом обмене", description: "Владелец уже договорился об обмене с другим участником.", archived: false },
  DRAFT: { label: "Лот снят с публикации", description: "По этому лоту пока нельзя предложить обмен.", archived: false },
  REJECTED: { label: "Лот снят с публикации", description: "По этому лоту пока нельзя предложить обмен.", archived: false },
} as const;

type ChatState = {
  label: string;
  description: string;
  tone: "neutral" | "warning" | "positive" | "negative";
  archived: boolean;
  actions: readonly ChatAction[];
};

export function describeChat(chat: Chat): ChatState {
  const { offer, lot } = chat;

  if (offer?.status === "completed") return {
    label: "Обмен завершён", description: "Оба участника подтвердили обмен. История переписки сохранена.",
    tone: "positive", archived: true, actions: [],
  };

  const lotState = lotStates[lot.status];
  if (lotState.archived && !(lot.status === "ARCHIVED" && chat.canSend === true)) return { ...lotState, tone: lot.status === "DELETED" ? "negative" : "neutral", actions: [] };

  if (offer?.status === "cancelled" || offer?.status === "rejected") {
    const cancelled = offer.status === "cancelled";

    return {
      label: cancelled ? "Обмен отменён" : "Предложение отклонено",
      description: "Обмен не состоялся. Если лот ещё активен, вы можете продолжить общение.",
      tone: "negative", archived: chat.archived ?? chat.canSend !== true,
      actions: [],
    };
  }

  if (offer?.status === "pending") {
    const incoming = offer.direction === "incoming";
    const canAccept = (lot.status === "ACTIVE" || lot.status === "ARCHIVED") &&
      [...offer.myLots, ...offer.partnerLots].every((item) => item.status === "ACTIVE" || item.status === "ARCHIVED");

    return {
      label: incoming ? "Входящее предложение" : "Предложение отправлено",
      description: incoming
        ? canAccept ? "Посмотрите, какие лоты предлагают взамен." : "Предложение можно принять, когда все лоты будут активны."
        : "Собеседник ещё не ответил на ваше предложение.",
      tone: "warning", archived: false,
      actions: incoming ? canAccept ? ["accept", "reject"] : ["reject"] : ["cancel"],
    };
  }

  if (offer?.status === "accepted") return {
    label: offer.selfConfirmed ? "Ожидаем собеседника" : offer.partnerConfirmed ? "Ожидаем вас" : "Обмен согласован",
    description: offer.selfConfirmed
      ? "Вы подтвердили обмен. Осталось подтверждение собеседника."
      : offer.partnerConfirmed
        ? "Собеседник подтвердил обмен. Подтвердите его со своей стороны."
        : "После встречи подтвердите, что обмен состоялся.",
    tone: offer.selfConfirmed || offer.partnerConfirmed ? "warning" : "positive",
    archived: false, actions: offer.selfConfirmed ? ["fail"] : ["confirm", "fail"],
  };

  if (lot.status === "ACTIVE") return active;

  return { ...lotState, archived: chat.archived ?? lotState.archived, tone: "warning", actions: [] };
}

export function canPropose(chat: Chat): boolean {
  return !chat.ownsLot && chat.lot.status === "ACTIVE" && (!chat.offer || (chat.canSend === true && ["cancelled", "rejected"].includes(chat.offer.status)));
}

export function unreadCount(chat: Chat): number {
  return chat.unreadTotal ?? chat.messages.filter((message) => (message.incoming ?? message.author === "partner") && message.readAt === undefined).length;
}

export function messagePreview(message?: ChatMessage): string {
  return message?.text || (message?.photos.length ? "Фотография" : "Сообщений пока нет");
}
