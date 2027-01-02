import { useMeaningRemoval } from "./useMeaningRemoval";
import { Button, Space } from "@nyaapet/ui/admin/display";
import { Input, Select } from "@nyaapet/ui/admin/forms";
import { BookOpen, Languages, Trash2, Plus } from "lucide-react";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { MeaningEmptyState } from "./MeaningEmptyState";
import type { NextDefinition, NextEquivalent } from "@tsz/types";
import { useState } from "react";
import { MeaningSection } from "@/features/dictionary/word-creation-v3/components/V3MeaningSection";
import { V3RowIndex } from "@/features/dictionary/word-creation-v3/components/V3RowIndex";

type Row = NextEquivalent | NextDefinition;
export function ContentRows({
  rows,
  locale,
  label,
  definition = false,
  definitionTemplates,
  grouped = false,
  textClassName,
  disabled,
  grammars,
  onChange
}: {
  rows: Row[];
  locale: string;
  label: string;
  definition?: boolean;
  definitionTemplates?: readonly { style?: "definition" | "sentence" }[];
  grouped?: boolean;
  textClassName?: string;
  disabled: boolean;
  grammars?: { value: string; label: string }[];
  onChange: (rows: Row[]) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const removal = useMeaningRemoval();
  const [templates, setTemplates] = useState<
    Record<string, { plan: string; rows: NextDefinition[] }>
  >({});
  const stored = rows.filter((row) => row.locale === locale);
  const template = templates[locale];
  const plan = definitionTemplates
    ?.map((row) => row.style ?? "definition")
    .join(",");
  const untouched =
    template &&
    template.rows.every(
      (row) => !row.text.trim() && !row.grammar_structure_id
    ) &&
    template.rows.map((row) => row.style).join(",") === template.plan;
  if (
    definition &&
    definitionTemplates &&
    (!template || (template.plan !== plan && !stored.length && untouched))
  ) {
    setTemplates({
      ...templates,
      [locale]: {
        plan: plan!,
        rows: stored.length
          ? []
          : definitionTemplates.map((plan) => ({
              id: crypto.randomUUID(),
              locale,
              text: "",
              style: plan.style ?? "definition"
            }))
      }
    });
  }
  const slots = template?.rows ?? [];
  const visible = [
    ...slots.map((slot) => stored.find((row) => row.id === slot.id) ?? slot),
    ...stored.filter((row) => !slots.some((slot) => slot.id === row.id))
  ];
  function updateRow(next: Row) {
    const slotIndex = slots.findIndex((slot) => slot.id === next.id);
    const existing = rows.some((row) => row.id === next.id);
    if (slotIndex >= 0) {
      setTemplates((current) => ({
        ...current,
        [locale]: {
          ...current[locale]!,
          rows: current[locale]!.rows.map((row) =>
            row.id === next.id ? (next as NextDefinition) : row
          )
        }
      }));
      if (!next.text.trim()) {
        if (existing) onChange(rows.filter((row) => row.id !== next.id));
        return;
      }
    }
    if (existing) {
      onChange(rows.map((row) => (row.id === next.id ? next : row)));
      return;
    }
    const before =
      slotIndex < 0
        ? -1
        : rows.findIndex((row) => {
            if (row.locale !== locale) return false;
            const index = slots.findIndex((slot) => slot.id === row.id);
            return index < 0 || index > slotIndex;
          });
    const index = before < 0 ? rows.length : before;
    onChange([...rows.slice(0, index), next, ...rows.slice(index)]);
  }
  const [collapsed, setCollapsed] = useState(false);
  const content = (
    <>
      {visible.map((row, index) => (
        <div
          key={row.id}
          data-v3-node-id={definition ? row.id : undefined}
          className={grouped ? "lexicon-next-content-row" : "lexicon-next-row"}
        >
          {grouped && <V3RowIndex index={index} />}
          {definition ? (
            <Input.TextArea
              className={textClassName}
              aria-label={`${label} ${index + 1}`}
              value={row.text}
              disabled={disabled}
              autoSize={{ minRows: 2, maxRows: 8 }}
              onChange={(e) => updateRow({ ...row, text: e.target.value })}
            />
          ) : (
            <Input
              className={textClassName}
              aria-label={`${label} ${index + 1}`}
              value={row.text}
              disabled={disabled}
              onChange={(e) => updateRow({ ...row, text: e.target.value })}
            />
          )}
          <Space>
            {definition && grammars !== undefined && (
              <Select
                aria-label={t("next_editor_row_grammar", {
                  label,
                  index: index + 1
                })}
                data-v3-field="grammar_structure_id"
                placeholder={t("select_grammar")}
                disabled={disabled}
                value={(row as NextDefinition).grammar_structure_id}
                status={
                  (row as NextDefinition).grammar_structure_id &&
                  !grammars.some(
                    (g) =>
                      g.value === (row as NextDefinition).grammar_structure_id
                  )
                    ? "error"
                    : undefined
                }
                options={[
                  ...((row as NextDefinition).grammar_structure_id &&
                  !grammars.some(
                    (g) =>
                      g.value === (row as NextDefinition).grammar_structure_id
                  )
                    ? [
                        {
                          value: (row as NextDefinition).grammar_structure_id!,
                          label: t("next_editor_subpos_mismatch"),
                          disabled: true
                        }
                      ]
                    : []),
                  ...grammars
                ]}
                notFoundContent={t("next_editor_subpos_grammar_first")}
                onChange={(grammar_structure_id: string) =>
                  updateRow({ ...row, grammar_structure_id })
                }
              />
            )}
            {"style" in row && (
              <Select
                aria-label={t("next_editor_row_format", {
                  label,
                  index: index + 1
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
                    label: t("next_editor_definition_style_sentence")
                  }
                ]}
                onChange={(style) => updateRow({ ...row, style })}
              />
            )}
            <Button
              aria-label={t("next_editor_delete_row", {
                label,
                index: index + 1
              })}
              icon={<Trash2 aria-hidden="true" />}
              className="lexicon-next-meaning-delete"
              danger={grouped}
              type={grouped ? "text" : "default"}
              disabled={disabled}
              onClick={() => {
                const remove = () => {
                  if (slots.some((slot) => slot.id === row.id))
                    setTemplates((current) => ({
                      ...current,
                      [locale]: {
                        ...current[locale]!,
                        rows: current[locale]!.rows.filter(
                          (item) => item.id !== row.id
                        )
                      }
                    }));
                  onChange(rows.filter((item) => item.id !== row.id));
                };
                if (definition && "style" in row) {
                  const position = slots.findIndex(
                    (slot) => slot.id === row.id
                  );
                  removal.definition({
                    row,
                    label,
                    index,
                    remove,
                    defaultStyle: definitionTemplates?.[position]?.style
                  });
                } else remove();
              }}
            />
          </Space>
        </div>
      ))}
      <Button
        block={grouped}
        data-v3-field={definition ? "definitions" : undefined}
        type={grouped ? "dashed" : "default"}
        className={grouped ? "word-section-add-button" : undefined}
        icon={<Plus aria-hidden="true" />}
        disabled={disabled}
        onClick={() =>
          onChange([
            ...rows,
            {
              id: crypto.randomUUID(),
              locale,
              text: "",
              ...(definition ? { style: "definition" as const } : {})
            }
          ])
        }
      >
        {t("next_editor_add_row", { label })}
      </Button>
    </>
  );
  return grouped ? (
    <MeaningSection
      definitionLocale={definition ? locale : undefined}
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
      {!visible.length && disabled && (
        <MeaningEmptyState
          icon={definition ? BookOpen : Languages}
          description={t("panel_no_yet", { p0: label })}
        />
      )}
      {content}
    </MeaningSection>
  ) : (
    <section className="lexicon-next-rows" aria-label={label}>
      <h4>{label}</h4>
      {!visible.length && (
        <p className="lexicon-next-muted">
          {t("next_editor_no_rows", { label })}
        </p>
      )}
      {content}
    </section>
  );
}
