import { BookOpenIcon, FilePenLineIcon } from "lucide-react";
import type {
  AdminWordlist,
  AdminWordlistPage,
  WordlistManagementQuery
} from "@tsz/types";
import { HighlightedText, RemovableTag } from "@nyaapet/ui/admin/controls";
import { Button } from "@nyaapet/ui/admin/display";
import type { TableColumnsType } from "@nyaapet/ui/admin/table";
import { AdminTable } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { useColumnSettings } from "@/components/useColumnSettings";
import { useContentTranslation } from "@/features/content/i18n";
import { reviewKeys } from "./WordlistFilters";
import {
  WordlistId,
  WordlistReviewState,
  WordlistTime
} from "./WordlistSummary";
import { useManagementTableLayout } from "@/components/useManagementTableLayout";

const tableId = "wordlist-reviews";
interface Props {
  data: AdminWordlistPage;
  query: WordlistManagementQuery;
  refreshing: boolean;
  canReview: boolean;
  activeId?: string;
  onOpen: (row: AdminWordlist) => void;
  onPage: (page: number, size: number) => void;
  onRemove: () => void;
  reset: () => void;
}
export function ReviewTable({
  data,
  query,
  refreshing,
  canReview,
  activeId,
  onOpen,
  onPage,
  onRemove,
  reset
}: Props) {
  const { t, i18n } = useContentTranslation();
  const { host, offsetHeader } = useManagementTableLayout();
  const en = i18n.language.startsWith("en");
  const state = query.review_state ?? "pending";
  const columns: TableColumnsType<AdminWordlist> = [
    {
      key: "词表名称",
      title: t("wordlist_name"),
      width: 214,
      render: (_, r) => (
        <div className="wordlists-cell">
          <span className="wordlists-title" title={r.wordlist.name}>
            <HighlightedText query={query.q}>{r.wordlist.name}</HighlightedText>
          </span>
          {!visible.has("ID") && <WordlistId id={r.wordlist.id} />}
        </div>
      )
    },
    {
      key: "ID",
      title: "ID",
      hidden: true,
      width: 116,
      render: (_, r) => <WordlistId id={r.wordlist.id} />
    },
    {
      key: "创建人",
      title: t("creator"),
      width: 90,
      render: (_, r) => (
        <span className="review-creator" title={r.wordlist.owner_name}>
          <HighlightedText query={query.q}>
            {r.wordlist.owner_name}
          </HighlightedText>
        </span>
      )
    },
    {
      key: "词条数量",
      title: t("wordlist_entry_count"),
      width: 65,
      align: "right",
      render: (_, r) => r.wordlist.item_count.toLocaleString(i18n.language)
    },
    {
      key: "词条来源",
      className: "review-source-cell",
      title: t("review_source"),
      width: en ? 173 : 109,
      render: (_, r) => (
        <span className="review-source">
          {!r.wordlist.item_count || r.has_custom_words == null ? (
            "—"
          ) : r.has_custom_words ? (
            <>
              <FilePenLineIcon aria-hidden />
              {t("review_custom")}
            </>
          ) : (
            <>
              <BookOpenIcon aria-hidden />
              {t("review_platform_only")}
            </>
          )}
        </span>
      )
    },
    {
      key: "创建时间",
      title: t("created_at"),
      hidden: true,
      width: 151,
      render: (_, r) => <WordlistTime value={r.wordlist.created_at} />
    },
    {
      key: "更新时间",
      title: t("review_updated"),
      width: 138,
      render: (_, r) => <WordlistTime value={r.wordlist.updated_at} />
    },
    {
      key: "审核状态",
      title: t("review_state"),
      width: en ? 136 : 81,
      align: "center",
      render: (_, r) => <WordlistReviewState state={r.review_state} />
    },
    {
      key: "操作",
      title: t("actions"),
      width: en ? 85 : 60,
      align: "center",
      fixed: "right",
      render: (_, r) => {
        const review = canReview && r.review_state === "pending";
        return (
          <Button
            size="small"
            type="link"
            data-review-id={r.wordlist.id}
            aria-label={t(
              review ? "review_open_named" : "wordlist_view_named",
              { name: r.wordlist.name }
            )}
            onClick={() => onOpen(r)}
          >
            {t(review ? "review_open" : "view")}
          </Button>
        );
      }
    }
  ];
  const settings = useColumnSettings(
    tableId,
    columns.map((c) => ({
      key: String(c.key),
      label: String(c.title),
      visible: !c.hidden,
      fixed: c.fixed === "right" ? "right" : false
    }))
  );
  const visible = new Set(
    settings.columns.filter((c) => c.visible).map((c) => c.key)
  );
  const minWidth = columns.reduce(
    (sum, c) => sum + (visible.has(String(c.key)) ? Number(c.width) : 0),
    0
  );
  return (
    <div ref={host} className="wordlists-table">
      <AdminTable<AdminWordlist>
        tableId={tableId}
        columns={columns}
        rowKey={(r) => r.wordlist.id}
        rowClassName={(r) =>
          activeId === r.wordlist.id ? "ui-table-row-active" : ""
        }
        size="middle"
        tableLayout="fixed"
        dataSource={data.items}
        scroll={{ x: minWidth }}
        sticky={{ offsetHeader }}
        refreshing={refreshing}
        toolbar={
          <>
            <h2>{t("review_queue")}</h2>
            <span className="wordlists-total" role="status">
              {t("review_total", { count: data.pagination.total })}
            </span>
            {query.q && (
              <div className="wordlists-chips">
                <RemovableTag
                  label={query.q}
                  removeLabel={t("wordlist_remove_filter", { value: query.q })}
                  onRemove={onRemove}
                />
              </div>
            )}
          </>
        }
        locale={{
          emptyText: (
            <TableEmptyState
              message={t("no_pending_wordlists")}
              filtered={!!query.q || state !== "pending"}
              filteredMessage={
                query.q
                  ? t("wordlist_no_matches")
                  : t("review_no_state", { state: t(reviewKeys[state]) })
              }
              onResetFilters={reset}
            />
          )
        }}
        pagination={
          data.pagination.total
            ? {
                current: query.page,
                pageSize: query.page_size,
                total: data.pagination.total,
                showSizeChanger: true,
                pageSizeOptions: [20, 50, 100],
                onChange: (page, size) => {
                  onPage(page, size);
                  host.current?.scrollIntoView?.({ block: "start" });
                }
              }
            : false
        }
      />
    </div>
  );
}
