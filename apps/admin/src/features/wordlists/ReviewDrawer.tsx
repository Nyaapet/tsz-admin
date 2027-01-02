import { useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LockKeyholeIcon } from "lucide-react";
import {
  Button,
  EmptyState,
  RetryAlert,
  Skeleton,
  Tabs
} from "@nyaapet/ui/admin/display";
import { Drawer } from "@nyaapet/ui/admin/overlays";
import { NavItem } from "@nyaapet/ui/admin/controls";
import type { AdminWordlist, AdminWordlistReview } from "@tsz/types";
import { api } from "@/lib/auth";
import { useContentTranslation } from "@/features/content/i18n";
import {
  useWordlistItems,
  WordlistItems,
  WordlistPager
} from "./WordlistItems";
import {
  WordlistReviewState,
  WordlistTime,
  WordlistId
} from "./WordlistSummary";
import { ReviewDecision, type Decision } from "./ReviewDecision";
import "./review-drawer.css";

function requestKey(record: AdminWordlistReview) {
  return `${record.id}:${record.submitted_revision}`;
}

function ReviewSummary({
  record,
  name
}: {
  record: AdminWordlistReview;
  name: string;
}) {
  const { t } = useContentTranslation();
  const cancelled = record.state === "cancelled";
  if (record.state === "pending")
    return record.name === name ? null : (
      <div className="review-record">
        <strong>{record.name}</strong>
      </div>
    );
  return (
    <div className="review-record">
      {record.name !== name && <strong>{record.name}</strong>}
      <div>
        <WordlistReviewState state={record.state} />
        {!cancelled && (
          <span>
            {t("reviewer")}　
            {record.reviewer_name || record.reviewer_id || t("not_provided")}
          </span>
        )}
        <span>
          {t(cancelled ? "review_cancelled_at" : "reviewed_at")}　
          <WordlistTime value={record.decided_at} />
        </span>
      </div>
      {record.reason && (
        <p>
          <b>
            {t(record.state === "rejected" ? "action_reason" : "review_reason")}
          </b>
          　<span>{record.reason}</span>
        </p>
      )}
    </div>
  );
}

interface Props {
  row: AdminWordlist;
  adminId: string;
  canReview: boolean;
  onForbidden: () => void;
  onClose: (result?: Decision) => void;
}

