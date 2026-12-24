import { ClientResponseError } from "@nyaapet/tsz-frontend-core/api-client";
import type {
  PrivateReviewCommand,
  ReviewScan,
  ReviewRecommendations,
  ReviewTask,
  ReviewWorkspace,
  ReviewCandidate,
  ReviewInspection,
  PrivateReview,
  ReviewOption,
  ReviewSelection,
  ReviewSource
} from "@tsz/types";
import type { HttpClient } from "./http";

const states = new Set([
  "draft",
  "submitted",
  "approved",
  "returned",
  "published",
  "withdrawn",
  "superseded"
]);
const text = (value: unknown): value is string =>
  typeof value === "string" && !!value.trim();
function validSource(source: ReviewSource) {
  return (
    source &&
    [
      source.entry_id,
      source.publication_id,
      source.pos_id,
      source.meaning_id,
      source.definition_id,
      source.form_id
    ].every(text)
  );
}
function validSelection(value: ReviewSelection) {
  return (
    value &&
    text(value.structure_id) &&
    text(value.target_entry_id) &&
    Array.isArray(value.distractor_definition_ids) &&
    value.distractor_definition_ids.length === 2 &&
    value.distractor_definition_ids.every(text) &&
    new Set(value.distractor_definition_ids).size === 2
  );
}
function validOption(o: ReviewOption) {
  return (
    o &&
    validSource(o.source) &&
    text(o.spelling) &&
    text(o.definition) &&
    text(o.dataset_version) &&
    text(o.source_locator) &&
    text(o.dictionary_meaning?.source_key) &&
    Number.isSafeInteger(o.dictionary_meaning.index) &&
    o.dictionary_meaning.index >= 0 &&
    Array.isArray(o.glosses) &&
    o.glosses.every(text) &&
    Array.isArray(o.translations) &&
    o.translations.every(text) &&
    (o.synset === null || text(o.synset)) &&
    (o.synset_gloss === null || text(o.synset_gloss))
  );
}
function validInspection(value: ReviewInspection) {
  const m = value?.material;
  if (
    !m ||
    !text(value.material_hash) ||
    !validSelection(m.selection) ||
    !text(m.prompt) ||
    !Number.isInteger(m.start) ||
    !Number.isInteger(m.end) ||
    m.start < 0 ||
    m.start >= m.end ||
    m.end > Array.from(m.prompt).length
  )
    return false;
  return (
    [m.correct, m.distractors].every(
      (rows) =>
        Array.isArray(rows) && rows.length === 2 && rows.every(validOption)
    ) &&
    new Set([...m.correct, ...m.distractors].map((o) => o.source.definition_id))
      .size === 4
  );
}
function validRecord(row: PrivateReview) {
  if (
    !validInspection(row) ||
    !text(row.id) ||
    !Number.isSafeInteger(row.revision) ||
    !states.has(row.state) ||
    !text(row.proposal?.topic) ||
    !text(row.proposal?.coverage) ||
    (row.changes !== undefined &&
      (!row.changes ||
        typeof row.changes.coverage !== "boolean" ||
        typeof row.changes.topic !== "boolean" ||
        !Array.isArray(row.changes.pairs) ||
        !row.changes.pairs.every((n) => count(n) && n < 4))) ||
    (row.can_escalate_withdrawal !== undefined &&
      typeof row.can_escalate_withdrawal !== "boolean") ||
    (row.withdrawal_reason !== undefined && !text(row.withdrawal_reason)) ||
    (row.review_comment !== undefined && !text(row.review_comment))
  )
    return false;
  const pairs = row.proposal.pairs;
  return (
    Array.isArray(pairs) &&
    pairs.length === 4 &&
    row.material.correct.every((a) =>
      row.material.distractors.every((b) =>
        pairs.some(
          (pair) =>
            pair?.target_definition_id === a.source.definition_id &&
            pair.distractor_definition_id === b.source.definition_id &&
            text(pair.reason)
        )
      )
    )
  );
}
function validWorkspace(data: ReviewWorkspace) {
  return (
    typeof data?.owner === "boolean" &&
    (data.recommendations_enabled === undefined ||
      typeof data.recommendations_enabled === "boolean") &&
    Array.isArray(data.reviewers) &&
    data.reviewers.every((r) => text(r?.id) && text(r.display_name)) &&
    Array.isArray(data.items) &&
    data.items.every(
      (row) =>
        text(row?.id) &&
        text(row.prompt) &&
        validSelection(row.selection) &&
        states.has(row.state) &&
        Number.isSafeInteger(row.revision) &&
        text(row.created_at) &&
        (row.disputed === undefined || typeof row.disputed === "boolean") &&
        (row.reviewer_name === null || text(row.reviewer_name)) &&
        (row.blocked === null ||
          row.blocked === "structure" ||
          row.blocked === "combination") &&
        (data.owner || row.state === "submitted")
    )
  );
}
const count = (n: unknown) =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const counters = (x: unknown) =>
  !!x &&
  typeof x === "object" &&
  !Array.isArray(x) &&
  Object.values(x).every(count);
