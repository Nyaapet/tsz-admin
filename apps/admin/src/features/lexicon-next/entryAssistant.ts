import { readSnapshot, writeSnapshot } from "@tsz/shared/recovery";
import type { NextPublicationIssue } from "@tsz/types";

export type EntryAssistantLocale = "en-GB" | "en-US";

// The installed shared package may predate F1. Keep its method optional until
// Admin pins the shared release that exports the task types and client.
export type StartEntryAssistant = (
  entryId: string,
  input: {
    request_id: string;
    base_revision: number;
    target_locale: EntryAssistantLocale;
    medium_locale: string;
  }
) => Promise<unknown>;

export interface EntryAssistantRetry {
  request_id: string;
  base_revision: number;
}
export type EntryAssistantIssue = NextPublicationIssue & {
  sense_id?: string;
  sentence_id?: string;
  variant_id?: string;
  target_locale?: EntryAssistantLocale;
  translation_id?: string;
  review_item_id?: string;
  content_version?: string;
};

export type ConfirmReviewItem = (
  entryId: string,
  reviewItemId: string,
  input: EntryAssistantRetry & { content_version: string }
) => Promise<{
  review_item_id: string;
  content_version: string;
  confirmed: boolean;
}>;

export function isSentenceReviewIssue(issue: NextPublicationIssue) {
  return (
    issue.field === "sentence_usage_review" ||
    issue.field === "sentence_translation_review"
  );
}
export interface EntryAssistantTask {
  task_id: string;
  entry_id: string;
  base_revision: number;
  target_locale: EntryAssistantLocale;
  medium_locale: string;
  status:
    | "queued"
    | "running"
    | "needs_review"
    | "needs_attention"
    | "ready"
    | "failed"
    | "conflict";
  stage:
    "generate" | "semantic_review" | "audio" | "save" | "publication_check";
  audio_ready: number;
  audio_total: number;
  issues: EntryAssistantIssue[];
}

export interface EntryAssistantRequests {
  startEntryTask?: StartEntryAssistant;
  confirmReviewItem?: ConfirmReviewItem;
  getEntryTask?: (
    entryId: string,
    signal?: AbortSignal
  ) => Promise<{ task: EntryAssistantTask | null }>;
  retryEntryTask?: (
    entryId: string,
    taskId: string,
    input: EntryAssistantRetry
  ) => Promise<EntryAssistantTask>;
}

export function isEntryAssistantActive(task?: EntryAssistantTask | null) {
  return task?.status === "queued" || task?.status === "running";
}

export function canRetryEntryAssistantTask(
  task: EntryAssistantTask,
  currentRevision: number
) {
  return (
    (task.status === "needs_review" && task.base_revision < currentRevision) ||
    task.status === "failed" ||
    task.status === "conflict" ||
    (task.status === "needs_attention" &&
      (task.stage === "save" ||
        task.stage === "audio" ||
        task.stage === "publication_check"))
  );
}

export function isEntryAssistantLocale(
  locale: string
): locale is EntryAssistantLocale {
  return locale === "en-GB" || locale === "en-US";
}

type StartInput = Parameters<StartEntryAssistant>[1];

export function readPendingAssistantStart(key: string, medium: string) {
  try {
    const input = readSnapshot<StartInput>(key, sessionStorage)?.value;
    if (
      input &&
      input.medium_locale === medium &&
      isEntryAssistantLocale(input.target_locale) &&
      typeof input.request_id === "string" &&
      Number.isSafeInteger(input.base_revision) &&
      input.base_revision > 0
    )
      return input;
  } catch {
    // The open editor keeps the same command in memory if storage is blocked.
  }
}

export function readPendingAssistantRetry(key: string) {
  try {
    const input = readSnapshot<EntryAssistantRetry>(key, sessionStorage)?.value;
    if (
      input &&
      typeof input.request_id === "string" &&
      Number.isSafeInteger(input.base_revision) &&
      input.base_revision > 0
    )
      return input;
  } catch {
    // The open editor also keeps an unconfirmed retry in memory.
  }
}

export function storePendingAssistantCommand(
  key: string,
  input?: EntryAssistantRetry
) {
  try {
    if (input) writeSnapshot(key, 1, input, sessionStorage);
    else sessionStorage.removeItem(key);
  } catch {
    // The open editor keeps the same command in memory if storage is blocked.
  }
}
