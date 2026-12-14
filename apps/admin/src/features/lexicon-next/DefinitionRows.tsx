import { SectionAI } from "./GenerationActions";
import { useState } from "react";
import type { NextDefinition, NextGrammarStructure } from "@tsz/types";
import { Button, Tag } from "@tsz/ui/admin/display";
import { SenseEmptyState } from "./SenseEmptyState";
import { Input, Select } from "@tsz/ui/admin/forms";
import { BookOpen, Plus, Trash2 } from "lucide-react";
import { SenseSection } from "@/features/dictionary/word-creation-v3/components/V3SenseSection";
import { SortableDragHandle } from "@/features/dictionary/word-creation-v3/components/SortableDragHandle";
import {
  reorderVisibleRows,
  sortableRowClass,
  useSortableRows
} from "@/features/dictionary/word-creation-v3/sortableRows";
import { PronunciationPreviewProvider } from "@/features/dictionary/word-creation/PronunciationPreview";
import { EntryDialectContext } from "@/features/settings/useDialectPreference";
import { DefinitionText } from "./DefinitionText";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { grammarText, preferredLocaleRows } from "./model";
import "./definitions.css";

export function DefinitionRows({
  rows,
  locale,
  label,
  scopeId,
  disabled,
  grammars,
  grammarLocale,
  grammarDisabled,
  remaining,
  registerLeaveGuard,
  onChange
}: {
  rows: NextDefinition[];
  locale: string;
  label: string;
  scopeId: string;
  disabled: boolean;
  grammars?: NextGrammarStructure[];
  grammarLocale: string;
  grammarDisabled: boolean;
  remaining: number;
  registerLeaveGuard?: (guard?: () => Promise<boolean>) => void;
  onChange: (update: (rows: NextDefinition[]) => NextDefinition[]) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const english = locale === "en" || locale.startsWith("en-");
  const visible = english
    ? preferredLocaleRows(rows, locale)
    : rows.filter((row) => row.locale === locale);
  const shared =
    english && locale !== "en" ? rows.filter((row) => row.locale === "en") : [];
  const usingShared = shared.length > 0 && visible[0]?.locale === "en";
  const accent = t(locale === "en-US" ? "dialect_us" : "dialect_uk");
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
          <Tag>{t("common")}</Tag>
          {!disabled && remaining > 0 && t("definition_specific_hint")}
        </div>
      )}
      {visible.length > 0 && (
        <div className="lexicon-next-definition-scroll">
          <table
            className="lexicon-next-definition-table"
            role="table"
            aria-label={label}
          >
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col">
                  {t("next_editor_sort")}
                </th>
                <th role="columnheader" scope="col">
                  {t("next_editor_level")}
                </th>
                <th role="columnheader" scope="col">
                  {t("next_editor_mode")}
                </th>
                <th role="columnheader" scope="col">
                  {t(
                    english
                      ? "next_editor_definition_text_audio"
                      : "next_editor_definition_text"
                  )}
                </th>
                <th role="columnheader" scope="col">
                  {t("next_editor_grammar_structure")}
                </th>
                <th role="columnheader" scope="col">
                  {t("actions")}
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
                      <SortableDragHandle
                        index={index}
                        label={t("next_editor_drag_row", { label: name })}
                        singleItemTitle={t("next_editor_sort_minimum")}
                        sorting={sorting}
                        dragImageSelector=".lexicon-next-definition-row"
                      />
                    </td>
                    <td role="cell">
                      <Select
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
                          ...["A1", "A2", "B1", "B2", "C1", "C2"].map(
                            (value) => ({ value, label: value })
                          )
                        ]}
                        onChange={(level) => {
                          const next = { ...row };
                          if (level)
                            next.level = level as NextDefinition["level"];
                          else delete next.level;
                          update(next);
                        }}
                      />
                    </td>
                    <td role="cell">
                      <Select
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
                    </td>
                    <td role="cell">
                      {english ? (
                        <DefinitionText
                          definition={row}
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
                    <td
                      role="cell"
                      data-label={t("next_editor_grammar_structure")}
                    >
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
                        disabled={disabled}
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
      )}
      {!visible.length && (disabled || remaining <= 0) && (
        <SenseEmptyState
          icon={BookOpen}
          description={
            !disabled && remaining <= 0
              ? t("definition_add_limit")
              : t("panel_no_yet", { p0: label })
          }
        />
      )}
      <Button
        block
        type="dashed"
        className="word-section-add-button"
        data-v3-field="definitions"
        icon={<Plus aria-hidden />}
        disabled={disabled || remaining <= 0}
        onClick={() =>
          onChange((current) => [
            ...current,
            { id: crypto.randomUUID(), locale, text: "", style: "definition" }
          ])
        }
      >
        {usingShared
          ? t("definition_specific_add", { accent })
          : t("next_editor_add_row", { label })}
      </Button>
      {!!shared.length && !usingShared && (
        <details className="lexicon-definition-shared">
          <summary>
            {t("definition_shared_saved", { total: shared.length })}
          </summary>
          <ol>
            {shared.map((row) => (
              <li className="lexicon-next-sentence-text" key={row.id}>
                {row.content?.text || row.text || "—"}
              </li>
            ))}
          </ol>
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
