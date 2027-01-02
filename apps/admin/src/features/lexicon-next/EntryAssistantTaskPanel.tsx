import {
  Alert,
  Button,
  Card,
  Progress,
  Skeleton,
  Space,
  Tag
} from "@nyaapet/ui/admin/display";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import type { EntryAssistantIssue, EntryAssistantTask } from "./entryAssistant";

const statusColors = {
  queued: "processing",
  running: "processing",
  needs_review: "warning",
  needs_attention: "warning",
  ready: "success",
  failed: "error",
  conflict: "warning"
} as const;

export function EntryAssistantTaskPanel({
  task,
  loading,
  refreshing,
  error,
  draftState,
  onRefresh,
  onRetry,
  retrying,
  retryDisabled,
  onPreview,
  locateIssue
}: {
  task: EntryAssistantTask | null;
  loading: boolean;
  refreshing: boolean;
  error?: string;
  draftState: "current" | "loading" | "outdated";
  onRefresh: () => void;
  onRetry?: () => void;
  retrying: boolean;
  retryDisabled: boolean;
  onPreview?: () => void;
  locateIssue: (issue: EntryAssistantIssue) => {
    label?: string;
    onLocate?: () => void;
  };
}) {
  const { t } = useLexiconEditorTranslation();
  if (!task && !loading && !error) return null;
  const status =
    task?.status === "ready" && draftState !== "current"
      ? "needs_attention"
      : task?.status;
  const exampleCount =
    task &&
    t("entry_ai_task_audio", {
      ready: task.audio_ready,
      total: task.audio_total
    });
  return (
    <Card
      size="small"
      className="lexicon-next-task-panel"
      role="region"
      aria-label={t("entry_ai_task_progress")}
      title={<h2>{t("entry_ai_task_progress")}</h2>}
      extra={
        task &&
        !error && (
          <Button size="small" loading={refreshing} onClick={onRefresh}>
            {t("entry_ai_task_refresh")}
          </Button>
        )
      }
    >
      <Space direction="vertical">
        {loading && <Skeleton aria-label={t("entry_ai_task_loading")} active />}
        {error && (
          <Alert
            type="error"
            title={t("entry_ai_task_read_error")}
            description={error}
            action={
              <Button onClick={onRefresh} loading={refreshing}>
                {t("entry_ai_task_refresh")}
              </Button>
            }
          />
        )}
        {task && status && (
          <>
            <Space role="status" wrap>
              <Tag color={statusColors[status]}>
                {t(`entry_ai_task_${status}`)}
              </Tag>
              <span>{t(`entry_ai_task_stage_${task.stage}`)}</span>
              <span>
                {t(task.target_locale === "en-GB" ? "british" : "american")}
              </span>
            </Space>
            {task.audio_total > 0 && (
              <div>
                <span>{exampleCount}</span>
                <Progress
                  percent={Math.min(
                    100,
                    Math.round((100 * task.audio_ready) / task.audio_total)
                  )}
                  showInfo={false}
                  aria-label={exampleCount ?? undefined}
                />
              </div>
            )}
            {task.status === "ready" && draftState !== "current" && (
              <Alert
                type={draftState === "loading" ? "info" : "warning"}
                title={t(
                  draftState === "loading"
                    ? "entry_ai_task_syncing"
                    : "entry_ai_task_outdated"
                )}
              />
            )}
            {task.issues.length > 0 && (
              <ul>
                {task.issues.map((issue, index) => {
                  const { label, onLocate } = locateIssue(issue);
                  const locale =
                    issue.target_locale &&
                    t(issue.target_locale === "en-GB" ? "british" : "american");
                  return (
                    <li key={`${issue.node_id}:${issue.field}:${index}`}>
                      <Space wrap>
                        <span>
                          {[label ?? locale, issue.message]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {onLocate && (
                          <Button size="small" type="link" onClick={onLocate}>
                            {t("entry_ai_task_locate")}
                          </Button>
                        )}
                      </Space>
                    </li>
                  );
                })}
              </ul>
            )}
            <Space wrap>
              {onRetry && (
                <Button
                  loading={retrying}
                  disabled={retryDisabled}
                  onClick={onRetry}
                >
                  {t("entry_ai_task_retry")}
                </Button>
              )}
              {onPreview && (
                <Button onClick={onPreview}>
                  {t("entry_ai_task_preview")}
                </Button>
              )}
            </Space>
          </>
        )}
      </Space>
    </Card>
  );
}
