import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  EmptyState,
  RetryAlert,
  Skeleton,
  Tabs
} from "@nyaapet/ui/admin/display";
import { Drawer } from "@nyaapet/ui/admin/overlays";
import type { AdminWordlist, AdminWordlistReview } from "@tsz/types";
import { api } from "@/lib/auth";
import { useContentTranslation } from "@/features/content/i18n";
import {
  WordlistId,
  WordlistTime,
  WordlistVisibility,
  WordlistReviewState
} from "./WordlistSummary";
import {
  useWordlistItems,
  WordlistItems,
  WordlistPager
} from "./WordlistItems";
import "./wordlist-details.css";

function ManagementSummary({ row }: { row: AdminWordlist }) {
  const { t, i18n } = useContentTranslation();
  const list = row.wordlist;
  return (
    <div className="wordlist-summary">
      <div>
        <WordlistVisibility row={row} />
        <WordlistReviewState state={row.review_state} />
        <span>
          {t("creator")}　{list.owner_name}
        </span>
        <WordlistTime value={list.created_at} />
      </div>
      <div>
        <span className="wordlist-detail-id">
          ID <WordlistId full id={list.id} />
        </span>
        <span>
          {t("likes")} {row.like_count?.toLocaleString(i18n.language) ?? "—"}
        </span>
        <span>
          {t("favourites")}{" "}
          {row.favorite_count?.toLocaleString(i18n.language) ?? "—"}
        </span>
        <span>
          {t("tips")} {row.tip_amount}
        </span>
      </div>
    </div>
  );
}

function ReviewHistory({ records }: { records: AdminWordlistReview[] }) {
  const { t } = useContentTranslation();
  return (
    <div className="wordlist-history">
      {records.map((record) => (
        <article key={record.id}>
          <div className="wordlist-history-title">
            <WordlistReviewState state={record.state} />
            <strong>{record.name}</strong>
          </div>
          <dl>
            <div>
              <dt>{t("submitted_at")}</dt>
              <dd>
                <WordlistTime value={record.created_at} />
              </dd>
            </div>
            <div>
              <dt>{t("reviewer")}</dt>
              <dd>
                {record.reviewer_name ||
                  record.reviewer_id ||
                  (record.decided_at ? t("not_provided") : "—")}
              </dd>
            </div>
            <div>
              <dt>{t("reviewed_at")}</dt>
              <dd>
                <WordlistTime value={record.decided_at} />
              </dd>
            </div>
          </dl>
          {record.reason && (
            <div className="wordlist-review-reason">
              <span>{t("review_reason")}</span>
              {record.reason}
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

export function WordlistDetails({
  row,
  adminId,
  onClose
}: {
  row: AdminWordlist;
  adminId: string;
  onClose: () => void;
}) {
  const { t } = useContentTranslation();
  const list = row.wordlist;
  const bodyStart = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState("current");
  const [page, setPage] = useState(1);
  const reviews = useQuery({
    queryKey: ["admin-wordlists", adminId, list.id, "reviews"],
    queryFn: ({ signal }) => api.wordlists.reviews(list.id, { signal }),
    enabled: tab === "reviews"
  });
  const content = useWordlistItems(
    adminId,
    list,
    tab === "current" ? "current" : undefined,
    page
  );
  return (
    <Drawer
      aria-label={list.name}
      title={<span className="wordlist-drawer-title">{list.name}</span>}
      fillHeight
      rootClassName="wordlist-management-detail"
      open
      size={800}
      onClose={onClose}
      footer={
        tab === "current" &&
        content.items.isSuccess &&
        content.items.data.pagination.total > 0 ? (
          <WordlistPager
            content={content}
            onChange={(next) => {
              setPage(next);
              if (bodyStart.current?.parentElement)
                bodyStart.current.parentElement.scrollTop = 0;
            }}
          />
        ) : null
      }
    >
      <div ref={bodyStart}>
        <ManagementSummary row={row} />
      </div>
      <Tabs
        variant="pill"
        activeKey={tab}
        onChange={(key) => {
          setTab(key);
          setPage(1);
        }}
        items={[
          { key: "current", label: t("current_content") },
          { key: "reviews", label: t("review_history") }
        ]}
      />
      {tab === "current" ? (
        <WordlistItems content={content} />
      ) : reviews.isError ? (
        <RetryAlert
          title={t("reviews_failed")}
          retryLabel={t("retry")}
          onRetry={() => void reviews.refetch()}
        />
      ) : reviews.isPending ? (
        <Skeleton active paragraph={{ rows: 5 }} />
      ) : reviews.data.items.length ? (
        <ReviewHistory records={reviews.data.items} />
      ) : (
        <EmptyState description={t("no_public_review")} />
      )}
    </Drawer>
  );
}
