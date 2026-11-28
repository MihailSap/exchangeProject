export const CATALOG_VIEWPORTS = { tabletMax: 1100, wideMin: 1600 } as const;
export type CatalogPageSize = 4 | 6 | 8;

export function getCatalogPageSize(width: number): CatalogPageSize {
  if (width <= CATALOG_VIEWPORTS.tabletMax) return 4;

  if (width < CATALOG_VIEWPORTS.wideMin) return 6;

  return 8;
}
