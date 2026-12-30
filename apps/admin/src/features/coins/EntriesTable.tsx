import {
  useCoinTranslation,
  formatCoinAmount,
  coinSourceLabel
} from "@/features/coins/i18n";
import { AdminTable as Table } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";

import { useCompactAccountTable } from "@/components/AccountList";
import { Change, numberText } from "./AccountLabel";
import type { CoinEntryPage } from "@tsz/types";
export function EntriesTable({
  data,
  loading,
  onPage,
  management = false
}: {
  data?: CoinEntryPage;
  loading: boolean;
  management?: boolean;
  onPage: (page: number) => void;
}) {
  const { t } = useCoinTranslation();
  const compact = useCompactAccountTable(639);
  const narrow = management && compact;
  return (
    <Table
      tableId={narrow ? "coin-entries-narrow" : "coin-entries"}
      toolbar={
        management ? (
          <>
            <h3>{t("ledger")}</h3>
            <span className="coins-muted">
              {t("total", { count: data?.pagination.total ?? 0 })}
            </span>
          </>
        ) : undefined
      }
      locale={{ emptyText: <TableEmptyState message={t("no_entries")} /> }}
      rowKey="id"
      loading={loading && !data}
      refreshing={loading && !!data}
      dataSource={data?.items}
      scroll={{ x: narrow ? 286 : 620 }}
      pagination={
        management
          ? false
          : {
              current: data?.pagination.page ?? 1,
              pageSize: 20,
              total: data?.pagination.total ?? 0,
              showSizeChanger: false,
              onChange: onPage
            }
      }
      columns={[
        {
          title: t("time"),
          hidden: narrow,
          dataIndex: "created_at",
          render: (v: string) => new Date(v).toLocaleString("zh-CN")
        },
        {
          title: t("source"),
          dataIndex: "source_type",
          render: (v: string, row) =>
            narrow ? (
              <div className="coins-cell">
                <span>{coinSourceLabel(v, t, "coin_entry")}</span>
                <small>
                  {new Date(row.created_at).toLocaleString("zh-CN")}
                </small>
              </div>
            ) : (
              coinSourceLabel(v, t, "coin_entry")
            )
        },
        {
          title: t(management && !narrow ? "change_coins" : "change"),
          align: management ? "right" : undefined,
          dataIndex: "delta",
          render: (v: string) =>
            management ? (
              <Change value={v} />
            ) : (
              `${v.startsWith("-") ? "" : "+"}${formatCoinAmount(v, t)}`
            )
        },
        {
          title: t(narrow ? "balance" : "balance_after"),
          align: management ? "right" : undefined,
          dataIndex: "balance_after",
          render: (v: string) =>
            management ? numberText(v) : formatCoinAmount(v, t)
        }
      ]}
    />
  );
}
