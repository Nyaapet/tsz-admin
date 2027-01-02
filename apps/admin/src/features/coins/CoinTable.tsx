import type { ReactNode } from "react";
import { Button, Skeleton } from "@nyaapet/ui/admin/display";
import type { TableColumnsType } from "@nyaapet/ui/admin/table";
import { AdminTable, type AdminTableProps } from "@/components/AdminTable";
import { useColumnSettings } from "@/components/useColumnSettings";
import { useManagementTableLayout } from "@/components/useManagementTableLayout";
import { TableEmptyState } from "@/components/TableEmptyState";
import { useCoinTranslation } from "./i18n";

export function CoinLoading({ history = false }: { history?: boolean }) {
  const { t } = useCoinTranslation();
  return (
    <div className="coins-loading" role="status" aria-label={t("loading")}>
      <h2>{t(history ? "history" : "results")}</h2>
      <div />
      {Array.from({ length: 7 }, (_, i) => (
        <Skeleton
          active
          title={false}
          paragraph={{ rows: history ? 8 : 6 }}
          key={i}
        />
      ))}
    </div>
  );
}
export function CoinTable<Row extends object>({
  history = false,
  items,
  total,
  current,
  refreshing,
  rowKey,
  active,
  makeColumns,
  onPage,
  filtered,
  onReset,
  filters
}: {
  history?: boolean;
  items: Row[];
  total: number;
  current: number;
  refreshing: boolean;
  rowKey: (row: Row) => string;
  active?: string;
  makeColumns: (compact: boolean, narrow: boolean) => TableColumnsType<Row>;
  onPage: (page: number) => void;
  filtered: boolean;
  onReset: () => void;
  filters?: ReactNode;
}) {
  const { t } = useCoinTranslation();
  const { host, width, offsetHeader, narrow } = useManagementTableLayout(650);
  const tableId =
    (history ? "coin-operations" : "coin-accounts") + (narrow ? "-narrow" : "");
  const columns = makeColumns(width > 0 && width <= 1100, narrow);
  return (
    <div ref={host} className="coins-table">
      <SizedTable<Row>
        key={tableId}
        tableId={tableId}
        rowKey={rowKey}
        rowClassName={(r) =>
          active === rowKey(r) ? "ui-table-row-active" : ""
        }
        columns={columns}
        size="middle"
        tableLayout="fixed"
        dataSource={items}
        sticky={{ offsetHeader }}
        refreshing={refreshing}
        toolbar={
          <>
            <h2>{t(history ? "history" : "results")}</h2>
            <span className="coins-muted" role="status">
              {t(history ? "total" : "account_count", { count: total })}
            </span>
            {filters}
          </>
        }
        locale={{
          emptyText: (
            <TableEmptyState
              message={t("no_operations")}
              filtered={filtered}
              filteredMessage={t(history ? "no_records" : "no_match")}
              onResetFilters={onReset}
            />
          )
        }}
        pagination={
          total
            ? {
                current,
                pageSize: 20,
                total,
                showSizeChanger: false,
                onChange: (p) => {
                  onPage(p);
                  host.current?.scrollIntoView?.({ block: "start" });
                }
              }
            : false
        }
      />
    </div>
  );
}
// 宽窄布局各自保存列偏好，测宽与表格随 tableId 一起重新挂载。
function SizedTable<Row extends object>({
  tableId,
  columns = [],
  ...props
}: AdminTableProps<Row>) {
  const prefs = useColumnSettings(
    tableId,
    columns.map((c) => ({
      key: String(c.key),
      label: String(c.title),
      visible: !c.hidden,
      fixed: c.fixed === "right" ? "right" : false
    }))
  );
  const min = columns.reduce(
    (sum, c) =>
      sum +
      (prefs.columns.some((x) => x.key === c.key && x.visible)
        ? Number(c.width)
        : 0),
    0
  );
  return (
    <AdminTable<Row>
      {...props}
      tableId={tableId}
      columns={columns}
      scroll={{ x: min }}
    />
  );
}
export function RowAction({
  onClick,
  children
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button type="link" size="small" onClick={onClick}>
      {children}
    </Button>
  );
}
