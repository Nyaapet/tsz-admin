import { SortableTableRow } from "@nyaapet/ui/admin/editor";
import { useMeaningRemoval } from "./useMeaningRemoval";
import { useEditableLevels } from "@/features/lexicon-next/preA1";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { NextDefinition } from "@tsz/types";
import { Button } from "@nyaapet/ui/admin/display";
import { Menu, Popover } from "@nyaapet/ui/admin/overlays";

import { MeaningEmptyState } from "./MeaningEmptyState";
import { Input, Select } from "@nyaapet/ui/admin/forms";
import { BookOpen, Plus, Trash2 } from "lucide-react";
import { MeaningSection } from "@/features/dictionary/word-creation-v3/components/V3MeaningSection";
import {
  reorderVisibleRows,
  useSortableRows
} from "@/features/dictionary/word-creation-v3/sortableRows";
import { PronunciationPreviewProvider } from "@/features/dictionary/word-creation/PronunciationPreview";
import { EntryDialectContext } from "@/features/settings/useDialectPreference";
import {
  DefinitionText,
  type DefinitionAssociationContext
} from "./DefinitionText";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import type { DefinitionSpelling } from "./definitionSpelling";
import { shareDefinition } from "./draftAudio";
import { definitionRowsForLocale } from "./model";
import "./definitions.css";

function newDefinition(locale: string): NextDefinition {
  return { id: crypto.randomUUID(), locale, text: "", style: "definition" };
}

interface DefinitionRowsProps {
  spelling?: DefinitionSpelling;
  rows: NextDefinition[];
  locale: string;

  associationContext?: DefinitionAssociationContext;
  label: string;
  scopeId: string;
  disabled: boolean;
  grammars?: { value: string; label: string }[];
  grammarDisabled: boolean;
  remaining: number;
  registerLeaveGuard?: (guard?: () => Promise<boolean>) => void;
  onChange: (update: (rows: NextDefinition[]) => NextDefinition[]) => void;
}

