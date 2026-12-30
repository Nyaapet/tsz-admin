import { LockKeyholeIcon, RotateCwIcon, SearchIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FilterForm } from "@tsz/ui/admin/editor";
import {
  Button,
  Card,
  Flex,
  PageHeader,
  Result,
  RetryAlert,
  Skeleton
} from "@tsz/ui/admin/display";
import { Form, Input, Segmented } from "@tsz/ui/admin/forms";
import type { AdminWordlist, WordlistManagementQuery } from "@tsz/types";
import { api, useAuthStore, usePermission } from "@/lib/auth";
import { useContentTranslation } from "@/features/content/i18n";
import { WordlistDetails } from "@/features/wordlists/WordlistDetails";
import {
  initialReviewQuery,
  reviewQueueKey
} from "@/features/wordlists/reviewQuery";
import { ReviewTable } from "@/features/wordlists/ReviewTable";
import {
  PendingSearch,
  reviewKeys,
  type Filters
} from "@/features/wordlists/WordlistFilters";
import "@/components/AccountList.css";
import "@/features/wordlists/wordlists.css";
import "./reviews.css";

export function ReviewsPage() {
  const { t } = useContentTranslation();
  const allowed = usePermission("wordlists.access");
  const profile = useAuthStore((s) => s.profile);
  return allowed && profile ? (
    <ReviewQueue key={profile.id} adminId={profile.id} />
  ) : (
    <Flex vertical className="admin-list-page wordlists">
      <PageHeader
        className="account-list-header"
        title={t("wordlist_reviews")}
      />
      <Card>
        <Result
          status="403"
          title={t("wordlists_denied")}
          subTitle={t("review_denied_help")}
        />
      </Card>
    </Flex>
  );
}

function ReviewQueue({ adminId }: { adminId: string }) {
  const { t } = useContentTranslation();
  const canReview = usePermission("wordlists.review");
  const [form] = Form.useForm<Filters>();
  const [query, setQuery] =
    useState<WordlistManagementQuery>(initialReviewQuery);
  const [selected, setSelected] = useState<AdminWordlist | null>(null);
  const result = useQuery({
    queryKey: reviewQueueKey(adminId, query),
    queryFn: ({ signal }) => api.wordlists.management(query, { signal })
  });
  useEffect(() => {
    if (!result.isSuccess || result.isFetching) return;
    const last = Math.max(1, result.data.pagination.total_pages);
    setQuery((prev) =>
      (prev.page ?? 1) > last ? { ...prev, page: last } : prev
    );
  }, [result.data, result.isFetching, result.isSuccess]);
  function reset() {
    form.resetFields();
    setQuery(initialReviewQuery);
  }
  function removeKeyword() {
    if (form.getFieldValue("q")?.trim() === query.q)
      form.setFieldValue("q", "");
    setQuery({ ...query, q: undefined, page: 1 });
  }
  const refresh = () => void result.refetch();
  return (
    <Flex vertical className="admin-list-page wordlists reviews-page">
      <PageHeader
        className="account-list-header"
        title={t("wordlist_reviews")}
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
        {!canReview && (
          <span className="wordlists-access">
            <LockKeyholeIcon />
            {t("wordlist_readonly")}
          </span>
        )}
      </PageHeader>
      <FilterForm
        form={form}
        initialValues={{ review_state: "pending" }}
        onFinish={({ q, review_state }: Filters) =>
          setQuery({
            ...initialReviewQuery,
            page_size: query.page_size,
            q: q?.trim(),
            review_state
          })
        }
        actions={
          <>
            <Button htmlType="submit" icon={<SearchIcon />}>
              {t("search")}
            </Button>
            <Button type="text" onClick={reset}>
              {t("reset")}
            </Button>
          </>
        }
      >
        <Form.Item
          name="q"
          label={t("keyword")}
          getValueProps={(q?: string) => ({ value: q ?? "" })}
        >
          <Input
            aria-label={t("search_wordlists")}
            maxLength={100}
            allowClear
            placeholder={t("wordlist_search_placeholder")}
          />
        </Form.Item>
        <Form.Item name="review_state" label={t("review_state")}>
          <Segmented
            aria-label={t("review_state")}
            variant="surface"
            options={(["pending", "approved", "rejected", "none"] as const).map(
              (value) => ({ value, label: t(reviewKeys[value]) })
            )}
          />
        </Form.Item>
        <PendingSearch form={form} query={query} />
      </FilterForm>
      <Card
        size="small"
        className="wordlists-results"
        role="region"
        aria-label={t("review_queue")}
      >
        {result.isError && (
          <RetryAlert
            showIcon
            title={t(
              result.data
                ? "wordlist_refresh_failed"
                : "review_wordlists_failed"
            )}
            retryLabel={t("retry")}
            onRetry={refresh}
          />
        )}
        {result.isPending && (
          <div className="wordlists-loading">
            <h2>{t("review_queue")}</h2>
            <div className="wordlists-placeholder" />
            <div role="status" aria-label={t("wordlists_loading")}>
              {Array.from({ length: 8 }, (_, index) => (
                <Skeleton
                  key={index}
                  active
                  title={false}
                  paragraph={{ rows: 7 }}
                />
              ))}
            </div>
          </div>
        )}
        {result.data && (
          <ReviewTable
            data={result.data}
            query={query}
            canReview={canReview}
            activeId={selected?.wordlist.id}
            refreshing={result.isRefetching}
            onOpen={setSelected}
            onRemove={removeKeyword}
            reset={reset}
            onPage={(page, page_size) =>
              setQuery({
                ...query,
                page: page_size === query.page_size ? page : 1,
                page_size
              })
            }
          />
        )}
      </Card>
      {selected && (
        <WordlistDetails
          key={selected.wordlist.id}
          row={selected}
          reviewMode
          adminId={adminId}
          onClose={() => setSelected(null)}
        />
      )}
    </Flex>
  );
}
