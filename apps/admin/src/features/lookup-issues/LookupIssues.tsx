import { useCallback, useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  createLookupIssuesEndpoints,
  LookupIssue,
  LookupIssueCategory,
  LookupIssueStatus
} from "@tsz/api-client";
import {
  Alert,
  Button,
  Card,
  PageHeader,
  Space,
  Tag,
  RetryAlert
} from "@tsz/ui/admin/display";
import { FilterChip } from "@tsz/ui/admin/controls";
import { Input, Select } from "@tsz/ui/admin/forms";
import { Modal } from "@tsz/ui/admin/overlays";
import { AdminTable } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { issueEntryRoute, issueSearchRoute } from "./issueRoutes";
import { useLookupIssueText } from "./i18n";
import "./lookup-issues.css";

const categories: LookupIssueCategory[] = [
  "missing_word",
  "missing_meaning",
  "definition",
  "example",
  "audio"
];
const statuses: LookupIssueStatus[] = [
  "pending",
  "in_progress",
  "verification",
  "resolved",
  "rejected"
];
const colors = {
  pending: "warning",
  in_progress: "processing",
  verification: "warning",
  resolved: "success",
  rejected: "default"
} as const;

export type PublishedCandidate = {
  entryId: string;
  publicationId: string;
  headword: string;
};

