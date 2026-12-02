import type { Chat, ChatLot, ChatOffer } from "@/src/entities/chat";
import type { OfferReference, OfferStatus, ServerOffer } from "@/src/entities/offer";

import { linkChatOffer } from "@/src/entities/chat";

const statuses: Record<OfferStatus, ChatOffer["status"]> = {
  SENT: "pending",
  VIEWED: "pending",
  ACCEPTED: "accepted",
  HALF_COMPLETED: "accepted",
  CANCELLED: "cancelled",
  REJECTED: "rejected",
  COMPLETED: "completed",
};

export async function syncOfferConversation(offer: ServerOffer, account: number) {
  const incoming = offer.recipientId === account;
  if (!incoming && offer.initiatorId !== account) throw new Error("У вас нет доступа к предложению.");

  const status = statuses[offer.status];
  const lotStatus = status === "accepted" ? "IN_EXCHANGE" : status === "completed" ? "COMPLETED" : "ACTIVE";
  const member = incoming ? offer.server.initiator : offer.server.recipient;
  const toLot = ({ id, label }: OfferReference): ChatLot => ({ id: String(id), title: label, status: lotStatus });
  const lot = toLot(offer.server.target);
  const items = offer.server.offered.map(toLot);
  const chat: Chat = {
    id: `lot-${lot.id}-${member.id}`,
    lot,
    partner: { id: String(member.id), name: member.label, rating: null, reviews: 0 },
    offer: {
      reference: offer.id,
      direction: incoming ? "incoming" : "outgoing",
      status,
      partnerLots: incoming ? items : [lot],
      myLots: incoming ? [lot] : items,
      selfConfirmed: incoming ? offer.server.recipientCompleted : offer.server.initiatorCompleted,
      partnerConfirmed: incoming ? offer.server.initiatorCompleted : offer.server.recipientCompleted,
    },
    messages: [],
    readThrough: 0,
  };

  await linkChatOffer(account, chat, offer.server.message, offer.createdAt);

  return chat.id;
}
