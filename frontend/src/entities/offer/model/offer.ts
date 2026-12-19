export const pendingOfferStatuses = ["SENT", "VIEWED"] as const;
export const acceptedOfferStatuses = ["ACCEPTED", "HALF_COMPLETED"] as const;
export const archiveOfferStatuses = ["COMPLETED", "CANCELLED", "REJECTED"] as const;

export type OfferStatus = typeof pendingOfferStatuses[number] | typeof acceptedOfferStatuses[number] | typeof archiveOfferStatuses[number];
export type OfferDirection = "INCOMING" | "OUTGOING";
export type OfferAction = "accept" | "reject" | "cancel" | "complete" | "fail";
export type Offer = {
  id: number;
  initiatorId: number;
  recipientId: number;
  targetLotId: number;
  offeredLotIds: number[];
  status: OfferStatus;
  hasMessage: boolean;
  createdAt?: string;
  completedAt?: string;
  respondedAt?: string;
  closedAt?: string;
};

export type OfferReference = { id: number; label: string };
export type ServerOffer = Offer & {
  server: {
    initiator: OfferReference;
    recipient: OfferReference;
    target: OfferReference;
    offered: OfferReference[];
    message: string | null;
    initiatorCompleted: boolean;
    recipientCompleted: boolean;
  };
};

export function offerDirection(offer: Offer, userId: number): OfferDirection | null {
  if (offer.initiatorId === userId) return "OUTGOING";

  if (offer.recipientId === userId) return "INCOMING";

  return null;
}

export function offerStage(status: OfferStatus) {
  if (status === "CANCELLED" || status === "REJECTED") return "closed";

  if (status === "ACCEPTED" || status === "HALF_COMPLETED" || status === "COMPLETED") return "success";

  return "pending";
}

export function offerPath(id: number | string, status: OfferStatus): string {
  const stage = offerStage(status);

  return stage === "pending" ? `/offers/${id}` : `/offers/${id}/${stage}`;
}

export function localOfferPath(id: number, status: OfferStatus): string {
  return offerPath(`o-${id}`, status);
}

export function readLocalOfferId(segment: string): number | null {
  const id = Number(segment.slice(2));

  return /^o-[1-9]\d*$/.test(segment) && Number.isSafeInteger(id) ? id : null;
}

export function offerReferenceLinks(offer: Offer, viewerId: number) {
  const partnerId = offer.initiatorId === viewerId ? offer.recipientId : offer.initiatorId;

  return {
    partner: `/users/${partnerId}`,
    lot: (id: string) => `/lots/${id}`,
  };
}

export function offerResultDate(offer: Offer) {
  if (offer.status === "COMPLETED") return offer.completedAt;

  if (offer.status === "REJECTED") return offer.closedAt ?? offer.respondedAt;

  if (offer.status === "CANCELLED") return offer.closedAt;
}
