import { Button as FilterButton, Input, Select, Theme } from "@nyaapet/ui";
import "@nyaapet/ui/styles.css";
import { RotateCwIcon, SearchIcon } from "lucide-react";
import { useOutletContext } from "react-router-dom";
import { useInterfaceTranslation } from "@tsz/shared/i18n/react";
import type { ConsoleOutletContext } from "@/layouts/ConsoleLayout";
import { FilterForm } from "@tsz/ui/admin/editor";
import { useContentTranslation } from "@/features/content/i18n";
import { AdminTable as Table } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { useEffect, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import {
  Breadcrumb,
  PageHeader,
  Button,
  Card,
  Flex,
  Result,
  RetryAlert
} from "@tsz/ui/admin/display";
import { Form } from "@tsz/ui/admin/forms";
import type { AdminWordlist, WordlistManagementQuery } from "@tsz/types";
import { api, useAuthStore, usePermission } from "@/lib/auth";
import { WordlistDetails } from "@/features/wordlists/WordlistDetails";
import "./reviews.css";

const initialQuery: WordlistManagementQuery = {
  page: 1,
  page_size: 20,
  review_state: "pending"
};
type Filters = Pick<WordlistManagementQuery, "q" | "review_state">;

export function ReviewsPage() {
  const { t } = useContentTranslation();
  const allowed = usePermission("wordlists.access");
  const profile = useAuthStore((s) => s.profile);
  return allowed && profile ? (
    <ReviewQueue
      key={`${profile.id}:${profile.permission_version}`}
      adminId={profile.id}
    />
  ) : (
    <Result status="403" title={t("wordlists_denied")} />
  );
}

function ReviewQueue({ adminId }: { adminId: string }) {
  const { t } = useContentTranslation();
  const { t: uiText } = useInterfaceTranslation();
  const layout = useOutletContext<ConsoleOutletContext | undefined>();
  const reviewLabels = {
    none: t("not_submitted"),
    pending: t("pending"),
    approved: t("approved"),
    rejected: t("rejected")
  };

  const [form] = Form.useForm<Filters>();
  const [query, setQuery] = useState(initialQuery);
  const [selected, setSelected] = useState<AdminWordlist | null>(null);
  const result = useQuery({
    queryKey: ["admin-wordlists", adminId, "management", query],
    queryFn: ({ signal }) => api.wordlists.management(query, { signal })
  });
  useEffect(() => {
    if (!result.isSuccess || result.isFetching) return;
    const lastPage = Math.max(1, result.data.pagination.total_pages);
    setQuery((current) =>
      (current.page ?? 1) > lastPage ? { ...current, page: lastPage } : current
    );
  }, [result.data, result.isFetching, result.isSuccess]);
  return (
    <Flex vertical gap={16}>
      <PageHeader
        title={t("wordlist_reviews")}
        breadcrumb={
          <Breadcrumb
            aria-label={t("breadcrumb")}
            items={[{ title: t("wordlist_management") }]}
          />
        }
      />
      <Theme mode={layout?.theme ?? "system"}>
        <FilterForm
          form={form}
          initialValues={{ review_state: "pending" }}
          onFinish={(values) =>
            setQuery({
              page: 1,
              page_size: query.page_size,
              q: values.q?.trim(),
              review_state: values.review_state
            })
          }
          actions={
            <>
              <FilterButton type="submit" variant="primary">
                <SearchIcon size={16} aria-hidden="true" />
                {t("search")}
              </FilterButton>
              <FilterButton
                type="button"
                onClick={() => {
                  form.resetFields();
                  setQuery(initialQuery);
                }}
              >
                <RotateCwIcon size={16} aria-hidden="true" />
                {t("reset")}
              </FilterButton>
            </>
          }
        >
          <Form.Item
            name="q"
            label={t("keyword")}
            className="review-keyword-field"
            getValueProps={(value: string | undefined) => ({
              value: value ?? ""
            })}
          >
            <Input
              aria-label={t("search_wordlists")}
              maxLength={100}
              placeholder={t("wordlist_search_placeholder")}
              clearLabel={uiText("actions.clear")}
              allowClear
            />
          </Form.Item>
          <Form.Item name="review_state" label={t("review_state")}>
            <Select
              aria-label={t("review_state")}
              options={Object.entries(reviewLabels).map(([value, label]) => ({
                value,
                label
              }))}
            />
          </Form.Item>
        </FilterForm>
      </Theme>
      <Card size="small">
        {result.isError && (
          <RetryAlert
            title={t("review_wordlists_failed")}
            retryLabel={t("retry")}
            onRetry={() => void result.refetch()}
          />
        )}
        <Table<AdminWordlist>
          tableId="wordlist-reviews"
          locale={{
            emptyText: (
              <TableEmptyState
                message={t("no_pending_wordlists")}
                filtered={!!query.q || query.review_state !== "pending"}
                onResetFilters={() => {
                  form.resetFields();
                  setQuery(initialQuery);
                }}
              />
            )
          }}
          rowKey={(row) => row.wordlist.id}
          loading={result.isLoading}
          refreshing={result.isRefetching}
          dataSource={result.data?.items ?? []}
          scroll={{ x: 800 }}
          pagination={{
            current: query.page,
            pageSize: query.page_size,
            total: result.data?.pagination.total ?? 0,
            showSizeChanger: true,
            pageSizeOptions: [20, 50, 100],
            onChange: (page, page_size) =>
              setQuery((q) => ({
                ...q,
                page: page_size !== q.page_size ? 1 : page,
                page_size
              }))
          }}
          columns={[
            {
              key: "词表名称",
              title: t("wordlist_name"),
              render: (_, row) => row.wordlist.name
            },
            {
              key: "创建人",
              title: t("creator"),
              render: (_, row) => row.wordlist.owner_name
            },
            {
              key: "词条数量",
              title: t("entry_count"),
              render: (_, row) => row.wordlist.item_count
            },
            {
              key: "审核状态",
              title: t("review_state"),
              render: (_, row) => reviewLabels[row.review_state]
            },
            {
              key: "操作",
              title: t("actions"),
              fixed: "right",
              width: 100,
              render: (_, row) => (
                <Button
                  type="link"
                  size="small"
                  onClick={() => setSelected(row)}
                >
                  {t("view")}
                </Button>
              )
            }
          ]}
        />
      </Card>
      {selected && (
        <WordlistDetails
          key={selected.wordlist.id}
          list={selected.wordlist}
          adminId={adminId}
          reviewMode
          onClose={() => setSelected(null)}
        />
      )}
    </Flex>
  );
}
