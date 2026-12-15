import { FormReviewTable } from "./FormReviewTable";
import type { FormReview } from "./useFormReview";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  RefreshCw
} from "lucide-react";
import {
  Alert,
  Button,
  Card,
  Empty,
  Space,
  Tabs,
  Tag
} from "@tsz/ui/admin/display";
import { validateRuntimeSchema } from "@tsz/api-client";
import { convertDictionaryToUnified } from "@tsz/shared";
import type {
  AssistantCandidatePos,
  AssistantCandidateVariant,
  NextAgentGrammar,
  NextAgentGroup,
  NextAgentInput,
  NextAgentSource,
  NextDetectionResult,
  NextDictionarySource
} from "@tsz/types";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { useFormTypeLabel } from "@/features/dictionary/part-of-speech/FormTypeLabels";
import {
  usePartOfSpeechLabel,
  useSubPartOfSpeechLabel
} from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import {
  builtInDictionary,
  dictionaries,
  externalDictionaries,
  isEnglishDefinition
} from "./generationContext";
import {
  MeaningCandidateTable,
  type MeaningCandidates
} from "./MeaningCandidateTable";
import { DictionaryDetectionMatches } from "./DictionaryDetectionCard";
import { ReferenceEntryContent } from "./ReferenceEntryContent";
import { dictionaryReferenceEntry } from "./referenceEntryModel";
import { useFormGenerationTranslation } from "./formGenerationMessages";
import { V3FormContentOverview } from "@/features/dictionary/word-creation-v3/components/V3FormContentOverview";
import "@/features/dictionary/word-creation-v3/v3-forms.css";
import "@/features/dictionary/word-creation-v3/posTabs.css";
import "./GenerationResult.css";

type RefreshReference = (
  source: NextDictionarySource,
  signal: AbortSignal
) => Promise<NextAgentSource>;

function readBuiltInReference(source?: NextAgentSource) {
  if (source?.status !== "found") return undefined;
  try {
    const evidence: unknown = JSON.parse(source.excerpt);
    if (validateRuntimeSchema("NextDetectionResult", evidence).valid)
      return evidence as NextDetectionResult;
  } catch {
    // A stored reference can outlive the format that produced it.
  }
  return undefined;
}

