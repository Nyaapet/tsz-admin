import { Select } from "@tsz/ui/admin/forms";
import type { NextMeaning, LexiconTaxonomy } from "@tsz/types";
import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import type {
  NextPublication,
  WordRelationWritableV3,
  WordMeaningWritableV3
} from "@tsz/types";
import { Alert, Button } from "@tsz/ui/admin/display";
import { AdminControls } from "@tsz/ui/admin/context";
import { useAuthStore } from "@/lib/auth";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import type { RelatedSuggestionsSource } from "@/features/dictionary/relatedSuggestions";
import { V3RelationsGrid } from "@/features/dictionary/word-creation-v3/components/V3RelationsGrid";
import { groupRelations } from "@/features/dictionary/word-creation-v3/relationGroups";
import { MeaningSection } from "@/features/dictionary/word-creation-v3/components/V3MeaningSection";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { relationLabel } from "@/features/dictionary/word-creation-v3/presentation";
import { entryMeaningChoice } from "./entryMeaningChoice";
import { MeaningEmptyState } from "./MeaningEmptyState";

function useTargets(
  rows: WordRelationWritableV3[],
  requests: LexiconNextRequests
) {
  const actor = useAuthStore((state) => state.profile?.id);
  const ids = [
    ...new Set(
      rows.flatMap((row) => (row.target_word_id ? [row.target_word_id] : []))
    )
  ];
  const queries = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["admin-lexicon-next", "relation-target", actor, id],
      queryFn: () => requests.get(id),
      retry: false
    }))
  });
  return {
    entries: queries.flatMap((query) => (query.data ? [query.data] : [])),
    failed: queries.some((query) => query.isError),
    retry: () => {
      for (const query of queries) if (query.isError) void query.refetch();
    }
  };
}

