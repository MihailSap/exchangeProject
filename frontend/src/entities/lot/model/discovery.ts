export type CatalogItem = {
  id: string;
  title: string;
  description: string;
  category: string;
  categoryId: string;
  region: string;
  image: string;
  cost: number;
  type: "PRODUCT" | "SERVICE";
  delivery: "DELIVERY" | "PICKUP" | "BOTH";
  rating: number | null;
  publishedAt: string;
  recommended: boolean;
};