function ReferenceSlider({
  sources,
  headword,
  showGrammar,
  showBuiltIn,
  refreshReference
}: {
  sources: NextAgentSource[];
  headword: string;
  showGrammar: boolean;
  showBuiltIn: boolean;
  refreshReference?: RefreshReference;
}) {
  const { t } = useFormGenerationTranslation();
  const titleId = useId();
  const [selectedIndex, setSelectedIndex] = useState<number>();
  const [refreshed, setRefreshed] = useState<
    Partial<
      Record<
        NextDictionarySource,
        { reference?: NextAgentSource; failed: boolean }
      >
    >
  >({});
  const [pendingSource, setPendingSource] = useState<NextDictionarySource>();
  const activeRefresh = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => activeRefresh.current?.abort(), []);
  const choices = showBuiltIn
    ? [...dictionaries, builtInDictionary]
    : dictionaries;
  const references = choices.map(
    ({ source }) =>
      (source === builtInDictionary.source
        ? undefined
        : refreshed[source]?.reference) ??
      sources.find((item) => item.source === source)
  );
  const grammarIndex = showGrammar
    ? references.findIndex((reference) => {
        const entry = dictionaryReferenceEntry(reference, headword);
        return !!(
          entry.grammarPatterns?.length || entry.grammarExamples?.length
        );
      })
    : -1;
  const defaultIndex =
    grammarIndex >= 0
      ? grammarIndex
      : Math.max(
          0,
          references.findIndex(
            (reference) =>
              reference?.status === "found" && reference.excerpt.trim()
          )
        );
  const index = selectedIndex ?? defaultIndex;
  const touch = useRef<{ x: number; y: number } | undefined>(undefined);
  const move = (offset: number) =>
    setSelectedIndex((current) =>
      Math.min(
        choices.length - 1,
        Math.max(0, (current ?? defaultIndex) + offset)
      )
    );

  const dictionary = choices[index]!;
  const row = references[index];
  const source = dictionary.source;
  const isBuiltIn = source === builtInDictionary.source;
  const builtIn = isBuiltIn ? readBuiltInReference(row) : undefined;
  const status =
    isBuiltIn && row?.status === "found" && !builtIn
      ? "unavailable"
      : row?.status;
  const statusLabel =
    status === "found"
      ? "entry_ai_source_found"
      : status === "unavailable"
        ? "entry_ai_source_unavailable"
        : status === "no_match"
          ? "entry_ai_source_no_match"
          : status === "not_configured"
            ? "entry_ai_source_not_configured"
            : "entry_ai_source_missing";
  const slideId = useId();
  const refreshLabel = t("entry_ai_reference_refresh", {
    dictionary: t(dictionary.label)
  });
  const refreshing = pendingSource === dictionary.source;

  async function refresh() {
    if (
      !refreshReference ||
      activeRefresh.current ||
      source === builtInDictionary.source
    )
      return;
    const controller = new AbortController();
    activeRefresh.current = controller;
    setSelectedIndex(index);
    setPendingSource(source);
    try {
      const reference = await refreshReference(source, controller.signal);
      if (controller.signal.aborted) return;
      const failed = reference.status === "unavailable";
      setRefreshed((current) => ({
        ...current,
        [source]: {
          reference: failed && row?.status === "found" ? row : reference,
          failed
        }
      }));
    } catch {
      if (!controller.signal.aborted) {
        setRefreshed((current) => ({
          ...current,
          [source]: { ...current[source], failed: true }
        }));
      }
    } finally {
      if (!controller.signal.aborted) {
        activeRefresh.current = undefined;
        setPendingSource(undefined);
      }
    }
  }

  return (
    <Card
      size="small"
      className="lexicon-reference-card"
      role="region"
      aria-labelledby={titleId}
      title={<h2 id={titleId}>{t("entry_ai_dictionary_references")}</h2>}
      extra={
        <Space size="small">
          {refreshReference && !isBuiltIn && (
            <Button
              type="text"
              aria-label={refreshLabel}
              title={refreshLabel}
              icon={<RefreshCw aria-hidden="true" size={16} />}
              loading={refreshing}
              disabled={pendingSource !== undefined && !refreshing}
              onClick={() => void refresh()}
            />
          )}
          <Button
            type="text"
            aria-label={t("entry_ai_reference_previous")}
            icon={<ChevronLeft aria-hidden="true" size={16} />}
            disabled={index === 0}
            onClick={() => move(-1)}
          />
          <Button
            type="text"
            aria-label={t("entry_ai_reference_next")}
            icon={<ChevronRight aria-hidden="true" size={16} />}
            disabled={index === choices.length - 1}
            onClick={() => move(1)}
          />
        </Space>
      }
    >
      <div
        className="lexicon-reference-switcher"
        role="group"
        aria-labelledby={titleId}
      >
        {choices.map(({ source, label }, position) => (
          <Button
            key={source}
            type="text"
            aria-pressed={position === index}
            aria-controls={slideId}
            onClick={() => setSelectedIndex(position)}
          >
            {t(label)}
          </Button>
        ))}
      </div>
      <div
        id={slideId}
        role="group"
        aria-label={t(dictionary.label)}
        aria-busy={refreshing}
        className="lexicon-reference-slide"
        onTouchStart={(event) => {
          const point = event.touches[0];
          if (point) touch.current = { x: point.clientX, y: point.clientY };
        }}
        onTouchCancel={() => {
          touch.current = undefined;
        }}
        onTouchEnd={(event) => {
          const start = touch.current;
          const end = event.changedTouches[0];
          touch.current = undefined;
          if (!start || !end) return;
          const dx = end.clientX - start.x;
          if (
            Math.abs(dx) > 40 &&
            Math.abs(dx) > Math.abs(end.clientY - start.y)
          ) {
            move(dx < 0 ? 1 : -1);
          }
        }}
      >
        <div className="lexicon-reference-meta">
          <Tag
            color={
              status === "found"
                ? "success"
                : status === "unavailable"
                  ? "error"
                  : "default"
            }
          >
            {t(statusLabel)}
          </Tag>
          {row?.locator.startsWith("https://") && (
            <a
              className="lexicon-reference-link"
              href={row.locator}
              target="_blank"
              rel="noreferrer"
            >
              {t("entry_ai_reference_open")}
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          )}
        </div>
        {!isBuiltIn && !refreshing && refreshed[source]?.failed && (
          <Alert type="error" title={t("entry_ai_reference_refresh_failed")} />
        )}
        {isBuiltIn ? (
          builtIn && <DictionaryDetectionMatches detection={builtIn} />
        ) : (
          <ReferenceEntryContent
            source={row}
            headword={headword}
            showGrammar={showGrammar}
          />
        )}
      </div>
    </Card>
  );
}

