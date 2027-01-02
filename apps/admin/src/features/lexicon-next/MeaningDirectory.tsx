import type { ReactNode } from "react";

import { DirectoryBadge, SortableDirectory } from "@nyaapet/ui/admin/editor";
import { CEFR_LEVELS, cefrColor } from "@/features/dictionary/labels";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { definitionRowsForLocale } from "./model";
import type { NextMeaning } from "@tsz/types";

export function MeaningDirectory({
  meanings,
  summary,
  groupLabels,
  activeId,
  onSelect,
  onOrder,
  disabled,
  add,
  active,
  focusIssue
}: {
  meanings: NextMeaning[];
  summary: (row: NextMeaning) => string;
  groupLabels: Map<string, string>;
  activeId?: string;
  onSelect: (id: string) => void;
  onOrder: (ordered: NextMeaning[]) => void;
  disabled: boolean;
  add: ReactNode;
  active: boolean;
  focusIssue?: { meaningId?: string };
}) {
  const { t } = useLexiconEditorTranslation();

  return (
    <SortableDirectory
      items={meanings}
      title={t("entry_ai_meanings")}
      activeId={activeId}
      onSelect={onSelect}
      onOrder={onOrder}
      disabled={disabled}
      active={active}
      add={add}
      resetSearchKey={focusIssue}
      labels={{
        moved: (label, index) => t("meaning_moved", { label, index }),
        destination: (index) => t("meaning_destination", { index }),
        handle: (index) => t("drag_meaning", { index }),
        cancel: t("meaning_cancel_drop"),
        filtered: t("meaning_filter_order"),
        undo: t("meaning_undo"),
        redo: t("meaning_redo"),
        search: t("meaning_search"),
        help: t("meaning_grip_help"),
        drag: t("meaning_drag_title"),
        noMatch: t("meaning_no_match"),
        empty: t("meaning_empty")
      }}
      describe={(m) => {
        const group = groupLabels.get(m.meaning_group_id ?? "");
        const missing = !definitionRowsForLocale(m.definitions, "en").some(
          (d) => d.text.trim()
        );
        const level = CEFR_LEVELS.find((value) => value === m.level);
        const note = [
          group,
          t("meaning_example_count", { count: m.sentence_ids?.length ?? 0 })
        ]
          .filter(Boolean)
          .join(" · ");

        return {
          title: summary(m),
          note,
          keywords: [
            group,
            ...m.definitions.map((d) => d.text),
            ...m.equivalents.map((e) => e.text)
          ],
          warning: missing ? t("meaning_missing_en") : undefined,
          badgeLabel: level ?? t("next_editor_preview_no_level"),
          badge: (
            <DirectoryBadge
              color={level ? cefrColor(level) : undefined}
              level={level}
            >
              {level ?? "—"}
            </DirectoryBadge>
          )
        };
      }}
    />
  );
}
