export interface RecognitionPeer {
  id: string;
  entry_id: string;
  word: string;
  british_word: string;
  definition: string;
  level: string;
}
export interface RecognitionSource {
  id: string;
  entry_id: string;
  publication_id: string;
  meaning_id: string;
  entry_level: string;
  level: string;
  pos: string;
  word: string;
  british_word: string;
  definitions: string[];
  english: string[];
  equivalents: string[];
  other_meanings: string[];
  conflicts: string[];
  category: string;
  context_only: boolean;
  default_label: string;
  examples: {
    sentence_id: string;
    variant_id: string;
    locale: string;
    text: string;
    level: string;
  }[];
}
export interface RecognitionDraft {
  category: string;
  short_definition: string;
  us_sentence: string;
  gb_sentence: string;
  common_text: boolean;
  standalone_gloss: boolean;
  distractors: RecognitionPeer[];
}
export interface RecognitionBatch {
  id: string;
  created_at: string;
  level: string | null;
  use_ai: boolean;
  paused: boolean;
  prepared: number;
  pool_ready: boolean;
  gap_only: boolean;
  group_total: number;
  group_ready: number;
  group_failed: number;
  total: number;
  queued: number;
  running: number;
  review: number;
  approved: number;
  failed: number;
  stale: number;
}
export interface RecognitionOverview {
  remaining: number;
  ai_available: boolean;
  categories: string[];
  levels: {
    level: string;
    words: number;
    meanings: number;
    ready: number;
    conflicts: number;
  }[];
  batches: RecognitionBatch[];
}
export interface RecognitionItem {
  id: string;
  batch_id: string;
  revision: number;
  source: RecognitionSource;
  status: string;
  draft: RecognitionDraft | null;
  issues: string[];
  note: string;
  stale: boolean;
  requires_correction: boolean;
  can_edit: boolean;
  can_approve: boolean;
}
export interface RecognitionDecision {
  item_id: string;
  revision: number;
  draft?: RecognitionDraft;
  usage_confirmed?: boolean;
  locale_confirmed?: boolean;
  unique_confirmed?: boolean;
  credible?: number[];
}
export type RecognitionAction = "save" | "approve" | "reject" | "withdraw";
export interface RecognitionReview {
  request_id: string;
  action: RecognitionAction;
  items: RecognitionDecision[];
  auto_publish?: boolean;
  note?: string;
}
export interface RecognitionCreate {
  gap_only?: boolean;
  grammar_only?: boolean;
  entry_ids?: string[];
  request_id: string;
  level?: string;
  levels?: string[];
  entry_id?: string;
  limit: number;
  use_ai: boolean;
}
export interface RecognitionPage {
  total: number;
  items: RecognitionItem[];
}
