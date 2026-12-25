import type { Importer } from "./yuque/useYuque";
import { useLayoutEffect, useRef, useState } from "react";
import type {
  NextAgentInput,
  NextAgentResult,
  NextAgentSection,
  NextDraft,
  PartOfSpeechCatalogResponse
} from "@tsz/types";
import { HttpError } from "@tsz/api-client";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { LocalLexiconError } from "@/features/dictionary/i18n/local-error-messages";
import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import { localizedCatalogName } from "@/features/dictionary/part-of-speech/catalog";
import type { CandidateImportRow } from "@/features/dictionary/assistant/formCandidatesModel";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import type { StudioChat } from "../lexicon-studio/useConversation";
import type { StudioReader } from "../lexicon-studio/TemplatePicker";
import { generationMeanings } from "./generatedDraft";
import { equivalentWords, equivalentBatchSize } from "./generationContext";
import { generatedRelationCandidates } from "./generatedRelations";
import { useFormGenerationTranslation } from "./formGenerationMessages";
import type { ConfiguredExample } from "./entryStudioContext";

export interface GenerationProps {
  entryId: string;
  revision: number;
  draft: NextDraft;
  target: string;
  medium: string;
  sections: NextAgentSection[];
  contextVersion: string;
  examples: { id: string; text: string }[];
  configuredExamples?: ConfiguredExample[];
  catalog?: PartOfSpeechCatalogResponse;
  available?: boolean;
  disabled: boolean;
  disabledReason?: string;
  importer?: Importer;
  generate: LexiconNextRequests["generate"];
  loadStudio?: StudioReader;
  chat?: StudioChat;
  equivalentSuggestionsAvailable?: boolean;
  loadEquivalentCatalog?: LexiconNextRequests["equivalentCatalog"];
  refreshReference?: LexiconNextRequests["refreshDictionaryReference"];
  onFill: (
    result: NextAgentResult,
    exampleIds: string[]
  ) => boolean | { changed: boolean; skippedForms: CandidateImportRow[] };
}
type Run = { snapshot: string; input: NextAgentInput; exampleIds: string[] };
export type EntryGeneration = { run: Run; result: NextAgentResult };

function validatedResult(
  data: NextAgentResult,
  input: NextAgentInput,
  draft: NextDraft
) {
  const steps = data.steps.filter((step) =>
    input.sections.includes(step.section)
  );
  const completed = new Set(
    steps.filter((s) => s.state === "completed").map((s) => s.section)
  );
  const proposals = { ...data.proposals };
  for (const key of Object.keys(proposals) as NextAgentSection[]) {
    if (!completed.has(key)) proposals[key] = [];
  }
  if (proposals.relations.length)
    proposals.relations = generatedRelationCandidates(
      draft,
      proposals.relations,
      input.meanings.length + proposals.meanings.length
    );
  return { ...data, steps, proposals };
}

