export type LotEstimateData = { recommended: number; minimum: number; maximum: number };

export function pricePosition(price: number, estimate: LotEstimateData): number {
  const range = estimate.maximum - estimate.minimum;

  return range === 0 ? 50 : Math.min(98, Math.max(2, 26.64 + ((price - estimate.minimum) / range) * 46.72));
}
export function priceVerdict(price: number, estimate: LotEstimateData): string {
  if (price < estimate.minimum) return "Ваша оценка ниже рынка";

  if (price > estimate.maximum) return "Ваша оценка выше рынка";

  return "Ваша оценка в рынке";
}
