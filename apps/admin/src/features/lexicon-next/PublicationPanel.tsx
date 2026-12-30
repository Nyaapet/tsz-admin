import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode
} from "react";
import type { ReviewFeedback } from "./ReviewWorkspace";
import {
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Info,
  RefreshCw
} from "lucide-react";
import { Drawer } from "@tsz/ui/admin/overlays";
import { PublicationResults } from "./PublicationResults";
import "./review-publication.css";
import { Link } from "react-router-dom";
import { AdminText } from "@/i18n";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import { readTestResourceRun } from "@tsz/shared";
import { HttpError, type PublicationSummary } from "@tsz/api-client";
import type {
  NextPublication,
  NextPublicationIssue,
  NextPublicationBase,
  NextPublicationPreviewWithReadiness,
  NextPublicationState,
  NextPublishInput
} from "@tsz/types";
import { Alert, Button, Tag, RetryAlert } from "@tsz/ui/admin/display";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import {
  isSentenceReviewIssue,
  type ConfirmReviewItem,
  type EntryAssistantIssue
} from "./entryAssistant";
import type { ReviewDescription } from "./publicationIssueFocus";

function publicationStateFromRefresh(
  value: unknown
): NextPublicationState | undefined {
  if (!value || typeof value !== "object" || !("data" in value))
    return undefined;
  const data = value.data;
  return data && typeof data === "object"
    ? (data as NextPublicationState)
    : undefined;
}

const hasPreparationReceipt = (issue: NextPublicationIssue) =>
  issue.field === "form_audio_preparing" || issue.field === "form_audio_failed";