export function useEntryGeneration(
  props: GenerationProps,
  instructions: string
) {
  const { t, i18n } = useLexiconEditorTranslation();
  const { t: tr } = useFormGenerationTranslation();
  const {
    entryId,
    revision,
    draft,
    target,
    medium,
    sections,
    examples,
    configuredExamples,
    contextVersion,
    disabled,
    available = true,
    generate,
    onFill,
    catalog,
    loadEquivalentCatalog,
    equivalentSuggestionsAvailable
  } = props;
  const snapshot = JSON.stringify([
    entryId,
    revision,
    target,
    medium,
    sections,
    draft,
    contextVersion,
    configuredExamples,
    examples,
    instructions,
    equivalentSuggestionsAvailable
  ]);
  const [resume, setResume] = useState<Run>();
  const [generation, setGeneration] = useState<EntryGeneration>();
  const [preview, setPreview] = useState(false);
  const [pending, setPending] = useState(false);
  const [applying, setApplying] = useState(false);
  const [retryFill, setRetryFill] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const active = useRef<AbortController | null>(null);
  const applied = useRef<string>(undefined);
  const [appliedRun, setAppliedRun] = useState<string>();
  const latest = useRef({ snapshot, disabled, onFill });
  useLayoutEffect(() => {
    latest.current = { snapshot, disabled, onFill };
  });
  useLayoutEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    []
  );
  useLayoutEffect(() => {
    if (available) return;
    active.current?.abort();
    active.current = null;
    setPending(false);
    setApplying(false);
    setGeneration(undefined);
    setResume(undefined);
    setPreview(false);
  }, [available]);
  const result =
    generation &&
    (generation.run.snapshot === snapshot ||
      appliedRun === generation.result.run_id)
      ? generation
      : undefined;
  const resumable = resume?.snapshot === snapshot ? resume : undefined;
  const canApply =
    !!result?.result.done &&
    appliedRun !== result.result.run_id &&
    Object.values(result.result.proposals).some((rows) => rows.length);
  function current(run: Run, controller: AbortController) {
    if (controller.signal.aborted) return false;
    if (latest.current.snapshot === run.snapshot && !latest.current.disabled)
      return true;
    setFeedback(tr("review_state_changed"));
    setResume(undefined);
    setRetryFill(false);
    setGeneration(undefined);
    return false;
  }
  async function prepare(): Promise<Run> {
    const meanings = generationMeanings(draft, medium);
    if (meanings.length > 80) throw new Error(tr("entry_meaning_limit"));
    const includeWords =
      equivalentSuggestionsAvailable && sections.includes("equivalents");
    const words = meanings.map((s) =>
      includeWords ? equivalentWords(draft, s.id, medium) : []
    );
    const wordCount = words.reduce((count, list) => count + list.length, 0);
    // Existing equivalents are optional context. Never split a full run into paid subrequests.
    const rows = sections.includes("translations") ? examples.slice(0, 50) : [];
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(snapshot)
    );
    return {
      snapshot,
      exampleIds: rows.map((row) => row.id),
      input: {
        run_id: newWordNodeId(),
        base_revision: revision,
        snapshot_id: Array.from(new Uint8Array(digest), (b) =>
          b.toString(16).padStart(2, "0")
        ).join(""),
        headword: draft.headword,
        target,
        sections,
        existing_pos: draft.form_editor?.pos.map((p) => p.pos) ?? [],
        examples: rows.map((row) => row.text),
        meanings: meanings.map(({ pos, gloss }, i) => ({
          pos,
          gloss,
          ...(wordCount <= equivalentBatchSize && words[i]?.length
            ? { equivalent_words: words[i] }
            : {})
        })),
        ...(instructions ? { studio_instructions: instructions } : {})
      }
    };
  }
  async function start() {
    if (
      active.current ||
      disabled ||
      !available ||
      instructions.length > 4000 ||
      !sections.length
    )
      return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setError("");
    setFeedback("");
    setRetryFill(false);
    if (!resumable) {
      setGeneration(undefined);
      setResume(undefined);
    }
    try {
      const run = resumable ?? (await prepare());
      if (!current(run, controller)) return;
      setResume(run);
      while (current(run, controller)) {
        const data = await generate(entryId, run.input, controller.signal);
        if (!current(run, controller)) return;
        if (
          data.run_id !== run.input.run_id ||
          data.base_revision !== revision ||
          data.snapshot_id !== run.input.snapshot_id ||
          !data.requires_human_review
        ) {
          setResume(undefined);
          setGeneration(undefined);
          throw new Error(tr("review_mismatch"));
        }
        const result = validatedResult(data, run.input, draft);
        setGeneration({ run, result });
        setPreview(true);
        if (result.done) {
          setResume(undefined);
          if (!Object.values(result.proposals).some((rows) => rows.length))
            setFeedback(tr("review_empty_result"));
          return;
        }
        if (result.steps.some((s) => s.state === "running"))
          await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    } catch (e) {
      if (controller.signal.aborted) return;
      if (
        e instanceof HttpError &&
        e.status === 409 &&
        e.code === "revision_conflict"
      ) {
        setResume(undefined);
        setGeneration(undefined);
      }
      setError(e instanceof Error ? e.message : tr("review_generation_failed"));
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPending(false);
      }
    }
  }
  function stop() {
    if (!pending) return;
    active.current?.abort();
    active.current = null;
    setPending(false);
    setFeedback(tr("review_stopped"));
  }
  async function apply() {
    if (
      !result ||
      !canApply ||
      disabled ||
      !available ||
      active.current ||
      applied.current === result.result.run_id
    )
      return;
    const { run } = result;
    const controller = new AbortController();
    active.current = controller;
    setApplying(true);
    setError("");
    setFeedback("");
    setRetryFill(false);
    try {
      if (!current(run, controller)) return;
      let data = result.result;
      const pairs = data.proposals.equivalents;
      if (
        loadEquivalentCatalog &&
        pairs.some(
          ({ suggestion: s }) => s?.registers.length || s?.domains.length
        )
      ) {
        const lookup = await loadEquivalentCatalog();
        if (!current(run, controller)) return;
        const registers = new Set(lookup.registers.map((r) => r.id));
        const domains = new Set(lookup.domains.map((r) => r.id));
        data = {
          ...data,
          proposals: {
            ...data.proposals,
            equivalents: pairs.map((row) =>
              row.suggestion
                ? {
                    ...row,
                    suggestion: {
                      ...row.suggestion,
                      registers: row.suggestion.registers.filter((r) =>
                        registers.has(r.id)
                      ),
                      domains: row.suggestion.domains.filter((r) =>
                        domains.has(r.id)
                      )
                    }
                  }
                : row
            )
          }
        };
      }
      const outcome = latest.current.onFill(data, run.exampleIds);
      applied.current = data.run_id;
      setAppliedRun(data.run_id);
      const changed = typeof outcome === "boolean" ? outcome : outcome.changed;
      const skipped =
        typeof outcome === "boolean"
          ? []
          : outcome.skippedForms.map((row) => {
              const pos = catalog?.items.find((item) => item.code === row.pos);
              const type = catalog?.form_types?.find(
                (item) => item.code === row.form_type
              );
              return [
                pos ? localizedCatalogName(pos, i18n.language) : row.pos,
                type
                  ? localizedCatalogName(type, i18n.language)
                  : row.form_type,
                row.message && t(row.message)
              ]
                .filter(Boolean)
                .join(" · ");
            });
      setFeedback(
        [
          tr(changed ? "review_filled" : "review_nothing_to_fill"),
          ...skipped
        ].join(" ")
      );
    } catch (e) {
      if (!current(run, controller)) return;
      setRetryFill(true);
      setError(
        e instanceof LocalLexiconError
          ? t(e.key)
          : e instanceof Error
            ? e.message
            : t("entry_ai_fill_failed")
      );
    } finally {
      if (active.current === controller) {
        active.current = null;
        setApplying(false);
      }
    }
  }
  return {
    start,
    stop,
    apply,
    canApply,
    resumable,
    preview,
    result,
    pending,
    applying,
    retryFill,
    error,
    feedback,
    showPreview: () => setPreview(true),
    back: () => setPreview(false)
  };
}