export function Relations({
  compact = false,
  tags,
  assignments = [],
  onTagsChange,
  rows,
  entryId,
  meaningId,
  target,
  medium,
  requests,
  disabled,
  onChange
}: {
  compact?: boolean;
  tags?: LexiconTaxonomy[];
  assignments?: NextMeaning["relation_tags"];
  onTagsChange?: (rows: NonNullable<NextMeaning["relation_tags"]>) => void;
  rows: WordRelationWritableV3[];
  entryId: string;
  meaningId: string;
  target: string;
  medium: string;
  requests: LexiconNextRequests;
  disabled: boolean;
  onChange: (
    update: (rows: WordRelationWritableV3[]) => WordRelationWritableV3[]
  ) => void;
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  const [collapsed, setCollapsed] = useState(compact);
  const actor = useAuthStore((state) => state.profile?.id);
  const targets = useTargets(rows, requests);
  const relatedSource: RelatedSuggestionsSource = {
    key: ["admin-lexicon-next", "relations", actor ?? "", target, medium],
    suggestions: async (query, exclude) => {
      const page = await requests.list({
        target_language: "en",
        medium_locale: medium,
        headword: query,
        page_size: 4
      });
      return Promise.all(
        page.items
          .filter((entry) => entry.id !== exclude)
          .slice(0, 3)
          .map(async (entry) =>
            entryMeaningChoice(await requests.get(entry.id), target, medium)
          )
      );
    },
    meanings: async (id) => ({
      entry_id: id,
      meanings: entryMeaningChoice(await requests.get(id), target, medium)
        .meanings
    })
  };
  const snapshots = Object.fromEntries(
    rows.flatMap((row) => {
      const entry = targets.entries.find(
        (entry) => entry.id === row.target_word_id
      );
      if (!entry) return [];
      const word = entryMeaningChoice(entry, target, medium);
      return [
        [
          row.id,
          {
            headword: word.headword,
            gloss:
              word.meanings.find(
                (meaning) => meaning.meaning_id === row.target_meaning_id
              )?.gloss ?? ""
          }
        ]
      ];
    })
  );
  const count = groupRelations(rows).length;
  const meaning: WordMeaningWritableV3 = {
    id: meaningId,
    sub_pos: "",
    level: "A1",
    depends_on_context: false,
    definitions: [],
    sentences: [],
    relations: rows
  };
  return (
    <MeaningSection
      label={t("related_words")}
      count={count}
      unit={t(count === 1 ? "meaning_link_one" : "next_component_count_unit")}
      collapsed={collapsed && !targets.failed}
      onToggle={() => setCollapsed(!collapsed)}
    >
      {targets.failed && (
        <Alert
          type="error"
          title={t("meaning_relations_failed")}
          action={<Button onClick={targets.retry}>{t("retry")}</Button>}
        />
      )}
      <AdminControls componentDisabled={disabled}>
        <V3RelationsGrid
          renderTags={
            tags && onTagsChange
              ? (row, meaningNumber) => {
                  const label =
                    relationLabel(row.relation, t) +
                    " " +
                    (snapshots[row.id]?.headword ||
                      row.pending_target_headword ||
                      rows.indexOf(row) + 1) +
                    " " +
                    t("lex_tags");
                  return (
                    <Select
                      mode="multiple"
                      aria-label={
                        meaningNumber ? label + " " + meaningNumber : label
                      }
                      placeholder={t("lex_choose_tags")}
                      size="small"
                      maxTagCount={1}
                      maxTagPlaceholder={(hidden) => "+" + hidden.length}
                      className="word-relation-tags"
                      disabled={disabled || !tags.length}
                      value={
                        assignments.find((a) => a.relation_id === row.id)
                          ?.tag_ids ?? []
                      }
                      options={tags.map((tag) => ({
                        value: tag.id,
                        label: i18n.language.startsWith("en")
                          ? tag.name_en
                          : tag.name_zh
                      }))}
                      onChange={(tag_ids: string[]) => {
                        const rest = assignments.filter(
                          (a) => a.relation_id !== row.id
                        );
                        onTagsChange(
                          tag_ids.length
                            ? [...rest, { relation_id: row.id, tag_ids }]
                            : rest
                        );
                      }}
                    />
                  );
                }
              : undefined
          }
          compactEmpty
          key={`${target}:${medium}`}
          meaning={meaning}
          posIndex={0}
          meaningIndex={0}
          currentWordId={entryId}
          relatedSource={relatedSource}
          relationDisplaySnapshots={snapshots}
          renderEmpty={(type) => (
            <MeaningEmptyState
              icon={BookOpen}
              description={t(`relations_empty_${type}`)}
            />
          )}
          idFactory={() => crypto.randomUUID()}
          change={(mutation) => {
            if (disabled) return;
            onChange((current) => {
              const draft = {
                meaning_groups: [],
                pos: [
                  {
                    pos_id: "relations",
                    grammar_structures: [],
                    meanings: [
                      { ...meaning, relations: structuredClone(current) }
                    ]
                  }
                ]
              };
              mutation(draft);
              return draft.pos[0]!.meanings[0]!.relations;
            });
          }}
        />
      </AdminControls>
    </MeaningSection>
  );
}

export function RelationsPreview({
  compact = false,
  tagNames,
  assignments,
  frozenTargets,
  rows,
  target,
  medium,
  requests
}: {
  rows: WordRelationWritableV3[];
  compact?: boolean;
  tagNames?: Map<string, string>;
  assignments?: NextMeaning["relation_tags"];
  frozenTargets?: NextPublication["snapshot"]["relation_targets"];
  target: string;
  medium: string;
  requests: LexiconNextRequests;
}) {
  const { t } = useLexiconEditorTranslation();
  const targets = useTargets(frozenTargets ? [] : rows, requests);
  if (!rows.length) return null;
  return (
    <section
      className={compact ? "review-relations" : undefined}
      aria-label={t("related_words")}
    >
      <h4>
        {t("related_words")}{" "}
        {compact && (
          <small>{t("review_relations_count", { count: rows.length })}</small>
        )}
      </h4>
      {targets.failed && (
        <Alert
          type="error"
          title={t("meaning_relations_failed")}
          action={<Button onClick={targets.retry}>{t("retry")}</Button>}
        />
      )}
      {(["derivative", "synonym", "antonym"] as const).map((kind) => {
        const group = rows.filter((row) => row.relation === kind);
        return group.length ? (
          <div key={kind}>
            <strong>{relationLabel(kind, t)}</strong>
            <ul>
              {group.map((row) => {
                const entry = targets.entries.find(
                  (entry) => entry.id === row.target_word_id
                );
                const word = entry && entryMeaningChoice(entry, target, medium);
                const frozen = frozenTargets?.find(
                  (v) =>
                    v.entry_id === row.target_word_id &&
                    v.meaning_id === row.target_meaning_id
                );
                const gloss =
                  frozen?.gloss ??
                  word?.meanings.find(
                    (meaning) => meaning.meaning_id === row.target_meaning_id
                  )?.gloss ??
                  row.pending_target_gloss;
                return (
                  <li key={row.id}>
                    <span className="tsz-words">
                      {frozen?.forms.find((form) => form.locale === target)
                        ?.text ??
                        frozen?.forms.find((form) => form.locale === "en")
                          ?.text ??
                        frozen?.headword ??
                        word?.headword ??
                        row.pending_target_headword ??
                        "关联词读取中"}
                    </span>
                    {!compact && (
                      <>
                        {gloss && ` · ${gloss}`} · {row.score}%
                        {!row.target_word_id && (
                          <> · {t("review_plain_text")}</>
                        )}
                        {assignments
                          ?.find((a) => a.relation_id === row.id)
                          ?.tag_ids.map((id) => (
                            <span key={id}>
                              {" "}
                              · {tagNames?.get(id) ?? t("eq_unavailable_tag")}
                            </span>
                          ))}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null;
      })}
    </section>
  );
}
