import { App } from "@nyaapet/ui/admin/overlays";
import { useEffect, useRef, useState } from "react";
import { LockKeyholeIcon, RotateCwIcon } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Flex,
  Result,
  PageHeader,
  RetryAlert,
  Skeleton
} from "@nyaapet/ui/admin/display";
import { WordlistConfirmation } from "@/features/wordlists/WordlistConfirmation";
import type { WordlistAction } from "@/features/wordlists/WordlistActions";
import type { AdminWordlist, WordlistManagementQuery } from "@tsz/types";
import "@/components/AccountList.css";
import { useContentTranslation } from "@/features/content/i18n";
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
  const { message } = App.useApp();
  const canDelete = usePermission("wordlists.delete");
  const canVisibility = usePermission("wordlists.visibility");
  const canRecommend = usePermission("wordlists.recommend");

  const [query, setQuery] = useState<WordlistManagementQuery>({
    page: 1,
    page_size: 20
  });
  const { tags, panel, resetFilters } = useWordlistFilters(query, setQuery);
  const [selected, setSelected] = useState<AdminWordlist | null>(null);
  const [action, setAction] = useState<WordlistAction | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const key = ["admin-wordlists", adminId];
  const managementQuery = { ...query, include_stats: true };
  const result = useQuery({
    queryKey: [...key, "management", managementQuery],
    queryFn: ({ signal }) =>
      api.wordlists.management(managementQuery, { signal })
  });
  async function mutate(
    row: AdminWordlist,
    kind: "visibility" | "delete" | "recommend",
    checked?: boolean
  ) {
    if (busy) return;
    setBusy(row.wordlist.id);
    setUncertain(false);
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
      void message.success(
        t(
          kind === "delete"
            ? "wordlist_deleted"
            : kind === "visibility"
              ? row.wordlist.state === "published"
                ? "wordlist_made_private"
                : "wordlist_made_public"
              : checked
                ? "wordlist_recommend_success"
                : "wordlist_unrecommend_success"
        )
      );
    } catch {
      setUncertain(true);
    } finally {
      await client.invalidateQueries({ queryKey: key });
      setAction(null);
      setBusy(null);
      if (action) {
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) {
            (action.opener?.isConnected
              ? action.opener
              : refreshButton.current
            )?.focus({ preventScroll: true });
          }
        });
      }
    }
  }
  const refresh = async () => {
    const current = await result.refetch();
    if (current.isSuccess) setUncertain(false);
  };
  // 删除或状态变更可能令当前页退出结果集。以服务端回读的总数为准。
  useEffect(() => {
    if (!result.isSuccess || result.isFetching) return;
    const lastPage = Math.max(1, result.data.pagination.total_pages);
    setQuery((current) =>
      (current.page ?? 1) > lastPage ? { ...current, page: lastPage } : current
    );
  }, [result.isSuccess, result.isFetching, result.data]);
  return (
    <Flex vertical className="admin-list-page management-list wordlists">
      <PageHeader
        className="account-list-header"
        title={t("wordlists")}
        actions={
          <Button
            ref={refreshButton}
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
        className="management-results"
        role="region"
        aria-label={t("wordlist_results")}
        size="small"
      >
        {uncertain && (
          <Alert
            type="warning"
            showIcon
            title={t("action_uncertain")}
            closable
            onClose={() => setUncertain(false)}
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
            canVisibility={canVisibility}
            canDelete={canDelete}
            onView={setSelected}
            onAction={setAction}
          />
        )}
      </Card>
      {selected && (
        <WordlistDetails
          key={selected.wordlist.id}
          row={selected}
          adminId={adminId}
          onClose={() => setSelected(null)}
        />
      )}
      {action && (
        <WordlistConfirmation
          adminId={adminId}
          action={action}
          busy={!!busy}
          onCancel={() => {
            if (!busy) setAction(null);
          }}
          onConfirm={() => void mutate(action.row, action.kind)}
        />
      )}
    </Flex>
  );
}
