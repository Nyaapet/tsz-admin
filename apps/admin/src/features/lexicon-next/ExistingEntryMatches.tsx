import { useLexiconListTranslation } from "@/features/dictionary/i18n/list";
import { PartOfSpeechAbbreviation } from "@/features/dictionary/part-of-speech/PartOfSpeechAbbreviation";
import { usePartOfSpeechCatalog } from "@/features/dictionary/part-of-speech/api";
import { createPartOfSpeechLookup } from "@/features/dictionary/part-of-speech/catalog";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import {
  Alert,
  Badge,
  EmptyState,
  Button,
  Card,
  Space,
  Spin,
  Tag
} from "@tsz/ui/admin/display";
import { Pagination } from "@tsz/ui/admin/table";
import type { NextEntryMatches, NextWorkspaceEntry } from "@tsz/types";
import { useEffect, useId, useRef, useMemo, type ReactNode } from "react";

import { usePartOfSpeechLabel } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";

export function ExistingEntryMatches({
  result,
  kind,
  languageSearch,
  disabled,
  loading,
  onPageChange,
  assistantAction,
  action,
  hint,
  pageError
}: {
  result: NextEntryMatches;
  kind: NextWorkspaceEntry["kind"];
  languageSearch?: string;
  disabled: boolean;
  loading: boolean;
  onPageChange: (page: number) => void;
  action: ReactNode;
  hint?: ReactNode;
  pageError?: { page: number; message: string };
  assistantAction?: (entry: NextWorkspaceEntry) => ReactNode;
}) {
  const { t } = useLexiconEditorTranslation();
  const { t: listT } = useLexiconListTranslation();
  const catalog = usePartOfSpeechCatalog();
  const lookup = useMemo(
    () => createPartOfSpeechLookup(catalog.data),
    [catalog.data]
  );
  const posLabel = usePartOfSpeechLabel();
  const matches = assistantAction
    ? [
        ...new Map(
          [...result.items, ...(result.annotation_items ?? [])].map((entry) => [
            entry.id,
            entry
          ])
        ).values()
      ]
    : result.items;
  const rows = matches.map((entry) => {
    const forms = [...new Set(entry.forms.map((form) => form.text))];
    return { entry, name: forms.join(" / ") || entry.headword };
  });
  const titleId = useId();
  const paged = result.pagination.total_pages > 1;
  const region = useRef<HTMLElement>(null);
  const previousResult = useRef(result);
  useEffect(() => {
    if (previousResult.current !== result) {
      region.current?.focus();
      previousResult.current = result;
    }
  }, [result]);
  return (
    <section
      ref={region}
      tabIndex={-1}
      className="lexicon-next-existing-matches"
      data-assistant={assistantAction ? true : undefined}
      data-long-names={rows.some((row) => row.name.length > 18) || undefined}
      aria-label={t("next_editor_matching_results")}
    >
      <Card
        aria-labelledby={titleId}
        title={<h2 id={titleId}>{t("next_editor_matched_entries")}</h2>}
        extra={
          <Space wrap>
            {loading && (
              <Spin
                size="small"
                aria-label={t("next_editor_loading_matches")}
              />
            )}
            <span>
              {t("next_editor_dictionary_match_count", {
                count: Math.max(result.pagination.total, matches.length)
              })}
            </span>
            {paged && action}
          </Space>
        }
      >
        {assistantAction && (
          <Alert type="info" title={t("entry_ai_choose_entry")} />
        )}
        {paged && hint && (
          <span className="lexicon-next-action-hint">{hint}</span>
        )}
        {matches.length ? (
          <div
            key={result.pagination.page}
            role="table"
            aria-labelledby={titleId}
            className={
              paged
                ? "lexicon-next-matches lexicon-next-paged"
                : "lexicon-next-matches"
            }
          >
            <div className="lexicon-match-columns" role="row">
              {(
                [
                  "status",
                  "entry_name",
                  "column_common_meaning",
                  "pos",
                  "actions"
                ] as const
              ).map((key) => (
                <span key={key} role="columnheader">
                  {listT(key)}
                </span>
              ))}
            </div>
            {rows.map(({ entry, name }) => (
              <div key={entry.id} role="row" className="lexicon-match-row">
                <div role="cell" className="lexicon-match-status">
                  <Badge
                    status="default"
                    text={
                      entry.status === "draft"
                        ? t("panel_draft")
                        : t("next_editor_trash")
                    }
                  />
                </div>
                <div role="cell" className="lexicon-match-name">
                  <strong className="tsz-words">
                    {name}
                    {entry.annotation_visible && entry.annotation && (
                      <sup>{entry.annotation}</sup>
                    )}
                  </strong>
                  {entry.kind !== kind && (
                    <Tag>
                      {entry.kind === "word"
                        ? t("next_editor_word")
                        : t("next_editor_phrase")}
                    </Tag>
                  )}
                </div>
                <div role="cell" className="lexicon-match-gloss">
                  {entry.gloss || "—"}
                </div>
                <div role="cell" className="lexicon-match-pos">
                  {entry.part_of_speech.length
                    ? entry.part_of_speech.map((code) => (
                        <span key={code} title={posLabel(code)}>
                          <PartOfSpeechAbbreviation
                            lookup={lookup}
                            code={code}
                          />
                        </span>
                      ))
                    : "—"}
                </div>
                <div role="cell" className="lexicon-next-match-actions">
                  {assistantAction?.(entry)}
                  <Button
                    type="link"
                    href={`/lexicon-next/${entry.id}${languageSearch ? `?${languageSearch}` : ""}`}
                    disabled={disabled}
                  >
                    {entry.status === "draft"
                      ? t("next_editor_continue")
                      : t("next_editor_view_entry")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="lexicon-next-empty-row">
            <EmptyState description={t("next_editor_no_matched_entries")} />
            {!paged && !hint && action}
          </div>
        )}
        {pageError && (
          <Alert
            type="error"
            showIcon
            title={pageError.message}
            action={
              <Button
                disabled={disabled}
                onClick={() => onPageChange(pageError.page)}
              >
                {t("next_editor_retry_page")}
              </Button>
            }
          />
        )}
        {paged && (
          <Pagination
            size="small"
            current={result.pagination.page}
            pageSize={result.pagination.page_size}
            total={result.pagination.total}
            showTotal={(total, [from, to]) => `${from}–${to} / ${total}`}
            showSizeChanger={false}
            disabled={disabled}
            onChange={onPageChange}
          />
        )}
        {!paged && (hint || (matches.length > 0 && action)) && (
          <div className="lexicon-next-create-actions">
            {hint && <span className="lexicon-next-action-hint">{hint}</span>}
            {action}
          </div>
        )}
      </Card>
    </section>
  );
}
