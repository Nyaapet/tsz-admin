import { useRef, useState } from "react";
import { LockKeyholeIcon, Trash2Icon, RotateCwIcon } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Flex,
  Result,
  Space,
  PageHeader,
  RetryAlert,
  Skeleton
} from "@tsz/ui/admin/display";
import { Modal, Tooltip } from "@tsz/ui/admin/overlays";
import type {
  AdminWordlist,
  WordlistDeleteImpact,
  WordlistManagementQuery
} from "@tsz/types";
import "@/components/AccountList.css";
import { useContentTranslation, ContentText } from "@/features/content/i18n";
import { api, useAuthStore, usePermission } from "@/lib/auth";
import { WordlistDetails } from "@/features/wordlists/WordlistDetails";
import { useWordlistFilters } from "@/features/wordlists/WordlistFilters";
import { WordlistTable } from "@/features/wordlists/WordlistTable";
import "@/features/wordlists/wordlists.css";

export function WordListsPage() {
  const { t } = useContentTranslation();
  const allowed = usePermission("wordlists.access");
  const profile = useAuthStore((s) => s.profile);
  return allowed && profile ? (
    <Management
      key={`${profile.id}:${profile.permission_version}`}
      adminId={profile.id}
    />
  ) : (
    <Result status="403" title={t("wordlists_denied")} />
  );
}
function Management({ adminId }: { adminId: string }) {
  const { t } = useContentTranslation();
  const client = useQueryClient();
  const canDelete = usePermission("wordlists.delete");
  const canVisibility = usePermission("wordlists.visibility");
  const canRecommend = usePermission("wordlists.recommend");

  const [query, setQuery] = useState<WordlistManagementQuery>({
    page: 1,
    page_size: 20
  });
  const { tags, panel, resetFilters } = useWordlistFilters(query, setQuery);
  const [selected, setSelected] = useState<AdminWordlist | null>(null);
  const [action, setAction] = useState<{
    kind: "visibility" | "delete";
    row: AdminWordlist;
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<React.ReactNode>("");
  const [deleteImpact, setDeleteImpact] = useState<WordlistDeleteImpact | null>(
    null
  );
  const [deleteImpactError, setDeleteImpactError] =
    useState<React.ReactNode>("");
  const [deleteImpactLoading, setDeleteImpactLoading] = useState(false);
  const deleteImpactRequest = useRef(0);
  const key = ["admin-wordlists", adminId];
  const managementQuery = { ...query, include_stats: true };
  const result = useQuery({
    queryKey: [...key, "management", managementQuery],
    queryFn: ({ signal }) =>
      api.wordlists.management(managementQuery, { signal })
  });
  async function openDelete(row: AdminWordlist) {
    const request = ++deleteImpactRequest.current;
    setAction({ kind: "delete", row });
    setDeleteImpact(null);
    setDeleteImpactError("");
    setDeleteImpactLoading(true);
    try {
      const impact = await api.wordlists.deleteImpact(row.wordlist.id);
      if (deleteImpactRequest.current === request) setDeleteImpact(impact);
    } catch {
      if (deleteImpactRequest.current === request)
        setDeleteImpactError(<ContentText message="impact_failed" />);
    } finally {
      if (deleteImpactRequest.current === request)
        setDeleteImpactLoading(false);
    }
  }
  async function mutate(
    row: AdminWordlist,
    kind: "visibility" | "delete" | "recommend",
    checked?: boolean
  ) {
    if (busy) return;
    setBusy(row.wordlist.id);
    setError("");
    try {
      const { id, revision } = row.wordlist;
      if (kind === "visibility")
        await api.wordlists.visibility(id, {
          expected_revision: revision,
          public: row.wordlist.state !== "published"
        });
      else if (kind === "delete")
        await api.wordlists.delete(id, { expected_revision: revision });
      else
        await api.wordlists.recommend(id, {
          expected_revision: revision,
          recommended: !!checked
        });
      deleteImpactRequest.current += 1;
      setAction(null);
      setDeleteImpact(null);
      setDeleteImpactError("");
      setDeleteImpactLoading(false);
      await client.invalidateQueries({ queryKey: key });
      if (
        kind === "delete" &&
        result.data?.items.length === 1 &&
        (query.page ?? 1) > 1
      )
        setQuery((q) => ({ ...q, page: (q.page ?? 1) - 1 }));
    } catch {
      setError(<ContentText message="action_uncertain" />);
      await client.invalidateQueries({ queryKey: key });
      setAction(null);
    } finally {
      setBusy(null);
    }
  }
  const refresh = () => void result.refetch();
  return (
    <Flex vertical className="admin-list-page wordlists">
      <PageHeader
        className="account-list-header"
        title={t("wordlists")}
        actions={
          <Button
            icon={<RotateCwIcon />}
            loading={result.isRefetching}
            onClick={refresh}
          >
            {t("wordlist_refresh")}
          </Button>
        }
      >
        {!canVisibility && !canDelete && (
          <span className="wordlists-access">
            <LockKeyholeIcon />
            {t(canRecommend ? "wordlist_recommend_only" : "wordlist_readonly")}
          </span>
        )}
      </PageHeader>
      {panel}
      <Card
        className="wordlists-results"
        role="region"
        aria-label={t("wordlist_results")}
        size="small"
      >
        {error && (
          <Alert
            type="warning"
            showIcon
            title={error}
            closable
            onClose={() => setError("")}
            action={<Button onClick={refresh}>{t("wordlist_refresh")}</Button>}
          />
        )}
        {result.isError && (
          <RetryAlert
            showIcon
            title={t(
              result.data ? "wordlist_refresh_failed" : "wordlists_failed"
            )}
            retryLabel={t("retry")}
            onRetry={refresh}
          />
        )}
        {result.isPending && (
          <div className="wordlists-loading">
            <h2>{t("wordlist_results")}</h2>
            <div className="wordlists-placeholder" />
            <div role="status" aria-label={t("wordlists_loading")}>
              <div aria-hidden="true">
                {Array.from({ length: 8 }, (_, i) => (
                  <Skeleton
                    key={i}
                    active
                    title={false}
                    paragraph={{ rows: 10 }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
        {result.data && (
          <WordlistTable
            data={result.data}
            refreshing={result.isRefetching}
            tags={tags}
            resetFilters={resetFilters}
            page={query.page ?? 1}
            pageSize={query.page_size ?? 20}
            onPageChange={(page, page_size) =>
              setQuery((q) => ({
                ...q,
                page: page_size === q.page_size ? page : 1,
                page_size
              }))
            }
            canRecommend={canRecommend}
            busy={busy}
            activeId={selected?.wordlist.id ?? action?.row.wordlist.id}
            onRecommend={(row, checked) =>
              void mutate(row, "recommend", checked)
            }
            actions={(row) => (
              <Flex align="center" justify="space-between" gap={8}>
                <Space size={4}>
                  <Button
                    type="link"
                    size="small"
                    onClick={() => setSelected(row)}
                  >
                    {t("view")}
                  </Button>
                  {(row.wordlist.state === "published" ||
                    row.wordlist.owner_user_id === null) && (
                    <Button
                      type="link"
                      size="small"
                      disabled={!canVisibility || !!busy}
                      onClick={() => setAction({ kind: "visibility", row })}
                    >
                      {row.wordlist.state === "published"
                        ? t("make_private")
                        : t("make_public")}
                    </Button>
                  )}
                </Space>
                <Tooltip title={t("delete")}>
                  <span>
                    <Button
                      type="link"
                      size="small"
                      icon={<Trash2Icon />}
                      aria-label={t("delete_named", {
                        name: row.wordlist.name
                      })}
                      danger
                      disabled={!canDelete || !!busy}
                      onClick={() => void openDelete(row)}
                    />
                  </span>
                </Tooltip>
              </Flex>
            )}
          />
        )}
      </Card>

      {selected && (
        <WordlistDetails
          key={selected.wordlist.id}
          list={selected.wordlist}
          adminId={adminId}
          onClose={() => setSelected(null)}
        />
      )}
      <Modal
        title={
          action?.kind === "delete"
            ? t("delete_wordlist")
            : action?.row.wordlist.state === "published"
              ? t("make_private")
              : t("make_public")
        }
        open={!!action}
        confirmLoading={!!busy}
        okText={t("confirm")}
        okButtonProps={{
          danger: action?.kind === "delete",
          disabled: deleteImpactLoading
        }}
        onCancel={() => {
          if (busy) return;
          deleteImpactRequest.current += 1;
          setAction(null);
          setDeleteImpact(null);
          setDeleteImpactError("");
          setDeleteImpactLoading(false);
        }}
        onOk={() => {
          if (action) void mutate(action.row, action.kind);
        }}
      >
        <p>{action?.row.wordlist.name}</p>
        {action?.kind === "delete" ? (
          <>
            <p>{t("delete_wordlist_help")}</p>
            {deleteImpactLoading ? (
              <p aria-live="polite">{t("loading_impact")}</p>
            ) : deleteImpactError ? (
              <p role="alert">{deleteImpactError}</p>
            ) : deleteImpact ? (
              action.row.wordlist.state === "published" ? (
                <div aria-live="polite">
                  <p>
                    {t("impact_active", {
                      runs: deleteImpact.active_run_count,
                      tasks: deleteImpact.active_task_count,
                      users: deleteImpact.affected_user_count
                    })}
                  </p>
                  <p>
                    {t("impact_blocked", {
                      count: deleteImpact.blocked_task_count
                    })}
                  </p>
                </div>
              ) : (
                <p aria-live="polite">
                  {t("impact_private", {
                    count: deleteImpact.blocked_task_count
                  })}
                </p>
              )
            ) : null}
          </>
        ) : (
          <p>
            {action?.row.wordlist.state === "published"
              ? t("make_private_help")
              : t("make_public_help")}
          </p>
        )}
      </Modal>
    </Flex>
  );
}
