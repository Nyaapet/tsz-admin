import {
  useLexiconEditorMessageState,
  createLexiconEditorMessage,
  useLexiconEditorTranslation,
  defaultLexiconEditorTranslation,
  type LexiconEditorTranslation
} from "../i18n/editor";
import { useAuthStore } from "@/lib/auth";
import { canPublishEntry, canCheckEntry } from "../entryWritePermission";
import { useFormTypeLabel } from "../part-of-speech/FormTypeLabels";
import { usePartOfSpeechLabel } from "../part-of-speech/PartOfSpeechLabels";
import type {
  AdminWordV3,
  DraftValidationResponseV3,
  FormsImpactResponseV3,
  SurfaceMatchEnabledTerminalPageV3,
  SurfaceMatchPageV3,
  V3DraftValidationIssue
} from "@tsz/types";
import {
  Alert,
  Button,
  Card,
  Space,
  Tag,
  Typography
} from "@nyaapet/ui/admin/display";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  canAcknowledgeSurfaceSnapshot,
  type SurfaceSnapshotState
} from "../surfaceSnapshot";
import { useSurfaceSnapshot } from "../useSurfaceSnapshot";
import { newWordNodeId } from "../word-model/primitives";
import { createV3WordRequests, type V3WordRequests } from "./api";
import { classifyV3Problem } from "./problem";
import type { V3Problem } from "./problem";
import { impactReasonLabel, impactTypeLabel } from "./presentation";
import { buildV3PublicationIssueSummary } from "./publicationIssueSummary";
import { createV3SaveFlow, type V3SaveFlow } from "./saveFlow";
import { V3ReviewContent } from "./V3ReviewContent";
import { PublicationAudioReviewPanel } from "../PublicationAudioReviewPanel";

function useAudioReviewReadiness(word: AdminWordV3) {
  const scope = `${word.id}:${word.revision}`;
  const [reviewed, setReviewed] = useState<string>();
  const onAudioReady = useCallback(
    (ready: boolean) => setReviewed(ready ? scope : undefined),
    [scope]
  );
  return { audioReady: reviewed === scope, onAudioReady };
}

type PublishRequests = Pick<
  V3WordRequests,
  "get" | "validate" | "impact" | "surfacePage" | "publish"
>;

interface StandaloneProps {
  word: AdminWordV3;
  requests?: PublishRequests;
  flow?: V3SaveFlow;
  createFlow?: (word: AdminWordV3) => V3SaveFlow;
  onPublished: (word: AdminWordV3) => void;
}

export interface V3PreviewPublishController {
  renderPreview?: (readiness: ReactNode) => ReactNode;
  validation?: DraftValidationResponseV3;
  impact?: FormsImpactResponseV3;
  impactConfirmed?: boolean;
  issues: readonly V3DraftValidationIssue[];
  problem?: V3Problem;
  isPending: (command: "validate" | "impact" | "publish") => boolean;
  actions: {
    validate: () => Promise<DraftValidationResponseV3 | undefined>;
    previewFormsImpact: () => Promise<FormsImpactResponseV3 | undefined>;
    publish: (confirmedSurfaceToken?: string) => Promise<void>;
    navigateIssue?: (issue: V3DraftValidationIssue) => Promise<void>;
    confirmImpact?: () => boolean;
    confirmImpactSurface?: (page: SurfaceMatchPageV3) => boolean;
    fetchSurfacePage?: (
      snapshotId: string,
      cursor: string,
      signal: AbortSignal
    ) => Promise<SurfaceMatchPageV3>;
  };
}

type Props =
  | {
      word: AdminWordV3;
      controller: V3PreviewPublishController;
      onPublished?: never;
      requests?: PublishRequests;
      flow?: V3SaveFlow;
      createFlow?: (word: AdminWordV3) => V3SaveFlow;
    }
  | (StandaloneProps & { controller?: never });

