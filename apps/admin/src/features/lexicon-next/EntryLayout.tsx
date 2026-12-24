import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { useWorkspaceTranslation } from "@/features/dictionary/i18n/workspace";
import type { ReactNode } from "react";
import type { NextDraft, WordCreationStep } from "@tsz/types";
import { WordCreationLayout } from "@/features/dictionary/word-creation/WordCreationLayout";
import { V3ProductProgressList } from "@/features/dictionary/word-creation-v3/components/V3ProductProgressList";
import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { PageHeader, Tag } from "@tsz/ui/admin/display";
import { entryOverviewRows, type EntryOverviewOptions } from "./entryOverview";
import "@/features/dictionary/word-creation-v3/v3-layout.css";
import "./sentences.css";

export function EntryLayout({
  draft,
  entryKind,
  step,
  onStepChange,
  children,
  headerAction,
  languageSearch,
  exists = true,
  publicationStatus = "draft",
  showFormsHeading = false,
  onOverviewOpen,
  ...overviewOptions
}: {
  draft?: NextDraft;
  entryKind?: "word" | "phrase";
  step: WordCreationStep;
  onStepChange?: (step: WordCreationStep) => void;
  children: ReactNode;
  headerAction?: ReactNode;
  exists?: boolean;
  showFormsHeading?: boolean;
  publicationStatus?: "draft" | "published" | "archived";
  languageSearch?: string;
  onOverviewOpen?: () => void;
} & EntryOverviewOptions) {
  const { t, i18n } = useLexiconEditorTranslation();
  const { t: workspaceT } = useWorkspaceTranslation();
  const progress = entryOverviewRows(
    draft,
    overviewOptions,
    t,
    i18n.language
  ).map((row, index) => ({
    ...row,
    index: index + 1,
    label: workspaceT(`progress_${row.key}`)
  }));
  const status = (
    <Tag color={publicationStatus === "published" ? "success" : "default"}>
      {publicationStatus === "published"
        ? t("panel_published")
        : publicationStatus === "archived"
          ? t("next_editor_archived_status")
          : t("panel_draft")}
    </Tag>
  );
  const listPath = `/lexicon-next${languageSearch ? `?${languageSearch}` : ""}`;
  const title = exists ? t("next_editor_edit_entry") : t("summary_basics");
  return (
    <WordCreationLayout
      pageHeading={
        step === "basics" || step === "forms" ? (
          <div className="lexicon-lookup-heading">
            <Link
              to={listPath}
              className="ui-btn ui-btn-default"
              aria-label={t("next_editor_lexicon")}
              title={t("next_editor_back_lexicon")}
            >
              <ChevronLeft aria-hidden size={18} />
            </Link>
            <PageHeader role="presentation" title={title} />
          </div>
        ) : undefined
      }
      overviewInHeader
      headerAction={headerAction}
      onOverviewOpen={onOverviewOpen}
      currentStep={step}
      onStepChange={onStepChange}
      allowBasicsStep={exists}
      dictionary={{
        path: listPath,
        label: t("next_editor_lexicon"),
        back: t("next_editor_back_lexicon")
      }}
      stepLabels={{
        basics: {
          title: t("next_editor_entry_info")
        },
        forms: { title: t("forms_title") },
        meanings: { title: t("meanings_title") },
        preview: { title: t("next_editor_preview_publish") }
      }}
      presentation={{
        wordExists: exists,
        breadcrumbTitle: title,
        completedSteps: [],
        summaryHeadword: (
          <strong className="word-summary-headword tsz-words">
            {draft?.headword || t("next_editor_new_entry")}
          </strong>
        ),
        status,
        progressBadge: overviewOptions.examplesLoading
          ? t("entry_overview_examples_loading")
          : `${progress.filter((row) => row.completed).length}/${progress.length}`,
        progress: (
          <V3ProductProgressList showCompletionIcon={false} rows={progress} />
        )
      }}
    >
      {step === "basics" && draft && (
        <div className="lexicon-lookup-current">
          <h2 className="tsz-words">
            {draft.headword || t("next_editor_new_entry")}
          </h2>
          {status}
          {entryKind && (
            <Tag>
              {entryKind === "word"
                ? t("next_editor_word")
                : t("next_editor_phrase")}
            </Tag>
          )}
          <span className="lexicon-next-headword-note">
            {t("next_editor_locked_headword")}
          </span>
        </div>
      )}
      {(step === "meanings" || (step === "forms" && showFormsHeading)) &&
        draft && (
          <PageHeader
            role="presentation"
            className="lexicon-entry-heading"
            title={
              <>
                <span className="tsz-words">
                  {draft.headword || t("next_editor_new_entry")}
                </span>
                {status}
              </>
            }
          />
        )}
      {children}
    </WordCreationLayout>
  );
}
