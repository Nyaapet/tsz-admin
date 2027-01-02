import { LockKeyholeIcon, RotateCwIcon, SearchIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FilterForm } from "@nyaapet/ui/admin/editor";
import {
  Alert,
  Button,
  Card,
  Flex,
  PageHeader,
  Result,
  RetryAlert,
  Skeleton
} from "@nyaapet/ui/admin/display";
import { Form, Input, Segmented } from "@nyaapet/ui/admin/forms";
import type { AdminWordlist, WordlistManagementQuery } from "@tsz/types";
import { api, useAuthStore, usePermission } from "@/lib/auth";
import { useContentTranslation } from "@/features/content/i18n";
import { ReviewDrawer } from "@/features/wordlists/ReviewDrawer";
import type { Decision } from "@/features/wordlists/ReviewDecision";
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
    <Flex vertical className="admin-list-page management-list wordlists">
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
  const permissionVersion = useAuthStore((s) => s.profile?.permission_version);
  const [deniedVersion, setDeniedVersion] = useState<
    typeof permissionVersion | null
  >(null);
  const canReview =
    usePermission("wordlists.review") && deniedVersion !== permissionVersion;
  const [notice, setNotice] = useState<Decision>();
  const refreshButton = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<{ index: number; id: string } | undefined>(
    undefined
  );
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
  useEffect(() => {
    if (
      selected ||
      returnFocus.current === undefined ||
      result.isFetching ||
      result.isPending
    )
      return;
    if (
      result.isSuccess &&
      (query.page ?? 1) > Math.max(1, result.data.pagination.total_pages)
    )
      return;
    const { index, id } = returnFocus.current;
    const frame = requestAnimationFrame(() => {
      const buttons =
        results.current?.querySelectorAll<HTMLButtonElement>(
          "[data-review-id]"
        );
      const target = buttons?.length
        ? (Array.from(buttons).find(
            (button) => button.dataset.reviewId === id
          ) ?? buttons[Math.min(index, buttons.length - 1)])
        : refreshButton.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: "nearest" });
      returnFocus.current = undefined;
    });
    return () => cancelAnimationFrame(frame);
  }, [
    selected,
    result.isFetching,
    result.isPending,
    result.isSuccess,
    result.data,
    query.page
  ]);
  function applyQuery(next: WordlistManagementQuery) {
    setNotice(undefined);
    setQuery(next);
  }
  function reset() {
    form.resetFields();
    applyQuery(initialReviewQuery);
  }
  function removeKeyword() {
    if (form.getFieldValue("q")?.trim() === query.q)
      form.setFieldValue("q", "");
    applyQuery({ ...query, q: undefined, page: 1 });
  }
  const refresh = () => {
    setNotice(undefined);
    void result.refetch();
  };
  return (
    <Flex
      vertical
      className="admin-list-page management-list wordlists reviews-page"
    >
      <PageHeader
        className="account-list-header"
        title={t("wordlist_reviews")}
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
          applyQuery({
            ...initialReviewQuery,
            page_size: query.page_size,
            q: q?.trim() || undefined,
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
        className="management-results"
        role="region"
        aria-label={t("review_queue")}
      >
        {notice && (
          <Alert
            type="success"
            showIcon
            closable
            onClose={() => setNotice(undefined)}
            title={t(
              notice.approve
                ? "review_approved_notice"
                : "review_rejected_notice",
              { name: notice.request.name }
            )}
          />
        )}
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
          <div ref={results}>
            <ReviewTable
              data={result.data}
              query={query}
              canReview={canReview}
              activeId={selected?.wordlist.id}
              refreshing={result.isRefetching}
              onOpen={(r) => {
                setSelected(r);
                setNotice(undefined);
                returnFocus.current = {
                  index: Math.max(0, result.data.items.indexOf(r)),
                  id: r.wordlist.id
                };
              }}
              onRemove={removeKeyword}
              reset={reset}
              onPage={(page, page_size) =>
                applyQuery({
                  ...query,
                  page: page_size === query.page_size ? page : 1,
                  page_size
                })
              }
            />
          </div>
        )}
      </Card>
      {selected && (
        <ReviewDrawer
          key={selected.wordlist.id}
          row={selected}
          canReview={canReview}
          onForbidden={() => setDeniedVersion(permissionVersion)}
          adminId={adminId}
          onClose={(decision) => {
            setNotice(decision);
            setSelected(null);
          }}
        />
      )}
    </Flex>
  );
}
