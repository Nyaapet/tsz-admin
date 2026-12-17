import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import {
  TemplatePicker,
  type StudioReader
} from "../lexicon-studio/TemplatePicker";
import {
  ExamplePreferences,
  defaultExampleOptions
} from "./ExamplePreferences";
import { useExampleReview, type ConfiguredExample } from "./useExampleReview";
import {
  ExampleCandidates,
  ExampleContext,
  ExamplePreview
} from "./ExampleReview";
import { LocalLexiconError } from "@/features/dictionary/i18n/local-error-messages";
import { configuredForms } from "./configuredForms";
import { ConfiguredFormsPreview } from "./ConfiguredFormsPreview";
import { SectionStudio } from "./SectionStudio";
import type { StudioChat } from "../lexicon-studio/useConversation";
import { useFormReview } from "./useFormReview";
import { FormApplyPreview } from "./FormApplyPreview";
import { emptyFormEditor } from "./FormsStep";
import type { AskFormCandidate } from "@tsz/api-client";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from "react";
import type {
  NextAgentInput,
  NextExampleOptions,
  NextAgentResult,
  NextAgentSection,
  NextDraft,
  NextDialectUsage,
  PartOfSpeechCatalogResponse
} from "@tsz/types";
import { HttpError } from "@tsz/api-client";
import {
  Alert,
  Button,
  Card,
  Skeleton,
  Space,
  Tag,
  Typography
} from "@tsz/ui/admin/display";
import { Select } from "@tsz/ui/admin/forms";
import { Modal, Drawer } from "@tsz/ui/admin/overlays";
import dayjs from "dayjs";
import { Bot, Sparkles } from "lucide-react";
import {
  builtInDictionary,
  externalDictionaries,
  GenerationContext,
  equivalentWords,
  equivalentBatch,
  equivalentBatchSize,
  isEnglishDefinition,
  isMeaningGenerationSection,
  type GenerationTarget
} from "./generationContext";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import {
  canFillSharedDefinition,
  generationSenses,
  scopedProposals
} from "./generatedDraft";
import { equivalentKey } from "./equivalents";
import { generatedRelationCandidates } from "./generatedRelations";
import { GenerationResult } from "./GenerationResult";
import { recommendDefinitionGrammar } from "./definitionSuggestion";
import { FormTypeLabelsProvider } from "@/features/dictionary/part-of-speech/FormTypeLabels";
import { PartOfSpeechLabelsProvider } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { localizedCatalogName } from "@/features/dictionary/part-of-speech/catalog";
import {
  planFormCandidates,
  type CandidateImportRow
} from "@/features/dictionary/assistant/formCandidatesModel";
import { useFormGenerationTranslation } from "./formGenerationMessages";
import {
  RELATION_TYPES,
  formTypeLabel,
  relationLabel
} from "@/features/dictionary/word-creation-v3/presentation";

const entryTarget: GenerationTarget = { section: "all" };
type Run = {
  entryId: string;
  snapshot: string;
  input: NextAgentInput & {
    example_options?: NextExampleOptions;
    studio_instructions?: string;
  };
  binding: GenerationTarget;
  exampleIds: string[];
};
type Generation = {
  result: NextAgentResult;
  run: Run;
  configured?: NextAgentResult["proposals"]["forms"];
  generatedAt?: string;
  sourceRunId?: string;
};

function matches(result: NextAgentResult, run: Run) {
  return (
    result.run_id === run.input.run_id &&
    result.base_revision === run.input.base_revision &&
    result.snapshot_id === run.input.snapshot_id &&
    result.requires_human_review
  );
}

function sameBinding(left: GenerationTarget, right: GenerationTarget) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function validateCandidates(
  result: NextAgentResult,
  run: Run,
  draft: NextDraft
) {
  if (run.binding.section !== "all") {
    const proposals = scopedProposals(
      result.proposals,
      run.binding,
      run.input.senses.length
    );
    if (!run.input.sections.includes("dialect")) proposals.dialect = [];
    if (run.binding.section === "translations")
      proposals.translations = proposals.translations.filter(
        ({ example }) => run.exampleIds[example] !== undefined
      );
    result = {
      ...result,
      proposals,
      steps: result.steps.filter(({ section }) =>
        run.input.sections.includes(section)
      )
    };
  }
  if (run.binding.equivalentBatch !== undefined) {
    const words = new Set(
      run.input.senses[0]?.equivalent_words?.map(equivalentKey)
    );
    return {
      ...result,
      proposals: {
        ...result.proposals,
        equivalents: result.proposals.equivalents.filter(
          ({ sense, word }) => sense === 0 && words.has(equivalentKey(word))
        )
      }
    };
  }
  if (!result.proposals.relations.length) return result;
  return {
    ...result,
    proposals: {
      ...result.proposals,
      relations: generatedRelationCandidates(
        draft,
        result.proposals.relations,
        run.input.senses.length + result.proposals.senses.length
      )
    }
  };
}

function hasUsableCandidates({ result, run }: Generation) {
  const section = run.binding.section;
  return (
    section !== "all" &&
    result.done &&
    result.steps.some(
      (step) =>
        (step.section === section ||
          (section === "senses" && step.section === "dialect")) &&
        step.state === "completed" &&
        result.proposals[step.section].length > 0
    )
  );
}

