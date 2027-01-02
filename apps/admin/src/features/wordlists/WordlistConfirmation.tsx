import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Skeleton } from "@nyaapet/ui/admin/display";
import { Modal, pendingModalProps } from "@nyaapet/ui/admin/overlays";
import type { WordlistDeleteImpact } from "@tsz/types";
import { api } from "@/lib/auth";
import { useContentTranslation } from "@/features/content/i18n";
import { WordlistVisibility } from "./WordlistSummary";
import type { WordlistAction } from "./WordlistActions";

function Impact({
  impact,
  published
}: {
  impact: WordlistDeleteImpact;
  published: boolean;
}) {
  const { t } = useContentTranslation();
  const {
    active_run_count: runs,
    active_task_count: tasks,
    affected_user_count: users,
    blocked_task_count: blocked
  } = impact;
  if (!runs && !tasks && !users && !blocked) return <p>{t("impact_none")}</p>;
  if (!published)
    return (
      <Alert
        type="warning"
        showIcon
        title={t("impact_private_title")}
        description={t("impact_private", { count: blocked })}
      />
    );
  return (
    <>
      <dl className="wordlists-impact">
        <div>
          <dt>{t("impact_runs")}</dt>
          <dd>{runs}</dd>
        </div>
        <div>
          <dt>{t("impact_tasks")}</dt>
          <dd>{tasks}</dd>
        </div>
        <div>
          <dt>{t("impact_users")}</dt>
          <dd>{users}</dd>
        </div>
        <div>
          <dt>{t("impact_stopped")}</dt>
          <dd>{blocked}</dd>
        </div>
      </dl>
      {runs > 0 && <p>{t("impact_active")}</p>}
      {blocked > 0 && <p>{t("impact_blocked", { count: blocked })}</p>}
    </>
  );
}

export function WordlistConfirmation({
  adminId,
  action,
  busy,
  onCancel,
  onConfirm
}: {
  adminId: string;
  action: WordlistAction;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useContentTranslation();
  const { row, kind } = action;
  const { id, name, owner_name, state, owner_user_id, item_count, revision } =
    row.wordlist;
  const deleting = kind === "delete";
  const published = state === "published";
  const title = t(
    deleting ? "delete_wordlist" : published ? "make_private" : "make_public"
  );
  // 每次确认重新核对影响；退出时取消读取，不能用旧请求或旧版本的结果放行。
  const impact = useQuery({
    queryKey: ["wordlist-delete-impact", adminId, id, revision],
    queryFn: ({ signal }) => api.wordlists.deleteImpact(id, { signal }),
    enabled: deleting && !busy,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false
  });
  const loading = deleting && (impact.isPending || impact.isFetching);
  return (
    <Modal
      open
      className="wordlists-confirm"
      title={title}
      width={deleting ? 640 : 480}
      unmountFocusTarget={action.opener}
      {...pendingModalProps(busy)}
      onCancel={onCancel}
      onOk={() => {
        if (!loading && !busy) onConfirm();
      }}
      okText={title}
      okButtonProps={{ danger: deleting, disabled: loading }}
    >
      <div className="wordlists-subject">
        <strong>{name}</strong>
        <div>
          <WordlistVisibility row={row} />
          <span>{owner_name}</span>
          <span>{t("wordlist_entries", { count: item_count })}</span>
        </div>
      </div>
      {deleting ? (
        <>
          <p>{t("delete_wordlist_help")}</p>
          <h3>{t("impact_title")}</h3>
          <div aria-live="polite">
            {loading ? (
              <>
                {t("loading_impact")}
                <Skeleton active title={false} paragraph={{ rows: 2 }} />
              </>
            ) : impact.isError ? (
              <Alert
                type="warning"
                showIcon
                title={t("impact_failed")}
                description={t("impact_failed_help")}
                action={
                  <Button
                    size="small"
                    disabled={busy}
                    onClick={() => void impact.refetch()}
                  >
                    {t("retry")}
                  </Button>
                }
              />
            ) : (
              impact.data && (
                <Impact impact={impact.data} published={published} />
              )
            )}
          </div>
        </>
      ) : (
        <>
          <p>{t(published ? "make_private_help" : "make_public_help")}</p>
          {published && owner_user_id !== null && (
            <p className="wordlists-private-note">
              {t("wordlist_private_note")}
            </p>
          )}
        </>
      )}
    </Modal>
  );
}
