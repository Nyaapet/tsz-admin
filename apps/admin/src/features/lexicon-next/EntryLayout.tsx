import {
  lexiconLocaleLabel,
  useLexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import type { ReactNode } from "react";
import type { NextDraft, NextForm, WordCreationStep } from "@tsz/types";
import { groupRelations } from "@/features/dictionary/word-creation-v3/relationGroups";
import { WordCreationLayout } from "@/features/dictionary/word-creation/WordCreationLayout";
import { V3ProductProgressList } from "@/features/dictionary/word-creation-v3/components/V3ProductProgressList";
import { Tag } from "@tsz/ui/admin/display";
import { draftForms } from "./model";
import "@/features/dictionary/word-creation-v3/v3-layout.css";
import "./sentences.css";

export function EntryLayout({
  draft,
  step,
  onStepChange,
  children,
  headerAction,
  languageSearch,
  exists = true,
  publicationStatus = "draft",
  relationsAvailable = false
}: {
  draft?: NextDraft;
  step: WordCreationStep;
  onStepChange?: (step: WordCreationStep) => void;
  children: ReactNode;
  headerAction?: ReactNode;
  exists?: boolean;
  relationsAvailable?: boolean;
  publicationStatus?: "draft" | "published" | "archived";
  languageSearch?: string;
}) {
  const { t } = useLexiconEditorTranslation();
  const senses = draft?.senses ?? [];
  const definitions = senses.flatMap((sense) => sense.definitions);
  const equivalents = draft?.senses.flatMap((sense) => sense.equivalents) ?? [];
  const groups = [
    {
      key: "forms",
      label: t("next_editor_english_forms"),
      rows: draft ? draftForms(draft) : [],
      locales: ["en-GB", "en-US"]
    },
    {
      key: "definitions",
      label: t("snapshot_definition_en"),
      rows: definitions,
      locales: ["en-GB", "en-US"]
    },
    {
      key: "meanings",
      label: t("review_explanation"),
      rows: definitions,
      locales: ["zh-Hans", "zh-Hant"]
    },
    {
      key: "equivalents",
      label: t("review_equivalents"),
      rows: equivalents,
      locales: ["zh-Hans", "zh-Hant"]
    }
  ];
  const matchesLocale = (row: NextForm, locale: string) =>
    row.locale === locale || (locale.startsWith("en-") && row.locale === "en");
  const hasLocales = (rows: NextForm[], locales: string[]) =>
    locales.every((locale) =>
      rows.some((row) => matchesLocale(row, locale) && row.text.trim())
    );
  const progress = groups.map((group, index) => {
    const rows = group.rows.filter(
      (row) =>
        row.text.trim() &&
        group.locales.some((locale) => matchesLocale(row, locale))
    );
    return {
      key: group.key,
      index: index + 1,
      label: group.label,
      completed:
        group.key === "forms"
          ? hasLocales(group.rows, group.locales)
          : Boolean(senses.length) &&
            senses.every((sense) =>
              hasLocales(
                group.key === "equivalents"
                  ? sense.equivalents
                  : sense.definitions,
                group.locales
              )
            ),
      details: rows.map((row) => ({
        key: row.id,
        label: t("next_editor_locale_details", {
          locale: lexiconLocaleLabel(row.locale, t),
          text: row.text
        })
      })),
      value: rows.length
    };
  });
  if (draft?.sense_groups) {
    progress.unshift({
      key: "sense_groups",
      index: 0,
      label: t("sense_groups"),
      completed:
        draft.sense_groups.length > 0 &&
        draft.sense_groups.every((group) =>
          Boolean(group.name_zh.trim() && group.name_en.trim())
        ),
      details: draft.sense_groups.map((group) => ({
        key: group.id,
        label:
          [group.name_zh.trim(), group.name_en.trim()]
            .filter(Boolean)
            .join(" · ") || t("next_editor_group_missing")
      })),
      value: draft.sense_groups.length
    });
    progress.forEach((row, index) => {
      row.index = index + 1;
    });
  }
  if (relationsAvailable) {
    const relations = senses.flatMap((sense) =>
      groupRelations(sense.relations ?? [])
    );
    progress.push({
      key: "relations",
      index: progress.length + 1,
      label: t("related_words"),
      completed:
        senses.length > 0 &&
        senses.every(
          (sense) =>
            (sense.relations?.length ?? 0) > 0 &&
            sense.relations!.every((row) =>
              Boolean(
                (row.target_word_id && row.target_sense_id) ||
                row.pending_target_headword?.trim()
              )
            )
        ),
      value: relations.length,
      details: (["derivative", "synonym", "antonym"] as const).map((kind) => ({
        key: kind,
        label: t(`next_editor_${kind}`),
        count: relations.filter((group) => group[0]!.relation === kind).length
      }))
    });
  }
  return (
    <WordCreationLayout
      headerAction={headerAction}
      currentStep={step}
      onStepChange={onStepChange}
      allowBasicsStep={exists}
      dictionary={{
        path: `/lexicon-next${languageSearch ? `?${languageSearch}` : ""}`,
        label: t("next_editor_lexicon"),
        back: t("next_editor_back_lexicon")
      }}
      stepLabels={{
        basics: { title: t("next_editor_start_entry") },
        forms: { title: t("forms_title") },
        meanings: { title: t("meanings_title") },
        preview: { title: t("next_editor_preview_publish") }
      }}
      presentation={{
        wordExists: exists,
        breadcrumbTitle: exists
          ? t("next_editor_edit_entry")
          : t("summary_basics"),
        completedSteps: [],
        summaryHeadword: (
          <strong className="word-summary-headword tsz-words">
            {draft?.headword || t("next_editor_new_entry")}
          </strong>
        ),
        status: (
          <Tag
            color={publicationStatus === "published" ? "success" : "default"}
          >
            {publicationStatus === "published"
              ? t("panel_published")
              : publicationStatus === "archived"
                ? t("next_editor_archived_status")
                : t("panel_draft")}
          </Tag>
        ),
        progressBadge: `${progress.filter((row) => row.completed).length}/${progress.length}`,
        progress: (
          <V3ProductProgressList showCompletionIcon={false} rows={progress} />
        )
      }}
    >
      {children}
    </WordCreationLayout>
  );
}
