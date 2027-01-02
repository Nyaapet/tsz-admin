import dayjs from "dayjs";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { readTestResourceRun } from "@tsz/shared";
import {
  Alert,
  Button,
  Card,
  PageHeader,
  Tag
} from "@nyaapet/ui/admin/display";
import { App } from "@nyaapet/ui/admin/overlays";
import { Select } from "@nyaapet/ui/admin/forms";
import type {
  PrivateReview,
  ReviewSummary,
  PrivateReviewState,
  ReviewWorkspace
} from "@tsz/types";
import { reviewQuestions, useAuthStore } from "@/lib/auth";
import { AdminTable } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { useReviewText } from "./i18n";
import { Detail, Status } from "./Detail";
import { Recommendations } from "./Recommendations";
import { Composer } from "./Composer";
import { Failure } from "./actions";
import "./reviews.css";

function Queue({
  batch,
  data,
  navigate,
  refresh,
  refreshing
}: {
  batch: string;
  data: ReviewWorkspace;
  navigate: (id: string) => void;
  refresh: () => void;
  refreshing: boolean;
}) {
  const { t } = useReviewText();
  const [filter, setFilter] = useState<PrivateReviewState>();
  const [page, setPage] = useState(1);
  const rows = data.items.filter((row) => !filter || row.state === filter);
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 10)));
  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <>
            <Button loading={refreshing} onClick={refresh}>
              {t("refresh")}
            </Button>
            {data.owner && data.recommendations_enabled && (
              <Button onClick={() => navigate("recommend")}>
                {t("recommend")}
              </Button>
            )}
            {data.owner && (
              <Button type="primary" onClick={() => navigate("new")}>
                {t("create")}
              </Button>
            )}
          </>
        }
      >
        {t("profile")} · {t("batch", { run: batch })}
      </PageHeader>
      <Card role="region" aria-labelledby="msr-list" size="small">
        <AdminTable<ReviewSummary>
          toolbar={<h2 id="msr-list">{t(data.owner ? "list" : "todo")}</h2>}
          toolbarExtra={
            data.owner && (
              <Select<PrivateReviewState>
                className="msr-filter"
                aria-label={t("status")}
                allowClear
                placeholder={t("status")}
                options={[
                  "draft",
                  "submitted",
                  "approved",
                  "published",
                  "returned",
                  "withdrawn",
                  "superseded"
                ].map((value) => ({
                  value,
                  label: t(value as PrivateReviewState)
                }))}
                value={filter}
                onChange={(v) => {
                  setFilter(v);
                  setPage(1);
                }}
              />
            )
          }
          tableId="private-multi-select-review"
          rowKey="id"
          dataSource={rows}
          refreshing={refreshing}
          locale={{
            emptyText: (
              <TableEmptyState
                filtered={!!filter}
                onResetFilters={() => setFilter(undefined)}
                message={t(data.owner ? "empty" : "no_pending")}
              />
            )
          }}
          scroll={{ x: 680 }}
          pagination={
            rows.length > 10
              ? {
                  current,
                  pageSize: 10,
                  total: rows.length,
                  onChange: setPage,
                  showSizeChanger: false
                }
              : false
          }
          columns={[
            {
              title: t("prompt"),
              dataIndex: "prompt",
              render: (_, row) => <strong lang="en">{row.prompt}</strong>
            },
            {
              title: t("status"),
              dataIndex: "state",
              width: 115,
              render: (_, row) => (
                <>
                  <Status state={row.state} />
                  {row.disputed && <Tag color="warning">{t("dispute")}</Tag>}
                </>
              )
            },
            {
              title: t("reviewer"),
              dataIndex: "reviewer_name",
              width: 150,
              render: (_, row) => row.reviewer_name ?? "—"
            },
            {
              title: t("created"),
              dataIndex: "created_at",
              width: 195,
              render: (_, row) =>
                dayjs(row.created_at).format("YYYY-MM-DD HH:mm:ss")
            },
            {
              title: t("action"),
              key: "actions",
              width: 105,
              render: (_, row) => (
                <Button
                  type="link"
                  size="small"
                  onClick={() => navigate(row.id)}
                >
                  {t(data.owner ? "open" : "review")}
                </Button>
              )
            }
          ]}
        />
      </Card>
    </>
  );
}

