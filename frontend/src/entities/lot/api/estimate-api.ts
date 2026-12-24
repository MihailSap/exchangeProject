import type { Lot } from "../model/lot";

import { apiRequest, ApiError } from "@/src/shared/api/client";
import { isRecord } from "@/src/shared/lib/validation";

const sources = ["SITE", "HYBRID", "WEB", "INSUFFICIENT"] as const;
const aiStatuses = ["USED", "UNCONFIGURED", "UNAVAILABLE", "NOT_REQUESTED"] as const;
const searchStatuses = ["NOT_REQUIRED", "USED", "NO_VERIFIED_RESULTS", "UNAVAILABLE", "NOT_ATTEMPTED"] as const;

type ExternalSource = { title: string; url: string; price: number };

type EstimateMeta = {
  sampleCount: number;
  internalSampleCount: number;
  externalSampleCount: number;
  source: (typeof sources)[number];
  aiStatus: (typeof aiStatuses)[number];
  searchStatus: (typeof searchStatuses)[number];
  product: string;
  characteristics: string[];
  condition: string;
  explanation: string;
  externalSources: ExternalSource[];
};

export type LotEstimateResult = EstimateMeta & (
  | { recommended: number; minimum: number; maximum: number }
  | { recommended: null; minimum: null; maximum: null }
);

export type LotEstimateInput = {
  categoryId: number;
  region: string;
  type: Lot["type"];
  title: string;
  description: string;
  lotId?: number;
  photoIds: number[];
  photos: File[];
};

function invalid(): never {
  throw new ApiError("Сервер вернул некорректную оценку стоимости", 502);
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 99_999_999.99;
}

function member<T extends string>(value: unknown, options: readonly T[]): value is T {
  return options.some((option) => option === value);
}

function parseSource(value: unknown): ExternalSource {
  if (!isRecord(value) || typeof value.title !== "string" || !value.title.trim() || typeof value.url !== "string" || !isPrice(value.price)) return invalid();

  try {
    const url = new URL(value.url);
    if (url.protocol !== "https:" || url.username || url.password) return invalid();
  } catch {
    return invalid();
  }

  return { title: value.title, url: value.url, price: value.price };
}

export function parseLotEstimate(payload: unknown): LotEstimateResult {
  const data = isRecord(payload) ? payload.data : null;
  if (!isRecord(data) || !count(data.sampleCount) || !count(data.internalSampleCount) || !count(data.externalSampleCount)
    || data.sampleCount !== data.internalSampleCount + data.externalSampleCount || !member(data.source, sources)
    || !member(data.aiStatus, aiStatuses) || !member(data.searchStatus, searchStatuses) || typeof data.product !== "string"
    || typeof data.condition !== "string" || typeof data.explanation !== "string" || !Array.isArray(data.characteristics)
    || !data.characteristics.every((item): item is string => typeof item === "string") || !Array.isArray(data.externalSources)) return invalid();

  const externalSources = data.externalSources.map(parseSource);
  if (externalSources.length !== data.externalSampleCount) return invalid();

  const meta: EstimateMeta = {
    sampleCount: data.sampleCount, internalSampleCount: data.internalSampleCount, externalSampleCount: data.externalSampleCount,
    source: data.source, aiStatus: data.aiStatus, searchStatus: data.searchStatus, product: data.product,
    characteristics: data.characteristics, condition: data.condition, explanation: data.explanation, externalSources,
  };

  if (data.recommended === null && data.minimum === null && data.maximum === null && data.source === "INSUFFICIENT")
    return { ...meta, recommended: null, minimum: null, maximum: null };

  if (data.source === "INSUFFICIENT" || !isPrice(data.recommended) || !isPrice(data.minimum) || !isPrice(data.maximum)
    || data.minimum > data.recommended || data.recommended > data.maximum || (data.sampleCount < 3 && data.externalSampleCount === 0)) return invalid();

  return { ...meta, recommended: data.recommended, minimum: data.minimum, maximum: data.maximum };
}

export async function estimateLot(input: LotEstimateInput, signal?: AbortSignal): Promise<LotEstimateResult> {
  const { photos, ...details } = input;
  const body = new FormData();
  body.append("request", new Blob([JSON.stringify(details)], { type: "application/json" }));
  photos.forEach((photo) => body.append("photos", photo));

  return parseLotEstimate(await apiRequest("/lots/estimate", {
    method: "POST", authenticated: true, body, signal, fallbackMessage: "Не удалось получить оценку стоимости. Попробуйте позже.",
  }));
}
