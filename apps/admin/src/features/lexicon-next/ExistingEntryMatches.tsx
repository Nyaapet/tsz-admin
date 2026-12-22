import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import {
  Alert,
  EmptyState,
  Button,
  Card,
  Space,
  Spin,
  Tag
} from "@tsz/ui/admin/display";
import { Pagination } from "@tsz/ui/admin/table";
import type { NextEntryMatches } from "@tsz/types";
import { useEffect, useRef, type ReactNode } from "react";
import type { NextWorkspaceEntry } from "@tsz/types";
import { usePartOfSpeechLabel } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";

export function ExistingEntryMatches({
  result,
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
      aria-label={t("next_editor_matching_results")}
    >
      <Card
        title={<h2>{t("next_editor_lexicon")}</h2>}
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
        {paged && hint && <span className="lexicon-next-muted">{hint}</span>}
        {matches.length ? (
          <div className="lexicon-next-matches">
            {matches.map((entry) => {
              const names = [...new Set(entry.forms.map((form) => form.text))];
              if (!names.length) names.push(entry.headword);
              return (
                <article key={entry.id} className="lexicon-next-match">
                  <div className="lexicon-next-section-heading lexicon-next-existing-heading">
                    <div className="lexicon-next-existing-summary">
                      <Space wrap>
                        <strong className="tsz-words">
                          {names.join(" / ")}
                        </strong>
                        {entry.annotation_visible && entry.annotation && (
                          <sup>{entry.annotation}</sup>
                        )}
                        <Tag
                          color={
                            entry.status === "draft" ? "warning" : "default"
                          }
                        >
                          {entry.status === "draft"
                            ? t("panel_draft")
                            : t("next_editor_trash")}
                        </Tag>
                        <Tag>
                          {entry.kind === "word"
                            ? t("next_editor_word")
                            : t("next_editor_phrase")}
                        </Tag>
                        {entry.part_of_speech.map((pos) => (
                          <Tag key={pos}>{posLabel(pos)}</Tag>
                        ))}
                      </Space>
                      {entry.gloss && <p>{entry.gloss}</p>}
                    </div>
                    <Space wrap>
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
                    </Space>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState description={t("next_editor_no_matched_entries")} />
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
            showSizeChanger={false}
            disabled={disabled}
            onChange={onPageChange}
          />
        )}
        {!paged && (
          <div className="lexicon-next-create-actions">
            {hint && <span className="lexicon-next-action-hint">{hint}</span>}
            {action}
          </div>
        )}
      </Card>
    </section>
  );
}
