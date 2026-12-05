import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from "react";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { HttpError } from "@tsz/api-client";
import type {
  NextPublication,
  NextPublicationIssue,
  NextPublicationBase,
  NextPublicationPreview,
  NextPublicationState,
  NextPublishInput
} from "@tsz/types";
import { Alert, Button, PageHeader, Space, Tag } from "@tsz/ui/admin/display";
import type { LexiconNextRequests } from "@/pages/LexiconNext";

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
  requests,
  onBusyChange,
  onRefresh,
  onPublished,
  onConflict,
  onLocateIssue,
  describeWarning,
  saveAction,
  viewingSnapshot = false
}: {
  saveAction?: ReactNode;
  viewingSnapshot?: boolean;
  entryId: string;
  accountId?: string;
  active?: boolean;
  revision: number;
  state?: NextPublicationState;
  loading: boolean;
  stateError: unknown;
  dirty: boolean;
  disabled: boolean;
  canPublish: boolean;
  requests: Pick<LexiconNextRequests, "publicationPreview" | "publish">;
  onBusyChange: (busy: boolean) => void;
  onRefresh: () => Promise<unknown>;
  onPublished: (result: NextPublication) => Promise<void>;
  onConflict: () => void;
  onLocateIssue?: (issue: NextPublicationIssue) => void;
  describeWarning?: (
    issue: NextPublicationIssue
  ) => { label: string; canLocate: boolean } | undefined;
}) {
  const { t } = useLexiconEditorTranslation();
  const [resuming, setResuming] = useState(false);
  const [pollError, setPollError] = useState<string>();
  const [preview, setPreview] = useState<NextPublicationPreview>();
  const [command, setCommand] = useState<NextPublishInput>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const lock = useRef(false);
  const checkVersion = useRef(0);
  const base: NextPublicationBase | undefined = state && {
    base_revision: revision,
    base_lifecycle_revision: state.lifecycle_revision
  };
  const lifecycleRevision = state?.lifecycle_revision;
  const storageKey = accountId
    ? `tsz:admin:form-audio-pending:v1:${accountId}:${entryId}`
    : undefined;
  const versionKey = `${revision}:${lifecycleRevision}`;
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
    (next: NextPublicationPreview) => {
      remember(next.issues.some(hasPreparationReceipt));
      setPreview(next);
      setResuming(false);
    },
    [remember]
  );
  useEffect(() => {
    checkVersion.current++;
    setPreview(undefined);
    setPollError(undefined);
    setError(undefined);
    try {
      setResuming(
        !!storageKey &&
          !dirty &&
          sessionStorage.getItem(storageKey) === versionKey
      );
    } catch {
      setResuming(false);
    }
  }, [entryId, dirty, storageKey, versionKey]);
  useEffect(() => {
    onBusyChange(pending || !!command);
  }, [pending, command, onBusyChange]);
  const ready =
    canPublish && !disabled && !dirty && !loading && !stateError && !!base;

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
  const contentIssues = preview?.issues.filter(
    (issue) =>
      !hasPreparationReceipt(issue) && issue.field !== "form_audio_unprepared"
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
      !preparing ||
      pollError ||
      lifecycleRevision == null ||
      viewingSnapshot
    )
      return;
    let current = true;
    const timer = window.setTimeout(
      async () => {
        try {
          const input = {
            base_revision: revision,
            base_lifecycle_revision: lifecycleRevision,
            poll_only: true
          };
          const next = await requests.publicationPreview(entryId, input);
          if (current) acceptPreview(next);
        } catch (failure) {
          if (!current) return;
          setPollError(
            failure instanceof Error ? failure.message : "无法查询音频准备状态"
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
    resuming,
    onConflict,
    pollError,
    preparing,
    preview,
    ready,
    requests,
    revision,
    viewingSnapshot
  ]);

  async function check() {
    if (lock.current || !ready || !base) return;
    lock.current = true;
    setPending(true);
    setError(undefined);
    setPreview(undefined);
    const version = checkVersion.current;
    setResuming(false);
    remember(true);
    setPollError(undefined);
    try {
      const input = { ...base, poll_only: false };
      const result = await requests.publicationPreview(entryId, input);
      if (version === checkVersion.current) acceptPreview(result);
    } catch (failure) {
      if (version !== checkVersion.current) return;
      if (failure instanceof HttpError && failure.status < 500) remember(false);
      setError(
        failure instanceof Error ? failure.message : "发布检查失败，请重试。"
      );
      if (failure instanceof HttpError && failure.status === 409) onConflict();
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  async function publish() {
    if (lock.current || (!canPublish && !command)) return;
    if (!command && (!ready || !checked || !base)) return;
    const input = command ?? {
      ...base!,
      request_id: crypto.randomUUID(),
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
        definitive
          ? failure.message
          : "发布结果尚未确认。请重试确认结果，期间保留当前内容。"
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
              {!dirty && saveAction}
              <Button
                type={dirty || checked || command ? "default" : "primary"}
                disabled={!ready || pending || !!command || preparing}
                loading={pending && !command}
                onClick={() => void check()}
              >
                {failed ? "重试准备词形音频" : "检查发布"}
              </Button>
              {dirty && saveAction}
            </>
          )
        }
      >
        {stateError ? (
          <Alert
            type="error"
            title="无法读取发布状态"
            description={
              stateError instanceof Error ? stateError.message : "请求失败"
            }
            action={<Button onClick={() => void onRefresh()}>重试</Button>}
          />
        ) : loading ? (
          <p role="status">正在读取发布状态</p>
        ) : (
          <Space wrap>
            <Tag color={state?.status === "published" ? "success" : "default"}>
              {state?.status === "published"
                ? "已发布"
                : state?.status === "archived"
                  ? "已归档"
                  : "未发布"}
            </Tag>
            {state?.current && (
              <span>已发布草稿版本 {state.current.revision}</span>
            )}
            {state?.current && state.has_unpublished_changes && (
              <Tag color="warning">有未发布修改</Tag>
            )}
          </Space>
        )}
      </PageHeader>
      {!viewingSnapshot && dirty && (
        <Alert type="warning" title="请先保存完整草稿，再检查发布。" />
      )}
      {!viewingSnapshot && !canPublish && (
        <Alert
          type="info"
          title="发布需要本人词条的发布权限，或超级管理员权限。"
        />
      )}
      {!viewingSnapshot && error && <Alert type="error" title={error} />}
      {!viewingSnapshot && (preview || command || resuming) && (
        <div role="region" aria-label="发布检查结果">
          {resuming && !pollError && (
            <p role="status">正在查询已发起的词形音频准备</p>
          )}
          {unprepared && <Alert type="info" title={unprepared.message} />}
          {!!preparationIssues?.length && (
            <Alert
              type={failed ? "error" : "info"}
              title={failed ? "词形音频准备失败" : "词形音频准备中"}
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
                  重新查询准备状态
                </Button>
              }
            />
          )}
          {!!contentIssues?.length && (
            <Alert
              type="error"
              title="请补齐以下内容后重新检查"
              description={
                <ul>
                  {contentIssues.map((issue, index) => {
                    const message =
                      issue.field === "equivalents"
                        ? "请填写所属媒介语言的解释或常见译词"
                        : issue.message;
                    return (
                      <li key={`${issue.node_id}:${issue.field}:${index}`}>
                        {onLocateIssue ? (
                          <Button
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
          {!!preview?.warnings.length && (
            <Alert
              type="warning"
              title="发布提醒"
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
              title={`检查通过，将发布已保存的草稿版本 ${preview.revision}。`}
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
              {command ? "重试确认发布结果" : "确认发布"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