export function GenerationPanel({
  children,
  dialectUsageFor,
  visible = true,
  available = true,
  catalog,
  entryId,
  revision,
  draft,
  medium,
  target,
  sections,
  contextVersion,
  examples,
  configuredExamples,
  disabled,
  generate,
  loadStudio,
  chat,
  askFormCandidate,
  askExampleCandidate,
  onReviewDirty,
  lookup,
  sectionCandidatesAvailable = false,
  equivalentSuggestionsAvailable = false,
  loadEquivalentCatalog,
  refreshReference,
  onFill
}: {
  children: ReactNode;
  dialectUsageFor?: (id: string) => NextDialectUsage;
  visible?: boolean;
  available?: boolean;
  catalog?: PartOfSpeechCatalogResponse;
  entryId: string;
  revision: number;
  draft: NextDraft;
  medium: string;
  target: string;
  sections: NextAgentSection[];
  contextVersion: string;
  examples: { id: string; text: string }[];
  configuredExamples?: ConfiguredExample[];
  disabled: boolean;
  generate: LexiconNextRequests["generate"];
  loadStudio?: StudioReader;
  chat?: StudioChat;
  askFormCandidate?: AskFormCandidate;
  askExampleCandidate?: LexiconNextRequests["askExampleCandidate"];
  onReviewDirty?: (dirty: boolean) => void;
  lookup?: LexiconNextRequests["generationCandidates"];
  sectionCandidatesAvailable?: boolean;
  equivalentSuggestionsAvailable?: boolean;
  loadEquivalentCatalog?: LexiconNextRequests["equivalentCatalog"];
  refreshReference?: LexiconNextRequests["refreshDictionaryReference"];
  onFill: (
    result: NextAgentResult,
    binding: GenerationTarget,
    exampleIds: string[],
    sourceRunId: string,
    selectedPronunciations?: ReadonlySet<string>
  ) => boolean | { changed: boolean; skippedForms: CandidateImportRow[] };
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  const { t: tForms } = useFormGenerationTranslation();
  const statuses: Record<string, string> = {
    pending: tForms("review_queued"),
    running: tForms("review_generating"),
    failed: tForms("review_generation_error"),
    completed: tForms("review_completed")
  };
  const failureReasons: Record<string, string> = {
    result_unknown: tForms("review_last_unknown"),
    provider_error: tForms("review_incomplete"),
    invalid_output: tForms("review_invalid_result"),
    missing_senses: tForms("review_missing_senses"),
    missing_examples: tForms("review_missing_examples")
  };
  const sourceStatus: Record<string, string> = {
    found: tForms("entry_ai_source_found"),
    no_match: tForms("entry_ai_source_no_match"),
    unavailable: tForms("entry_ai_source_unavailable"),
    not_configured: tForms("entry_ai_source_not_configured")
  };
  function reviewError(error: unknown, fallback: string) {
    return error instanceof LocalLexiconError
      ? t(error.key)
      : error instanceof Error
        ? error.message
        : fallback;
  }
  const [open, setOpen] = useState(false);
  const preferences = useRef(new Map<string, NextExampleOptions>());
  const [options, setOptions] = useState(defaultExampleOptions);
  const [addedExamples, setAddedExamples] = useState(0);
  const [formApplied, setFormApplied] = useState(false);
  const [selection, setSelection] = useState<GenerationTarget>(entryTarget);
  const [studio, setStudio] = useState<{ scope: string; rules: string }>();
  // Retrying a failed step changes the target, not the drawer that started it.
  const [fromSection, setFromSection] = useState(false);
  const sectionChat =
    fromSection && selection.section !== "all" ? chat : undefined;
  const formChat = selection.section === "forms" ? sectionChat : undefined;
  const [chatBusy, setChatBusy] = useState(false);
  const studioScope = JSON.stringify([
    entryId,
    fromSection ? selection : entryTarget,
    ...(sectionChat ? [draft.headword, target, medium, revision] : [])
  ]);
  const rules = studio?.scope === studioScope ? studio.rules : "";
  const invalidRules = rules.length > 4000;
  if (studio && (!open || studio.scope !== studioScope)) setStudio(undefined);
  const [generated, setGeneration] = useState<Generation>();
  const [retryFillRunId, setRetryFillRunId] = useState<string>();
  const [lastCandidate, setLastCandidate] = useState<Generation>();
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState(false);
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [pendingScopedActionLabel, setPendingScopedActionLabel] = useState("");
  const [feedback, setFeedback] = useState<
    string | { summary: string; skippedForms: CandidateImportRow[] }
  >("");
  const [error, setError] = useState("");
  const [resume, setResume] = useState<Run>();
  const active = useRef<AbortController | undefined>(undefined);
  const applying = useRef(false);
  const [applyingCandidate, setApplyingCandidate] = useState(false);
  const snapshot = JSON.stringify([
    ...(rules ? [rules] : []),
    entryId,
    revision,
    target,
    medium,
    sections,
    draft,
    contextVersion,
    configuredExamples,
    examples
  ]);
  const locked = disabled || !available || !visible;
  const latest = useRef({ snapshot, onFill, disabled: locked });
  useLayoutEffect(() => {
    latest.current = { snapshot, onFill, disabled: locked };
    return () => {
      latest.current.disabled = true;
    };
  }, [snapshot, onFill, locked]);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = undefined;
    },
    []
  );
  useEffect(() => {
    if (!visible || !available) {
      active.current?.abort();
      setOpen(false);
      setGeneration(undefined);
      setLastCandidate(undefined);
      setResume(undefined);
      setFeedback("");
      setError("");
    }
  }, [visible, available]);
  function missingDefinitionGloss(binding: GenerationTarget) {
    return (
      binding.section === "definitions" &&
      !!binding.senseId &&
      !generationSenses(draft, medium, binding)[0]?.gloss.trim()
    );
  }
  function supportsCandidateLookup(binding: GenerationTarget) {
    if (!lookup || missingDefinitionGloss(binding)) return false;
    if (
      binding.section === "groups" ||
      isMeaningGenerationSection(binding.section)
    ) {
      if (!sectionCandidatesAvailable) return false;
      if (binding.section === "senses" && binding.pos) return true;
      if (binding.section === "translations")
        return examples.some(
          (example) => !binding.sentenceId || example.id === binding.sentenceId
        );
      return generationSenses(draft, medium, binding).length > 0;
    }
    return (
      binding.section === "forms" ||
      (binding.section === "grammar" &&
        Boolean(
          binding.pos ||
          draft.form_editor?.pos.length ||
          generationSenses(draft, medium, binding).length
        ))
    );
  }
  function requiresCandidateReview(binding: GenerationTarget) {
    return (
      binding.section === "groups" ||
      (binding.section !== "all" && !!chat) ||
      isMeaningGenerationSection(binding.section) ||
      supportsCandidateLookup(binding)
    );
  }
  const candidateMode = requiresCandidateReview(selection);
  const lookupMode = !invalidRules && supportsCandidateLookup(selection);
  const missingGloss = missingDefinitionGloss(selection);
  const missingGroupSenses =
    selection.section === "groups" &&
    !generationSenses(draft, medium, selection).length;
  const currentGeneration = candidateMode
    ? generated?.run.snapshot === snapshot &&
      sameBinding(generated.run.binding, selection)
      ? generated
      : undefined
    : generated;
  const currentCandidate =
    candidateMode &&
    lastCandidate?.run.snapshot === snapshot &&
    sameBinding(lastCandidate.run.binding, selection)
      ? lastCandidate
      : undefined;
  const generation = currentCandidate ?? currentGeneration;
  // Progress belongs to the latest attempt, including a failed refresh.
  const result = currentGeneration?.result ?? generation?.result;

  async function prepareRun(
    binding: GenerationTarget,
    forceRefresh = false,
    requestedOptions?: NextExampleOptions | null,
    instructions = rules
  ) {
    const section = binding.section;
    if (missingDefinitionGloss(binding))
      throw new Error(t("entry_ai_definition_needs_gloss"));
    const senses = generationSenses(draft, medium, binding);
    const includeEquivalentWords =
      equivalentSuggestionsAvailable &&
      (section === "equivalents" ||
        (section === "all" && sections.includes("equivalents")));
    const inputSenses = senses.map(({ id, pos, gloss }) => {
      const words = includeEquivalentWords
        ? equivalentWords(draft, id, medium)
        : [];
      const selected =
        section === "equivalents" && binding.senseId
          ? equivalentBatch(words, binding.equivalentBatch)
          : words;
      return {
        pos,
        gloss,
        ...(selected.length ? { equivalent_words: selected } : {})
      };
    });
    if (
      inputSenses.reduce(
        (count, sense) => count + (sense.equivalent_words?.length ?? 0),
        0
      ) > equivalentBatchSize
    ) {
      throw new Error(t("entry_ai_equivalent_batch_limit"));
    }
    const scopedPos =
      binding.pos ?? (binding.senseId ? senses[0]?.pos : undefined);
    const requestedExamples =
      section === "translations" && binding.sentenceId
        ? examples.filter((s) => s.id === binding.sentenceId)
        : section === "all" || section === "translations"
          ? examples.slice(0, 50)
          : [];
    if (
      (binding.senseId && !senses.length) ||
      (section === "groups" && !senses.length) ||
      senses.length > 80 ||
      (section === "translations" && !requestedExamples.length)
    ) {
      throw new Error(
        senses.length > 80
          ? "本次生成的词义超出数量上限，请选择具体板块。"
          : section === "translations"
            ? t("entry_ai_translation_ineligible")
            : t("entry_ai_groups_need_senses")
      );
    }
    const exampleOptions =
      section === "examples" &&
      binding.senseId &&
      askExampleCandidate &&
      requestedOptions !== null
        ? (requestedOptions ??
          preferences.current.get(binding.senseId) ??
          defaultExampleOptions)
        : undefined;
    const scope =
      section === "all"
        ? [snapshot, binding]
        : [
            section,
            binding.pos,
            binding.senseId,
            binding.sentenceId,
            ...(exampleOptions ? [exampleOptions] : []),
            ...(instructions ? [instructions] : []),
            binding.locale,
            senses.map((sense) => sense.id),
            requestedExamples.map((example) => example.id),
            ...(binding.equivalentBatch !== undefined
              ? [binding.equivalentBatch]
              : [])
          ];
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify(scope))
    );
    return {
      entryId,
      snapshot,
      binding,
      exampleIds: requestedExamples.map((ex) => ex.id),
      input: {
        run_id: newWordNodeId(),
        base_revision: revision,
        snapshot_id: Array.from(new Uint8Array(digest), (b) =>
          b.toString(16).padStart(2, "0")
        ).join(""),
        headword: draft.headword,
        target,
        examples: requestedExamples.map((ex) => ex.text),
        existing_pos: scopedPos
          ? [scopedPos]
          : (draft.form_editor?.pos.map((p) => p.pos) ?? []),
        sections:
          section === "all"
            ? sections
            : section === "senses" && sections.includes("dialect")
              ? ["senses", "dialect"]
              : [section],
        senses: inputSenses,
        ...(exampleOptions ? { example_options: exampleOptions } : {}),
        ...(instructions ? { studio_instructions: instructions } : {}),
        ...(forceRefresh ? { force_refresh: true } : {})
      }
    } satisfies Run;
  }

  const appliedScope = useRef<
    { entry: string; headword: string; pos: string[] } | undefined
  >(undefined);
  const readCandidate = useEffectEvent(
    async (signal: AbortSignal, completed?: Generation) => {
      if (!lookup) return;
      // A refresh may fail or stop before its first response. Keep the
      // previous run and review session until we have usable replacements.
      if (
        !completed &&
        currentCandidate &&
        ((selection.section === "forms" && askFormCandidate) ||
          selection.section === "examples")
      ) {
        if (currentCandidate.sourceRunId) return;
        completed = currentCandidate;
      }
      setLookingUp(true);
      setLookupError(false);
      try {
        let run = completed?.run ?? (await prepareRun(selection));
        if (signal.aborted) return;
        // force_refresh belongs only to the generation request.
        const { force_refresh: _refresh, ...query } = run.input;
        let { candidate } = await lookup(entryId, query, signal);
        // Before generation preferences, example candidates had no options in the scope.
        if (
          !signal.aborted &&
          !completed &&
          !candidate &&
          query.example_options === defaultExampleOptions
        ) {
          const legacy = await prepareRun(selection, false, null);
          if (signal.aborted) return;
          candidate = (await lookup(entryId, legacy.input, signal)).candidate;
          if (candidate) run = legacy;
        }
        // Applying forms adds parts of speech. The original candidate was indexed
        // with the pre-fill list. Rebind only the scope, never the old revision.
        if (
          !signal.aborted &&
          !candidate &&
          !completed &&
          run.binding.section === "forms" &&
          !run.binding.pos &&
          query.existing_pos.length
        ) {
          const applied = appliedScope.current;
          const previous =
            applied?.entry === entryId && applied.headword === query.headword
              ? applied.pos
              : [];
          if (
            previous.length < query.existing_pos.length &&
            previous.every((pos) => query.existing_pos.includes(pos))
          ) {
            const input = { ...query, existing_pos: previous };
            const prior = await lookup(entryId, input, signal);
            if (
              prior.candidate?.result.proposals.forms.every((part) =>
                query.existing_pos.includes(part.pos)
              )
            ) {
              candidate = prior.candidate;
              run = { ...run, input };
            }
          }
        }
        if (signal.aborted) return;
        if (
          completed &&
          candidate?.source_run_id !== run.input.run_id &&
          !(
            candidate &&
            !run.input.force_refresh &&
            ((run.binding.section === "forms" &&
              JSON.stringify(completed.result.proposals.forms) ===
                JSON.stringify(candidate.result.proposals.forms)) ||
              (run.binding.section === "examples" &&
                JSON.stringify(completed.result.proposals.examples) ===
                  JSON.stringify(candidate.result.proposals.examples) &&
                JSON.stringify(completed.result.proposals.translations) ===
                  JSON.stringify(candidate.result.proposals.translations)))
          )
        )
          return;
        if (candidate) {
          if (!matches(candidate.result, run))
            throw new Error(tForms("review_mismatch"));
          const result = validateCandidates(candidate.result, run, draft);
          setLastCandidate({
            result,
            configured:
              !completed && run.binding.section === "forms" && askFormCandidate
                ? configuredForms(draft, result.proposals.forms)
                : undefined,
            run,
            generatedAt: candidate.generated_at,
            sourceRunId: candidate.source_run_id
          });
        }
      } catch {
        if (!signal.aborted && !completed) setLookupError(true);
      } finally {
        if (!signal.aborted) setLookingUp(false);
      }
    }
  );

  useEffect(() => {
    if (!open || !lookupMode || locked || pending || addedExamples) return;
    // Keep a partially typed instruction local until the user starts generation.
    if (rules && !currentGeneration) return;
    if (currentGeneration && !hasUsableCandidates(currentGeneration)) return;
    const controller = new AbortController();
    void readCandidate(controller.signal, currentGeneration);
    return () => controller.abort();
  }, [
    open,
    lookupMode,
    addedExamples,
    locked,
    pending,
    snapshot,
    selection,
    currentGeneration,
    lookup,
    lookupAttempt,
    rules
  ]);

  async function fill(
    { result, run, sourceRunId = result.run_id }: Generation,
    signal?: AbortSignal,
    selectedPronunciations?: ReadonlySet<string>
  ) {
    setError("");
    setFeedback("");
    if (
      latest.current.snapshot !== run.snapshot ||
      latest.current.disabled ||
      !matches(result, run)
    ) {
      setFeedback(tForms("review_state_changed"));
      return;
    }
    try {
      if (
        loadEquivalentCatalog &&
        result.proposals.equivalents.some(
          ({ suggestion }) =>
            suggestion?.registers.length || suggestion?.domains.length
        )
      ) {
        if (applying.current) return;
        applying.current = true;
        setApplyingCandidate(true);
        let catalog;
        try {
          catalog = await loadEquivalentCatalog();
        } catch (cause) {
          if (run.binding.section === "all" && !signal?.aborted)
            setRetryFillRunId(result.run_id);
          throw cause;
        } finally {
          applying.current = false;
          setApplyingCandidate(false);
        }
        setRetryFillRunId(undefined);
        if (signal?.aborted) return;
        if (
          latest.current.snapshot !== run.snapshot ||
          latest.current.disabled
        ) {
          setFeedback(tForms("review_state_changed"));
          return;
        }
        const registers = new Set(catalog.registers.map(({ id }) => id));
        const domains = new Set(catalog.domains.map(({ id }) => id));
        result = {
          ...result,
          proposals: {
            ...result.proposals,
            equivalents: result.proposals.equivalents.map((row) =>
              !row.suggestion
                ? row
                : {
                    ...row,
                    suggestion: {
                      ...row.suggestion,
                      registers: row.suggestion.registers.filter(({ id }) =>
                        registers.has(id)
                      ),
                      domains: row.suggestion.domains.filter(({ id }) =>
                        domains.has(id)
                      )
                    }
                  }
            )
          }
        };
      }
      const outcome = latest.current.onFill(
        result,
        run.binding,
        run.exampleIds,
        sourceRunId,
        ...(selectedPronunciations ? [selectedPronunciations] : [])
      );
      if (selectedPronunciations) setPreview(undefined);
      const changed = typeof outcome === "boolean" ? outcome : outcome.changed;
      if (changed && run.binding.section === "forms") {
        appliedScope.current = {
          entry: entryId,
          headword: run.input.headword,
          pos: run.input.existing_pos
        };
        review.reset();
        setFormApplied(!!selectedPronunciations);
      }
      if (run.binding.section === "examples") {
        exampleReview.showPreview(false);
        if (changed) {
          exampleReview.reset();
          setAddedExamples(result.proposals.examples.length);
          setGeneration(undefined);
          setLastCandidate(undefined);
          setResume(undefined);
        }
      }
      const summary = changed
        ? tForms("review_filled")
        : tForms("review_nothing_to_fill");
      setFeedback(
        typeof outcome !== "boolean" && outcome.skippedForms.length
          ? { summary, skippedForms: outcome.skippedForms }
          : summary
      );
    } catch (e) {
      if (!signal?.aborted) setError(reviewError(e, t("entry_ai_fill_failed")));
    }
  }

  async function retryEntryFill(candidate: Generation) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    try {
      await fill(candidate, controller.signal);
    } finally {
      if (active.current === controller) active.current = undefined;
    }
  }

  async function start(
    binding: GenerationTarget,
    old?: Run,
    forceRefresh = false,
    instructions?: string
  ) {
    const section = binding.section;
    if (
      active.current ||
      applying.current ||
      locked ||
      (section !== "all" && !sections.includes(section))
    )
      return;
    const controller = new AbortController();
    active.current = controller;
    setOpen(true);
    setSelection(old?.binding ?? binding);
    if (
      section === "forms" ||
      section === "examples" ||
      section === "relations" ||
      isEnglishDefinition(binding)
    ) {
      setPendingScopedActionLabel(
        section === scopedSection
          ? scopedActionLabel
          : tForms("entry_ai_form_start")
      );
    }
    setPending(true);
    setFormApplied(false);
    setAddedExamples(0);
    setError("");
    setFeedback("");
    if (!old) {
      if (instructions) setLastCandidate(undefined);
      setGeneration(undefined);
      setResume(undefined);
    }
    try {
      const run =
        old ?? (await prepareRun(binding, forceRefresh, options, instructions));
      if (controller.signal.aborted) return;
      setResume(run);
      while (!controller.signal.aborted) {
        if (
          latest.current.snapshot !== run.snapshot ||
          latest.current.disabled
        ) {
          setFeedback(tForms("review_state_changed"));
          setResume(undefined);
          return;
        }
        const response = await generate(entryId, run.input, controller.signal);
        if (controller.signal.aborted) return;
        if (
          latest.current.snapshot !== run.snapshot ||
          latest.current.disabled
        ) {
          setFeedback(tForms("review_state_changed"));
          setResume(undefined);
          return;
        }
        if (!matches(response, run)) throw new Error(tForms("review_mismatch"));
        const next = validateCandidates(response, run, draft);
        const attempt = { result: next, run };
        setGeneration(attempt);
        if (next.done) {
          setResume(undefined);
          if (!Object.values(next.proposals).some((rows) => rows.length)) {
            if (
              section !== "forms" &&
              section !== "relations" &&
              !isEnglishDefinition(binding)
            )
              setFeedback(tForms("review_empty_result"));
            return next;
          }
          if (!requiresCandidateReview(binding))
            await fill(attempt, controller.signal);
          else if (hasUsableCandidates(attempt)) {
            if (run.input.example_options && binding.senseId)
              preferences.current.set(
                binding.senseId,
                run.input.example_options
              );
            setLastCandidate(attempt);
          }
          return next;
        }
        if (next.steps.some((s) => s.state === "running"))
          await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        if (
          e instanceof HttpError &&
          e.status === 409 &&
          e.code === "revision_conflict"
        ) {
          setResume(undefined);
        }
        setError(
          e instanceof Error ? e.message : tForms("review_generation_failed")
        );
      }
    } finally {
      if (active.current === controller) {
        active.current = undefined;
        setPending(false);
      }
    }
  }
  function openAssistant() {
    if (!pending) setFromSection(false);
    if (!pending && selection.section !== "all") {
      setSelection(entryTarget);
      setResume(undefined);
      setGeneration(undefined);
      setFeedback("");
      setError("");
    }
    setOpen(true);
  }
  function resumeFor(binding: GenerationTarget) {
    return resume?.snapshot === snapshot && sameBinding(binding, resume.binding)
      ? resume
      : undefined;
  }

  function openSection(binding: GenerationTarget) {
    setFromSection(true);
    if (
      binding.section === "equivalents" &&
      binding.senseId &&
      equivalentSuggestionsAvailable &&
      binding.equivalentBatch === undefined &&
      equivalentWords(draft, binding.senseId, medium).length >
        equivalentBatchSize
    ) {
      binding = { ...binding, equivalentBatch: 0 };
    }
    if (!requiresCandidateReview(binding)) {
      void start(binding, resumeFor(binding));
      return;
    }
    if (
      supportsCandidateLookup(binding) ||
      (binding.section === "forms" && chat) ||
      !sameBinding(binding, selection)
    ) {
      setGeneration(undefined);
      setLastCandidate(undefined);
    }
    if (binding.section === "examples" && binding.senseId)
      setOptions(
        preferences.current.get(binding.senseId) ?? defaultExampleOptions
      );
    setSelection(binding);
    setFormApplied(false);
    setAddedExamples(0);
    setLookupError(false);
    setFeedback("");
    setError("");
    setOpen(true);
  }

  const actions = visible
    ? {
        sections,
        available,
        disabled: locked || pending,
        exampleIds: examples.map((s) => s.id),
        openAssistant,
        generateSection: openSection
      }
    : null;
  const sectionLabel =
    selection.section === "all"
      ? undefined
      : (selection.label ?? t(`entry_ai_${selection.section}`));
  const previewSection =
    selection.section === "grammar" ||
    selection.section === "groups" ||
    isMeaningGenerationSection(selection.section)
      ? selection.section
      : selection.section === "forms" ||
          (selection.section === "all" &&
            result?.steps.some((step) => step.section === "forms"))
        ? "forms"
        : undefined;

  const generatedTime = generation?.generatedAt && (
    <Typography.Text type="secondary">
      {t("entry_ai_generated_at")}{" "}
      <time dateTime={generation.generatedAt}>
        {dayjs(generation.generatedAt).format("YYYY-MM-DD HH:mm:ss")}
      </time>
    </Typography.Text>
  );

  const equivalentCount =
    equivalentSuggestionsAvailable &&
    selection.section === "equivalents" &&
    selection.senseId
      ? equivalentWords(draft, selection.senseId, medium).length
      : 0;
  const equivalentBatchCount = Math.ceil(equivalentCount / equivalentBatchSize);
  const activeEquivalentBatch = selection.equivalentBatch ?? 0;
  const invalidEquivalentBatch =
    activeEquivalentBatch > 0 && activeEquivalentBatch >= equivalentBatchCount;
  const resumable = resumeFor(selection);
  const retryFill =
    selection.section === "all" &&
    generated?.run.binding.section === "all" &&
    generated.run.snapshot === snapshot &&
    generated.result.run_id === retryFillRunId
      ? generated
      : undefined;
  const canUse = candidateMode && generation && hasUsableCandidates(generation);
  const editable =
    selection.section === "forms" &&
    canUse &&
    (askFormCandidate || formChat) &&
    catalog;
  // A cached advance response carries the new request ID. Only lookup
  // establishes the original source ID accepted by the assistant.
  const source =
    editable && askFormCandidate ? generation?.sourceRunId : undefined;
  const [preview, setPreview] = useState<{
    generation: Generation;
    rows: CandidateImportRow[];
  }>();
  const [confirm, setConfirm] = useState<"close" | "refresh" | "reset">();
  if (preview && preview.generation !== generation) setPreview(undefined);
  const review = useFormReview(
    entryId,
    editable ? generation?.run.input : undefined,
    source,
    generation?.result.proposals.forms ?? [],
    generation?.configured,
    askFormCandidate,
    locked || pending || applyingCandidate || !!preview || !open || chatBusy
  );
  const reviewing = !!editable && !!generation;
  // Let the label provider translate built-in names without replacing custom catalog labels.
  const formTypes =
    i18n.language === "zh-Hant" && selection.section === "forms"
      ? catalog?.form_types?.filter(
          (item) => item.short_name_zh !== formTypeLabel(item.code)
        )
      : catalog?.form_types;
  const examplesLayout =
    selection.section === "examples" && !!selection.senseId;
  const exampleIds = examplesLayout
    ? (draft.senses.find((s) => s.id === selection.senseId)?.sentence_ids ?? [])
    : [];
  const configured = exampleIds.flatMap(
    (id) =>
      configuredExamples?.filter((row) => row.id === id && !!row.text.trim()) ??
      []
  );
  const missingExamples =
    !!configuredExamples &&
    exampleIds.some((id) => !configuredExamples.some((row) => row.id === id));
  const exampleSense = examplesLayout
    ? generationSenses(draft, medium, selection)[0]
    : undefined;
  const exampleReview = useExampleReview(
    examplesLayout && canUse && open ? generation?.result : undefined,
    configured,
    locked || pending || applyingCandidate || chatBusy,
    entryId,
    generation?.run.input,
    generation?.sourceRunId,
    askExampleCandidate
  );
  const unsentFormQuestion =
    !!formChat &&
    reviewing &&
    review.groups.some((group) =>
      group.rows.some((row) => row.data.question.trim())
    );
  const reviewDirty =
    (reviewing && review.dirty) || unsentFormQuestion || exampleReview.dirty;
  useLayoutEffect(() => {
    onReviewDirty?.(reviewDirty);
  }, [onReviewDirty, reviewDirty]);
  function prepareFill(value: Generation) {
    if (examplesLayout) {
      setError("");
      exampleReview.showPreview(true);
      return;
    }
    if (!reviewing || !catalog) {
      void fill(value);
      return;
    }
    try {
      const plan = planFormCandidates(
        draft.form_editor ?? emptyFormEditor(),
        review.forms,
        catalog.items
      );
      if (!plan.rows.length) throw new Error(tForms("review_structure_error"));
      setError("");
      setPreview({ generation: value, rows: plan.rows });
    } catch (e) {
      setError(reviewError(e, tForms("review_preview_error")));
    }
  }
  const refresh = candidateMode && !!result?.done && !resumable;

  const relationsLayout = selection.section === "relations";
  const englishDefinitionLayout = isEnglishDefinition(selection);
  const shareableDefinition =
    englishDefinitionLayout &&
    selection.senseId &&
    dialectUsageFor?.(selection.senseId) === "general" &&
    draft.senses.some(
      (sense) =>
        sense.id === selection.senseId &&
        canFillSharedDefinition(sense.definitions)
    );
  const regionalDefinitionAction = t("definition_ai_regional", {
    accent: t(target === "en-US" ? "dialect_us" : "dialect_uk")
  });
  const scopedSection = examplesLayout
    ? "examples"
    : relationsLayout
      ? "relations"
      : englishDefinitionLayout
        ? "definitions"
        : selection.section === "forms"
          ? "forms"
          : undefined;
  const scopedLayout = scopedSection !== undefined;
  const scopeGloss =
    (relationsLayout || englishDefinitionLayout) && selection.senseId
      ? generationSenses(draft, medium, selection)[0]?.gloss.trim()
      : undefined;
  const definitionLayout = selection.section === "definitions";
  const candidateLayout =
    scopedLayout || definitionLayout || selection.section === "equivalents";
  const lookupPending =
    lookupMode && !rules && !pending && !currentGeneration && lookingUp;
  const scopedPreview =
    scopedSection !== undefined &&
    generation?.result.done &&
    (!pending || generation.result.proposals[scopedSection].length > 0);
  const showPreview = !scopedLayout || scopedPreview;
  const scopedStepFailed =
    result?.done &&
    result.steps.find(
      ({ section, state }) => section === scopedSection && state === "failed"
    );
  const noNewCandidates =
    scopedSection !== undefined &&
    currentCandidate &&
    hasUsableCandidates(currentCandidate) &&
    currentGeneration?.result.done &&
    !scopedStepFailed &&
    !currentGeneration.result.proposals[scopedSection].length;
  const scopedActionLabel = resumable
    ? tForms(error ? "entry_ai_form_retry" : "entry_ai_form_resume")
    : scopedStepFailed || (error && !generation)
      ? tForms("entry_ai_form_retry")
      : result?.done
        ? t("entry_ai_refresh")
        : tForms("entry_ai_form_start");
  const scopedProgress = pending
    ? englishDefinitionLayout
      ? tForms(
          scopedPreview
            ? "entry_ai_definition_regenerating"
            : "entry_ai_definition_generating",
          { section: sectionLabel }
        )
      : tForms(
          examplesLayout
            ? scopedPreview
              ? "example_regenerating"
              : "example_generating"
            : relationsLayout
              ? scopedPreview
                ? "entry_ai_relation_regenerating"
                : "entry_ai_relation_generating"
              : scopedPreview
                ? "entry_ai_form_regenerating"
                : "entry_ai_form_generating"
        )
    : lookupPending && !error && !scopedPreview
      ? t("entry_ai_lookup_pending")
      : undefined;
  const stopGeneration = (
    <Button
      onClick={() => {
        active.current?.abort();
        setFeedback(tForms("review_stopped"));
      }}
    >
      {scopedLayout ? tForms("entry_ai_form_stop") : t("assistant_stop")}
    </Button>
  );
  const returnToEditor =
    ((formApplied && selection.section === "forms") ||
      (examplesLayout && addedExamples > 0)) &&
    !error &&
    !pending &&
    !review.dirty &&
    !unsentFormQuestion &&
    !review.busy;
  function changeRules(text: string) {
    if (text === rules) return;
    setStudio({ scope: studioScope, rules: text });
    setResume(undefined);
    setLastCandidate(undefined);
    setGeneration(undefined);
    setFeedback("");
    setError("");
    setAddedExamples(0);
    setFormApplied(false);
  }
  const rulesLocked =
    locked ||
    pending ||
    reviewDirty ||
    applyingCandidate ||
    review.busy ||
    exampleReview.busy;
  const templates = loadStudio && open && !sectionChat && (
    <TemplatePicker
      key={studioScope}
      load={loadStudio}
      section={fromSection ? selection.section : "all"}
      disabled={rulesLocked}
      change={changeRules}
    />
  );
  const examplePreferences = examplesLayout && askExampleCandidate && (
    <ExamplePreferences
      options={options}
      disabled={locked || pending || chatBusy || (!!sectionChat && reviewDirty)}
      change={(value) => {
        setOptions(value);
        setResume(undefined);
      }}
    />
  );
  const lookupFailure = lookupMode &&
    !rules &&
    !pending &&
    !currentGeneration &&
    lookupError && (
      <Alert
        type="error"
        title={t("entry_ai_lookup_failed")}
        action={
          <Button onClick={() => setLookupAttempt((n) => n + 1)}>
            {t("entry_ai_retry_lookup")}
          </Button>
        }
      />
    );
  const sourceWarning = ((reviewing && lookup && askFormCandidate && !source) ||
    (examplesLayout &&
      canUse &&
      askExampleCandidate &&
      !generation?.sourceRunId)) &&
    !pending &&
    !lookingUp && (
      <Alert
        type="warning"
        title={tForms("review_source_error")}
        action={
          <Button
            size="small"
            disabled={locked}
            onClick={() => setLookupAttempt((n) => n + 1)}
          >
            {tForms("review_reload_source")}
          </Button>
        }
      />
    );
  const formReviewStatus = reviewing &&
    (review.busy || review.dirty || unsentFormQuestion) && (
      <Typography.Text role="status">
        {review.busy
          ? tForms("review_busy")
          : review.waiting
            ? tForms("review_waiting", { count: review.waiting })
            : unsentFormQuestion
              ? tForms("form_chat_unsent")
              : tForms("review_changed", { count: review.changed })}
      </Typography.Text>
    );
  const batchPicker = (equivalentBatchCount > 1 || invalidEquivalentBatch) && (
    <Select
      aria-label={t("entry_ai_equivalent_batch")}
      value={invalidEquivalentBatch ? undefined : activeEquivalentBatch}
      placeholder={t("entry_ai_equivalent_batch")}
      disabled={locked || pending || chatBusy || applyingCandidate}
      options={Array.from(
        { length: Math.max(1, equivalentBatchCount) },
        (_, batch) => ({
          value: batch,
          label: !equivalentCount
            ? t("eq_empty")
            : t("entry_ai_equivalent_batch_range", {
                from: batch * equivalentBatchSize + 1,
                to: Math.min((batch + 1) * equivalentBatchSize, equivalentCount)
              })
        })
      )}
      onChange={(batch) => {
        const { equivalentBatch: _previous, ...binding } = selection;
        openSection(
          equivalentBatchCount > 1
            ? { ...binding, equivalentBatch: batch }
            : binding
        );
      }}
    />
  );
  const regionalGrammar =
    previewSection === "definitions" && selection.locale
      ? recommendDefinitionGrammar(
          draft,
          selection.senseId,
          selection.locale,
          target,
          catalog
        )
      : undefined;
  const sharedGrammar =
    previewSection === "definitions" && shareableDefinition
      ? recommendDefinitionGrammar(
          draft,
          selection.senseId,
          "en",
          target,
          catalog
        )
      : undefined;
  const suggestedGrammar = regionalGrammar ?? sharedGrammar;
  const definitionGrammar = suggestedGrammar
    ? {
        text: suggestedGrammar,
        action:
          shareableDefinition && regionalGrammar !== sharedGrammar
            ? regionalGrammar
              ? regionalDefinitionAction
              : t("definition_ai_share")
            : undefined
      }
    : undefined;
  const resultView = previewSection && generation && showPreview && (
    <PartOfSpeechLabelsProvider items={catalog?.items}>
      <FormTypeLabelsProvider items={formTypes}>
        <GenerationResult
          candidatesOnly={!!sectionChat}
          key={generation.result.run_id}
          exampleReview={
            examplesLayout && canUse ? (
              <ExampleCandidates
                review={exampleReview}
                draft={draft}
                pos={exampleSense?.pos}
              />
            ) : undefined
          }
          headword={generation.run.input.headword}
          sources={generation.result.sources}
          refreshReference={
            refreshReference &&
            generation.run.entryId === entryId &&
            generation.run.input.base_revision === revision &&
            generation.run.input.headword === draft.headword &&
            !locked
              ? (source, signal) =>
                  refreshReference(
                    entryId,
                    {
                      base_revision: generation.run.input.base_revision,
                      headword: generation.run.input.headword,
                      source
                    },
                    signal
                  )
              : undefined
          }
          {...(previewSection === "grammar"
            ? {
                section: "grammar",
                grammar: generation.result.proposals.grammar,
                target: generation.run.input.target
              }
            : previewSection === "groups"
              ? {
                  section: "groups",
                  groups: generation.result.proposals.groups,
                  senses: generation.run.input.senses
                }
              : isMeaningGenerationSection(previewSection)
                ? {
                    section: previewSection,
                    hideCandidates:
                      (relationsLayout || englishDefinitionLayout) &&
                      !!scopedStepFailed &&
                      !currentCandidate,
                    proposals: generation.result.proposals,
                    input: generation.run.input,
                    locale: selection.locale,
                    senseLabel: selection.senseLabel,
                    definitionGrammar,
                    medium,
                    sectionLabel:
                      sectionLabel ?? t(`entry_ai_${previewSection}`)
                  }
                : {
                    section: "forms",
                    review: reviewing ? review : undefined,
                    forms:
                      scopedLayout && scopedStepFailed && !currentCandidate
                        ? undefined
                        : generation.result.proposals.forms
                  })}
        />
      </FormTypeLabelsProvider>
    </PartOfSpeechLabelsProvider>
  );
  const acceptAction = canUse &&
    (!formChat || catalog) &&
    !(examplesLayout && returnToEditor) && (
      <>
        {shareableDefinition && (
          <Button
            disabled={locked || pending || chatBusy || applyingCandidate}
            onClick={() =>
              prepareFill({
                ...generation,
                run: {
                  ...generation.run,
                  binding: { ...generation.run.binding, shareDefinition: true }
                }
              })
            }
          >
            {t("definition_ai_share")}
          </Button>
        )}
        <Button
          type={returnToEditor ? undefined : "primary"}
          disabled={
            locked ||
            pending ||
            chatBusy ||
            applyingCandidate ||
            (examplesLayout &&
              (missingExamples ||
                exampleReview.busy ||
                !exampleReview.selected.length ||
                !!exampleReview.waiting)) ||
            (reviewing &&
              (review.busy || !!review.waiting || unsentFormQuestion))
          }
          loading={applyingCandidate}
          onClick={() => prepareFill(generation)}
        >
          {shareableDefinition
            ? regionalDefinitionAction
            : formChat
              ? tForms("form_chat_accept")
              : reviewing || examplesLayout
                ? tForms("review_preview")
                : sectionChat
                  ? tForms("section_apply")
                  : t("entry_ai_use_candidates")}
        </Button>
      </>
    );
  const generationActions = (
    <Space wrap>
      {scopedLayout && pending && stopGeneration}
      {reviewDirty && (
        <>
          <Button
            type="text"
            disabled={locked || pending || review.busy || exampleReview.busy}
            onClick={() => setConfirm("reset")}
          >
            {tForms("review_reset")}
          </Button>
        </>
      )}
      <Button
        type={
          scopedLayout && !canUse && !returnToEditor ? "primary" : undefined
        }
        loading={pending}
        disabled={
          locked ||
          pending ||
          applyingCandidate ||
          (reviewing && review.busy) ||
          (examplesLayout &&
            (lookupPending || !exampleSense || exampleReview.busy)) ||
          invalidRules ||
          missingGroupSenses ||
          missingGloss ||
          invalidEquivalentBatch
        }
        onClick={() =>
          reviewDirty
            ? setConfirm("refresh")
            : void start(selection, resumable, refresh && lookupMode)
        }
      >
        {scopedLayout
          ? pending
            ? pendingScopedActionLabel
            : scopedActionLabel
          : resumable && !pending
            ? tForms("entry_ai_form_resume")
            : refresh
              ? t("entry_ai_refresh")
              : selection.section === "all"
                ? t("entry_ai_generate_entry")
                : t("entry_ai_generate_section", {
                    section: sectionLabel
                  })}
      </Button>
      {acceptAction}
      {returnToEditor && (
        <Button type="primary" onClick={() => setOpen(false)}>
          {tForms("review_back")}
        </Button>
      )}
      {!scopedLayout && pending && stopGeneration}
    </Space>
  );

  return (
    <GenerationContext.Provider value={actions}>
      {children}
      {visible &&
        open &&
        examplesLayout &&
        exampleReview.preview &&
        generation && (
          <ExamplePreview
            review={exampleReview}
            context={[draft.headword, selection.senseLabel, exampleSense?.gloss]
              .filter(Boolean)
              .join(" · ")}
            error={error}
            confirm={() => {
              if (!missingExamples)
                void fill({
                  ...generation,
                  result: {
                    ...generation.result,
                    proposals: {
                      ...generation.result.proposals,
                      ...exampleReview.proposals()
                    }
                  }
                });
            }}
          />
        )}
      {visible && open && (reviewing || examplesLayout) && confirm && (
        <Modal
          open
          title={tForms(
            examplesLayout && confirm !== "reset"
              ? `example_${confirm}_title`
              : `review_${confirm}_title`
          )}
          onCancel={() => setConfirm(undefined)}
          footer={
            <Space>
              <Button onClick={() => setConfirm(undefined)}>
                {tForms("review_continue")}
              </Button>
              <Button
                danger
                disabled={pending || applyingCandidate}
                onClick={() => {
                  setConfirm(undefined);
                  if (confirm === "refresh") {
                    void start(selection, resumable, refresh && lookupMode);
                    return;
                  }
                  if (examplesLayout) exampleReview.reset();
                  else review.reset();
                  if (confirm === "close") setOpen(false);
                }}
              >
                {tForms(`review_${confirm}_action`)}
              </Button>
            </Space>
          }
        >
          {confirm === "refresh"
            ? tForms("review_refresh_warning")
            : tForms("review_discard_warning")}
        </Modal>
      )}
      {visible &&
        open &&
        reviewing &&
        preview &&
        preview.generation === generation && (
          <PartOfSpeechLabelsProvider items={catalog?.items}>
            <FormTypeLabelsProvider items={formTypes}>
              <FormApplyPreview
                rows={preview.rows}
                error={error}
                disabled={locked || pending || applyingCandidate}
                cancel={() => setPreview(undefined)}
                confirm={(selected) => {
                  void fill(
                    {
                      ...generation,
                      result: {
                        ...generation.result,
                        proposals: {
                          ...generation.result.proposals,
                          forms: review.forms
                        }
                      }
                    },
                    undefined,
                    selected
                  );
                }}
              />
            </FormTypeLabelsProvider>
          </PartOfSpeechLabelsProvider>
        )}
      {visible && (
        <Drawer
          title={
            sectionChat ? (
              tForms("section_studio")
            ) : scopedLayout ? (
              t("entry_ai_generate_section", { section: sectionLabel })
            ) : (
              <Space>
                {sectionLabel ? (
                  <Sparkles aria-hidden="true" />
                ) : (
                  <Bot aria-hidden="true" />
                )}
                {sectionLabel
                  ? t("entry_ai_generate_section", { section: sectionLabel })
                  : t("entry_ai_assistant")}
              </Space>
            )
          }
          open={open}
          onClose={() => {
            if (!applying.current) {
              if (reviewDirty || (reviewing && review.busy))
                setConfirm("close");
              else {
                if (sectionChat) active.current?.abort();
                setOpen(false);
              }
            }
          }}
          size={
            sectionChat
              ? "min(800px, calc(100vw - 32px))"
              : relationsLayout || englishDefinitionLayout
                ? "min(640px, calc(100vw - 32px))"
                : definitionLayout || scopedLayout
                  ? "min(960px, calc(100vw - 32px))"
                  : candidateLayout
                    ? "min(960px, 100vw)"
                    : previewSection
                      ? "min(880px, 100vw)"
                      : "min(440px, 100vw)"
          }
          classNames={
            sectionChat
              ? { body: "section-studio-body" }
              : scopedLayout
                ? { body: "lexicon-scoped-drawer-body" }
                : definitionLayout
                  ? { body: "lexicon-definition-drawer-body" }
                  : undefined
          }
          footer={
            candidateLayout && !sectionChat ? (
              <>
                {!scopedLayout && error && <Alert type="error" title={error} />}
                <div
                  className={scopedLayout ? "lexicon-scoped-footer" : undefined}
                >
                  {examplesLayout && (returnToEditor || canUse) ? (
                    <Typography.Text role="status">
                      {exampleReview.busy
                        ? tForms("example_busy")
                        : returnToEditor
                          ? tForms("example_added_draft", {
                              count: addedExamples
                            })
                          : exampleReview.waiting
                            ? tForms("review_waiting", {
                                count: exampleReview.waiting
                              })
                            : tForms("example_selected", {
                                count: exampleReview.selected.length
                              })}
                    </Typography.Text>
                  ) : formReviewStatus ? (
                    formReviewStatus
                  ) : returnToEditor ? (
                    <Typography.Text role="status">
                      {tForms("review_applied")}
                    </Typography.Text>
                  ) : (
                    typeof feedback === "string" &&
                    feedback && (
                      <Typography.Text role="status">
                        {feedback}
                      </Typography.Text>
                    )
                  )}
                  <div className="lexicon-meaning-actions">
                    {generationActions}
                  </div>
                </div>
              </>
            ) : undefined
          }
          destroyOnHidden
        >
          {open && sectionChat && selection.section !== "all" && (
            <SectionStudio
              key={studioScope}
              chat={sectionChat}
              binding={selection}
              label={sectionLabel!}
              range={batchPicker}
              previewOptions={examplePreferences}
              medium={medium}
              examples={examples}
              configuredExamples={configured}
              sectionCandidates={
                examplesLayout && canUse
                  ? exampleReview.proposals()
                  : generation?.result.proposals
              }
              generationDisabled={
                missingGroupSenses ||
                missingGloss ||
                invalidEquivalentBatch ||
                (examplesLayout &&
                  (lookupPending || !exampleSense || missingExamples))
              }
              setBusy={setChatBusy}
              dictionary={
                formChat && refreshReference
                  ? (source, signal) =>
                      refreshReference(
                        entryId,
                        {
                          base_revision: revision,
                          headword: draft.headword,
                          source
                        },
                        signal
                      )
                  : undefined
              }
              sources={generation?.result.sources}
              lookupPending={lookupPending}
              runId={generation?.run.input.run_id}
              previewChanges={(instructions) => {
                const prior =
                  resumable?.input.studio_instructions === instructions
                    ? resumable
                    : undefined;
                void start(selection, prior, !!generation, instructions);
              }}
              pending={pending}
              reviewing={review.busy || exampleReview.busy}
              inline={
                // A cached run can inform the conversation, but never stands
                // in for a stopped or failed preview underneath a new reply.
                canUse &&
                currentGeneration?.result.run_id ===
                  generation.result.run_id && (
                  <>
                    {resultView}
                    <div className="section-studio-accept">
                      {formReviewStatus}
                      {reviewDirty && (
                        <Button
                          type="text"
                          disabled={
                            locked ||
                            pending ||
                            chatBusy ||
                            review.busy ||
                            exampleReview.busy
                          }
                          onClick={() => setConfirm("reset")}
                        >
                          {tForms("review_reset")}
                        </Button>
                      )}
                      {acceptAction}
                    </div>
                  </>
                )
              }
              draft={draft}
              target={target}
              candidates={
                reviewing ? review.forms : generation?.result.proposals.forms
              }
              disabled={locked || applyingCandidate || pending}
              previewLocked={rulesLocked}
              stopPreview={stopGeneration}
              status={
                (error && !preview && <Alert type="error" title={error} />) ||
                (examplesLayout && missingExamples && (
                  <Alert type="warning" title={tForms("example_missing")} />
                )) ||
                (missingGloss && (
                  <Alert
                    type="info"
                    title={t("entry_ai_definition_needs_gloss")}
                  />
                )) ||
                ((missingGroupSenses || (examplesLayout && !exampleSense)) && (
                  <Alert type="info" title={t("entry_ai_groups_need_senses")} />
                )) ||
                (formApplied && (
                  <span role="status">{tForms("review_applied")}</span>
                )) ||
                (formChat && canUse && !catalog && (
                  <Alert type="warning" title={t("catalog_unavailable")} />
                )) ||
                (currentGeneration?.result.done && !canUse && (
                  <Alert
                    type="warning"
                    title={
                      currentGeneration.result.steps.some(
                        (step) => step.state === "failed"
                      )
                        ? tForms("review_generation_failed")
                        : tForms("review_empty_result")
                    }
                  />
                )) ||
                (typeof feedback === "string" && feedback && (
                  <span role="status">{feedback}</span>
                )) ||
                sourceWarning ||
                lookupFailure ||
                (lookupPending && (
                  <span role="status">{t("entry_ai_lookup_pending")}</span>
                ))
              }
            />
          )}
          {!sectionChat && (
            <Space
              direction="vertical"
              size="middle"
              className="lexicon-generation-drawer"
            >
              {templates}
              {examplesLayout ? (
                <PartOfSpeechLabelsProvider items={catalog?.items}>
                  <div className="example-context">
                    <ExampleContext
                      headword={draft.headword}
                      label={selection.senseLabel}
                      sense={exampleSense}
                      target={target}
                      status={
                        scopedProgress ? (
                          <Tag color="processing">{scopedProgress}</Tag>
                        ) : (
                          generatedTime
                        )
                      }
                      configured={configured}
                      expanded={!canUse}
                      missing={missingExamples}
                    />
                    {examplePreferences}
                    {exampleSense && !exampleSense.gloss.trim() && (
                      <Alert type="info" title={tForms("example_gloss_hint")} />
                    )}
                    {!exampleSense && (
                      <Alert
                        type="info"
                        title={t("entry_ai_groups_need_senses")}
                      />
                    )}
                  </div>
                </PartOfSpeechLabelsProvider>
              ) : reviewing ? (
                <div className="form-review-context">
                  <strong className="tsz-words" lang={target}>
                    {draft.headword}
                  </strong>
                  {scopedProgress ? (
                    <Tag color="processing">{scopedProgress}</Tag>
                  ) : (
                    generatedTime
                  )}
                </div>
              ) : scopedLayout ? (
                <Card size="small">
                  <div className="lexicon-scoped-context">
                    <div className="lexicon-scoped-headword">
                      <Typography.Text type="secondary">
                        {t("panel_current_entry")}
                      </Typography.Text>
                      <div className="lexicon-generation-identity">
                        <strong lang={target}>{draft.headword}</strong>
                        {selection.senseLabel && (
                          <Tag>{selection.senseLabel}</Tag>
                        )}
                      </div>
                      {scopeGloss && (
                        <Typography.Text type="secondary">
                          {scopeGloss}
                        </Typography.Text>
                      )}
                    </div>
                    <div>
                      <div role="status">
                        {scopedProgress && (
                          <Tag color="processing">{scopedProgress}</Tag>
                        )}
                      </div>
                      {!scopedProgress &&
                        (generatedTime ||
                          (!englishDefinitionLayout &&
                            (!relationsLayout || !scopedPreview) && (
                              <Space wrap size="small">
                                {relationsLayout ? (
                                  RELATION_TYPES.map((kind) => (
                                    <Tag key={kind}>
                                      {relationLabel(kind, t)}
                                    </Tag>
                                  ))
                                ) : (
                                  <>
                                    <Tag>{t("dialect_uk")}</Tag>
                                    <Tag>{t("dialect_us")}</Tag>
                                  </>
                                )}
                              </Space>
                            )))}
                    </div>
                  </div>
                </Card>
              ) : candidateLayout ? (
                <div className="lexicon-meaning-context">
                  <strong lang={target}>{draft.headword}</strong>
                  {selection.senseLabel && <Tag>{selection.senseLabel}</Tag>}
                </div>
              ) : (
                <Typography.Text strong>
                  {draft.headword}
                  {selection.senseLabel && ` · ${selection.senseLabel}`}
                </Typography.Text>
              )}
              {relationsLayout &&
                selection.senseId &&
                !scopeGloss &&
                !pending &&
                !scopedPreview && (
                  <Alert
                    type="info"
                    role="note"
                    title={tForms("entry_ai_relation_gloss_first")}
                    description={tForms("entry_ai_relation_gloss_steps")}
                  />
                )}
              {batchPicker}
              {selection.section === "all" && !result && (
                <div>
                  <Typography.Text type="secondary">
                    {t("entry_ai_scope")}
                  </Typography.Text>
                  <div>
                    <Space wrap size="small">
                      {sections
                        .filter((s) => s !== "dialect")
                        .map((s) => (
                          <Tag key={s}>{t(`entry_ai_${s}`)}</Tag>
                        ))}
                    </Space>
                  </div>
                </div>
              )}
              {!available && (
                <Alert type="info" title={t("entry_ai_unavailable")} />
              )}
              {missingGroupSenses && (
                <Alert type="info" title={t("entry_ai_groups_need_senses")} />
              )}
              {missingGloss && (
                <Alert
                  type="info"
                  title={t("entry_ai_definition_needs_gloss")}
                />
              )}
              {!candidateLayout && generationActions}
              {!scopedLayout && lookupPending && (
                <Typography.Text type="secondary" role="status">
                  {t("entry_ai_lookup_pending")}
                </Typography.Text>
              )}
              {lookupFailure}
              {!candidateLayout && error && (
                <Alert
                  type="error"
                  title={error}
                  action={
                    retryFill && (
                      <Button
                        disabled={locked || pending || applyingCandidate}
                        onClick={() => void retryEntryFill(retryFill)}
                      >
                        {t("entry_ai_retry_fill")}
                      </Button>
                    )
                  }
                />
              )}
              {feedback &&
                (!candidateLayout || typeof feedback !== "string") &&
                (typeof feedback === "string" ? (
                  <p role="status">{feedback}</p>
                ) : (
                  <div role="status">
                    <p>{feedback.summary}</p>
                    <ul>
                      {feedback.skippedForms.map((row) => {
                        const pos = catalog?.items.find(
                          (item) => item.code === row.pos
                        );
                        const type = catalog?.form_types?.find(
                          (item) => item.code === row.form_type
                        );
                        return (
                          <li key={row.key}>
                            {pos
                              ? localizedCatalogName(pos, i18n.language)
                              : row.pos}
                            {" · "}
                            {type
                              ? localizedCatalogName(type, i18n.language)
                              : row.form_type}
                            {" · "}
                            {row.message && t(row.message)}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              {scopedLayout && scopedProgress && !scopedPreview && (
                <Card size="small" aria-hidden="true">
                  <Skeleton title={false} />
                </Card>
              )}
              {scopedLayout &&
                !preview &&
                !exampleReview.preview &&
                !pending &&
                (error || scopedStepFailed) && (
                  <Alert
                    type="error"
                    description={
                      examplesLayout && !error && scopedStepFailed
                        ? failureReasons[scopedStepFailed.error]
                        : undefined
                    }
                    title={
                      error ||
                      (englishDefinitionLayout
                        ? tForms("entry_ai_definition_failed", {
                            section: sectionLabel
                          })
                        : tForms(
                            examplesLayout
                              ? "example_failed"
                              : relationsLayout
                                ? "entry_ai_relation_failed"
                                : "entry_ai_form_failed"
                          ))
                    }
                  />
                )}
              {scopedLayout && !pending && noNewCandidates && (
                <Alert
                  type="info"
                  title={tForms("entry_ai_form_no_new_candidates")}
                />
              )}
              {selection.section === "forms" &&
              !generation &&
              !pending &&
              !lookupPending &&
              draft.form_editor?.pos.length ? (
                <PartOfSpeechLabelsProvider items={catalog?.items}>
                  <FormTypeLabelsProvider items={formTypes}>
                    <ConfiguredFormsPreview editor={draft.form_editor} />
                  </FormTypeLabelsProvider>
                </PartOfSpeechLabelsProvider>
              ) : null}
              {sourceWarning}
              {resultView}
              {result && (
                <details
                  open={
                    (!scopedLayout &&
                      (pending ||
                        result.steps.some((s) => s.state === "failed"))) ||
                    undefined
                  }
                >
                  <summary>{tForms("review_progress")}</summary>
                  {!scopedLayout && generatedTime}
                  <ul>
                    {result.steps.map((s) => (
                      <li key={s.section}>
                        {t(`entry_ai_${s.section}`)} ·{" "}
                        {statuses[s.state] ?? s.state}
                        {s.state === "completed" &&
                          tForms("review_items", {
                            count: result.proposals[s.section].length
                          })}
                        {s.error &&
                          ` · ${failureReasons[s.error] ?? tForms("review_no_generation")}`}
                        {!scopedLayout &&
                          s.state === "failed" &&
                          (selection.section === "all" ||
                            selection.section === s.section) &&
                          s.section !== "dialect" &&
                          result.done &&
                          sections.includes(s.section) && (
                            <Button
                              type="link"
                              size="small"
                              disabled={disabled || pending}
                              onClick={() => {
                                const binding = {
                                  ...selection,
                                  section: s.section
                                };
                                void start(
                                  binding,
                                  undefined,
                                  supportsCandidateLookup(binding)
                                );
                              }}
                            >
                              {tForms("review_regenerate_section", {
                                section: t(`entry_ai_${s.section}`)
                              })}
                            </Button>
                          )}
                      </li>
                    ))}
                  </ul>
                  <ul>
                    {result.sources
                      .filter(
                        (source) =>
                          !previewSection ||
                          (!externalDictionaries.has(source.source) &&
                            !(
                              previewSection === "forms" &&
                              source.source === builtInDictionary.source
                            ))
                      )
                      .map((s, i) => (
                        <li key={`${s.source}-${i}`}>
                          {s.locator.startsWith("https://") ? (
                            <a
                              href={s.locator}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {s.source}
                            </a>
                          ) : (
                            s.source
                          )}{" "}
                          · {sourceStatus[s.status] ?? s.status}
                          {s.status === "found" &&
                            s.excerpt &&
                            ` · ${s.excerpt}`}
                        </li>
                      ))}
                  </ul>
                </details>
              )}
            </Space>
          )}
        </Drawer>
      )}
    </GenerationContext.Provider>
  );
}
