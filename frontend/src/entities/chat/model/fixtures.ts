import type { Chat, ChatLot, ChatMessage, ChatOffer, ChatPartner } from "./chat";

const partners: ChatPartner[] = [
  { id: "exchange-alexander", name: "Александр Петров", rating: 4.9, reviews: 16 },
  { id: "exchange-maria", name: "Мария Смирнова", rating: 5, reviews: 8 },
  { id: "exchange-dmitry", name: "Дмитрий Волков", rating: 4.7, reviews: 11 },
  { id: "exchange-elena", name: "Елена Ким", rating: 4.9, reviews: 6 },
];

const lots: Record<string, ChatLot> = {
  laptop: { id: "chat-laptop", title: "Ноутбук ASUS Zenbook", image: "/images/offers/laptop.png", cost: 31_000, status: "ACTIVE" },
  camera: { id: "chat-camera", title: "Камера Fujifilm X-T30", image: "/images/offers/camera.png", cost: 28_000, status: "ACTIVE" },
  tripod: { id: "chat-tripod", title: "Штатив для камеры", image: "/images/offers/tripod.png", cost: 3_000, status: "ACTIVE" },
  lamp: { id: "chat-lamp", title: "Настольная лампа", image: "/images/discovery/lamp.png", cost: 4_200, status: "DELETED" },
  plant: { id: "chat-plant", title: "Монстера в кашпо", image: "/images/discovery/plant.png", cost: 3_500, status: "ARCHIVED" },
  coffee: { id: "chat-coffee", title: "Кофемашина De’Longhi", image: "/images/profile/coffee.svg", cost: 24_000, status: "COMPLETED" },
  chair: { id: "chat-chair", title: "Кресло для чтения", image: "/images/discovery/chair.png", cost: 15_500, status: "MODERATION" },
  headphones: { id: "chat-headphones", title: "Наушники Sony WH-1000XM4", image: "/images/discovery/headphones.png", cost: 18_000, status: "IN_EXCHANGE" },
  sneakers: { id: "chat-sneakers", title: "Кроссовки New Balance", image: "/images/discovery/sneakers.png", cost: 7_900, status: "ACTIVE" },
  vintage: { id: "chat-vintage", title: "Кресло Mid-century", image: "/images/discovery/mid-century.png", cost: 12_500, status: "ACTIVE" },
};

function proposal(
  direction: ChatOffer["direction"],
  status: ChatOffer["status"],
  own: ChatLot[],
  other: ChatLot[],
  partnerConfirmed = false,
): ChatOffer {
  return {
    direction, status, myLots: own, partnerLots: other,
    selfConfirmed: status === "completed", partnerConfirmed: status === "completed" || partnerConfirmed,
  };
}

type Example = {
  id: string;
  partner: ChatPartner;
  lot: ChatLot;
  notes: [string, string, string];
  offer?: ChatOffer;
  unread?: boolean;
  reply?: string;
};

