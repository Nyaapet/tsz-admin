export type PrivateReviewState =
  | "draft"
  | "submitted"
  | "returned"
  | "approved"
  | "published"
  | "withdrawn"
  | "superseded";
export type WithdrawalScope = "ordinary" | "combination" | "structure";

export interface ReviewSource {
  entry_id: string;
  publication_id: string;
  pos_id: string;
  meaning_id: string;
  definition_id: string;
  form_id: string;
}
export interface ReviewCandidate {
  spelling: string;
  definition: string;
  source: ReviewSource;
  structure_id: string | null;
  structure_text: string | null;
  distractor: boolean;
}
export interface ReviewTarget {
  target_entry_id: string;
  structure_id: string;
}
export interface ReviewSelection extends ReviewTarget {
  distractor_definition_ids: string[];
}
export interface ReviewOption {
  source: ReviewSource;
  spelling: string;
  definition: string;
  fingerprint: string;
  level: string;
  dictionary_meaning: { dataset_id: number; source_key: string; index: number };
  dataset_version: string;
  source_locator: string;
  translations: string[];
  glosses: string[];
  synset: string | null;
  synset_gloss: string | null;
}
export interface ReviewMaterial {
  selection: ReviewSelection;
  prompt: string;
  start: number;
  end: number;
  correct: [ReviewOption, ReviewOption];
  distractors: [ReviewOption, ReviewOption];
  catalog_revision: number[];
  formal_revision: string | null;
}
export interface ExclusionPair {
  target_definition_id: string;
  distractor_definition_id: string;
  reason: string;
}
export interface ReviewProposal {
  pairs: ExclusionPair[];
  coverage: string;
  topic: string;
}
export interface ReviewInspection {
  material_hash: string;
  material: ReviewMaterial;
}
export interface ReviewTask {
  target: ReviewTarget;
  prompt: string;
  definitions: string[];
}
export interface ReviewScan {
  entry_count: number;
  unit_count: number;
  eligible_count: number;
  automatic_count: number;
  reviewed_count: number;
  tasks: ReviewTask[];
  deferred: ReviewTask[];
  gaps: Record<string, number>;
  existing_count: number;
  work_seconds: number;
}
export interface SuggestedQuestion extends ReviewInspection {
  coverage: string;
  topic: string | null;
  signals: string[];
}
export interface ReviewRecommendations {
  suggestions: SuggestedQuestion[];
  rejections: Record<string, number>;
}
export interface ReviewChanges {
  coverage: boolean;
  topic: boolean;
  pairs: number[];
}
export type RecommendationFeedback =
  | { action: "feedback"; kind: "defer" | "resume"; target: ReviewTarget }
  | {
      action: "feedback";
      kind: "dispute" | "unrelated";
      target: ReviewTarget;
      definition_id: string;
      selection: ReviewSelection;
      material_hash: string;
    };
export interface PrivateReview extends ReviewInspection {
  changes?: ReviewChanges;
  id: string;
  revision: number;
  state: PrivateReviewState;
  proposal: ReviewProposal;
  review_comment?: string;
  withdrawal_reason?: string;
  can_escalate_withdrawal?: boolean;
}
export interface ReviewSummary {
  id: string;
  revision: number;
  prompt: string;
  state: PrivateReviewState;
  created_at: string;
  reviewer_name: string | null;
  blocked: "structure" | "combination" | null;
  disputed?: boolean;
  selection: ReviewSelection;
}
export interface ReviewWorkspace {
  owner: boolean;
  reviewers: { id: string; display_name: string }[];
  items: ReviewSummary[];
  recommendations_enabled?: boolean;
}
type Change = { id: string; revision: number };
export type ReviewAction =
  | ({
      action: "save";
      previous_id?: string;
      recommended?: boolean;
      work_seconds?: number;
      selection: ReviewSelection;
      material_hash: string;
    } & ReviewProposal)
  | ({ action: "submit"; reviewer_id: string } & Change)
  | ({
      action: "approve";
      work_seconds?: number;
      comment: string;
      confirmed_pairs: ExclusionPair[];
      material_hash: string;
    } & Change)
  | ({
      action: "return";
      comment: string;
      dispute_definition_id?: string;
      work_seconds?: number;
    } & Change)
  | ({
      action: "publish";
      clear_blocks?: string[];
      clear_disputes?: boolean;
    } & Change)
  | ({ action: "withdraw"; scope: WithdrawalScope; reason: string } & Change);
export type PrivateReviewCommand =
  | { action: "workspace" }
  | { action: "scan" }
  | { action: "recommend"; target: ReviewTarget }
  | {
      action: "replace";
      selection: ReviewSelection;
      material_hash: string;
      keep_definition_id: string;
      excluded: string[];
    }
  | (RecommendationFeedback & { request_id: string })
  | { action: "catalog" }
  | { action: "inspect"; selection: ReviewSelection }
  | { action: "read"; id: string }
  | (ReviewAction & { request_id: string });