function previewVariant<D extends "uk" | "us">(
  variant: AssistantCandidateVariant,
  dialect: D,
  formId: string,
  isRegular: boolean
) {
  const id = `${formId}:${dialect}`;
  const actual = convertDictionaryToUnified(
    variant.dict_phonetic,
    variant.spelling,
    dialect,
    "citation"
  );
  return {
    id,
    dialect,
    spelling: variant.spelling,
    is_regular: isRegular,
    origin: "manual" as const,
    pronunciations: [
      {
        id: `${id}:reading`,
        dict_phonetic: variant.dict_phonetic,
        actual_pron: actual.ok ? actual.value : "",
        style: "citation" as const
      }
    ]
  };
}

function FormCandidatePreview({
  forms,
  title
}: {
  forms: AssistantCandidatePos[];
  title: string;
}) {
  const { t } = useLexiconEditorTranslation();
  const posLabel = usePartOfSpeechLabel();
  const formLabel = useFormTypeLabel();
  return (
    <div className="lexicon-next-editor lexicon-next-forms lexicon-form-candidate-preview">
      <Tabs
        className="word-pos-tabs"
        items={forms.map(({ pos, forms: variants }) => ({
          key: pos,
          label: (
            <strong className="word-pos-tab-content">{posLabel(pos)}</strong>
          ),
          children: (
            <Card
              size="small"
              className="v3-form-group-card"
              title={
                <h2 className="v3-form-group-heading">
                  {t("form_group_heading", { group: 1 })}
                </h2>
              }
            >
              <V3FormContentOverview
                caption={title}
                group={{ id: pos }}
                rows={variants.map((row) => {
                  const id = `${pos}:${row.form_type}`;
                  const label = formLabel(row.form_type);
                  return {
                    membershipId: id,
                    membershipCount: 1,
                    formLabel: label,
                    formTypeAriaLabel: label,
                    formTypeDisabled: true,
                    formTypeOptions: [],
                    form: {
                      id,
                      form_type: row.form_type,
                      regional_variants: {
                        mode: "uk_us",
                        uk: previewVariant(row.uk, "uk", id, row.is_regular),
                        us: previewVariant(row.us, "us", id, row.is_regular)
                      }
                    }
                  };
                })}
              />
            </Card>
          )
        }))}
      />
    </div>
  );
}

