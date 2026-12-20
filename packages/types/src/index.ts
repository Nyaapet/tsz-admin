export * from "@nyaapet/tsz-frontend-core/types";
export type {
  NextSentenceReferencingEntries,
  NextSentenceReferencingEntry
} from "./sentence-referencing-entries";
export type {
  FormField,
  FormAssistantInput,
  FormAssistantResponse
} from "./form-assistant";
export type {
  NextFollowAlongReadiness,
  NextPublicationPreviewWithReadiness
} from "./publication-readiness";
export type {
  ExampleValue,
  NextExampleOptions,
  ExampleAssistantInput,
  ExampleAssistantResponse
} from "./example-assistant";
export type * from "./private-reviews";

// 兼容锁定的 frontend-core 0.3.11 和尚未提供在线状态的 API。
import type * as Core from "@nyaapet/tsz-frontend-core/types";
export interface AdminUser extends Core.AdminUser {
  is_online?: boolean;
}
export interface AdminUserListQuery extends Core.AdminUserListQuery {
  is_online?: boolean;
}
export interface AdminUserListResponse extends Core.AdminUserListResponse {
  items: AdminUser[];
  online_count?: number;
}
