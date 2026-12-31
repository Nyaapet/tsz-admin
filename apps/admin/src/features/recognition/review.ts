import type {
  RecognitionDraft,
  RecognitionItem,
  RecognitionDecision
} from "@tsz/types";
export const emptyChecks = {
  usage_confirmed: false,
  unique_confirmed: false,
  locale_confirmed: false,
  credible: [] as number[]
};
export type Checks = typeof emptyChecks;
export function isReviewReady(v: Checks) {
  return (
    v.usage_confirmed &&
    v.unique_confirmed &&
    v.locale_confirmed &&
    new Set(v.credible).size >= 2 &&
    v.credible.every((x) => Number.isInteger(x) && x >= 0 && x < 3)
  );
}
export function initialDraft(item: RecognitionItem): RecognitionDraft {
  return (
    item.draft ?? {
      category: item.source.category,
      short_definition: item.source.default_label,
      us_sentence: "",
      gb_sentence: "",
      common_text: false,
      standalone_gloss: false,
      distractors: []
    }
  );
}

export function substitute(text: string, target: string, peer: string) {
  if (!target || !peer) return null;
  const words = Array.from(text.matchAll(/[\p{L}'’-]+/gu)).filter(
    ([w]) => w.toLowerCase() === target.toLowerCase()
  );
  const hit = words[0];
  if (words.length !== 1 || !hit || hit.index === undefined) return null;
  const replacement =
    hit.index === 0 ? peer.charAt(0).toUpperCase() + peer.slice(1) : peer;
  return (
    text.slice(0, hit.index) +
    replacement +
    text.slice(hit.index + hit[0].length)
  );
}
export function hasValidTarget(
  us: string,
  gb: string,
  word: string,
  britishWord: string
) {
  return (
    substitute(us, word, word) !== null &&
    substitute(gb, britishWord, britishWord) !== null
  );
}
export function substitutions(
  form: RecognitionDraft,
  item: RecognitionItem,
  idx: number
) {
  const peer = form.distractors[idx];
  if (!peer) return [];
  const { word, british_word } = item.source;
  return Array.from(
    new Set([
      substitute(form.us_sentence, word, peer.word),
      substitute(form.gb_sentence, british_word, peer.british_word)
    ])
  );
}
export function corrected(item: RecognitionItem, form: RecognitionDraft) {
  if (!item.requires_correction || !item.draft) return true;
  const key = (d: RecognitionDraft) =>
    JSON.stringify([
      d.us_sentence.trim().toLowerCase().replace(/\s+/g, " "),
      d.gb_sentence.trim().toLowerCase().replace(/\s+/g, " "),
      d.short_definition,
      d.distractors.map((x) => x.id).sort()
    ]);
  return key(form) !== key(item.draft);
}

type BatchStep = Pick<
  import("@tsz/types").RecognitionBatch,
  | "queued"
  | "running"
  | "prepared"
  | "pool_ready"
  | "group_ready"
  | "group_failed"
  | "group_total"
>;
export function didAdvance(current: BatchStep, next: BatchStep) {
  return (
    current.prepared !== next.prepared ||
    current.group_total !== next.group_total ||
    current.group_ready !== next.group_ready ||
    current.group_failed !== next.group_failed ||
    current.pool_ready !== next.pool_ready ||
    current.queued !== next.queued ||
    current.running !== next.running
  );
}

const grades = ["Pre-A1", "A1", "A2", "B1", "B2", "C1", "C2"];
export function higherSource(target: string, peer: string) {
  return grades.indexOf(peer) > grades.indexOf(target);
}
export function gradeReviewed(
  target: string,
  peers: string[],
  credible: number[]
) {
  return (
    grades.includes(target) &&
    peers.every(
      (level, index) =>
        grades.includes(level) &&
        (!higherSource(target, level) || credible.includes(index))
    )
  );
}

export function canStage(rows: RecognitionDecision[], id: string) {
  return rows.length < 50 || rows.some((x) => x.item_id === id);
}
export function stagedFor(
  rows: RecognitionDecision[],
  item: Pick<RecognitionItem, "id" | "revision">
) {
  return rows.find(
    (x) => x.item_id === item.id && x.revision === item.revision
  );
}
export function canRunScope(
  entry: string | undefined,
  id: string,
  created: { entry?: string; id: string } | undefined
) {
  return !entry || (created?.entry === entry && created.id === id);
}
export function previousPage(page: number, length: number) {
  return length === 0 ? Math.max(1, page - 1) : page;
}