function terminalPage(
  state: SurfaceSnapshotState<SurfaceMatchPageV3>
): SurfaceMatchEnabledTerminalPageV3 | undefined {
  if (
    state.schema_version !== 3 ||
    !canAcknowledgeSurfaceSnapshot(state) ||
    !state.snapshot_id ||
    !state.policy_name ||
    state.policy_epoch === undefined
  ) {
    return undefined;
  }
  return {
    schema_version: 3,
    snapshot_id: state.snapshot_id,
    items: state.items as SurfaceMatchPageV3["items"],
    total: state.total,
    matched_entry_contexts:
      state.matched_entry_contexts as SurfaceMatchPageV3["matched_entry_contexts"],
    confirmation_reasons: state.confirmation_reasons,
    policy_name: state.policy_name,
    policy_epoch: state.policy_epoch,
    continuation_policy: "enabled",
    next_cursor: null,
    surface_confirmation_token: state.surface_confirmation_token,
    ...(state.impact_confirmation_token
      ? { impact_confirmation_token: state.impact_confirmation_token }
      : {})
  };
}

function requestErrorMessage(error: unknown) {
  const problem = classifyV3Problem(error, "publish");
  if (problem.kind === "network") {
    return createLexiconEditorMessage(
      "panel_network_error_publication_is_unconfirmed_retry_the_same_request_to_check"
    );
  }
  if (problem.kind === "authentication")
    return createLexiconEditorMessage(
      "panel_your_session_has_expired_sign_in_again"
    );
  if (problem.kind === "authorization")
    return createLexiconEditorMessage(
      "panel_your_account_does_not_have_permission_to_publish"
    );
  if (problem.kind === "service_unavailable") {
    return createLexiconEditorMessage(
      "panel_publication_is_unconfirmed_refresh_or_retry_the_same_request_to_check"
    );
  }
  if (problem.kind === "validation")
    return createLexiconEditorMessage("panel_publication_validation_failed");
  return createLexiconEditorMessage(
    "panel_publication_failed_check_the_content_and_try_again"
  );
}

function publicationUnavailableMessage(
  word: AdminWordV3,
  t: LexiconEditorTranslation = defaultLexiconEditorTranslation
): string | undefined {
  return word.status === "archived"
    ? t("panel_entries_in_the_bin_cannot_be_published")
    : undefined;
}

function V3WordPreview({
  word,
  readiness,
  render
}: {
  word: AdminWordV3;
  readiness?: ReactNode;
  render?: (readiness: ReactNode) => ReactNode;
}) {
  return render ? (
    render(readiness)
  ) : (
    <V3ReviewContent readiness={readiness} word={word} />
  );
}

function ImpactDescription({
  impact,
  summary
}: {
  impact: FormsImpactResponseV3;
  summary: string;
}) {
  const { t } = useLexiconEditorTranslation();
  return (
    <Space orientation="vertical" size={4} style={{ width: "100%" }}>
      <Typography.Text>{summary}</Typography.Text>
      {impact.affected.length > 0 ? (
        <ul className="v3-review-list">
          {impact.affected.map((item) => (
            <li
              className="v3-review-impact-item"
              key={`${item.node_type}:${item.node_id}`}
              data-testid={`impact-item-${item.node_type}-${item.node_id}`}
            >
              <Space wrap size={4}>
                <Tag>{impactTypeLabel(item.node_type, t)}</Tag>
                <Typography.Text>
                  {impactReasonLabel(item.reason, t)}
                </Typography.Text>
              </Space>
            </li>
          ))}
        </ul>
      ) : null}
    </Space>
  );
}

