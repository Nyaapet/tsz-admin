import type { HttpClient } from "./http";
import { ClientResponseError } from "@nyaapet/tsz-frontend-core/api-client";

export type LookupIssueCategory =
  "missing_word" | "missing_meaning" | "definition" | "example" | "audio";

export type LookupIssueStatus =
  "pending" | "in_progress" | "verification" | "resolved" | "rejected";

export interface LookupIssue {
  id: string;
  category: LookupIssueCategory;
  status: LookupIssueStatus;
  revision: number;
  term?: string | null;
  headword?: string | null;
  entry_id?: string | null;
  publication_id?: string | null;
  resolution_publication_id?: string | null;
  verified_at?: string | null;
  target_id?: string | null;
  assignee_id?: string | null;
  reason?: string | null;
  report_count: number;
  created_at: string;
  updated_at: string;
}

export interface LookupIssueQuery {
  category?: LookupIssueCategory;
  status?: LookupIssueStatus;
  assignee_id?: string;
  page?: number;
  page_size?: number;
}

export interface LookupIssueUpdate {
  expected_revision: number;
  status: LookupIssueStatus;
  reason: string;
  assignee_id?: string;
  publication_id?: string;
}

export interface LookupIssueList {
  items: LookupIssue[];
  pagination: {
    total: number;
    total_pages: number;
    page: number;
    page_size: number;
  };
}

function validIssue(value: LookupIssue): boolean {
  return (
    !!value &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    [
      "missing_word",
      "missing_meaning",
      "definition",
      "example",
      "audio"
    ].includes(value.category) &&
    ["pending", "in_progress", "verification", "resolved", "rejected"].includes(
      value.status
    ) &&
    Number.isSafeInteger(value.revision) &&
    value.revision > 0 &&
    [
      value.term,
      value.entry_id,
      value.publication_id,
      value.target_id,
      value.assignee_id,
      value.reason
    ].every((field) => field == null || typeof field === "string") &&
    Number.isSafeInteger(value.report_count) &&
    value.report_count >= 0 &&
    typeof value.created_at === "string" &&
    typeof value.updated_at === "string"
  );
}

export function createLookupIssuesEndpoints(http: HttpClient) {
  return {
    async list(query: LookupIssueQuery) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const result = await http.get<LookupIssueList>(
        `/lexicon-next/lookup-issues?${params}`
      );
      const pagination = result?.pagination;
      if (
        !Array.isArray(result?.items) ||
        !result.items.every(validIssue) ||
        !pagination ||
        ![pagination.page, pagination.page_size].every(
          (value) => Number.isSafeInteger(value) && value > 0
        ) ||
        ![pagination.total, pagination.total_pages].every(
          (value) => Number.isSafeInteger(value) && value >= 0
        )
      )
        throw new ClientResponseError("查词问题响应不符合接口契约");
      return result;
    },
    async update(id: string, input: LookupIssueUpdate) {
      const result = await http.patch<LookupIssue>(
        `/lexicon-next/lookup-issues/${encodeURIComponent(id)}`,
        input
      );
      if (!validIssue(result) || result.id !== id)
        throw new ClientResponseError("查词问题响应不符合接口契约");
      return result;
    }
  };
}
