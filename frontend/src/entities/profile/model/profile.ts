import type { ReviewStatistics } from "@/src/shared/api/review-statistics";

export type UserProfile = {
  id: number;
  name: string;
  avatarUrl?: string | null;
  region?: string | null;
  contacts?: string | null;
  emailConfirmed: boolean;
  createdAt?: string;
  review_statistics?: ReviewStatistics;
};