export function LookupIssues({
  requests,
  canEdit,
  currentAdminId,
  findPublications,
  loadExample
}: {
  requests: ReturnType<typeof createLookupIssuesEndpoints>;
  canEdit: boolean;
  currentAdminId?: string;
  findPublications: (
    issue: LookupIssue,
    headword: string
  ) => Promise<PublishedCandidate[]>;
  loadExample: (issue: LookupIssue) => Promise<string[] | null>;
}) {
  const { t } = useLookupIssueText();
  const queryClient = useQueryClient();
  const [search, setSearch] = useSearchParams();
  const requestedCategory = search.get("category");
  const category =
    requestedCategory === "missing_sense"
      ? "missing_meaning"
      : categories.find((value) => value === requestedCategory);
  const status = statuses.find((value) => value === search.get("status"));
  const appliedAssignee =
    search.get("mine") === "1" ? currentAdminId : undefined;
  const requestedPage = Number(search.get("page"));
  const page =
    Number.isInteger(requestedPage) &&
    requestedPage > 0 &&
    requestedPage <= 4294967295
      ? requestedPage
      : 1;
  function changeFilter(key: "category" | "status" | "mine", value?: string) {
    const next = new URLSearchParams(search);
    next.delete("page");
    if (value) next.set(key, value);
    else next.delete(key);
    setSearch(next, { replace: true });
  }
  const changePage = useCallback(
    (value: number) => {
      const next = new URLSearchParams(search);
      if (value === 1) next.delete("page");
      else next.set("page", String(value));
      setSearch(next, { replace: true });
    },
    [search, setSearch]
  );
  const [selected, setSelected] = useState<LookupIssue>();
  const activeIssue = useRef<LookupIssue | undefined>(undefined);
  const [nextStatus, setNextStatus] =
    useState<LookupIssueStatus>("in_progress");
  const [reason, setReason] = useState("");
  const [nextAssignee, setNextAssignee] = useState("");
  const [headword, setHeadword] = useState("");
  const [publication, setPublication] = useState("");
  const [publications, setPublications] = useState<PublishedCandidate[]>();
  const [refreshResult, setRefreshResult] = useState<
    "refreshed" | "missingIssue" | "loadError"
  >();
  const filters = {
    ...(category && { category }),
    ...(status && { status }),
    ...(appliedAssignee && { assignee_id: appliedAssignee }),
    page,
    page_size: 20
  };
  const query = useQuery({
    queryKey: ["admin-lookup-issues", filters],
    staleTime: 0,
    queryFn: () => requests.list(filters)
  });
  const lastPage =
    query.isSuccess && query.fetchStatus === "idle"
      ? Math.max(1, query.data.pagination.total_pages)
      : page;
  useEffect(() => {
    if (page > lastPage) changePage(lastPage);
  }, [page, lastPage, changePage]);
  const exampleQuery = useQuery({
    queryKey: [
      "admin-lookup-issues",
      "example",
      selected?.entry_id,
      selected?.publication_id,
      selected?.target_id
    ],
    queryFn: () => loadExample(selected!),
    enabled:
      !!selected && selected.category === "example" && !!selected.target_id
  });
  const mutation = useMutation({
    mutationFn: () =>
      requests.update(selected!.id, {
        expected_revision: selected!.revision,
        status: nextStatus,
        reason: reason.trim(),
        ...(nextAssignee.trim() && { assignee_id: nextAssignee.trim() }),
        ...(publication.trim() && { publication_id: publication.trim() })
      }),
    onSuccess: async () => {
      activeIssue.current = undefined;
      setSelected(undefined);
      await queryClient.invalidateQueries({
        queryKey: ["admin-lookup-issues"]
      });
    }
  });
  const publicationSearch = useMutation({
    mutationFn: (issue: LookupIssue) =>
      findPublications(issue, headword.trim()),
    onSuccess: (candidates, issue) => {
      if (activeIssue.current === issue) setPublications(candidates);
    }
  });
  function open(issue: LookupIssue) {
    mutation.reset();
    publicationSearch.reset();
    setRefreshResult(undefined);
    activeIssue.current = issue;
    setSelected(issue);
    setNextStatus(issue.status === "pending" ? "in_progress" : issue.status);
    setReason("");
    setHeadword(issue.term ?? "");
    setNextAssignee(issue.assignee_id ?? "");
    setPublication("");
    setPublications(undefined);
  }
  return (
    <div className="admin-list-page lookup-issues-page">
      <PageHeader title={t("title")} />
      <Card>
        <Space wrap>
          <Select<LookupIssueCategory>
            aria-label={t("category")}
            placeholder={t("category")}
            allowClear
            value={category}
            options={categories.map((value) => ({ value, label: t(value) }))}
            onChange={(value) => changeFilter("category", value)}
          />
          <Select<LookupIssueStatus>
            aria-label={t("status")}
            placeholder={t("status")}
            allowClear
            value={status}
            options={statuses.map((value) => ({ value, label: t(value) }))}
            onChange={(value) => changeFilter("status", value)}
          />
          <FilterChip
            pressed={!!appliedAssignee}
            disabled={!currentAdminId}
            onPressedChange={(pressed) =>
              changeFilter("mine", pressed ? "1" : undefined)
            }
          >
            {t("myIssues")}
          </FilterChip>
        </Space>
      </Card>
      <Card
        role="region"
        aria-labelledby="lookup-issues-list"
        title={<h2 id="lookup-issues-list">{t("list")}</h2>}
        loading={query.isPending || page > lastPage}
      >
        {query.isError ? (
          <RetryAlert
            title={t("loadError")}
            retryLabel={t("retry")}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <AdminTable<LookupIssue>
            tableId="lookup-issues"
            rowKey="id"
            dataSource={query.data?.items ?? []}
            scroll={{ x: 900 }}
            locale={{ emptyText: <TableEmptyState message={t("empty")} /> }}
            pagination={{
              current: page,
              pageSize: 20,
              total: query.data?.pagination.total ?? 0,
              onChange: changePage,
              showSizeChanger: false
            }}
            columns={[
              {
                title: t("term"),
                key: "term",
                render: (_, row) =>
                  row.term ?? row.headword ?? row.entry_id ?? "—"
              },
              {
                title: t("category"),
                key: "category",
                render: (_, row) => t(row.category)
              },
              {
                title: t("status"),
                key: "status",
                render: (_, row) => (
                  <Tag color={colors[row.status]}>{t(row.status)}</Tag>
                )
              },
              {
                title: t("count"),
                dataIndex: "report_count",
                key: "report_count"
              },
              {
                title: t("assignee"),
                key: "assignee",
                render: (_, row) =>
                  row.assignee_id && row.assignee_id === currentAdminId
                    ? t("me")
                    : (row.assignee_id ?? "—")
              },
              {
                title: t("created"),
                key: "created",
                render: (_, row) =>
                  dayjs(row.created_at).format("YYYY-MM-DD HH:mm:ss")
              },
              {
                title: t("reason"),
                key: "reason",
                render: (_, row) => row.reason ?? "—"
              },
              {
                title: t("verifiedAt"),
                key: "verified_at",
                render: (_, row) =>
                  row.verified_at
                    ? dayjs(row.verified_at).format("YYYY-MM-DD HH:mm:ss")
                    : "—"
              },
              {
                title: t("actions"),
                key: "actions",
                render: (_, row) => (
                  <Space wrap>
                    {row.term && (
                      <Link to={issueSearchRoute(row.term)}>{t("search")}</Link>
                    )}
                    {row.entry_id && (
                      <Link
                        to={issueEntryRoute(
                          row.entry_id,
                          row.category === "definition" ? row.target_id : null
                        )}
                      >
                        {t("view")}
                      </Link>
                    )}
                    {canEdit && (
                      <Button
                        type="link"
                        size="small"
                        onClick={() => open(row)}
                      >
                        {t("process")}
                      </Button>
                    )}
                  </Space>
                )
              }
            ]}
          />
        )}
      </Card>
      <Modal
        open={!!selected && canEdit}
        title={t("process")}
        width={640}
        okText={t("save")}
        cancelText={t("cancel")}
        confirmLoading={mutation.isPending}
        okButtonProps={{
          disabled:
            !reason.trim() ||
            /[\u0000-\u001f\u007f]/u.test(reason) ||
            (nextStatus === "resolved" && !publication)
        }}
        onCancel={() => {
          if (!mutation.isPending) {
            activeIssue.current = undefined;
            setSelected(undefined);
          }
        }}
        onOk={() => {
          if (canEdit) mutation.mutate();
        }}
      >
        {selected && (
          <div className="lookup-issues-form">
            <div>{selected.term ?? selected.headword ?? selected.entry_id}</div>
            {selected.target_id && (
              <div>
                {t(
                  selected.category === "definition"
                    ? "target"
                    : selected.category === "example"
                      ? "targetExample"
                      : selected.category === "audio"
                        ? "targetAudio"
                        : "targetOther"
                )}
                : {selected.target_id}
              </div>
            )}
            {selected.category === "example" &&
              selected.target_id &&
              (exampleQuery.data?.length
                ? exampleQuery.data.map((text, index) => (
                    <div key={index}>{text}</div>
                  ))
                : !exampleQuery.isPending && (
                    <Alert type="info" title={t("exampleUnavailable")} />
                  ))}
            {selected.publication_id && (
              <div>
                {t("reportedPublication")}: {selected.publication_id}
              </div>
            )}
            <label htmlFor="lookup-issue-status">{t("status")}</label>
            <Select<LookupIssueStatus>
              id="lookup-issue-status"
              value={nextStatus}
              options={statuses.map((value) => ({ value, label: t(value) }))}
              onChange={setNextStatus}
            />
            <label htmlFor="lookup-issue-reason">{t("reason")}</label>
            <Input.TextArea
              id="lookup-issue-reason"
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <div>
              <Button
                disabled={!currentAdminId}
                onClick={() => setNextAssignee(currentAdminId ?? "")}
              >
                {nextAssignee && nextAssignee === currentAdminId
                  ? t("assignedMe")
                  : t("assignMe")}
              </Button>
            </div>
            <div>
              {!selected.entry_id && (
                <label>
                  {t("lookupHeadword")}
                  <Input
                    disabled={publicationSearch.isPending}
                    value={headword}
                    maxLength={100}
                    onChange={(e) => {
                      setHeadword(e.target.value);
                      setPublication("");
                      setPublications(undefined);
                      publicationSearch.reset();
                    }}
                  />
                </label>
              )}
              <Button
                disabled={!selected.entry_id && !headword.trim()}
                loading={publicationSearch.isPending}
                onClick={() => {
                  setPublication("");
                  setPublications(undefined);
                  publicationSearch.mutate(selected);
                }}
              >
                {t("findPublication")}
              </Button>
            </div>
            {nextStatus === "resolved" && (
              <Alert type="info" title={t("verifyFirst")} />
            )}
            {publicationSearch.isError && (
              <Alert type="error" title={t("publicationError")} />
            )}
            {publications?.length === 0 && (
              <Alert type="info" title={t("noPublications")} />
            )}
            {!!publications?.length && (
              <Select<string>
                aria-label={t("selectPublication")}
                placeholder={t("selectPublication")}
                value={publication || undefined}
                options={publications.map((candidate) => ({
                  value: candidate.publicationId,
                  label: publications.some(
                    (other) =>
                      other.entryId !== candidate.entryId &&
                      other.headword === candidate.headword
                  )
                    ? `${candidate.headword} · ${candidate.entryId.slice(-8)}`
                    : candidate.headword
                }))}
                onChange={setPublication}
              />
            )}
            {mutation.isError && (
              <Alert
                type="error"
                title={
                  mutation.error instanceof Error
                    ? mutation.error.message
                    : t("saveError")
                }
                action={
                  <Button
                    loading={query.isFetching}
                    onClick={() =>
                      void (async () => {
                        const result = await query.refetch();
                        if (activeIssue.current !== selected) return;
                        if (result.isError) {
                          setRefreshResult("loadError");
                          return;
                        }
                        const current = result.data?.items.find(
                          (item) => item.id === selected.id
                        );
                        if (current) {
                          // Keep the local reason, but never replay decisions based on a stale revision.
                          activeIssue.current = current;
                          setSelected(current);
                          setNextStatus(current.status);
                          setHeadword(current.term ?? "");
                          setNextAssignee(current.assignee_id ?? "");
                          setPublication("");
                          setPublications(undefined);
                          publicationSearch.reset();
                          setRefreshResult("refreshed");
                          mutation.reset();
                        } else {
                          setRefreshResult("missingIssue");
                        }
                      })()
                    }
                  >
                    {t("refreshIssue")}
                  </Button>
                }
              />
            )}
            {refreshResult && (
              <Alert
                type={refreshResult === "refreshed" ? "info" : "warning"}
                title={t(refreshResult)}
                description={
                  refreshResult === "refreshed" && (
                    <div>
                      <div>
                        {t("assignee")}:{" "}
                        {selected.assignee_id &&
                        selected.assignee_id === currentAdminId
                          ? t("me")
                          : (selected.assignee_id ?? "—")}
                      </div>
                      {selected.reason && <div>{selected.reason}</div>}
                    </div>
                  )
                }
              />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
