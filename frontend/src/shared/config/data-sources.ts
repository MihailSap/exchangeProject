type DataSource = "mock" | "api";

export const dataSources: Readonly<Record<"offers" | "notifications" | "reviews" | "complaints", DataSource>> = {
  offers: "api",
  notifications: "api",
  reviews: "api",
  complaints: "mock",
};