const examples: Example[] = [
  {
    id: "zenbook", partner: partners[0], lot: lots.laptop, unread: true,
    notes: ["Здравствуйте! Ноутбук ещё доступен?", "Здравствуйте! Да, ноутбук в наличии. Пользовались им бережно, зарядка в комплекте.", "Как выглядит крышка? Можно посмотреть фото поближе?"],
    reply: "Спасибо! Посмотрю и напишу, когда смогу встретиться.",
  },
  {
    id: "fujifilm", partner: partners[1], lot: lots.camera, unread: true,
    notes: ["Добрый день! У камеры есть ремешок и зарядка?", "Да, всё сохранилось. Могу также прислать фотографии камеры.", "Отправила предложение с двумя лотами. Посмотрите, пожалуйста."],
    offer: proposal("incoming", "pending", [lots.camera], [lots.vintage, lots.tripod]),
    reply: "Спасибо! Если нужно, пришлю дополнительные фото своего лота.",
  },
  {
    id: "new-balance", partner: partners[2], lot: lots.sneakers,
    notes: ["Здравствуйте! Подскажите, какая длина стельки?", "Около 27 сантиметров. Отправил вам предложение с камерой.", "Посмотрю предложение вечером, спасибо!"],
    offer: proposal("outgoing", "pending", [lots.camera], [lots.sneakers]),
    reply: "Договорились, спасибо за уточнение!",
  },
  {
    id: "mid-century", partner: partners[3], lot: lots.vintage,
    notes: ["Кресло можно забрать в выходные?", "Да, в субботу после обеда.", "Договорились. Напишите, когда будете выезжать."],
    offer: proposal("incoming", "accepted", [lots.camera], [lots.vintage]),
    reply: "Хорошо, буду на связи.",
  },
  {
    id: "travel-kit", partner: partners[0], lot: lots.tripod, unread: true,
    notes: ["Давайте встретимся у выхода из метро?", "Да, удобно. Буду в 18:30.", "Спасибо за встречу! Я уже подтвердил обмен."],
    offer: proposal("outgoing", "accepted", [lots.camera], [lots.tripod], true),
  },
  {
    id: "reading-chair", partner: partners[3], lot: lots.chair,
    notes: ["Можно узнать ширину кресла?", "Ширина 72 сантиметра.", "Спасибо! Подожду, пока лот снова появится в каталоге."],
    reply: "Сообщу, когда лот будет опубликован.",
  },
  {
    id: "sony", partner: partners[2], lot: lots.headphones,
    notes: ["Наушники ещё можно обменять?", "Я уже договорился о встрече с другим участником.", "Понял, спасибо! Если планы изменятся, напишите."],
  },
  {
    id: "plant", partner: partners[1], lot: lots.plant,
    notes: ["Монстеру можно забрать в среду?", "Да, если ещё будет свободна.", "Спасибо за ответ!"],
  },
  {
    id: "desk-lamp", partner: partners[3], lot: lots.lamp,
    notes: ["Какой высоты лампа?", "Около сорока сантиметров.", "Понял, спасибо!"],
  },
  {
    id: "coffee-machine", partner: partners[0], lot: lots.coffee,
    notes: ["Можете рассказать, когда последний раз чистили кофемашину?", "Чистил её на прошлой неделе.", "Хорошо, благодарю."],
  },
  {
    id: "camera-cancelled", partner: partners[2], lot: lots.camera,
    notes: ["Удобно встретиться в пятницу?", "В пятницу, к сожалению, не получится.", "Тогда отменю предложение. Спасибо, что предупредили."],
    offer: proposal("outgoing", "cancelled", [lots.tripod], [lots.camera]),
  },
  {
    id: "chair-rejected", partner: partners[1], lot: lots.vintage,
    notes: ["Могу предложить камеру в обмен на кресло.", "Спасибо! Я пока ищу наушники.", "Понимаю, удачи с обменом!"],
    offer: proposal("outgoing", "rejected", [lots.camera], [lots.vintage]),
  },
  {
    id: "exchange-completed", partner: partners[1], lot: lots.laptop,
    notes: ["Возьмите, пожалуйста, зарядное устройство на встречу.", "Конечно, уже положил в сумку.", "Спасибо за обмен, всё отлично!"],
    offer: proposal("outgoing", "completed", [lots.camera, lots.tripod], [lots.laptop]),
  },
];

const firstMessageTime = Date.UTC(2026, 11, 2, 5, 30);

export const initialChats: Chat[] = examples.map(({ notes, unread, ...example }, index) => {
  const start = firstMessageTime - index * 3_600_000;
  const messages = notes.map((text, position): ChatMessage => ({
    id: `${example.id}-${position}`,
    author: position === 1 ? "self" : "partner",
    text,
    at: start + position * 120_000,
    photos: [],
  }));

  if (example.id === "zenbook") {
    messages.push({
      id: "zenbook-photos", author: "self", text: "Вот фотографии корпуса и комплекта.",
      at: start + 360_000,
      photos: [
        { id: "laptop-body", source: "/images/offers/laptop.png" },
        { id: "laptop-closeup", source: "/images/chats/laptop-detail.png" },
      ],
    });
  }

  return { ...example, messages, readThrough: unread ? start : start + 360_000 };
});

export function getChatPartner(id: string): ChatPartner | undefined {
  return partners.find((partner) => partner.id === id);
}

export function getChatLot(id: string) {
  const lot = Object.values(lots).find((item) => item.id === id);
  const partner = examples.find((example) => example.lot.id === id)?.partner ?? partners[0];

  return lot ? { lot, partner } : undefined;
}

export function getPartnerLots(id: string) {
  return Object.values(lots).filter((lot) => lot.status === "ACTIVE" && getChatLot(lot.id)?.partner.id === id);
}
