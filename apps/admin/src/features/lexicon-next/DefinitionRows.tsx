import { SectionAI } from "./GenerationActions";
import { useState } from "react";
import type {
  NextDefinition,
  NextDialectUsage,
  NextGrammarStructure
} from "@tsz/types";
import { Alert, Button, Tag } from "@tsz/ui/admin/display";
import { Modal } from "@tsz/ui/admin/overlays";
import { SenseEmptyState } from "./SenseEmptyState";
import { Input, Select } from "@tsz/ui/admin/forms";
import { BookOpen, Plus, Trash2 } from "lucide-react";
import { SenseSection } from "@/features/dictionary/word-creation-v3/components/V3SenseSection";
import { V3RowIndex } from "@/features/dictionary/word-creation-v3/components/V3RowIndex";
import { DEFINITION_TEXT_SELECT_PROPS } from "@/features/dictionary/word-creation-v3/definitionTextSelect";
import { SortableDragHandle } from "@/features/dictionary/word-creation-v3/components/SortableDragHandle";
import {
  reorderVisibleRows,
  sortableRowClass,
  useSortableRows
} from "@/features/dictionary/word-creation-v3/sortableRows";
import { PronunciationPreviewProvider } from "@/features/dictionary/word-creation/PronunciationPreview";
import { EntryDialectContext } from "@/features/settings/useDialectPreference";
import {
  DefinitionText,
  type DefinitionAssociationContext
} from "./DefinitionText";
import {
  lexiconLocaleLabel,
  useLexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import { shareDefinition } from "./draftAudio";
import { grammarText, preferredLocaleRows } from "./model";
import "./definitions.css";

function newDefinition(locale: string): NextDefinition {
  return { id: crypto.randomUUID(), locale, text: "", style: "definition" };
}

function DefinitionList({ rows }: { rows: NextDefinition[] }) {
  return (
    <ol className="lexicon-definition-list">
      {rows.map((row) => (
        <li className="lexicon-next-sentence-text" key={row.id}>
          {row.content?.text || row.text || "—"}
        </li>
      ))}
    </ol>
  );
}

interface DefinitionRowsProps {
  rows: NextDefinition[];
  locale: string;
  dialectUsage?: NextDialectUsage;
  associationContext?: DefinitionAssociationContext;
  label: string;
  scopeId: string;
  disabled: boolean;
  grammars?: NextGrammarStructure[];
  grammarLocale: string;
  grammarDisabled: boolean;
  remaining: number;
  registerLeaveGuard?: (guard?: () => Promise<boolean>) => void;
  onChange: (update: (rows: NextDefinition[]) => NextDefinition[]) => void;
}

export function DefinitionRows(props: DefinitionRowsProps) {
  const {
    rows,
    locale,
    dialectUsage,
    label,
    scopeId,
    disabled,
    remaining,
    registerLeaveGuard,
    onChange
  } = props;
  const { t } = useLexiconEditorTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const [pending, setPending] = useState<NextDefinition>();
  const [shareSource, setShareSource] = useState<NextDefinition[]>();
  const english = locale === "en" || locale.startsWith("en-");
  const visible = english
    ? preferredLocaleRows(rows, locale)
    : rows.filter((row) => row.locale === locale);
  const shared =
    english && locale !== "en" ? rows.filter((row) => row.locale === "en") : [];
  const usingShared = shared.length > 0 && visible[0]?.locale === "en";
  const accent = t(locale === "en-US" ? "dialect_us" : "dialect_uk");
  const otherLocale = locale === "en-US" ? "en-GB" : "en-US";
  const otherAccent = t(locale === "en-US" ? "dialect_uk" : "dialect_us");
  const other = english ? rows.filter((row) => row.locale === otherLocale) : [];
  const general = english && dialectUsage === "general";
  const addShared =
    general && (usingShared || (!visible.length && !other.length));
  const singleRegion = visible.length ? visible : other;
  const canShare =
    general &&
    !shared.length &&
    !(visible.length && other.length) &&
    singleRegion.some((row) => row.text.trim());
  const sharingDisabled =
    disabled ||
    (!props.associationContext &&
      singleRegion.some((row) => row.associations?.length));
  const sourceChanged =
    shareSource &&
    (!canShare || JSON.stringify(shareSource) !== JSON.stringify(singleRegion));
  const createSpecific = usingShared || (general && !visible.length);
  const addRow = () => {
    const row = newDefinition(addShared ? "en" : locale);
    onChange((current) => [...current, row]);
  };
  const confirmSharing = () => {
    if (sharingDisabled || !shareSource || sourceChanged) return;
    const sourceLocale = shareSource[0]!.locale;
    onChange((current) =>
      current.map((row) =>
        row.locale === sourceLocale ? shareDefinition(row) : row
      )
    );
    setShareSource(undefined);
  };
  const content = (
    <SenseSection
      definitionLocale={locale}
      headerAction={
        <SectionAI
          section="definitions"
          locale={locale}
          label={label}
          disabled={disabled}
        />
      }
      label={label}
      count={visible.length}
      unit={t("next_editor_content_unit")}
      collapsed={collapsed}
      onToggle={() => setCollapsed(!collapsed)}
    >
      {usingShared && (
        <div className="lexicon-definition-scope">
          <Tag>{t("definition_shared_scope")}</Tag>
          {other.length
            ? t("definition_other_specific", { accent: otherAccent })
            : !disabled && t("definition_shared_impact")}
        </div>
      )}
      {canShare && (
        <>
          <div className="lexicon-definition-scope">
            {t("definition_other_available", {
              accent: visible.length ? accent : otherAccent,
              total: singleRegion.length
            })}
            {!disabled && (
              <Button
                size="small"
                disabled={sharingDisabled}
                onClick={() => setShareSource(singleRegion)}
              >
                {t("definition_share")}
              </Button>
            )}
          </div>
          {!visible.length && <DefinitionList rows={singleRegion} />}
        </>
      )}
      {shareSource && (
        <Modal
          open
          width={480}
          title={t("definition_share")}
          okText={t("definition_share_confirm")}
          cancelText={t("cancel")}
          onCancel={() => setShareSource(undefined)}
          onOk={confirmSharing}
          okButtonProps={{ disabled: sharingDisabled || sourceChanged }}
        >
          {sourceChanged ? (
            <Alert type="warning" title={t("definition_scope_changed")} />
          ) : (
            t("definition_shared_impact")
          )}
          <DefinitionList rows={shareSource} />
        </Modal>
      )}
      {visible.length > 0 && <DefinitionTable {...props} rows={visible} />}
      {!visible.length && !canShare && (disabled || remaining <= 0) && (
        <SenseEmptyState
          icon={BookOpen}
          description={
            !disabled && remaining <= 0
              ? t("definition_add_limit")
              : t("panel_no_yet", { p0: label })
          }
        />
      )}
      <div className="lexicon-definition-actions">
        {(addShared || !createSpecific) && (
          <Button
            block
            type="dashed"
            className="word-section-add-button"
            data-v3-field="definitions"
            icon={<Plus aria-hidden />}
            disabled={disabled || remaining <= 0}
            onClick={addRow}
          >
            {addShared
              ? t("definition_shared_add")
              : t("next_editor_add_row", { label })}
          </Button>
        )}
        {createSpecific && (
          <Button
            type="dashed"
            className="word-section-add-button"
            data-v3-field="definitions"
            icon={<Plus aria-hidden />}
            disabled={disabled || remaining <= 0}
            onClick={() => setPending(newDefinition(locale))}
          >
            {t("definition_specific_add", { accent })}
          </Button>
        )}
      </div>
      {pending && (
        <DefinitionText
          definition={pending}
          associationContext={props.associationContext}
          label={t("definition_specific_title", { accent })}
          initialVoiceLocale={locale === "en-US" ? "en-US" : "en-GB"}
          disabled={disabled || remaining <= 0}
          registerLeaveGuard={registerLeaveGuard}
          createHint={
            usingShared
              ? t("definition_specific_hint", { accent, total: shared.length })
              : undefined
          }
          onCancelCreate={() => setPending(undefined)}
          onChange={(created) => {
            onChange((current) => [...current, created]);
            setPending(undefined);
          }}
        />
      )}
      {!!shared.length && !usingShared && (
        <details className="lexicon-definition-shared">
          <summary>
            {t("definition_shared_saved", { total: shared.length })}
          </summary>
          {other.length ? (
            <DefinitionTable
              {...props}
              rows={shared}
              label={t("next_editor_definition_for_locale", {
                locale: lexiconLocaleLabel("en", t)
              })}
              scopeId={`${scopeId}:shared`}
            />
          ) : (
            <DefinitionList rows={shared} />
          )}
        </details>
      )}
    </SenseSection>
  );
  return english ? (
    <EntryDialectContext.Provider
      value={locale === "en-US" ? "en-US" : "en-GB"}
    >
      <PronunciationPreviewProvider readOnly={disabled}>
        {content}
      </PronunciationPreviewProvider>
    </EntryDialectContext.Provider>
  ) : (
    content
  );
}

function DefinitionTable({
  rows: visible,
  associationContext,
  locale,
  label,
  scopeId,
  disabled,
  grammars,
  grammarLocale,
  grammarDisabled,
  registerLeaveGuard,
  onChange
}: DefinitionRowsProps) {
  const { t, i18n } = useLexiconEditorTranslation();
  const english = locale === "en" || locale.startsWith("en-");
  const update = (next: NextDefinition) =>
    onChange((current) =>
      current.map((row) => (row.id === next.id ? next : row))
    );
  const sorting = useSortableRows({
    items: disabled ? [] : visible,
    scopeId,
    dragType: "application/x-tsz-next-definition",
    onChange: (next) => onChange((current) => reorderVisibleRows(current, next))
  });
  return (
    <div className="lexicon-next-definition-scroll">
      <table
        className="lexicon-next-definition-table"
        lang={i18n.language}
        data-unassessed={visible.some((row) => !row.level) || undefined}
        role="table"
        aria-label={label}
      >
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">
              <span className="sr-only">{t("next_editor_sort")}</span>
            </th>
            <th role="columnheader" scope="col">
              <span className="sr-only">{t("next_editor_level")}</span>
            </th>
            <th role="columnheader" scope="col">
              <span className="sr-only">{t("next_editor_mode")}</span>
            </th>
            <th role="columnheader" scope="col">
              {t("definition_sentence")}
              <span className="sr-only">
                {t(
                  english
                    ? "next_editor_definition_text_audio"
                    : "next_editor_definition_text"
                )}
              </span>
            </th>
            <th role="columnheader" scope="col">
              {t("next_editor_grammar_structure")}
            </th>
            <th role="columnheader" scope="col">
              <span className="sr-only">{t("actions")}</span>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {visible.map((row, index) => {
            const name = `${label} ${index + 1}`;
            const invalidGrammar =
              !!row.grammar_structure_id &&
              !grammars?.some((g) => g.id === row.grammar_structure_id);
            return (
              <tr
                role="row"
                key={row.id}
                data-v3-node-id={row.id}
                className={sortableRowClass(
                  "lexicon-next-definition-row",
                  sorting,
                  index
                )}
                onDragLeave={sorting.handleDragLeave}
                onDragOver={(event) => sorting.handleDragOver(event, index)}
                onDrop={(event) => sorting.handleDrop(event, index)}
              >
                <td role="cell">
                  <span className="word-sort-leading">
                    <SortableDragHandle
                      index={index}
                      label={t("next_editor_drag_row", { label: name })}
                      singleItemTitle={t("next_editor_sort_minimum")}
                      sorting={sorting}
                      dragImageSelector=".lexicon-next-definition-row"
                    />
                    <V3RowIndex index={index} />
                  </span>
                </td>
                <td role="cell">
                  <Select
                    {...DEFINITION_TEXT_SELECT_PROPS}
                    aria-label={t("next_editor_labeled_level", {
                      label: name
                    })}
                    data-v3-field="level"
                    value={row.level ?? ""}
                    disabled={disabled}
                    options={[
                      {
                        value: "",
                        label: t("next_editor_preview_no_level")
                      },
                      ...["A1", "A2", "B1", "B2", "C1", "C2"].map((value) => ({
                        value,
                        label: value
                      }))
                    ]}
                    onChange={(level) => {
                      const next = { ...row };
                      if (level) next.level = level as NextDefinition["level"];
                      else delete next.level;
                      update(next);
                    }}
                  />
                </td>
                <td role="cell">
                  <div className="lexicon-definition-mode">
                    <span>{t(english ? "english" : "chinese")}</span>
                    <Select
                      {...DEFINITION_TEXT_SELECT_PROPS}
                      labelRender={({ value }) =>
                        t(
                          value === "sentence"
                            ? "sentence_mode"
                            : "definition_mode"
                        )
                      }
                      aria-label={t("next_editor_labeled_mode", {
                        label: name
                      })}
                      value={row.style}
                      disabled={disabled}
                      options={[
                        {
                          value: "definition",
                          label: t("next_editor_definition_mode")
                        },
                        {
                          value: "sentence",
                          label: t("next_editor_style_sentence")
                        }
                      ]}
                      onChange={(style) => update({ ...row, style })}
                    />
                  </div>
                </td>
                <td role="cell">
                  {english ? (
                    <DefinitionText
                      definition={row}
                      associationContext={associationContext}
                      initialVoiceLocale={
                        locale === "en-US" ? "en-US" : "en-GB"
                      }
                      label={name}
                      placeholder={t("next_editor_enter_label", { label })}
                      disabled={disabled}
                      registerLeaveGuard={registerLeaveGuard}
                      onChange={(next) =>
                        onChange((current) =>
                          current.map((item) =>
                            item.id === row.id
                              ? {
                                  ...item,
                                  text: next.text,
                                  content: next.content,
                                  ...(next.associations !== undefined
                                    ? { associations: next.associations }
                                    : {}),
                                  voice_profile: next.voice_profile,
                                  audio_assets: next.audio_assets
                                }
                              : item
                          )
                        )
                      }
                    />
                  ) : (
                    <Input.TextArea
                      aria-label={name}
                      placeholder={t("next_editor_enter_label", { label })}
                      value={row.text}
                      disabled={disabled}
                      autoSize={{ maxRows: 8 }}
                      onChange={(event) =>
                        update({ ...row, text: event.target.value })
                      }
                    />
                  )}
                </td>
                <td role="cell" data-label={t("next_editor_grammar_structure")}>
                  {grammars !== undefined ? (
                    <>
                      <Select
                        aria-label={t("next_editor_grammar_label", {
                          label: name
                        })}
                        data-v3-field="grammar_structure_id"
                        value={
                          row.grammar_unbound
                            ? "unbound"
                            : (row.grammar_structure_id ?? "")
                        }
                        status={invalidGrammar ? "error" : undefined}
                        disabled={disabled || grammarDisabled}
                        options={[
                          { value: "", label: t("next_editor_unselected") },
                          {
                            value: "unbound",
                            label: t("next_editor_grammar_unbound")
                          },
                          ...(invalidGrammar
                            ? [
                                {
                                  value: row.grammar_structure_id!,
                                  label: t("next_editor_grammar_reselect"),
                                  disabled: true
                                }
                              ]
                            : []),
                          ...grammars.map((g, i) => ({
                            value: g.id,
                            label: `${i + 1}. ${grammarText(g, grammarLocale) || t("next_editor_no_dialect_content")}`
                          }))
                        ]}
                        onChange={(id) => {
                          const next = { ...row };
                          delete next.grammar_structure_id;
                          delete next.grammar_unbound;
                          if (id === "unbound") next.grammar_unbound = true;
                          else if (id) next.grammar_structure_id = id;
                          update(next);
                        }}
                      />
                      {invalidGrammar && (
                        <span role="alert">
                          {t("next_editor_grammar_reselect")}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="lexicon-next-muted">
                      {t("next_editor_grammar_selection_unavailable")}
                    </span>
                  )}
                </td>
                <td role="cell">
                  <Button
                    type="link"
                    size="small"
                    danger
                    icon={<Trash2 aria-hidden />}
                    aria-label={t("next_editor_delete_label", {
                      label: name
                    })}
                    disabled={
                      disabled ||
                      (!associationContext && !!row.associations?.length)
                    }
                    onClick={() =>
                      onChange((current) =>
                        current.filter((item) => item.id !== row.id)
                      )
                    }
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