export function DefinitionRows(props: DefinitionRowsProps) {
  const { rows, locale, label, disabled, remaining, onChange } = props;
  const { t } = useLexiconEditorTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const english = locale === "en" || locale.startsWith("en-");
  // 切换口音只改变视图。编辑英文释义时才将旧地区行原位转为共用。
  const regional = (row: NextDefinition) =>
    row.locale === "en-GB" || row.locale === "en-US";
  // 地区行会整组遮挡 en，缺少关联权限时不能只转换其中一部分。
  const sharingBlocked =
    english &&
    !props.associationContext &&
    rows.some((row) => regional(row) && row.associations?.length);
  const sharedRows = (current: NextDefinition[]) =>
    !english || sharingBlocked
      ? current
      : current.map((row) => (regional(row) ? shareDefinition(row) : row));
  const visible = definitionRowsForLocale(sharedRows(rows), locale);
  const changeRows: DefinitionRowsProps["onChange"] = (update) =>
    onChange((current) => update(sharedRows(current)));
  // The parent preselects a matching grammar on insertion. Only a manual
  // selection should make a newly added, otherwise blank row non-empty.
  const automaticGrammar = useRef(new Set<string>());
  const addRow = () => {
    const row = newDefinition(english ? "en" : locale);
    automaticGrammar.current.add(row.id);
    changeRows((current) => [...current, row]);
  };
  const content = (
    <MeaningSection
      headerAction={
        <Button
          type="default"
          size="small"
          className="meaning-add-row"
          data-v3-field="definitions"
          icon={<Plus aria-hidden />}
          disabled={disabled || remaining <= 0 || sharingBlocked}
          onClick={() => {
            setCollapsed(false);
            addRow();
          }}
        >
          {t("next_editor_add_row", { label })}
        </Button>
      }
      definitionLocale={locale}
      label={label}
      count={visible.length}
      unit={t(
        visible.length === 1
          ? "meaning_content_one"
          : "next_editor_content_unit"
      )}
      collapsed={collapsed}
      onToggle={() => setCollapsed(!collapsed)}
    >
      {visible.length > 0 && (
        <DefinitionTable
          {...props}
          automaticGrammar={automaticGrammar}
          rows={visible}
          onChange={changeRows}
        />
      )}
      {!visible.length && (disabled || remaining <= 0) && (
        <MeaningEmptyState
          icon={BookOpen}
          description={
            !disabled && remaining <= 0
              ? t("definition_add_limit")
              : t("panel_no_yet", { p0: label })
          }
        />
      )}

      {sharingBlocked && !disabled && (
        <span className="lexicon-next-muted">
          {t("definition_share_permission_required")}
        </span>
      )}
    </MeaningSection>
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

interface DefinitionPopoverPickerProps {
  ariaLabel: string;
  dataField: string;
  value: string;
  options: { value: string; label: string; disabled?: boolean }[];
  disabled: boolean;
  onChange: (value: string) => void;
}

function DefinitionPopoverPicker({
  ariaLabel,
  dataField,
  value,
  options,
  disabled,
  onChange
}: DefinitionPopoverPickerProps) {
  const [open, setOpen] = useState(false);
  const keyboardOpening = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const selected = options.find((option) => option.value === value);
  const label = selected?.label ?? value;
  const handleOpenChange = (next: boolean) => {
    if (next) wasOpen.current = true;
    else if (wasOpen.current) {
      wasOpen.current = false;
      window.setTimeout(() => triggerRef.current?.focus(), 0);
    }
    setOpen(next);
  };
  const focusMenu = () => {
    const item = document.querySelector<HTMLElement>(
      '.word-definition-picker-popover:not(.ui-popover-hidden) .ui-menu-item[aria-checked="true"]'
    );
    (
      item ??
      document.querySelector<HTMLElement>(
        ".word-definition-picker-popover:not(.ui-popover-hidden) .ui-menu-item"
      )
    )?.focus();
  };
  useEffect(() => {
    if (!open || !keyboardOpening.current) return;
    const timer = window.setTimeout(() => {
      focusMenu();
      keyboardOpening.current = false;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open]);
  return (
    <Popover
      trigger="click"
      placement="bottomLeft"
      open={open}
      onOpenChange={handleOpenChange}
      disabled={disabled}
      destroyOnHidden
      classNames={{ root: "word-definition-picker-popover" }}
      content={
        <Menu
          selectable={false}
          items={options.map((option) => ({
            key: option.value || "__empty__",
            label: option.label,
            disabled: option.disabled,
            radioChecked: option.value === value,
            onClick: () => {
              if (!option.disabled) {
                onChange(option.value);
                handleOpenChange(false);
              }
            }
          }))}
        />
      }
    >
      <Button
        type="text"
        size="small"
        className="word-definition-picker-trigger"
        ref={triggerRef}
        role="combobox"
        aria-haspopup="menu"
        aria-label={ariaLabel}
        aria-valuetext={label}
        data-v3-field={dataField}
        disabled={disabled}
        onKeyDown={(event) => {
          if (!["ArrowDown", "Enter", " "].includes(event.key)) return;
          event.preventDefault();
          if (open) focusMenu();
          else {
            keyboardOpening.current = true;
            handleOpenChange(true);
          }
        }}
      >
        {label}
      </Button>
    </Popover>
  );
}

function DefinitionTable({
  rows: visible,
  automaticGrammar,
  spelling,
  associationContext,
  locale,
  label,
  scopeId,
  disabled,
  grammars,
  grammarDisabled,
  registerLeaveGuard,
  onChange
}: DefinitionRowsProps & { automaticGrammar: RefObject<Set<string>> }) {
  const editableLevels = useEditableLevels();
  const removal = useMeaningRemoval();
  const { t, i18n } = useLexiconEditorTranslation();
  const english = locale === "en" || locale.startsWith("en-");
  const update = (next: NextDefinition) =>
    onChange((current) =>
      current.map((row) => (row.id === next.id ? next : row))
    );
  const sorting = useSortableRows({
    getKey: (row) => row.id,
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
        data-pre-a1={visible.some((row) => row.level === "Pre-A1") || undefined}
        data-single-row={visible.length === 1 ? "" : undefined}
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
              <span className={visible.length === 1 ? "sr-only" : undefined}>
                {t("definition_sentence")}
              </span>
              <span className="sr-only">
                {t(
                  english
                    ? "next_editor_definition_text_audio"
                    : "next_editor_definition_text"
                )}
              </span>
            </th>
            <th role="columnheader" scope="col">
              <span className={visible.length === 1 ? "sr-only" : undefined}>
                {t("next_editor_grammar_structure")}
              </span>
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
              !grammars?.some((g) => g.value === row.grammar_structure_id);
            return (
              <SortableTableRow
                key={row.id}
                data-v3-node-id={row.id}
                className="lexicon-next-definition-row"
                sorting={sorting}
                index={index}
                label={t("next_editor_drag_row", { label: name })}
                help={t("drag_help")}
                singleItemTitle={t("next_editor_sort_minimum")}
              >
                <td role="cell">
                  <DefinitionPopoverPicker
                    ariaLabel={t("next_editor_labeled_level", {
                      label: name
                    })}
                    dataField="level"
                    value={row.level ?? ""}
                    disabled={disabled}
                    options={[
                      {
                        value: "",
                        label: t("next_editor_preview_no_level")
                      },
                      ...(row.level && !editableLevels.includes(row.level)
                        ? [
                            {
                              value: row.level,
                              label: row.level,
                              disabled: true
                            }
                          ]
                        : []),
                      ...editableLevels.map((value) => ({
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
                    <DefinitionPopoverPicker
                      ariaLabel={t("next_editor_labeled_mode", {
                        label: name
                      })}
                      dataField="style"
                      value={row.style}
                      disabled={disabled}
                      options={[
                        {
                          value: "definition",
                          label: t("definition_mode")
                        },
                        {
                          value: "sentence",
                          label: t("sentence_mode")
                        }
                      ]}
                      onChange={(style) =>
                        update({
                          ...row,
                          style: style as NextDefinition["style"]
                        })
                      }
                    />
                  </div>
                </td>
                <td role="cell">
                  {english ? (
                    <DefinitionText
                      definition={row}
                      spelling={spelling}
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
                      autoSize={{ minRows: 1, maxRows: 8 }}
                      rows={1}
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
                        labelRender={({ value, label }) =>
                          value === "" && visible.length === 1
                            ? t("next_editor_grammar_structure")
                            : label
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
                          ...grammars
                        ]}
                        onChange={(id) => {
                          automaticGrammar.current.delete(row.id);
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
                    className="lexicon-next-meaning-delete"
                    icon={<Trash2 aria-hidden />}
                    aria-label={t("next_editor_delete_label", {
                      label: name
                    })}
                    disabled={
                      disabled ||
                      (!associationContext && !!row.associations?.length)
                    }
                    onClick={() =>
                      removal.definition({
                        row,
                        label,
                        index,
                        spelling: english ? spelling : undefined,
                        automaticGrammar: automaticGrammar.current.has(row.id),
                        remove: () => {
                          automaticGrammar.current.delete(row.id);
                          onChange((current) =>
                            current.filter((item) => item.id !== row.id)
                          );
                        }
                      })
                    }
                  />
                </td>
              </SortableTableRow>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
