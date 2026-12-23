export type ChatLotStatus =
  | "ACTIVE" | "ARCHIVED" | "DELETED" | "COMPLETED" | "MODERATION" | "IN_EXCHANGE"
  | "DRAFT" | "REJECTED" | "HIDDEN";

export type ChatLot = {
  id: string;
  title: string;
  image?: string;
  cost?: number;
  status: ChatLotStatus;
};

export type ChatPartner = {
  id: string;
  name: string;
  avatar?: string;
  rating: number | null;
  reviews: number;
};

export type ChatPhoto = { id: string; source: Blob | string };
export type ChatMessage = {
  id: string;
  author: "self" | "partner" | "system";
  text: string;
  at: number;
  photos: ChatPhoto[];
  readAt?: number;
  incoming?: boolean;
};

export type ChatOffer = {
  reference?: number;
  direction: "incoming" | "outgoing";
  status: "pending" | "accepted" | "cancelled" | "rejected" | "completed";
  myLots: ChatLot[];
  partnerLots: ChatLot[];
  selfConfirmed: boolean;
  partnerConfirmed: boolean;
};

export type Chat = {
  id: string;
  partner: ChatPartner;
  lot: ChatLot;
  messages: ChatMessage[];
  unreadTotal?: number;
  lastMessage?: ChatMessage;
  canSend?: boolean;
  ownsLot?: boolean;
  archived?: boolean;
  offerIds?: number[];
  offer?: ChatOffer;
};

export type ChatAction = "accept" | "reject" | "cancel" | "confirm" | "fail";
