import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type ReactNode
} from "react";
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
import {
  Alert,
  Button,
  Card,
  PageHeader,
  Space,
  Tag
} from "@tsz/ui/admin/display";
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
  viewingSnapshot = false
}: {
  saveAction?: ReactNode;
  viewingSnapshot?: boolean;
  entryId: string;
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
  const issueId = useId();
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

  async function check(pollOnly: boolean) {
    if (lock.current || !ready || !base || command) return;
    lock.current = true;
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
        failure instanceof Error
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

  async function confirmReview(issue: EntryAssistantIssue) {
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
      setPreview(undefined);
      onReviewConfirmed?.();
      const next = await requests.publicationPreview(entryId, {
        ...base,
        poll_only: true
      });
      if (version === checkVersion.current) acceptPreview(next);
    } catch (failure) {
      if (version !== checkVersion.current) return;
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
  return (
    <div className="lexicon-publication">
      <PageHeader
        title={t("review_title")}
        actions={
          !viewingSnapshot && (
            <>
              {testRun && state?.current && !dirty && !pending && (
                <Link
                  className="ui-btn"
                  to={`/lexicon-next/multi-select-reviews?target=${entryId}`}
                >
                  <AdminText message="nav_multi_select_reviews" />
                </Link>
              )}
              {!dirty && saveAction}
              <Button
                type={dirty || checked || command ? "default" : "primary"}
                disabled={!ready || pending || !!command || preparing}
                loading={checking === "status"}
                onClick={() => void check(true)}
              >
                {t("next_editor_check_status")}
              </Button>
              <Button
                disabled={!ready || pending || !!command || preparing}
                loading={checking === "prepare"}
                onClick={() => void check(false)}
              >
                {failed
                  ? t("next_editor_audio_prepare_retry")
                  : t("next_editor_check_publication")}
              </Button>
              {dirty && saveAction}
            </>
          )
        }
      >
        {stateError ? (
          <Alert
            type="error"
            title={t("next_editor_read_publication_failed")}
            description={
              stateError instanceof Error
                ? stateError.message
                : t("next_editor_simple_request_failed")
            }
            action={
              <Button onClick={() => void onRefresh()}>{t("retry")}</Button>
            }
          />
        ) : loading ? (
          <p role="status">{t("next_editor_read_publication")}</p>
        ) : (
          <Space wrap>
            <Tag color={state?.status === "published" ? "success" : "default"}>
              {state?.status === "published"
                ? t("panel_published")
                : state?.status === "archived"
                  ? t("next_editor_archived_status")
                  : t("next_editor_unpublished_status")}
            </Tag>
            {testRun && (
              <Tag color="warning">
                {t("next_editor_test_run", { run: testRun })}
              </Tag>
            )}
            {state?.current && (
              <span>
                {t("next_editor_published_revision", {
                  revision: state.current.revision
                })}
              </span>
            )}
            {state?.current && state.has_unpublished_changes && (
              <Tag color="warning">{t("next_editor_unpublished_changes")}</Tag>
            )}
          </Space>
        )}
      </PageHeader>
      {!viewingSnapshot && <p>{t("next_editor_check_audio_notice")}</p>}
      {!viewingSnapshot && dirty && (
        <Alert type="warning" title={t("next_editor_save_before_publish")} />
      )}
      {!viewingSnapshot && !canPublish && (
        <Alert
          type="info"
          title={publishPermissionReason ?? t("next_editor_publish_permission")}
        />
      )}
      {!viewingSnapshot && error && <Alert type="error" title={error} />}
      {!viewingSnapshot && (preview || command || resuming) && (
        <div role="region" aria-label={t("next_editor_publish_results")}>
          {resuming && !pollError && (
            <p role="status">{t("next_editor_audio_prepare_poll")}</p>
          )}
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
                        <Button
                          type="link"
                          onClick={() => onLocateIssue(issue)}
                        >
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
          {!!reviewIssues?.length && (
            <Card size="small" title={<h2>{t("review_pending_examples")}</h2>}>
              <ul className="lexicon-review-items">
                {reviewIssues.map((issue, index) => {
                  const review = describeReview?.(issue);
                  const itemId = issue.review_item_id;
                  return (
                    <li
                      key={`${itemId ?? issue.node_id}:${issue.field}:${index}`}
                    >
                      {review && <strong>{review.label}</strong>}
                      <p>{issue.message}</p>
                      {review ? (
                        <>
                          <dl className="lexicon-review-example">
                            {review.definition && (
                              <div>
                                <dt>{t("review_example_definition")}</dt>
                                <dd>{review.definition}</dd>
                              </div>
                            )}
                            <div>
                              <dt>{t("review_example_original")}</dt>
                              <dd>{review.original}</dd>
                            </div>
                            {review.translation && (
                              <div>
                                <dt>{t("review_example_translation")}</dt>
                                <dd>{review.translation}</dd>
                              </div>
                            )}
                          </dl>
                          <Space wrap>
                            {review.canLocate !== false && onLocateIssue && (
                              <Button
                                type="link"
                                size="small"
                                disabled={pending || disabled || !!command}
                                aria-label={`${t("review_locate_example")} ${review.label}`}
                                onClick={() => onLocateIssue(issue)}
                              >
                                {t("review_locate_example")}
                              </Button>
                            )}
                            {confirmReviewItem &&
                              itemId &&
                              issue.content_version && (
                                <Button
                                  size="small"
                                  loading={reviewingItem === itemId}
                                  disabled={!ready || pending || !!command}
                                  aria-label={`${t("review_confirm_item")} ${review.label}`}
                                  onClick={() => void confirmReview(issue)}
                                >
                                  {t("review_confirm_item")}
                                </Button>
                              )}
                          </Space>
                        </>
                      ) : (
                        <p>{t("review_example_unavailable")}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
          {!!contentIssues?.length && (
            <Alert
              type="error"
              title={t("next_editor_publish_requirements")}
              description={
                <ul>
                  {contentIssues.map((issue, index) => {
                    const label = describeWarning?.(issue)?.label;
                    const message =
                      issue.field === "equivalents"
                        ? t("next_editor_add_explanation_or_equivalent")
                        : issue.message;
                    return (
                      <li key={`${issue.node_id}:${issue.field}:${index}`}>
                        {label && (
                          <span id={`${issueId}-${index}`}>{label} · </span>
                        )}
                        {onLocateIssue ? (
                          <Button
                            aria-describedby={
                              label ? `${issueId}-${index}` : undefined
                            }
                            type="link"
                            onClick={() => onLocateIssue(issue)}
                          >
                            {message}
                          </Button>
                        ) : (
                          message
                        )}
                      </li>
                    );
                  })}
                </ul>
              }
            />
          )}
          {preview?.follow_along_readiness && (
            <Card
              size="small"
              title={<h2>{t("panel_follow_along_readiness")}</h2>}
            >
              <ul>
                {preview.follow_along_readiness.map((row) => {
                  const british = row.locale === "en-GB";
                  const accent = t(british ? "dialect_uk" : "dialect_us");
                  const status = {
                    missing_source: "panel_follow_along_missing",
                    not_prepared: "panel_follow_along_not_prepared",
                    preparing: "panel_follow_along_preparing",
                    ready: "panel_follow_along_ready",
                    unavailable: "panel_follow_along_unavailable"
                  } as const;
                  const nodeId = row.pronunciation_id ?? row.form_id;
                  const mayConfigure =
                    nodeId &&
                    row.state !== "ready" &&
                    row.state !== "preparing";
                  return (
                    <li key={row.locale}>
                      <span>{t(status[row.state], { accent })}</span>
                      {row.message && <p>{row.message}</p>}
                      {onLocateIssue && mayConfigure && (
                        <Button
                          type="link"
                          size="small"
                          onClick={() =>
                            onLocateIssue({
                              node_id: nodeId,
                              field: "follow_along_readiness",
                              target_locale: row.locale,
                              message: t(status[row.state], { accent })
                            })
                          }
                        >
                          {t(
                            british
                              ? "panel_follow_along_configure_uk"
                              : "panel_follow_along_configure_us"
                          )}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
          {!!preview?.warnings.length && (
            <Alert
              type="warning"
              title={t("next_editor_publish_reminder")}
              description={
                <ul>
                  {preview.warnings.map((issue, index) => {
                    const warning = describeWarning?.(issue);
                    const label = warning?.label;
                    return (
                      <li key={`${issue.node_id}:${issue.field}:${index}`}>
                        {warning?.canLocate && onLocateIssue ? (
                          <Button
                            type="link"
                            size="small"
                            onClick={() => onLocateIssue(issue)}
                          >
                            {label}
                          </Button>
                        ) : (
                          label
                        )}
                        {label && "："}
                        {issue.message}
                      </li>
                    );
                  })}
                </ul>
              }
            />
          )}
          {checked && preview && (
            <Alert
              type="success"
              showIcon
              title={t("next_editor_publish_ready", {
                revision: preview.revision
              })}
            />
          )}
          {/* 确认操作放在检查结果之后，避免检查返回时承接同一位置的第二次点击。 */}
          {(checked || command) && (
            <Button
              className="lexicon-review-confirm"
              loading={pending && !!command}
              disabled={pending || (!command && (!ready || !canPublish))}
              onClick={() => void publish()}
            >
              {command
                ? t("next_editor_publish_retry_result")
                : t("next_editor_confirm_publish")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