export function PublicationPanel({
  entryId,
  headword,
  accountId,
  active = true,
  revision,
  state,
  loading,
  stateError,
  dirty,
  disabled,
  canPublish,
  publishPermissionReason,
  requests,
  onBusyChange,
  onRefresh,
  onPublished,
  onConflict,
  onLocateIssue,
  describeWarning,
  describeReview,
  confirmReviewItem,
  onReviewConfirmed,
  sentenceRevisionKey,
  previewRequest = 0,
  saveAction,
  renderPreview,
  onPrevious,
  onReturnDraft,
  onViewPublished,
  viewingSnapshot = false
}: {
  saveAction?: ReactNode;
  renderPreview?: (feedback?: ReviewFeedback) => ReactNode;
  onPrevious?: () => void;
  onReturnDraft?: () => void;
  onViewPublished?: () => void;
  viewingSnapshot?: boolean;
  entryId: string;
  headword?: string;
  accountId?: string;
  active?: boolean;
  revision: number;
  state?: PublicationSummary;
  loading: boolean;
  stateError: unknown;
  dirty: boolean;
  disabled: boolean;
  canPublish: boolean;
  publishPermissionReason?: string;
  requests: Pick<LexiconNextRequests, "publicationPreview" | "publish">;
  onBusyChange: (busy: boolean) => void;
  onRefresh: () => Promise<unknown>;
  onPublished: (result: NextPublication) => Promise<void>;
  onConflict: () => void;
  onLocateIssue?: (issue: EntryAssistantIssue) => void;
  describeWarning?: (
    issue: EntryAssistantIssue
  ) => { label: string; canLocate: boolean } | undefined;
  describeReview?: (
    issue: EntryAssistantIssue
  ) => ReviewDescription | undefined;
  confirmReviewItem?: ConfirmReviewItem;
  onReviewConfirmed?: () => void;
  sentenceRevisionKey?: string;
  previewRequest?: number;
}) {
  const { t } = useLexiconEditorTranslation();
  const testRun = readTestResourceRun();
  const [resuming, setResuming] = useState(false);
  const [sheet, setSheet] = useState<"issues" | "review">();
  const [reviewIndex, selectReview] = useState(0);
  const lastPointer = useRef<{ at: number; x: number; y: number }>(undefined);
  const summary = useRef<HTMLHeadingElement>(null);
  const [pollError, setPollError] = useState<string>();
  const [record, setPreview] = useState<{
    value: NextPublicationPreviewWithReadiness;
    scope: string;
  }>();
  const [reviewingItem, setReviewingItem] = useState<string>();
  const reviewRequests = useRef(new Map<string, string>());
  const consumedPreviewRequest = useRef(0);
  const [command, setCommand] = useState<NextPublishInput>();
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState<"status" | "prepare">();
  const [error, setError] = useState<string>();
  const lock = useRef(false);
  const checkVersion = useRef(0);
  const base: NextPublicationBase | undefined =
    state?.entry_id === entryId
      ? {
          base_revision: revision,
          base_lifecycle_revision: state.lifecycle_revision
        }
      : undefined;
  const lifecycleRevision = state?.lifecycle_revision;
  const storageKey = accountId
    ? `tsz:admin:form-audio-pending:v1:${accountId}:${entryId}`
    : undefined;
  const versionKey = `${revision}:${lifecycleRevision}`;
  const previewScope = JSON.stringify([
    entryId,
    accountId,
    testRun,
    versionKey,
    sentenceRevisionKey,
    canPublish
  ]);
  const preview =
    canPublish && !dirty && record?.scope === previewScope
      ? record.value
      : undefined;
  const remember = useCallback(
    (pending: boolean) => {
      if (!storageKey) return;
      try {
        if (pending) sessionStorage.setItem(storageKey, versionKey);
        else if (sessionStorage.getItem(storageKey) === versionKey)
          sessionStorage.removeItem(storageKey);
      } catch {
        // 浏览器禁用会话存储时，当前页面依然可以检查和重试。
      }
    },
    [storageKey, versionKey]
  );
  const acceptPreview = useCallback(
    (next: NextPublicationPreviewWithReadiness) => {
      if (
        next.entry_id !== entryId ||
        next.revision !== revision ||
        next.lifecycle_revision !== lifecycleRevision
      ) {
        throw new Error(t("review_related_content_changed"));
      }
      remember(next.issues.some(hasPreparationReceipt));
      setPreview({ value: next, scope: previewScope });
      setResuming(false);
    },
    [entryId, lifecycleRevision, previewScope, remember, revision, t]
  );
  useEffect(() => {
    setSheet(undefined);
    checkVersion.current++;
    reviewRequests.current.clear();
    setPreview(undefined);
    setPollError(undefined);
    setError(undefined);
    try {
      setResuming(
        !!storageKey &&
          canPublish &&
          !dirty &&
          sessionStorage.getItem(storageKey) === versionKey
      );
    } catch {
      setResuming(false);
    }
  }, [canPublish, dirty, previewScope, storageKey, versionKey]);
  useEffect(() => {
    onBusyChange(pending || !!command);
  }, [pending, command, onBusyChange]);
  const ready =
    active &&
    !viewingSnapshot &&
    canPublish &&
    !disabled &&
    !dirty &&
    !loading &&
    !stateError &&
    !!base;

  const preparationIssues = preview?.issues.filter(hasPreparationReceipt);
  const failed = preparationIssues?.some(
    (issue) => issue.field === "form_audio_failed"
  );
  const preparing =
    resuming ||
    (!failed &&
      preparationIssues?.some(
        (issue) => issue.field === "form_audio_preparing"
      ));
  const unprepared = preview?.issues.find(
    (issue) => issue.field === "form_audio_unprepared"
  );
  const reviewIssues: EntryAssistantIssue[] | undefined =
    preview?.issues.filter(isSentenceReviewIssue);
  const contentIssues = preview?.issues.filter(
    (issue) =>
      !hasPreparationReceipt(issue) &&
      issue.field !== "form_audio_unprepared" &&
      !isSentenceReviewIssue(issue)
  );
  const checked =
    !!preview?.can_publish &&
    !preview.issues.length &&
    preview.entry_id === entryId &&
    preview.revision === revision &&
    preview.lifecycle_revision === lifecycleRevision;
  useEffect(() => {
    if (
      !active ||
      !ready ||
      pending ||
      command ||
      !preparing ||
      pollError ||
      lifecycleRevision == null ||
      viewingSnapshot
    )
      return;
    let current = true;
    const version = checkVersion.current;
    const timer = window.setTimeout(
      async () => {
        if (lock.current || version !== checkVersion.current) return;
        try {
          const input = {
            base_revision: revision,
            base_lifecycle_revision: lifecycleRevision,
            poll_only: true
          };
          const next = await requests.publicationPreview(entryId, input);
          if (current && version === checkVersion.current) {
            acceptPreview(next);
            consumedPreviewRequest.current = previewRequest;
          }
        } catch (failure) {
          if (!current || version !== checkVersion.current) return;
          setPollError(
            failure instanceof Error
              ? failure.message
              : t("next_editor_audio_poll_failed")
          );
          if (failure instanceof HttpError && failure.status === 409)
            onConflict();
        }
      },
      resuming ? 0 : 1500
    );
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [
    acceptPreview,
    active,
    entryId,
    lifecycleRevision,
    command,
    pending,
    resuming,
    onConflict,
    pollError,
    preparing,
    preview,
    previewRequest,
    ready,
    requests,
    revision,
    t,
    viewingSnapshot
  ]);

  // A fast response can put the next confirmation under the same pointer.
  // Keyboard activation is deliberate and has no pointer detail.
  function rememberPointer(click?: React.MouseEvent) {
    lastPointer.current = click?.detail
      ? { at: performance.now(), x: click.clientX, y: click.clientY }
      : undefined;
  }
  function trailingClick(event: React.MouseEvent) {
    const last = lastPointer.current;
    return (
      event.detail > 0 &&
      last &&
      performance.now() - last.at < 500 &&
      Math.hypot(event.clientX - last.x, event.clientY - last.y) < 10
    );
  }
  async function check(pollOnly: boolean, click?: React.MouseEvent) {
    if (lock.current || !ready || !base || command) return;
    lock.current = true;
    setSheet(undefined);
    rememberPointer(click);
    setPending(true);
    setError(undefined);
    setPreview(undefined);
    const version = ++checkVersion.current;
    setResuming(false);
    setChecking(pollOnly ? "status" : "prepare");
    if (!pollOnly) remember(true);
    setPollError(undefined);
    try {
      const input = { ...base, poll_only: pollOnly };
      const result = await requests.publicationPreview(entryId, input);
      if (version === checkVersion.current) acceptPreview(result);
    } catch (failure) {
      if (version !== checkVersion.current) return;
      if (failure instanceof HttpError && failure.status < 500) remember(false);
      setError(
        failure instanceof HttpError && failure.status >= 500
          ? t("next_editor_publish_check_failed") +
              " (" +
              failure.status +
              ") " +
              failure.message
          : failure instanceof Error
            ? failure.message
            : t("next_editor_publish_check_failed")
      );
      if (failure instanceof HttpError && failure.status === 409) onConflict();
    } finally {
      lock.current = false;
      setChecking(undefined);
      setPending(false);
    }
  }
  const readRequestedPreview = useEffectEvent(() => void check(true));
  useEffect(() => {
    if (
      !ready ||
      pending ||
      command ||
      preparing ||
      lock.current ||
      previewRequest <= consumedPreviewRequest.current
    )
      return;
    consumedPreviewRequest.current = previewRequest;
    readRequestedPreview();
  }, [previewRequest, ready, pending, command, preparing]);

  async function confirmReview(
    issue: EntryAssistantIssue,
    event: React.MouseEvent
  ) {
    if (trailingClick(event)) return;
    const { review_item_id: itemId, content_version: contentVersion } = issue;
    if (
      lock.current ||
      !ready ||
      !base ||
      command ||
      !confirmReviewItem ||
      !itemId ||
      !contentVersion ||
      !reviewIssues?.includes(issue) ||
      !describeReview?.(issue)
    )
      return;
    rememberPointer(event);
    const key = JSON.stringify([itemId, contentVersion]);
    const requestId = reviewRequests.current.get(key) ?? newWordNodeId();
    reviewRequests.current.set(key, requestId);
    const version = ++checkVersion.current;
    lock.current = true;
    setPending(true);
    setReviewingItem(itemId);
    setError(undefined);
    let confirmed = false;
    try {
      const result = await confirmReviewItem(entryId, itemId, {
        request_id: requestId,
        base_revision: base.base_revision,
        content_version: contentVersion
      });
      if (version !== checkVersion.current) return;
      if (
        !result.confirmed ||
        result.review_item_id !== itemId ||
        result.content_version !== contentVersion
      )
        throw new Error(t("review_confirmation_failed"));
      confirmed = true;
      reviewRequests.current.delete(key);
      onReviewConfirmed?.();
      const next = await requests.publicationPreview(entryId, {
        ...base,
        poll_only: true
      });
      if (version === checkVersion.current) acceptPreview(next);
    } catch (failure) {
      if (version !== checkVersion.current) return;
      if (confirmed) setPreview(undefined);
      if (failure instanceof HttpError && failure.status === 409) {
        reviewRequests.current.delete(key);
        setPreview(undefined);
        onConflict();
      }
      setError(
        confirmed && !(failure instanceof HttpError && failure.status === 409)
          ? t("review_confirmation_read_failed")
          : failure instanceof Error
            ? failure.message
            : t("review_confirmation_failed")
      );
    } finally {
      lock.current = false;
      setPending(false);
      setReviewingItem(undefined);
    }
  }

  async function publish() {
    if (!active || viewingSnapshot || lock.current || (!canPublish && !command))
      return;
    if (!command && (!ready || !checked || !base)) return;
    const input = command ?? {
      ...base!,
      request_id: newWordNodeId(),
      preview_token: preview!.preview_token
    };
    lock.current = true;
    setPending(true);
    setCommand(input);
    setError(undefined);
    try {
      const result = await requests.publish(entryId, input);
      await onPublished(result);
      setCommand(undefined);
      setPreview(undefined);
    } catch (failure) {
      if (failure instanceof HttpError && failure.status === 409 && command) {
        const refreshed = await onRefresh().catch(() => undefined);
        const refreshedState = publicationStateFromRefresh(refreshed);
        const confirmed =
          refreshedState &&
          refreshedState.status === "published" &&
          refreshedState.lifecycle_revision > input.base_lifecycle_revision &&
          !refreshedState.has_unpublished_changes &&
          refreshedState.current?.revision === input.base_revision;
        if (confirmed && refreshedState.current) {
          try {
            await onPublished(refreshedState.current);
            setCommand(undefined);
            setPreview(undefined);
            setError(undefined);
            return;
          } catch {
            // Keep the original command when reconciliation itself is uncertain.
          }
        }
      }
      const definitive = failure instanceof HttpError && failure.status < 500;
      if (definitive) {
        setCommand(undefined);
        setPreview(undefined);
        if (failure.status === 409) onConflict();
      }
      setError(
        definitive ? failure.message : t("next_editor_publish_unconfirmed")
      );
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  const reviews = reviewIssues ?? [];
  const problems = contentIssues ?? [];
  const hasDetails =
    !!preview &&
    !command &&
    (checked ||
      problems.length > 0 ||
      reviews.length > 0 ||
      !!preview.warnings.length ||
      !!preview.follow_along_readiness?.length);
  const display = active && !viewingSnapshot && hasDetails;
  const openReview = (issue: EntryAssistantIssue) => {
    const index = reviews.indexOf(issue);
    if (index >= 0) {
      selectReview(index);
      setSheet("review");
    }
  };
  const openIssue = (issue: EntryAssistantIssue) => {
    setSheet(undefined);
    onLocateIssue?.(issue);
  };
  useEffect(() => {
    if (!active || viewingSnapshot || !canPublish || dirty) {
      setSheet(undefined);
      return;
    }
    if (pending) return;
    if (sheet === "review" && preview && !reviews.length) {
      setSheet(problems.length ? "issues" : undefined);
      if (!problems.length) summary.current?.focus();
    } else if (!hasDetails) setSheet(undefined);
  }, [
    active,
    viewingSnapshot,
    canPublish,
    dirty,
    sheet,
    preview,
    hasDetails,
    pending,
    problems.length,
    reviews.length
  ]);
  const preparationNotice = (
    <>
      {unprepared && <Alert type="info" title={unprepared.message} />}
      {!!preparationIssues?.length && (
        <Alert
          type={failed ? "error" : "info"}
          title={
            failed
              ? t("next_editor_audio_prepare_failed")
              : t("next_editor_audio_preparing")
          }
          description={
            <ul>
              {preparationIssues.map((issue, index) => (
                <li key={index}>
                  {issue.field === "form_audio_failed" &&
                  issue.node_id !== entryId &&
                  onLocateIssue ? (
                    <Button type="link" onClick={() => openIssue(issue)}>
                      {issue.message}
                    </Button>
                  ) : (
                    issue.message
                  )}
                </li>
              ))}
            </ul>
          }
        />
      )}
    </>
  );
  const prepare = (
    <Button
      disabled={!ready || pending || !!command || !!preparing}
      loading={checking === "prepare"}
      onClick={(e) => void check(false, e)}
    >
      {t(
        failed
          ? "next_editor_audio_prepare_retry"
          : "next_editor_check_publication"
      )}
    </Button>
  );
  const notice = t("next_editor_check_audio_notice");
  const canPrepare = !command && !preparing && !pollError;
  const special = !!unprepared || !!preparationIssues?.length || !!resuming;
  const showControls =
    !viewingSnapshot &&
    !command &&
    !preparing &&
    !dirty &&
    canPublish &&
    state?.status !== "archived";
  const receipt = state?.current;
  const synced =
    !dirty &&
    !pending &&
    !loading &&
    !stateError &&
    !command &&
    !preview &&
    !error &&
    !special &&
    state?.entry_id === entryId &&
    state.status === "published" &&
    state.has_unpublished_changes === false &&
    receipt?.revision === revision;
  function statusLabel() {
    if (command) return t(pending ? "review_publishing" : "review_unknown");
    if (checking)
      return t(
        checking === "status" ? "review_loading_check" : "review_checking"
      );
    if (dirty) return t("review_unsaved");
    if (stateError) return t("review_load_failed");
    if (loading) return t("next_editor_read_publication");
    if (synced) return t("panel_published");
    if (state?.status === "archived") return t("next_editor_archived_status");
    if (!canPublish) return t("review_forbidden");
    if (checked) return t("review_allowed");
    if (failed) return t("review_audio_failed");
    if (preparing) return t("review_audio_busy");
    if (unprepared) return t("review_audio_pending");
    return t(preview ? "review_checks" : "review_untested");
  }
  const reviewDrawer = sheet === "review" && reviews.length > 0;
  return (
    <>
      {renderPreview?.(
        display && preview
          ? {
              issues: preview.issues,
              formAudio:
                checked && !stateError && !loading
                  ? preview.prepared_form_audio
                  : undefined,
              warnings: preview.warnings,
              review: openReview
            }
          : undefined
      )}
      <div className="lexicon-publication">
        {stateError ? (
          <RetryAlert
            title={t("next_editor_read_publication_failed")}
            description={
              stateError instanceof Error
                ? stateError.message
                : t("next_editor_simple_request_failed")
            }
            retryLabel={t("retry")}
            onRetry={() => void onRefresh()}
          />
        ) : viewingSnapshot && loading ? (
          <p role="status">{t("next_editor_read_publication")}</p>
        ) : null}
        {viewingSnapshot ? (
          <div className="review-footer">
            {receipt && (
              <span>
                {t("review_snapshot_status", { revision: receipt.revision })}
              </span>
            )}
            {onReturnDraft && (
              <Button disabled={pending || !!command} onClick={onReturnDraft}>
                {t("review_return_draft")}
              </Button>
            )}
          </div>
        ) : (
          <>
            {error && !reviewDrawer && <Alert type="error" title={error} />}
            {testRun && (
              <Tag color="warning">
                {t("next_editor_test_run", { run: testRun })}
              </Tag>
            )}
            <div
              className="review-footer"
              role="region"
              aria-label={t("next_editor_publish_results")}
            >
              {onPrevious && (
                <Button
                  className="review-back"
                  type="text"
                  icon={<ArrowLeft />}
                  disabled={pending || !!command}
                  onClick={onPrevious}
                >
                  {t("previous")}
                </Button>
              )}
              <h2
                tabIndex={-1}
                ref={summary}
                className={
                  "review-result " +
                  (checked || synced
                    ? "pass"
                    : preview || command
                      ? "warn"
                      : "")
                }
              >
                {checked || synced ? (
                  <CircleCheck />
                ) : preview || command ? (
                  <CircleAlert />
                ) : (
                  <Info />
                )}
                {statusLabel()}
              </h2>
              <div className="review-summary" role="status">
                {synced && <span>{t("review_synced", { revision })}</span>}
                {command && !pending && (
                  <span>
                    {t("review_locked", { revision: command.base_revision })}
                  </span>
                )}
                {!canPublish && !command && (
                  <span>
                    {publishPermissionReason ??
                      t("next_editor_publish_permission")}
                  </span>
                )}
                {dirty && <span>{t("next_editor_save_before_publish")}</span>}
                {checked && !command && preview && (
                  <strong>
                    {receipt?.revision === revision
                      ? t("review_republish", { revision })
                      : receipt
                        ? t("review_replace", {
                            draft: revision,
                            live: receipt.revision
                          })
                        : t("next_editor_publish_ready", { revision })}
                  </strong>
                )}
                {!command && problems.length > 0 && (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => setSheet("issues")}
                  >
                    {t("review_incomplete_count", { count: problems.length })}
                  </Button>
                )}
                {!command && reviews.length > 0 && (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => openReview(reviews[0]!)}
                  >
                    {t("review_pending_count", { count: reviews.length })}
                  </Button>
                )}
                {!command && !!preview?.warnings.length && (
                  <span>
                    {t("review_warn_count", { count: preview.warnings.length })}
                  </span>
                )}
                {!command &&
                  checked &&
                  preview?.follow_along_readiness
                    ?.filter((row) => row.state !== "ready")
                    .map((row) => (
                      <span key={row.locale}>
                        {row.message ||
                          t("review_follow_notice", {
                            accent: t(
                              row.locale === "en-GB"
                                ? "dialect_uk"
                                : "dialect_us"
                            )
                          })}
                      </span>
                    ))}
                {showControls &&
                  !stateError &&
                  !loading &&
                  (!hasDetails || special) &&
                  !synced && <span>{notice}</span>}
              </div>
              <div className="review-actions">
                {!testRun && canPublish && state?.current && !dirty && (
                  <Link
                    className="ui-btn"
                    to={`/lexicon-next/recognition?entry=${entryId}`}
                  >
                    <AdminText message="nav_recognition" />
                  </Link>
                )}
                {testRun && receipt && !dirty && !pending && (
                  <Link
                    className="ui-btn"
                    to={`/lexicon-next/multi-select-reviews?target=${entryId}`}
                  >
                    <AdminText message="nav_multi_select_reviews" />
                  </Link>
                )}
                {showControls &&
                  !synced &&
                  (!hasDetails || special) &&
                  canPrepare &&
                  prepare}
                {showControls && (
                  <Button
                    icon={<RefreshCw />}
                    type={synced || hasDetails ? "default" : "primary"}
                    loading={checking === "status"}
                    disabled={!ready || pending || !!command || !!preparing}
                    title={notice}
                    onClick={(e) => void check(true, e)}
                  >
                    {t(
                      hasDetails ? "review_refresh" : "next_editor_check_status"
                    )}
                  </Button>
                )}
                {hasDetails && (
                  <Button
                    type={checked ? "default" : "primary"}
                    aria-haspopup="dialog"
                    onClick={() => setSheet("issues")}
                  >
                    {t(checked ? "review_details" : "review_results")}
                    {!checked && <ArrowRight />}
                  </Button>
                )}
                {synced && onViewPublished && (
                  <Button disabled={disabled} onClick={onViewPublished}>
                    {t("review_view_live")}
                  </Button>
                )}
                {dirty && saveAction}
                {(checked || command) && (
                  <Button
                    type="primary"
                    className="lexicon-review-confirm"
                    loading={pending && !!command}
                    disabled={pending || (!command && (!ready || !canPublish))}
                    onClick={(event) => {
                      if (!command && trailingClick(event)) return;
                      void publish();
                    }}
                  >
                    {command ? (
                      t("next_editor_publish_retry_result")
                    ) : (
                      <>
                        {t("next_editor_confirm_publish")}
                        <span aria-hidden="true"> v{revision}</span>
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
            {resuming && !pollError && (
              <p role="status">{t("next_editor_audio_prepare_poll")}</p>
            )}
            {!sheet && preparationNotice}
            {pollError && (
              <Alert
                type="warning"
                title={pollError}
                action={
                  <Button onClick={() => setPollError(undefined)}>
                    {t("next_editor_audio_recheck")}
                  </Button>
                }
              />
            )}

            {display && preview && (
              <Drawer
                size={640}
                rootClassName="review-drawer"
                open={!!sheet}
                destroyOnHidden
                title={t(
                  reviewDrawer ? "review_review_items" : "review_checks"
                )}
                titleNote={
                  reviewDrawer
                    ? t("review_pending_total", { count: reviews.length })
                    : [headword, t("review_current") + " v" + revision]
                        .filter(Boolean)
                        .join(" · ")
                }
                onClose={() => setSheet(undefined)}
              >
                <PublicationResults
                  preview={preview}
                  checked={checked}
                  problems={problems}
                  preparationNotice={preparationNotice}
                  reviews={reviews}
                  index={
                    reviewDrawer
                      ? Math.min(reviewIndex, reviews.length - 1)
                      : undefined
                  }
                  openReview={openReview}
                  selectReview={selectReview}
                  pending={pending}
                  disabled={disabled}
                  canConfirm={!!confirmReviewItem && ready}
                  reviewingItem={reviewingItem}
                  error={reviewDrawer ? error : undefined}
                  confirm={confirmReview}
                  describeReview={describeReview}
                  describeWarning={describeWarning}
                  locate={onLocateIssue ? openIssue : undefined}
                  prepare={
                    canPrepare && !special ? (
                      <details>
                        <summary>{t("review_again")}</summary>
                        <p>{notice}</p>
                        {prepare}
                      </details>
                    ) : undefined
                  }
                />
              </Drawer>
            )}
          </>
        )}
      </div>
    </>
  );
}
