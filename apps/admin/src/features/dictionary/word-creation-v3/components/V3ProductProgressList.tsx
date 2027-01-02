import { ProgressChecklist } from "@nyaapet/ui/admin/editor";
import { useWorkspaceTranslation } from "@/features/dictionary/i18n/workspace";

import { EmptyState, Typography } from "@nyaapet/ui/admin/display";
import { type ReactNode } from "react";
import type { V3ProductProgressDetail } from "../readiness";

export interface V3ProductProgressListRow {
  key: string;
  index: number;
  label: string;
  completed: boolean;
  value: ReactNode;
  details?: readonly V3ProductProgressDetail[];
  statusDescription?: string;
}

/**
 * 左栏「完成情况」列表默认在完成项显示打勾，未完成项显示序号，右侧计数不带底色。
 * step1 与向导内各步共用本组件——两边各自渲染时样式会跟着 `v3-product-progress-list`
 * 挂没挂而分叉（右侧计数有无灰底就是这么来的）。
 *
 * 点行只展开/收起该行的明细，默认全部收起；这里不做跳转，纯粹是一份可查看的清单。
 */
export function V3ProductProgressList({
  currentKey,
  showCompletionIcon = true,
  rows
}: {
  currentKey?: string;
  showCompletionIcon?: boolean;
  rows: readonly V3ProductProgressListRow[];
}) {
  const { t } = useWorkspaceTranslation();

  return (
    <ProgressChecklist
      currentKey={currentKey}
      showCompletionIcon={showCompletionIcon}
      labels={{
        summary: (label) => t("progress_summary", { label }),
        toggle: (label, expanded) =>
          t(expanded ? "progress_collapse" : "progress_expand", { label }),
        complete: (label) => t("progress_complete", { label })
      }}
      items={rows.map((row) => ({
        ...row,
        value: !(
          showCompletionIcon &&
          row.completed &&
          row.value === "完成"
        ) && (
          <Typography.Text type="secondary">
            {typeof row.value === "number"
              ? t("item_count", { count: row.value })
              : row.value === "完成"
                ? t("progress_done")
                : row.value === "未完成"
                  ? t("progress_pending")
                  : row.value}
          </Typography.Text>
        ),
        details: row.details
          ? () => {
              if (!row.details) return null;
              return (
                <ul className="v3-product-progress-details">
                  {row.details.length === 0 ? (
                    <li>
                      <EmptyState>{t("not_added")}</EmptyState>
                    </li>
                  ) : (
                    row.details.map((detail, index) => (
                      <li key={detail.key} data-pending={detail.pending}>
                        <div className="v3-product-progress-detail">
                          {row.key === "meaning_groups" && (
                            <span className="v3-product-progress-ordinal">
                              {index + 1}.
                            </span>
                          )}
                          {detail.dialect && (
                            <span
                              className={`dialect-dot dialect-dot-${detail.dialect}`}
                            />
                          )}
                          <span
                            className="v3-product-progress-text"
                            title={detail.label}
                          >
                            {detail.label}
                          </span>
                          {detail.count !== undefined && (
                            <span>
                              {t("item_count", { count: detail.count })}
                            </span>
                          )}
                        </div>
                        {detail.items && detail.items.length > 0 && (
                          <ol className="v3-product-progress-items">
                            {detail.items.map((item) => (
                              <li key={item.key} data-pending={item.pending}>
                                <span
                                  className="v3-product-progress-text"
                                  title={item.label}
                                >
                                  {item.label}
                                </span>
                              </li>
                            ))}
                          </ol>
                        )}
                      </li>
                    ))
                  )}
                </ul>
              );
            }
          : undefined
      }))}
    />
  );
}