function GrammarCandidateTable({
  grammar,
  target,
  titleId
}: {
  grammar: NextAgentGrammar[];
  target: string;
  titleId: string;
}) {
  const { t } = useLexiconEditorTranslation();
  const posLabel = usePartOfSpeechLabel();
  const subPosLabel = useSubPartOfSpeechLabel();
  const groups = new Map<string, Map<string, string | undefined>>();
  for (const { pos, pattern, sub_pos } of grammar) {
    const patterns = groups.get(pos) ?? new Map<string, string | undefined>();
    patterns.set(pattern, patterns.get(pattern) ?? sub_pos);
    groups.set(pos, patterns);
  }
  const dialect =
    target === "en-GB"
      ? t("dialect_uk")
      : target === "en-US"
        ? t("dialect_us")
        : target;

  return (
    <table
      className="lexicon-proposal-table lexicon-proposal-grammar"
      aria-labelledby={titleId}
    >
      <thead>
        <tr>
          <th scope="col">{t("pos")}</th>
          <th scope="col">{t("sub_pos")}</th>
          <th scope="col">
            {t("grammar")} · {dialect}
          </th>
        </tr>
      </thead>
      {[...groups].map(([pos, patterns]) => (
        <tbody key={pos}>
          {[...patterns].map(([pattern, subPos], index) => (
            <tr key={pattern}>
              {index === 0 && (
                <th scope="rowgroup" rowSpan={patterns.size}>
                  {posLabel(pos)}
                </th>
              )}
              <td>{subPos ? subPosLabel(subPos) : "—"}</td>
              <td lang={target}>{pattern}</td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

type GenerationResultProps = {
  candidatesOnly?: boolean;
  exampleReview?: ReactNode;
  headword: string;
  sources: NextAgentSource[];
  refreshReference?: RefreshReference;
} & (
  | { section: "forms"; forms?: AssistantCandidatePos[]; review?: FormReview }
  | { section: "grammar"; grammar: NextAgentGrammar[]; target: string }
  | {
      section: "groups";
      groups: NextAgentGroup[];
      senses: NextAgentInput["senses"];
    }
  | (MeaningCandidates & { hideCandidates?: boolean })
);

function GroupCandidateTable({
  groups,
  senses,
  titleId
}: {
  groups: NextAgentGroup[];
  senses: NextAgentInput["senses"];
  titleId: string;
}) {
  const { t } = useLexiconEditorTranslation();
  const posLabel = usePartOfSpeechLabel();
  const bySense = new Map<number, NextAgentGroup>();
  for (const group of groups) {
    if (senses[group.sense] && !bySense.has(group.sense))
      bySense.set(group.sense, group);
  }

  return (
    <table
      className="lexicon-proposal-table lexicon-proposal-groups"
      aria-labelledby={titleId}
    >
      <thead>
        <tr>
          <th scope="col">{t("sense")}</th>
          <th scope="col">{t("chinese")}</th>
          <th scope="col">{t("english")}</th>
        </tr>
      </thead>
      <tbody>
        {[...bySense.values()].map(({ sense, name_zh, name_en }) => {
          const { pos, gloss } = senses[sense]!;
          return (
            <tr key={sense}>
              <th scope="row">
                {t("review_sense", { index: sense + 1 })} · {posLabel(pos)}
                {gloss && (
                  <div className="lexicon-proposal-secondary">{gloss}</div>
                )}
              </th>
              <td lang="zh">{name_zh}</td>
              <td lang="en">{name_en}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const proposalCopy = {
  forms: ["entry_ai_generated_forms", "entry_ai_no_form_proposals"],
  grammar: ["entry_ai_generated_grammar", "entry_ai_no_grammar_proposals"],
  groups: ["entry_ai_generated_groups", "entry_ai_no_group_proposals"]
} as const;

export function GenerationResult(props: GenerationResultProps) {
  const { t } = useFormGenerationTranslation();
  const titleId = useId();
  const title =
    "sectionLabel" in props
      ? t("entry_ai_generated_content", { section: props.sectionLabel })
      : t(proposalCopy[props.section][0]);
  const empty =
    "sectionLabel" in props
      ? t("entry_ai_no_content_proposals")
      : t(proposalCopy[props.section][1]);
  const reference = (
    <ReferenceSlider
      sources={props.sources}
      headword={props.headword}
      showGrammar={props.section === "grammar"}
      showBuiltIn={props.section === "forms"}
      refreshReference={props.refreshReference}
    />
  );
  const switchableViews = (candidates: ReactNode) =>
    props.candidatesOnly ? (
      candidates
    ) : (
      <Tabs
        size="small"
        items={[
          { key: "candidates", label: title, children: candidates },
          {
            key: "references",
            label: t("entry_ai_dictionary_references"),
            children: reference
          }
        ]}
      />
    );
  if (props.section === "examples" && props.exampleReview)
    return switchableViews(props.exampleReview);
  if (props.section === "forms") {
    if (!props.forms) return props.sources.length ? reference : null;
    return switchableViews(
      props.forms.length ? (
        props.review ? (
          <FormReviewTable
            review={props.review}
            title={title}
            dictionaryIPA={props.candidatesOnly}
          />
        ) : (
          <FormCandidatePreview forms={props.forms} title={title} />
        )
      ) : (
        <Card size="small">
          <Empty description={empty} />
        </Card>
      )
    );
  }

  const englishDefinition =
    "sectionLabel" in props && isEnglishDefinition(props);
  const separateReference = props.section === "relations" || englishDefinition;
  const hasDictionaryReferences =
    separateReference &&
    props.sources.some(({ source }) => externalDictionaries.has(source));
  if ("hideCandidates" in props && props.hideCandidates && separateReference)
    return hasDictionaryReferences ? reference : null;

  let table;
  switch (props.section) {
    case "grammar":
      if (props.grammar.length)
        table = (
          <GrammarCandidateTable
            grammar={props.grammar}
            target={props.target}
            titleId={titleId}
          />
        );
      break;
    case "groups":
      if (props.groups.length)
        table = (
          <GroupCandidateTable
            groups={props.groups}
            senses={props.senses}
            titleId={titleId}
          />
        );
      break;
    default:
      table = <MeaningCandidateTable {...props} titleId={titleId} />;
  }

  const emptyScopedResult =
    (props.section === "relations" && !props.proposals.relations.length) ||
    (englishDefinition &&
      "proposals" in props &&
      !props.proposals.definitions.length);
  const candidates = (
    <Card
      size="small"
      className="lexicon-proposal-card"
      aria-labelledby={titleId}
      title={
        emptyScopedResult ? undefined : (
          <h2 id={titleId}>
            {englishDefinition ? t("entry_ai_definition_body") : title}
          </h2>
        )
      }
    >
      {table ?? <Empty description={empty} />}
    </Card>
  );
  if (props.candidatesOnly) return candidates;
  if (separateReference)
    return hasDictionaryReferences ? switchableViews(candidates) : candidates;

  const candidatesFirst =
    props.section === "equivalents" || props.section === "definitions";
  return (
    <div
      className={`lexicon-generation-result${candidatesFirst ? " lexicon-generation-result-candidates-first" : ""}`}
    >
      {!candidatesFirst && reference}
      {candidates}
      {candidatesFirst && reference}
    </div>
  );
}