function Workspace({ batch, account }: { batch: string; account: string }) {
  const { t } = useReviewText();
  const { message } = App.useApp();
  const [params, setParams] = useSearchParams();
  const [preferred, setPreferred] = useState<string>();
  const client = useQueryClient();
  const queryKey = ["private-multi-select-reviews", account, batch];
  const id = params.get("review");
  const target = params.get("target") ?? undefined;
  const workspace = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      reviewQuestions({ action: "workspace" }, batch, signal),
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0
  });
  const data = workspace.data;
  const creating = data?.owner && (id === "new" || (!id && !!target));
  const selected = data?.items.find((item) => item.id === id);
  const recordKey = [...queryKey, "detail", id, selected?.revision];
  const detail = useQuery({
    queryKey: recordKey,
    queryFn: ({ signal }) =>
      reviewQuestions({ action: "read", id: id! }, batch, signal),
    enabled: !!selected,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0
  });
  const back = () => setParams({}, { replace: true });
  const refresh = () => {
    void workspace.refetch();
    if (selected) void detail.refetch();
  };
  const done = (record: PrivateReview) => {
    const reviewId = record.id;
    if (data?.owner) {
      client.setQueryData(
        [...queryKey, "detail", reviewId, record.revision],
        record
      );
      setParams({ review: reviewId }, { replace: true });
      void message.success(
        t(record.state === "draft" ? "saved" : record.state)
      );
    } else {
      const next = data?.items.find((row) => row.id !== record.id);
      if (next && record.state === "approved")
        setParams({ review: next.id }, { replace: true });
      else back();
      void message.success(t("decided"));
    }
    void workspace.refetch();
  };
  const header = (
    <PageHeader
      title={t("title")}
      actions={(id || target) && <Button onClick={back}>{t("back")}</Button>}
    />
  );
  if (workspace.isError)
    return (
      <>
        {header}
        <Failure error={workspace.error} retry={refresh} />
      </>
    );
  if (!data)
    return (
      <>
        {header}
        <Card loading />
      </>
    );
  if (id === "recommend" && data.owner && data.recommendations_enabled) {
    return (
      <Recommendations
        batch={batch}
        queryKey={queryKey}
        done={done}
        back={back}
        items={data.items}
        open={(review) => setParams({ review })}
        manual={() => setParams({ review: "new" })}
      />
    );
  }
  if (creating)
    return (
      <Composer
        key={"new:" + target}
        queryKey={queryKey}
        entry={target}
        enableReplace={data.recommendations_enabled}
        batch={batch}
        back={back}
        done={done}
      />
    );
  if (!id)
    return (
      <Queue
        batch={batch}
        data={data}
        refreshing={workspace.isFetching}
        refresh={refresh}
        navigate={(review) => setParams({ review })}
      />
    );
  if (!selected && workspace.isFetching)
    return (
      <>
        {header}
        <Card loading />
      </>
    );
  if (!selected)
    return (
      <>
        {header}
        <Alert
          type="warning"
          title={t("unavailable")}
          action={<Button onClick={refresh}>{t("refresh")}</Button>}
        />
      </>
    );
  if (detail.isError)
    return (
      <>
        {header}
        <Failure error={detail.error} retry={refresh} />
      </>
    );
  const record = detail.data;
  if (!record)
    return (
      <>
        {header}
        <Card loading />
      </>
    );
  if (
    params.has("copy") &&
    data.owner &&
    ["draft", "returned", "withdrawn"].includes(record.state)
  ) {
    return (
      <Composer
        key={"edit:" + id}
        queryKey={queryKey}
        batch={batch}
        previous={record}
        enableReplace={data.recommendations_enabled}
        back={() => setParams({ review: id })}
        done={done}
      />
    );
  }
  return (
    <Detail
      key={record.id + record.revision}
      preferred={preferred}
      setPreferred={setPreferred}
      record={record}
      workspace={data}
      batch={batch}
      back={back}
      copy={() => setParams({ review: id, copy: "1" })}
      done={done}
      refresh={refresh}
      refreshing={detail.isFetching || workspace.isFetching}
    />
  );
}

export function MultiSelectReviewsPage() {
  const { t } = useReviewText();
  const account = useAuthStore((s) => s.profile?.id);
  const batch = readTestResourceRun();
  return (
    <div className="msr-page">
      {account && batch ? (
        <Workspace
          key={account + ":" + batch}
          account={account}
          batch={batch}
        />
      ) : (
        <>
          <PageHeader title={t("title")} />
          <Alert role="status" type="warning" title={t("no_batch")} />
        </>
      )}
    </div>
  );
}
