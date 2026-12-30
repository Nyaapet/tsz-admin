import type { WordlistManagementQuery } from "@tsz/types";

export const initialReviewQuery = {
  page: 1,
  page_size: 20,
  review_state: "pending",
  include_stats: true
} satisfies WordlistManagementQuery;

export const reviewQueueKey = (
  adminId: string,
  query: WordlistManagementQuery
) => ["admin-wordlists", adminId, "review-queue", query] as const;
