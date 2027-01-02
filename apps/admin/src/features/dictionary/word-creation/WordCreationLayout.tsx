import {
  useWorkspaceTranslation,
  type WorkspaceMessage
} from "@/features/dictionary/i18n/workspace";
import { ChevronLeftIcon, FileTextIcon, XIcon } from "lucide-react";
import { Breadcrumb, Button, Typography } from "@nyaapet/ui/admin/display";
import { EditorSteps, EditorLayout } from "@nyaapet/ui/admin/editor";
import { FloatingEntryOverview } from "./FloatingEntryOverview";
import type { WordCreationStep } from "@tsz/types";
import { Popover } from "@nyaapet/ui/admin/overlays";
import { useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import "./word-creation.css";

const WORD_STEP_ORDER = ["basics", "forms", "meanings", "preview"] as const;

const WORD_STEP_TITLE: Record<WordCreationStep, WorkspaceMessage> = {
  basics: "create_entry",
  forms: "forms",
  meanings: "meanings",
  preview: "preview"
};

interface Props {
  currentStep: WordCreationStep;
  headerAction?: ReactNode;
  pageHeading?: ReactNode;
  overviewInHeader?: boolean;
  showPageHeading?: boolean;
  detachOverviewContentWhenClosed?: boolean;
  dictionary?: { path: string; label: string; back: string };
  stepLabels?: Partial<
    Record<WordCreationStep, { title: string; subtitle?: string }>
  >;
  reachableSteps?: ReadonlySet<WordCreationStep>;
  allowBasicsStep?: boolean;
  readOnly?: boolean;
  onStepChange?: (step: WordCreationStep) => void;
  onOverviewOpen?: () => void;
  presentation: {
    wordExists: boolean;
    breadcrumbTitle: ReactNode;
    completedSteps: readonly WordCreationStep[];
    summaryHeadword?: ReactNode;
    showEntrySummary?: boolean;
    status?: ReactNode;
    progress: ReactNode;
    /** 完成情况标题上的完成计数（如 "1/7"）。 */
    progressBadge?: string;
  };
  children: ReactNode;
}

export function WordCreationLayout({
  currentStep,
  pageHeading,
  headerAction,
  overviewInHeader = false,
  showPageHeading = false,
  detachOverviewContentWhenClosed = false,
  dictionary,
  stepLabels,
  reachableSteps,
  allowBasicsStep = false,
  readOnly,
  onStepChange,
  onOverviewOpen,
  presentation,
  children
}: Props) {
  const { t } = useWorkspaceTranslation();
  const navigate = useNavigate();
  const pageRef = useRef<HTMLDivElement>(null);

  const isBasicsStep = currentStep === "basics";
  const completed = new Set(presentation.completedSteps);

  const summary = (
    <section className="word-creation-summary" aria-label={t("summary")}>
      <Button
        type="text"
        icon={<ChevronLeftIcon />}
        onClick={() => navigate(dictionary?.path ?? "/words")}
        className="word-creation-back"
      >
        {dictionary?.back ?? t("back")}
      </Button>

      {presentation.showEntrySummary !== false && (
        <div className="word-summary-entry-card">
          <Typography.Text type="secondary" className="word-summary-kicker">
            {t("current_entry")}
          </Typography.Text>
          {presentation.summaryHeadword}

          <div className="word-summary-language">
            <Typography.Text type="secondary">{t("language")}</Typography.Text>
            <strong>English</strong>
          </div>

          {presentation.status}
        </div>
      )}

      <div className="word-summary-progress-title">
        <Typography.Text type="secondary" className="word-summary-kicker">
          {t("progress")}
        </Typography.Text>
        {presentation.progressBadge && (
          <Typography.Text type="secondary">
            {presentation.progressBadge}
          </Typography.Text>
        )}
      </div>
      {presentation.progress}
    </section>
  );

  const breadcrumb = (
    <Breadcrumb
      aria-label={t("breadcrumb")}
      className="word-creation-breadcrumb"
      items={[
        { title: t("dictionary_management") },
        {
          title: (
            <Link to={dictionary?.path ?? "/words"}>
              {dictionary?.label ?? t("dictionary")}
            </Link>
          )
        },
        { title: presentation.breadcrumbTitle }
      ]}
    />
  );

  return (
    <EditorLayout
      ref={pageRef}
      variant={pageHeading ? "workspace" : "classic"}
      data-lookup={pageHeading ? true : undefined}
      classNames={{
        root: "word-creation-page",
        heading: "word-creation-heading-actions",
        tools: "word-creation-tools",
        shell: "word-creation-shell",
        content: `word-creation-content${isBasicsStep ? " word-creation-content--basics" : ""}`
      }}
      heading={
        headerAction || overviewInHeader || showPageHeading
          ? (pageHeading ?? breadcrumb)
          : breadcrumb
      }
      tools={
        headerAction || overviewInHeader ? (
          <>
            {overviewInHeader && (
              <HeaderOverview onOpen={onOverviewOpen}>{summary}</HeaderOverview>
            )}
            {headerAction}
          </>
        ) : undefined
      }
      steps={
        <EditorSteps
          classNames={{
            root: "word-creation-stepper",
            step: "word-editor-step",
            index: "word-editor-step-index"
          }}
          label={t("steps")}
          completedLabel={t("completed")}
          current={currentStep}
          variant={pageHeading ? "segmented" : "classic"}
          items={WORD_STEP_ORDER.map((step) => ({
            key: step,
            title: stepLabels?.[step]?.title ?? t(WORD_STEP_TITLE[step]),
            subtitle: stepLabels?.[step]?.subtitle,
            completed: completed.has(step),
            disabled:
              !presentation.wordExists ||
              (step === "basics" && !allowBasicsStep) ||
              readOnly ||
              (reachableSteps && !reachableSteps.has(step))
          }))}
          onChange={onStepChange}
        />
      }
      sidebar={
        !overviewInHeader && (
          <FloatingEntryOverview
            pageRef={pageRef}
            step={currentStep}
            onOpen={onOverviewOpen}
            detachWhenClosed={detachOverviewContentWhenClosed}
          >
            {summary}
          </FloatingEntryOverview>
        )
      }
    >
      {children}
    </EditorLayout>
  );
}

function HeaderOverview({
  children,
  onOpen
}: {
  children: ReactNode;
  onOpen?: () => void;
}) {
  const { t } = useWorkspaceTranslation();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  function toggle(next: boolean) {
    if (next) onOpen?.();
    else if (panel.current?.contains(document.activeElement))
      trigger.current?.focus();
    setOpen(next);
  }
  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      open={open}
      onOpenChange={toggle}
      destroyOnHidden
      classNames={{ container: "word-header-overview" }}
      content={
        <div
          ref={panel}
          role="dialog"
          aria-label={t("overview")}
          className="word-creation-progress-drawer"
        >
          <header className="word-summary-popover-header">
            <strong>{t("overview")}</strong>
            <Button
              autoFocus
              disabled={false}
              type="text"
              icon={<XIcon aria-hidden="true" />}
              aria-label={t("overview_close")}
              onClick={() => toggle(false)}
            />
          </header>
          {children}
        </div>
      }
    >
      <Button
        ref={trigger}
        disabled={false}
        icon={<FileTextIcon aria-hidden="true" />}
        aria-label={t("overview_open")}
        aria-haspopup="dialog"
      >
        {t("overview")}
      </Button>
    </Popover>
  );
}