function validTask(task: ReviewTask) {
  return (
    text(task?.target?.target_entry_id) &&
    text(task.target.structure_id) &&
    text(task.prompt) &&
    Array.isArray(task.definitions) &&
    task.definitions.length === 2 &&
    task.definitions.every(text)
  );
}
function validScan(scan: ReviewScan) {
  return (
    !!scan &&
    [
      scan.entry_count,
      scan.unit_count,
      scan.eligible_count,
      scan.automatic_count,
      scan.reviewed_count,
      scan.existing_count,
      scan.work_seconds
    ].every(count) &&
    counters(scan.gaps) &&
    [scan.tasks, scan.deferred].every(
      (rows) => Array.isArray(rows) && rows.every(validTask)
    )
  );
}
function validRecommendations(data: ReviewRecommendations) {
  return (
    Array.isArray(data?.suggestions) &&
    data.suggestions.length <= 3 &&
    counters(data.rejections) &&
    data.suggestions.every(
      (s) =>
        validInspection(s) &&
        text(s.coverage) &&
        (s.topic === null || text(s.topic)) &&
        Array.isArray(s.signals) &&
        s.signals.every(text)
    )
  );
}
type Result<C extends PrivateReviewCommand> = C extends { action: "scan" }
  ? ReviewScan
  : C extends { action: "recommend" | "replace" }
    ? ReviewRecommendations
    : C extends { action: "feedback" }
      ? { recorded: true }
      : C extends { action: "workspace" }
        ? ReviewWorkspace
        : C extends { action: "catalog" }
          ? { candidates: ReviewCandidate[] }
          : C extends { action: "inspect" }
            ? ReviewInspection
            : PrivateReview;

export function createReviewQuestions(
  http: HttpClient,
  readRun: () => string | undefined
) {
  function reviewQuestions<C extends PrivateReviewCommand>(
    command: C,
    batch: string,
    signal?: AbortSignal
  ): Promise<Result<C>>;
  async function reviewQuestions(
    command: PrivateReviewCommand,
    batch: string,
    signal?: AbortSignal
  ): Promise<Result<PrivateReviewCommand>> {
    if (!batch || readRun() !== batch)
      throw new ClientResponseError("审核批次已变化，请刷新页面");
    const data = await http.post<
      ReviewWorkspace &
        PrivateReview &
        ReviewRecommendations & {
          candidates: ReviewCandidate[];
          scan: ReviewScan;
          recorded: boolean;
        }
    >("/lexicon-next/test-resources/multi-select-reviews", command, { signal });
    if (readRun() !== batch)
      throw new ClientResponseError("审核批次已变化，请刷新页面");
    let valid: boolean;
    switch (command.action) {
      case "scan":
        if (!validScan(data?.scan))
          throw new ClientResponseError("批次题源统计不完整");
        return data.scan;
      case "recommend":
      case "replace":
        valid = validRecommendations(data);
        break;
      case "feedback":
        valid = data?.recorded === true;
        break;
      case "workspace":
        valid = validWorkspace(data);
        break;
      case "catalog":
        valid =
          Array.isArray(data?.candidates) &&
          data.candidates.every(
            (row) =>
              validSource(row?.source) &&
              text(row.definition) &&
              text(row.spelling) &&
              typeof row.distractor === "boolean" &&
              (row.structure_id === null || text(row.structure_id)) &&
              (row.structure_text === null || text(row.structure_text))
          );
        break;
      case "inspect":
        valid = validInspection(data);
        break;
      default:
        valid =
          validRecord(data) && (!("id" in command) || command.id === data.id);
    }
    if (!valid) throw new ClientResponseError("多选题审核响应与当前请求不匹配");
    return data;
  }
  return reviewQuestions;
}
