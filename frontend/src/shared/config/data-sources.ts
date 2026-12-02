type DataSource = "mock" | "api";

export const dataSources: Readonly<Record<"offers" | "notifications" | "reviews", DataSource>> = {
  offers: "api",
  notifications: "api",
  reviews: "api",
};
