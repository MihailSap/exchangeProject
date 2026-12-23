import { getOfferPage } from "./offer-api";
import { offerPath } from "../model/offer";

export const configuredOfferPath = offerPath;

export function readOfferRouteId(segment: string): number | null {
  const id = Number(segment);

  return /^[1-9]\d*$/.test(segment) && Number.isSafeInteger(id) ? id : null;
}

export function loadOfferPage(_viewerId: number, query: Parameters<typeof getOfferPage>[0], page: number) {
  return getOfferPage(query, page);
}
