import {
  useWorkspaceTranslation,
  type WorkspaceMessage
} from "@/features/dictionary/i18n/workspace";
import { CheckIcon, ChevronLeftIcon, FileTextIcon, XIcon } from "lucide-react";
import { Breadcrumb, Button, Typography } from "@tsz/ui/admin/display";
import { useAdminDisabled } from "@tsz/ui/admin/context";
import { FloatingEntryOverview } from "./FloatingEntryOverview";
import type { WordCreationStep } from "@tsz/types";
import { Popover } from "@tsz/ui/admin/overlays";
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
  const componentDisabled = useAdminDisabled();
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
    <div
      className="word-creation-page"
      data-lookup={pageHeading ? true : undefined}
      ref={pageRef}
    >
      {headerAction || overviewInHeader ? (
        <div className="word-creation-heading-actions">
          {pageHeading ?? breadcrumb}
          <div className="word-creation-tools">
            {overviewInHeader && (
              <HeaderOverview onOpen={onOverviewOpen}>{summary}</HeaderOverview>
            )}
            {headerAction}
          </div>
        </div>
      ) : (
        breadcrumb
      )}

      <nav className="word-creation-stepper" aria-label={t("steps")}>
        {WORD_STEP_ORDER.map((step, index) => {
          const current = step === currentStep;
          const finished = completed.has(step) && !current;
          const disabled =
            componentDisabled ||
            !presentation.wordExists ||
            (step === "basics" && !allowBasicsStep) ||
            readOnly ||
            (reachableSteps && !reachableSteps.has(step)) ||
            !onStepChange;
          return (
            <button
              key={step}
              type="button"
              disabled={disabled}
              aria-current={current ? "step" : undefined}
              className="word-editor-step"
              onClick={() => {
                if (!current) onStepChange?.(step);
              }}
            >
              <span className="word-editor-step-index" aria-hidden="true">
                {finished ? <CheckIcon /> : index + 1}
              </span>
              <span>
                <strong>
                  {stepLabels?.[step]?.title ?? t(WORD_STEP_TITLE[step])}
                </strong>
                {stepLabels?.[step]?.subtitle && (
                  <small>{stepLabels[step].subtitle}</small>
                )}
              </span>
              {finished && <span className="sr-only">{t("completed")}</span>}
            </button>
          );
        })}
      </nav>

      <div className="word-creation-shell">
        {!overviewInHeader && (
          <FloatingEntryOverview
            pageRef={pageRef}
            step={currentStep}
            onOpen={onOverviewOpen}
          >
            {summary}
          </FloatingEntryOverview>
        )}

        <main
          className={`word-creation-content${isBasicsStep ? " word-creation-content--basics" : ""}`}
        >
          {children}
        </main>
      </div>
    </div>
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
