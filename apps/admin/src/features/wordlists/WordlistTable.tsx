import { WordlistActions, type WordlistAction } from "./WordlistActions";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AdminWordlist, AdminWordlistPage } from "@tsz/types";
import { Tag } from "@tsz/ui/admin/display";
import { Switch } from "@tsz/ui/admin/forms";
import { Tooltip } from "@tsz/ui/admin/overlays";
import type { TableColumnsType } from "@tsz/ui/admin/table";
import { AdminTable } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { useColumnSettings } from "@/components/useColumnSettings";
import { useContentTranslation } from "@/features/content/i18n";
import {
  WordlistId,
  WordlistVisibility,
  WordlistTime,
  WordlistReviewState
} from "./WordlistSummary";

interface Props {
  data: AdminWordlistPage;
  refreshing: boolean;
  tags: ReactNode[];
  resetFilters: () => void;
  page: number;
  pageSize: number;
  onPageChange: (page: number, size: number) => void;
  canRecommend: boolean;
  busy: string | null;
  onRecommend: (row: AdminWordlist, checked: boolean) => void;
  activeId?: string;
  canVisibility: boolean;
  canDelete: boolean;
  onView: (row: AdminWordlist) => void;
  onAction: (action: WordlistAction) => void;
}

function useTableLayout() {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [offsetHeader, setOffset] = useState(0);
  useLayoutEffect(() => {
    const root = host.current!;
    const topbar = root
      .closest(".console-shell")
      ?.querySelector<HTMLElement>(".console-topbar");
    const tools = root.querySelector<HTMLElement>(".admin-table-toolbar")!;
    const measure = () => {
      const offset = topbar?.offsetHeight ?? 0;
      tools.style.setProperty("--wordlists-top", offset + "px");
      setOffset(offset + tools.offsetHeight);
      setWidth(root.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(tools);
    if (topbar) observer.observe(topbar);
    return () => observer.disconnect();
  }, []);
  return { host, width, offsetHeader };
}
export function WordlistTable({
  data,
  refreshing,
  tags,
  resetFilters,
  page,
  pageSize,
  onPageChange,
  canRecommend,
  busy,
  onRecommend,
  activeId,
  canVisibility,
  canDelete,
  onView,
  onAction
}: Props) {
  const { t, i18n } = useContentTranslation();
  const { host, width, offsetHeader } = useTableLayout();
  const [openRow, setOpenRow] = useState<string | null>(null);
  const compact = width > 0 && width < 1170;
  const hideStats = width > 0 && width < 932;
  const english = i18n.language.startsWith("en");
  const size = (regular: number, narrow: number, minEnglish = 0) =>
    Math.max(compact ? narrow : regular, english ? minEnglish : 0);
  const number = (value?: number) =>
    value?.toLocaleString(i18n.language) ?? "—";
  const columns: TableColumnsType<AdminWordlist> = [
    {
      key: "词表名称",
      title: t("wordlist_name"),
      width: size(230, 190),
      render: (_, r) => (
        <div className="wordlists-cell">
          <span className="wordlists-title" title={r.wordlist.name}>
            {r.wordlist.name}
          </span>
          {!visible.has("ID") && <WordlistId id={r.wordlist.id} />}
        </div>
      )
    },
    {
      key: "ID",
      title: "ID",
      width: 116,
      hidden: true,
      render: (_, r) => <WordlistId id={r.wordlist.id} />
    },
    {
      key: "创建人",
      title: t("creator"),
      width: size(160, 138),
      render: (_, r) => (
        <div className="wordlists-cell">
          <div className="wordlists-creator">
            <span title={r.wordlist.owner_name}>{r.wordlist.owner_name}</span>
            {r.wordlist.owner_user_id === null && <Tag>{t("platform")}</Tag>}
          </div>
          {!visible.has("创建时间") && (
            <WordlistTime value={r.wordlist.created_at} />
          )}
        </div>
      )
    },
    {
      key: "创建时间",
      title: t("created_at"),
      width: 164,
      hidden: true,
      render: (_, r) => <WordlistTime value={r.wordlist.created_at} />
    },
    {
      key: "词条数量",
      title: t("wordlist_entry_count"),
      width: size(98, 83, 118),
      align: "right",
      render: (_, r) => (
        <div className="wordlists-cell wordlists-count">
          <span>{number(r.wordlist.item_count)}</span>
          {!visible.has("含自定义词") && r.has_custom_words !== false && (
            <small>
              {t(
                r.has_custom_words
                  ? "has_custom_words"
                  : "wordlist_unknown_custom"
              )}
            </small>
          )}
        </div>
      )
    },
    {
      key: "含自定义词",
      title: t("has_custom_words"),
      width: english ? 178 : 116,
      hidden: true,
      render: (_, r) =>
        r.has_custom_words === undefined
          ? "—"
          : t(r.has_custom_words ? "yes" : "no")
    },
    {
      key: "点赞量",
      title: t("likes"),
      width: size(78, 55),
      align: "right",
      hidden: hideStats,
      render: (_, r) => number(r.like_count)
    },
    {
      key: "收藏量",
      title: t("favourites"),
      width: size(78, 55, 96),
      align: "right",
      hidden: hideStats,
      render: (_, r) => number(r.favorite_count)
    },
    {
      key: "tip_amount",
      title: t("tips"),
      width: size(78, 55),
      align: "right",
      hidden: hideStats,
      render: (_, r) => (
        <span className="wordlists-tips" title={r.tip_amount}>
          {r.tip_amount}
        </span>
      )
    },
    {
      key: "公开状态",
      title: t("visibility"),
      width: size(102, 81, 100),
      align: "center",
      render: (_, r) => <WordlistVisibility row={r} />
    },
    {
      key: "审核状态",
      title: t("review_state"),
      width: size(106, 86, 135),
      align: "center",
      render: (_, r) => <WordlistReviewState state={r.review_state} />
    },
    {
      key: "是否推荐",
      title: t("wordlist_recommend"),
      width: size(84, 68, 112),
      align: "center",
      render: (_, r) => {
        const reason = !canRecommend
          ? t("wordlist_recommend_denied")
          : r.wordlist.state !== "published"
            ? t("recommend_public_only")
            : undefined;
        return (
          <Tooltip title={reason}>
            <span tabIndex={reason ? 0 : undefined} aria-label={reason}>
              <Switch
                aria-label={t("recommend_named", { name: r.wordlist.name })}
                checked={r.recommended}
                disabled={!!reason || !!busy}
                loading={!activeId && busy === r.wordlist.id}
                onChange={(checked) => {
                  setOpenRow(null);
                  onRecommend(r, checked);
                }}
              />
            </span>
          </Tooltip>
        );
      }
    },
    {
      key: "操作",
      title: t("actions"),
      fixed: "right",
      width: size(148, 121, 148),
      render: (_, r) => (
        <WordlistActions
          row={r}
          open={openRow === r.wordlist.id}
          locked={!!busy || !!activeId}
          canVisibility={canVisibility}
          canDelete={canDelete}
          onView={(row) => {
            setOpenRow(null);
            onView(row);
          }}
          onAction={(action) => {
            setOpenRow(null);
            onAction(action);
          }}
          onOpenChange={(next) => {
            if (next && (busy || activeId)) return;
            // 上一行延迟到达的离开事件不能关闭下一行的菜单。
            setOpenRow((previous) =>
              next
                ? r.wordlist.id
                : previous === r.wordlist.id
                  ? null
                  : previous
            );
          }}
        />
      )
    }
  ];
  // 与 AdminTable 共用列偏好，独立列可见时省去主列下方的重复信息。
  const prefs = useColumnSettings(
    "wordlists",
    columns.map((c) => ({
      key: String(c.key),
      label: String(c.title),
      visible: !c.hidden,
      fixed: c.fixed === "right" ? "right" : false
    }))
  );
  const visible = new Set(
    prefs.columns.filter((c) => c.visible).map((c) => c.key)
  );
  const minWidth = columns.reduce(
    (sum, c) => sum + (visible.has(String(c.key)) ? Number(c.width) : 0),
    0
  );
  const filtered = tags.length > 0;
  return (
    <div ref={host} className="wordlists-table">
      <AdminTable<AdminWordlist>
        tableId="wordlists"
        size="middle"
        tableLayout="fixed"
        rowKey={(r) => r.wordlist.id}
        rowClassName={(r) =>
          r.wordlist.id === (activeId ?? openRow) ? "ui-table-row-active" : ""
        }
        toolbar={
          <>
            <h2>{t("wordlist_results")}</h2>
            <span role="status" className="wordlists-total">
              {filtered && t("wordlist_filtered") + " "}
              {t("wordlist_total", { count: data.pagination.total })}
            </span>
            {filtered && <div className="wordlists-chips">{tags}</div>}
          </>
        }
        dataSource={data.items}
        columns={columns}
        refreshing={refreshing}
        scroll={{ x: minWidth }}
        sticky={{ offsetHeader }}
        locale={{
          emptyText: (
            <TableEmptyState
              message={t("no_wordlists")}
              filtered={filtered}
              filteredMessage={t("wordlist_no_matches")}
              onResetFilters={resetFilters}
            />
          )
        }}
        pagination={
          data.pagination.total
            ? {
                current: page,
                pageSize,
                total: data.pagination.total,
                showSizeChanger: true,
                pageSizeOptions: [20, 50, 100],
                onChange: onPageChange
              }
            : false
        }
      />
    </div>
  );
}
