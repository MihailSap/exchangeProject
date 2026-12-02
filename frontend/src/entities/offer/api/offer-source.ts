import { getLocalOfferPage } from "./local-offer-api";
import { getOfferPage } from "./offer-api";
import { localOfferPath, offerPath, readLocalOfferId } from "../model/offer";

import type { OfferStatus } from "../model/offer";

import { dataSources } from "@/src/shared/config/data-sources";

export const serverOffers = dataSources.offers === "api";

export function readOfferRouteId(segment: string): number | null {
  if (!serverOffers) return readLocalOfferId(segment);

  const id = Number(segment);

  return /^[1-9]\d*$/.test(segment) && Number.isSafeInteger(id) ? id : null;
}

export function configuredOfferPath(id: number, status: OfferStatus): string {
  return serverOffers ? offerPath(id, status) : localOfferPath(id, status);
}

export function loadOfferPage(viewerId: number, query: Parameters<typeof getOfferPage>[0], page: number) {
  return serverOffers ? getOfferPage(query, page) : getLocalOfferPage(viewerId, query, page);
}