function ValidationIssueSummary({
  word,
  issues,
  onNavigate
}: {
  word: AdminWordV3;
  issues: readonly V3DraftValidationIssue[];
  onNavigate?: (issue: V3DraftValidationIssue) => Promise<void>;
}) {
  const { t } = useLexiconEditorTranslation();
  const formTypeLabel = useFormTypeLabel();
  const posLabel = usePartOfSpeechLabel();
  const summary = buildV3PublicationIssueSummary(
    word,
    issues,
    formTypeLabel,
    posLabel,
    t
  );
  return (
    <section
      aria-label={t("panel_publication_checklist")}
      className="v3-validation-summary"
    >
      <div className="v3-validation-summary__overview">
        <Typography.Text type="danger" strong>
          {t("panel_content_still_needs_completing")}
        </Typography.Text>
        <Typography.Title level={3}>
          {t("summary_remaining", { count: summary.total })}
        </Typography.Title>
        <Typography.Text type="secondary">
          {t(
            "panel_publication_requirements_are_unchanged_complete_the_following_then_check_ag"
          )}
        </Typography.Text>
      </div>

      <div className="v3-validation-summary__positions">
        {summary.positions.map((position) => {
          const stepCounts = [
            position.by_step.forms > 0
              ? t("panel_forms_and_pronunciation", {
                  p0: position.by_step.forms
                })
              : undefined,
            position.by_step.meanings > 0
              ? t("panel_meanings_and_examples", {
                  p0: position.by_step.meanings
                })
              : undefined
          ].filter(Boolean);
          return (
            <div
              className="v3-validation-summary__position"
              data-testid={position.testId}
              key={position.key}
            >
              <div>
                <Typography.Text strong>{position.label}</Typography.Text>
                <Typography.Text type="secondary">
                  {t("summary_position_remaining", {
                    count: position.issues.length
                  })}
                </Typography.Text>
                {stepCounts.length > 0 ? (
                  <Typography.Text type="secondary">
                    {stepCounts.join(" · ")}
                  </Typography.Text>
                ) : null}
              </div>
              {onNavigate ? (
                <Button
                  aria-label={t("panel_complete_missing_fields_for", {
                    p0: position.label
                  })}
                  size="small"
                  type="link"
                  onClick={() => void onNavigate(position.issues[0]!)}
                >
                  {t("panel_complete_fields")}
                </Button>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="v3-validation-summary__types">
        <Typography.Text strong>{t("panel_issues_by_type")}</Typography.Text>
        {summary.types.map((type) => (
          <div className="v3-validation-summary__type" key={type.code}>
            <div className="v3-validation-summary__type-copy">
              <Space size={6} wrap>
                <Tag color="error">
                  {t("summary_items_count", { count: type.count })}
                </Tag>
                <Typography.Text>{type.label}</Typography.Text>
              </Space>
              <Typography.Text type="secondary">
                {type.scopes.join(" · ")}
              </Typography.Text>
            </div>
            {onNavigate ? (
              <Button
                aria-label={t("panel_resolve_issues", { p0: type.label })}
                size="small"
                type="link"
                onClick={() => void onNavigate(type.issues[0]!)}
              >
                {t("panel_complete_fields")}
              </Button>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function ControlledV3PreviewAndPublishStep({
  word,
  controller
}: {
  word: AdminWordV3;
  controller: V3PreviewPublishController;
}) {
  const { t } = useLexiconEditorTranslation();
  const { audioReady, onAudioReady } = useAudioReviewReadiness(word);
  const publishLock = useRef(false);
  const impactPage = controller.impact?.surface_match_page;
  const publishPage =
    controller.problem?.kind === "surface_confirmation" &&
    controller.problem.meta?.surface_match_page?.schema_version === 3
      ? controller.problem.meta.surface_match_page
      : undefined;
  const fetchPage = controller.actions.fetchSurfacePage;
  const unavailablePage = async () => {
    throw new Error("controlled surface page action is unavailable");
  };
  const impactState = useSurfaceSnapshot(
    impactPage,
    `${word.id}:${word.revision}:controlled-impact:${impactPage?.snapshot_id ?? "none"}`,
    fetchPage ?? unavailablePage
  );
  const publishState = useSurfaceSnapshot(
    publishPage,
    `${word.id}:${word.revision}:controlled-publish:${publishPage?.snapshot_id ?? "none"}`,
    fetchPage ?? unavailablePage
  );
  const profile = useAuthStore((state) => state.profile);
  const canPrepare = canCheckEntry(profile);
  const allowedToPublish = canPublishEntry(profile, word);
  const unavailableMessage =
    publicationUnavailableMessage(word, t) ??
    (!canPrepare
      ? t("panel_entry_checking_permission_is_required")
      : undefined);
  const requiresImpactConfirmation = Boolean(
    controller.impact && (controller.impact.requires_confirmation || impactPage)
  );
  const readyToPublish = Boolean(
    allowedToPublish &&
    audioReady &&
    !unavailableMessage &&
    controller.issues.length === 0 &&
    controller.validation?.valid &&
    controller.impact &&
    (!requiresImpactConfirmation || controller.impactConfirmed)
  );

  const prepare = async () => {
    if (!canPrepare) return;
    const validation = await controller.actions.validate();
    if (validation?.valid) await controller.actions.previewFormsImpact();
  };
  const publish = async (token?: string) => {
    if (publishLock.current || !allowedToPublish || !audioReady) return;
    publishLock.current = true;
    try {
      await controller.actions.publish(token);
    } finally {
      publishLock.current = false;
    }
  };
  const confirmImpact = () => {
    if (!impactPage) {
      controller.actions.confirmImpact?.();
      return;
    }
    const page = terminalPage(impactState);
    if (page) controller.actions.confirmImpactSurface?.(page);
  };
  const confirmPublishSurface = () => {
    const page = terminalPage(publishState);
    if (page) void publish(page.surface_confirmation_token);
  };

  return (
    <Space orientation="vertical" size="middle" style={{ width: "100%" }}>
      <V3WordPreview
        render={controller.renderPreview}
        readiness={
          unavailableMessage ? (
            <Typography.Text type="secondary">
              {t("panel_this_entry_cannot_be_published")}
            </Typography.Text>
          ) : controller.issues.length > 0 ? (
            <Typography.Text type="danger">
              {t("panel_content_needs_completing")}
            </Typography.Text>
          ) : controller.validation?.valid ? (
            <Typography.Text type={audioReady ? "success" : "secondary"}>
              {audioReady
                ? t("panel_this_content_has_passed_publication_checks")
                : t(
                    "panel_content_checks_passed_confirm_the_audio_to_continue"
                  )}
            </Typography.Text>
          ) : (
            <Typography.Text type="secondary">
              {t("panel_publication_requirements_have_not_been_checked")}
            </Typography.Text>
          )
        }
        word={word}
      />
      {canPrepare && !unavailableMessage && (
        <PublicationAudioReviewPanel
          owner="entry"
          content={word}
          id={word.id}
          revision={word.revision}
          canConfirm={allowedToPublish}
          onReady={onAudioReady}
        />
      )}
      {unavailableMessage ? (
        <Alert
          showIcon
          type="warning"
          title={t("panel_this_entry_cannot_be_published")}
          description={unavailableMessage}
        />
      ) : (
        <Card
          id="review-publish"
          className="v3-review-publish"
          size="small"
          title={t("panel_publication_checks")}
        >
          <Space orientation="vertical" style={{ width: "100%" }}>
            {!allowedToPublish && (
              <Alert
                type="info"
                title={t("panel_your_account_cannot_publish_this_entry")}
                description={t("publish_permission_hint")}
              />
            )}
            <Button
              loading={
                controller.isPending("validate") ||
                controller.isPending("impact")
              }
              onClick={() => void prepare()}
            >
              {t("panel_check_publication_requirements")}
            </Button>
            {controller.issues.length > 0 ? (
              <ValidationIssueSummary
                word={word}
                issues={controller.issues}
                onNavigate={controller.actions.navigateIssue}
              />
            ) : null}
            {controller.impact ? (
              <Alert
                showIcon
                type={requiresImpactConfirmation ? "warning" : "success"}
                title={t("panel_impact_preview_items", {
                  p0: controller.impact.affected.length
                })}
                description={
                  <ImpactDescription
                    impact={controller.impact}
                    summary={
                      impactPage
                        ? t("panel_confirmation_snapshot_loaded", {
                            p0: impactState.items.length,
                            p1: impactState.total
                          })
                        : controller.impact.requires_confirmation
                          ? t("panel_confirm_the_current_impact_in_the_wizard")
                          : t("panel_no_impact_needs_confirmation")
                    }
                  />
                }
              />
            ) : null}
            {allowedToPublish &&
            requiresImpactConfirmation &&
            !controller.impactConfirmed ? (
              <Button
                disabled={
                  impactPage
                    ? !controller.actions.confirmImpactSurface ||
                      !canAcknowledgeSurfaceSnapshot(impactState)
                    : !controller.actions.confirmImpact
                }
                onClick={confirmImpact}
              >
                {t("panel_confirm_impact_and_allow_publication")}
              </Button>
            ) : null}
            {readyToPublish ? (
              <Button
                type="primary"
                loading={controller.isPending("publish")}
                onClick={() => void publish()}
              >
                {t("panel_publish_entry")}
              </Button>
            ) : null}
          </Space>
        </Card>
      )}
      {allowedToPublish && publishPage ? (
        <Card size="small" title={t("panel_publication_homograph_notice")}>
          <Button
            type="primary"
            loading={controller.isPending("publish")}
            disabled={!canAcknowledgeSurfaceSnapshot(publishState)}
            onClick={confirmPublishSurface}
          >
            {t("panel_confirm_homograph_notice_and_retry_publication")}
          </Button>
        </Card>
      ) : null}
    </Space>
  );
}

function StandaloneV3PreviewAndPublishStep({
  word,
  requests: suppliedRequests,
  flow: suppliedFlow,
  createFlow = createV3SaveFlow,
  onPublished
}: StandaloneProps) {
  const { t } = useLexiconEditorTranslation();
  const requests = useMemo(
    () => suppliedRequests ?? createV3WordRequests(),
    [suppliedRequests]
  );
  const flowRef = useRef(suppliedFlow ?? createFlow(word));
  const ownsFlowRef = useRef(!suppliedFlow);
  const mountedRef = useRef(true);
  const propWordRef = useRef(word);
  const [currentWord, setCurrentWord] = useState(word);
  const { audioReady, onAudioReady } = useAudioReviewReadiness(currentWord);
  const [preparing, setPreparing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [refreshingCanonical, setRefreshingCanonical] = useState(false);
  const [reconciliationRequired, setReconciliationRequired] = useState(false);
  const [reconciliationError, setReconciliationError] = useState(false);
  const [validationIssues, setValidationIssues] = useState<
    V3DraftValidationIssue[]
  >([]);
  const [impact, setImpact] = useState<FormsImpactResponseV3>();
  const [impactAccepted, setImpactAccepted] = useState(false);
  const [publishSurfacePage, setPublishSurfacePage] =
    useState<SurfaceMatchPageV3>();
  const [error, setError] = useLexiconEditorMessageState();
  const prepareLock = useRef(false);
  const publishLock = useRef(false);
  const publishKey = useRef<string | undefined>(undefined);
  const reconciliationRequiredRef = useRef(false);
  const reconciliationLockRef = useRef(false);
  const reconciliationScopeRef = useRef(0);
  const impactState = useSurfaceSnapshot(
    impact?.surface_match_page,
    `${currentWord.id}:${currentWord.revision}:impact:${impact?.surface_match_page?.snapshot_id ?? "none"}`,
    requests.surfacePage
  );
  const publishSurfaceState = useSurfaceSnapshot(
    publishSurfacePage,
    `${currentWord.id}:${currentWord.revision}:publish:${publishSurfacePage?.snapshot_id ?? "none"}`,
    requests.surfacePage
  );
  const profile = useAuthStore((state) => state.profile);
  const canPrepare = canCheckEntry(profile);
  const allowedToPublish = canPublishEntry(profile, currentWord);
  const unavailableMessage =
    publicationUnavailableMessage(currentWord, t) ??
    (!canPrepare
      ? t("panel_entry_checking_permission_is_required")
      : undefined);
  const needsImpactAcknowledgement = Boolean(
    impact && (impact.requires_confirmation || impact.surface_match_page)
  );
  const readyToPublish = Boolean(
    allowedToPublish &&
    audioReady &&
    !unavailableMessage &&
    impact &&
    validationIssues.length === 0 &&
    (!needsImpactAcknowledgement || impactAccepted)
  );

  useEffect(() => {
    mountedRef.current = true;
    if (ownsFlowRef.current) {
      flowRef.current.dispose();
      flowRef.current = createFlow(propWordRef.current);
    }
    return () => {
      mountedRef.current = false;
      if (ownsFlowRef.current) flowRef.current.dispose();
    };
  }, [createFlow]);

  useEffect(() => {
    setImpact(undefined);
    setImpactAccepted(false);
    setPublishSurfacePage(undefined);
    setValidationIssues([]);
    setError(undefined);
    publishKey.current = undefined;
  }, [word.id, word.revision, setError]);

  const clearPreparedPublish = () => {
    setImpact(undefined);
    setImpactAccepted(false);
    setPublishSurfacePage(undefined);
    setValidationIssues([]);
  };

  const replaceFlow = useCallback(
    (latest: AdminWordV3) => {
      if (ownsFlowRef.current) flowRef.current.dispose();
      flowRef.current = createFlow(latest);
      ownsFlowRef.current = true;
    },
    [createFlow]
  );

  useEffect(() => {
    if (propWordRef.current === word) return;
    propWordRef.current = word;
    reconciliationScopeRef.current += 1;
    replaceFlow(word);
    setCurrentWord(word);
    reconciliationRequiredRef.current = false;
    reconciliationLockRef.current = false;
    setReconciliationRequired(false);
    setReconciliationError(false);
    setRefreshingCanonical(false);
    clearPreparedPublish();
    setError(undefined);
    publishKey.current = undefined;
  }, [replaceFlow, word, setError]);

  const reconcilePublishConflict = async () => {
    if (!reconciliationRequiredRef.current || reconciliationLockRef.current) {
      return;
    }
    reconciliationLockRef.current = true;
    const scope = reconciliationScopeRef.current;
    setRefreshingCanonical(true);
    setReconciliationError(false);
    try {
      const latest = await requests.get(currentWord.id);
      if (!mountedRef.current || scope !== reconciliationScopeRef.current) {
        return;
      }
      replaceFlow(latest.word);
      setCurrentWord(latest.word);
      publishKey.current = undefined;
      reconciliationRequiredRef.current = false;
      setReconciliationRequired(false);
      setReconciliationError(false);
      setError(undefined);
      clearPreparedPublish();
    } catch {
      if (!mountedRef.current || scope !== reconciliationScopeRef.current) {
        return;
      }
      setReconciliationError(true);
      setError(undefined);
    } finally {
      if (scope === reconciliationScopeRef.current) {
        reconciliationLockRef.current = false;
        if (mountedRef.current) setRefreshingCanonical(false);
      }
    }
  };

  const requireCanonicalReconciliation = async () => {
    reconciliationRequiredRef.current = true;
    setReconciliationRequired(true);
    clearPreparedPublish();
    await reconcilePublishConflict();
  };

  const handlePrepare = async () => {
    if (
      prepareLock.current ||
      !canPrepare ||
      reconciliationRequiredRef.current ||
      reconciliationLockRef.current
    ) {
      return;
    }
    prepareLock.current = true;
    const scope = reconciliationScopeRef.current;
    setPreparing(true);
    setError(undefined);
    setValidationIssues([]);
    setImpact(undefined);
    setImpactAccepted(false);
    try {
      const validation = await flowRef.current.runRequest("validate", () =>
        requests.validate(currentWord.id, {
          schema_version: 3,
          base_revision: currentWord.revision
        })
      );
      if (!validation.accepted) return;
      if (!validation.value.valid) {
        setValidationIssues(validation.value.issues);
        return;
      }
      const preview = await flowRef.current.runRequest("impact", () =>
        requests.impact(currentWord.id, {
          schema_version: 3,
          base_revision: currentWord.revision,
          content: currentWord.forms
        })
      );
      if (!preview.accepted) return;
      setImpact(preview.value);
      flowRef.current.bindImpactConfirmation(preview.value, currentWord.forms);
      if (
        !preview.value.requires_confirmation &&
        !preview.value.surface_match_page
      ) {
        setImpactAccepted(true);
      }
    } catch (requestError) {
      if (!mountedRef.current || scope !== reconciliationScopeRef.current) {
        return;
      }
      if (
        classifyV3Problem(requestError, "validate").kind === "entry_archived"
      ) {
        await requireCanonicalReconciliation();
      } else {
        setError(requestErrorMessage(requestError));
      }
    } finally {
      prepareLock.current = false;
      setPreparing(false);
    }
  };

  const handleAcceptImpact = () => {
    if (!impact) return;
    if (impact.surface_match_page) {
      const terminal = terminalPage(impactState);
      if (
        !terminal ||
        !flowRef.current.bindImpactSurfaceConfirmation(terminal)
      ) {
        return;
      }
    }
    const tokens = flowRef.current.confirmations({
      base_revision: currentWord.revision,
      ...(impact.surface_match_page
        ? {
            snapshot_id: impact.surface_match_page.snapshot_id,
            policy_name: impact.surface_match_page.policy_name,
            policy_epoch: impact.surface_match_page.policy_epoch
          }
        : {}),
      impact_content: currentWord.forms
    });
    if (impact.requires_confirmation && !tokens.confirmed_impact_token) return;
    setImpactAccepted(true);
  };

  const runPublish = async (surfaceToken?: string) => {
    if (
      publishLock.current ||
      !allowedToPublish ||
      !audioReady ||
      reconciliationRequiredRef.current ||
      reconciliationLockRef.current
    ) {
      return;
    }
    publishLock.current = true;
    const scope = reconciliationScopeRef.current;
    setPublishing(true);
    setError(undefined);
    const idempotencyKey = (publishKey.current ??= newWordNodeId());
    try {
      const result = await flowRef.current.runCanonical("publish", () =>
        requests.publish(currentWord.id, idempotencyKey, {
          schema_version: 3,
          base_revision: currentWord.revision,
          ...(surfaceToken
            ? { confirmed_surface_match_token: surfaceToken }
            : {})
        })
      );
      if (publishKey.current === idempotencyKey) {
        publishKey.current = undefined;
      }
      if (result.accepted) onPublished(result.value.word);
    } catch (requestError) {
      if (!mountedRef.current || scope !== reconciliationScopeRef.current) {
        return;
      }
      const problem = classifyV3Problem(requestError, "publish");
      const page =
        problem.kind === "surface_confirmation"
          ? problem.meta?.surface_match_page
          : undefined;
      if (
        problem.kind === "entry_archived" ||
        problem.kind === "idempotency_conflict" ||
        problem.kind === "revision_conflict"
      ) {
        await requireCanonicalReconciliation();
        return;
      }
      if (page?.schema_version === 3) setPublishSurfacePage(page);
      if (
        problem.kind === "surface_confirmation" &&
        problem.requires_new_idempotency_key
      ) {
        if (publishKey.current === idempotencyKey) {
          publishKey.current = undefined;
        }
      }
      if (problem.kind === "validation") {
        if (publishKey.current === idempotencyKey) {
          publishKey.current = undefined;
        }
        clearPreparedPublish();
        setValidationIssues(problem.issues);
      }
      setError(requestErrorMessage(requestError));
    } finally {
      publishLock.current = false;
      setPublishing(false);
    }
  };

  const handleConfirmPublishSurface = () => {
    const terminal = terminalPage(publishSurfaceState);
    if (
      !terminal ||
      !flowRef.current.bindSurfaceConfirmation(terminal, currentWord.forms)
    ) {
      return;
    }
    const token = flowRef.current.confirmations({
      base_revision: currentWord.revision,
      snapshot_id: terminal.snapshot_id,
      policy_name: terminal.policy_name,
      policy_epoch: terminal.policy_epoch,
      impact_content: currentWord.forms
    }).confirmed_surface_match_token;
    if (token) void runPublish(token);
  };

  return (
    <Space orientation="vertical" size="middle" style={{ width: "100%" }}>
      <V3WordPreview
        readiness={
          unavailableMessage ? (
            <Typography.Text type="secondary">
              {t("panel_this_entry_cannot_be_published")}
            </Typography.Text>
          ) : validationIssues.length > 0 ? (
            <Typography.Text type="danger">
              {t("panel_content_needs_completing")}
            </Typography.Text>
          ) : impact ? (
            <Typography.Text type={audioReady ? "success" : "secondary"}>
              {audioReady
                ? t("panel_this_content_has_passed_publication_checks")
                : t(
                    "panel_content_checks_passed_confirm_the_audio_to_continue"
                  )}
            </Typography.Text>
          ) : (
            <Typography.Text type="secondary">
              {t("panel_publication_requirements_have_not_been_checked")}
            </Typography.Text>
          )
        }
        word={currentWord}
      />
      {canPrepare && !unavailableMessage && (
        <PublicationAudioReviewPanel
          owner="entry"
          content={currentWord}
          id={currentWord.id}
          revision={currentWord.revision}
          canConfirm={allowedToPublish}
          onReady={onAudioReady}
        />
      )}
      {unavailableMessage ? (
        <Alert
          showIcon
          type="warning"
          title={t("panel_this_entry_cannot_be_published")}
          description={unavailableMessage}
        />
      ) : (
        <Card
          id="review-publish"
          className="v3-review-publish"
          size="small"
          title={t("panel_publication_checks")}
        >
          <Space orientation="vertical" style={{ width: "100%" }}>
            {!allowedToPublish && (
              <Alert
                type="info"
                title={t("panel_your_account_cannot_publish_this_entry")}
                description={t("publish_permission_hint")}
              />
            )}
            <Button
              disabled={reconciliationRequired}
              loading={preparing || refreshingCanonical}
              onClick={() => void handlePrepare()}
            >
              {t("panel_check_publication_requirements")}
            </Button>
            {validationIssues.length > 0 ? (
              <ValidationIssueSummary
                word={currentWord}
                issues={validationIssues}
              />
            ) : null}
            {impact ? (
              <Alert
                showIcon
                type={needsImpactAcknowledgement ? "warning" : "success"}
                title={t("panel_impact_preview_items_2", {
                  p0: impact.affected.length
                })}
                description={
                  <ImpactDescription
                    impact={impact}
                    summary={
                      impact.surface_match_page
                        ? t("panel_confirmation_snapshot_loaded", {
                            p0: impactState.items.length,
                            p1: impactState.total
                          })
                        : impact.requires_confirmation
                          ? t(
                              "panel_explicit_confirmation_of_the_current_impact_is_required"
                            )
                          : t("panel_no_impact_needs_confirmation")
                    }
                  />
                }
              />
            ) : null}
            {allowedToPublish &&
            needsImpactAcknowledgement &&
            !impactAccepted ? (
              <Button
                disabled={
                  Boolean(impact?.surface_match_page) &&
                  !canAcknowledgeSurfaceSnapshot(impactState)
                }
                onClick={handleAcceptImpact}
              >
                {t("panel_confirm_impact_and_allow_publication")}
              </Button>
            ) : null}
            {readyToPublish ? (
              <Button
                type="primary"
                loading={publishing}
                onClick={() => void runPublish()}
              >
                {t("panel_publish_entry")}
              </Button>
            ) : null}
          </Space>
        </Card>
      )}
      {allowedToPublish && publishSurfacePage ? (
        <Card size="small" title={t("panel_publication_homograph_notice")}>
          <Space orientation="vertical">
            <Typography.Text>
              {t("panel_loaded")} {publishSurfaceState.items.length}/
              {publishSurfaceState.total} {t("panel_matching_sources")}
            </Typography.Text>
            <Button
              type="primary"
              loading={publishing}
              disabled={!canAcknowledgeSurfaceSnapshot(publishSurfaceState)}
              onClick={handleConfirmPublishSurface}
            >
              {t("panel_confirm_homograph_notice_and_retry_publication")}
            </Button>
          </Space>
        </Card>
      ) : null}
      {reconciliationError ? (
        <Alert
          showIcon
          type="error"
          title={t(
            "panel_could_not_refresh_the_latest_entry_retry_reconciliation_first"
          )}
          action={
            <Button
              loading={refreshingCanonical}
              onClick={() => void reconcilePublishConflict()}
            >
              {t("panel_refresh_latest_entry")}
            </Button>
          }
        />
      ) : null}
      {error ? <Alert showIcon type="error" title={error} /> : null}
    </Space>
  );
}

export function V3PreviewAndPublishStep(props: Props) {
  if (props.controller) {
    return (
      <ControlledV3PreviewAndPublishStep
        word={props.word}
        controller={props.controller}
      />
    );
  }
  return (
    <StandaloneV3PreviewAndPublishStep
      key={`${props.word.id}:${props.word.revision}`}
      {...props}
    />
  );
}