export function ReviewDrawer({
  row,
  adminId,
  canReview,
  onForbidden,
  onClose
}: Props) {
  const { t } = useContentTranslation();
  const client = useQueryClient();
  const list = row.wordlist;
  const [requestId, select] = useState<string>();
  const [current, showCurrent] = useState(false);
  const [paging, setPaging] = useState({ key: "", page: 1 });
  const [decision, setDecision] = useState<Decision & { revoked?: boolean }>();
  // 同一管理员重新获权也必须重新打开确认，不能恢复一度失效的提交。
  if (decision && !canReview && !decision.revoked)
    setDecision({ ...decision, revoked: true });
  const [draft, setDraft] = useState({ key: "", text: "" });
  const [uncertain, setUncertain] = useState<string>();
  const scroll = useRef<HTMLDivElement>(null);
  const reviews = useQuery({
    queryKey: ["admin-wordlists", adminId, list.id, "reviews"],
    queryFn: ({ signal }) => api.wordlists.reviews(list.id, { signal }),
    refetchOnMount: "always"
  });
  const records = reviews.data?.items ?? [];
  const record = records.find((r) => r.id === requestId) ?? records[0];
  const noHistory = reviews.isSuccess && !record;
  const isCurrent = current || noHistory;
  const source = isCurrent ? "current" : reviews.isSuccess ? record : undefined;
  const pageKey = isCurrent ? "current" : record ? requestKey(record) : "";
  const page = paging.key === pageKey ? paging.page : 1;
  const content = useWordlistItems(adminId, list, source, page);
  const { items, mismatch } = content;
  const total = items.data?.pagination.total ?? 0;
  const ready = source !== undefined && items.isSuccess && !mismatch;
  const pending =
    !!record &&
    !isCurrent &&
    record.state === "pending" &&
    record.wordlist_id === list.id;
  const allowed = canReview && pending && ready && total > 0;
  const loading =
    (!isCurrent && reviews.isPending) || (!!source && items.isPending);
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [page, pageKey]);
  function changeTab(value: string) {
    showCurrent(value === "current");
    setPaging({ key: "", page: 1 });
  }
  function open(approve: boolean) {
    if (!allowed || reviews.isFetching || items.isFetching || !record) return;
    select(record.id);
    setDecision({ approve, request: record, total });
  }
  // 确认期间记录可以重排或被替换，原因和提交目标始终属于打开时的申请及版本。
  const frozen = decision?.request;
  const key = frozen ? requestKey(frozen) : "";
  const live = records.find((r) => r.id === frozen?.id);
  // 申请已处理，标记详情和管理列表过期，只回读当前审核队列。
  async function refreshQueues() {
    await client.invalidateQueries({
      queryKey: ["admin-wordlists", adminId],
      refetchType: "none"
    });
    await client.refetchQueries({
      queryKey: ["admin-wordlists", adminId, "review-queue"],
      type: "active"
    });
  }
  async function recheck() {
    const result = await reviews.refetch();
    if (!result.isSuccess) return false;
    setUncertain(undefined);
    void client.invalidateQueries({
      queryKey: ["admin-wordlists", adminId, "review-queue"]
    });
    return result.data.items.some(
      (r) => requestKey(r) === key && r.state === "pending"
    );
  }
  const version = isCurrent
    ? t("review_current_version", {
        version: items.data?.revision ?? list.revision
      })
    : reviews.isSuccess && record
      ? t("review_submitted_version", { version: record.submitted_revision })
      : t("review_history");
  const footer = (
    <div className="review-footer">
      {ready ? (
        <WordlistPager
          content={content}
          onChange={(next) => setPaging({ key: pageKey, page: next })}
        />
      ) : (
        <span>{version}</span>
      )}
      {!canReview ? (
        <span>
          <LockKeyholeIcon />
          {t("wordlist_readonly")}
        </span>
      ) : loading ? (
        <span>{t("review_loading")}</span>
      ) : !ready ? (
        <span>{t("review_missing_content")}</span>
      ) : isCurrent ? (
        <span>{t("review_current_readonly")}</span>
      ) : allowed ? (
        <div className="review-actions">
          <Button
            danger
            disabled={reviews.isFetching || items.isFetching}
            onClick={() => open(false)}
          >
            {t("reject")}
          </Button>
          <Button
            type="primary"
            disabled={reviews.isFetching || items.isFetching}
            onClick={() => open(true)}
          >
            {t("approve_review")}
          </Button>
        </div>
      ) : (
        record && <WordlistReviewState state={record.state} />
      )}
    </div>
  );
  return (
    <Drawer
      open
      fillHeight
      size={960}
      rootClassName="review-drawer"
      aria-label={list.name}
      onClose={() => {
        if (!decision) onClose();
      }}
      title={
        <div className="review-title">
          <strong>{list.name}</strong>
          <div>
            <span>
              {t("creator")}　{list.owner_name}
            </span>
            <span className="wordlist-detail-id">
              ID <WordlistId id={list.id} full />
            </span>
          </div>
        </div>
      }
      footer={footer}
    >
      <div className="review-layout">
        <aside>
          <h3>
            {t("review_history")}
            {reviews.isSuccess && <span>{records.length}</span>}
          </h3>
          {reviews.isPending ? (
            <Skeleton active title={false} paragraph={{ rows: 4 }} />
          ) : reviews.isError ? (
            <span>{t("review_unavailable")}</span>
          ) : noHistory ? (
            <EmptyState description={t("no_public_review")} />
          ) : (
            <nav aria-label={t("review_history")}>
              {records.map((r) => (
                <NavItem
                  key={r.id}
                  title={t("review_version", { version: r.submitted_revision })}
                  active={!isCurrent && r.id === record?.id}
                  tooltip={r.name}
                  badge={<WordlistReviewState state={r.state} />}
                  description={
                    <>
                      <WordlistTime value={r.created_at} />{" "}
                      {t("review_submitted")}
                      <span className="sr-only"> {r.name}</span>
                    </>
                  }
                  onClick={() => {
                    select(r.id);
                    changeTab("snapshot");
                  }}
                />
              ))}
            </nav>
          )}
        </aside>
        <section className="review-evidence">
          <div className="review-switcher">
            {noHistory ? (
              <h3>{t("current_content")}</h3>
            ) : (
              <Tabs
                variant="pill"
                activeKey={isCurrent ? "current" : "snapshot"}
                onChange={changeTab}
                items={[
                  { key: "snapshot", label: t("review_snapshot") },
                  { key: "current", label: t("current_content") }
                ]}
              />
            )}
            {(isCurrent || reviews.isSuccess) && <span>{version}</span>}
          </div>
          <div
            className="review-scroll"
            ref={scroll}
            tabIndex={0}
            role="region"
            aria-label={version}
          >
            {!isCurrent && reviews.isPending ? (
              <Skeleton active paragraph={{ rows: 7 }} />
            ) : !isCurrent && reviews.isError ? (
              <RetryAlert
                showIcon
                title={t("reviews_failed")}
                retryLabel={t("retry")}
                onRetry={() => void reviews.refetch()}
              />
            ) : (
              <>
                {isCurrent && record?.state === "pending" && canReview && (
                  <p className="review-record">{t("review_current_note")}</p>
                )}
                {!isCurrent && record && (
                  <ReviewSummary record={record} name={list.name} />
                )}
                <WordlistItems content={content} review />
              </>
            )}
          </div>
        </section>
      </div>
      {decision && (
        <ReviewDecision
          decision={decision}
          ownerName={list.owner_name}
          live={live}
          canReview={canReview && !decision.revoked}
          reason={draft.key === key ? draft.text : ""}
          onReason={(text) => setDraft({ key, text })}
          unconfirmed={uncertain === key || reviews.isError}
          refreshing={
            reviews.isFetching ||
            (!reviews.isError &&
              live?.state === "pending" &&
              (!ready || items.isFetching))
          }
          onUnconfirmed={() => setUncertain(key)}
          recheck={recheck}
          onForbidden={onForbidden}
          onCancel={() => {
            if (decision.revoked) {
              setDraft({ key: "", text: "" });
              if (canReview) void reviews.refetch();
            }
            setDecision(undefined);
          }}
          onSuccess={async () => {
            await refreshQueues();
            onClose(decision);
          }}
        />
      )}
    </Drawer>
  );
}
