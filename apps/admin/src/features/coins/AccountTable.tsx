import type {
  CoinAccount,
  CoinAccountPage,
  CoinAccountsQuery
} from "@tsz/types";
import { AccountLabel, numberText, WalletStatus } from "./AccountLabel";
import { CoinTable, RowAction } from "./CoinTable";
import { useCoinTranslation } from "./i18n";
export function AccountTable({
  data,
  search,
  selected,
  refreshing,
  onPage,
  reset,
  onOpen,
  allowed
}: {
  data: CoinAccountPage;
  search: CoinAccountsQuery;
  selected?: string;
  refreshing: boolean;
  onPage: (page: number) => void;
  reset: () => void;
  onOpen: (row: CoinAccount, issue: boolean) => void;
  allowed: (row: CoinAccount) => boolean;
}) {
  const { t, i18n } = useCoinTranslation();
  const en = i18n.language.startsWith("en");
  const large = data.items.some((r) => r.balance.length > 10);
  return (
    <CoinTable
      items={data.items}
      total={data.pagination.total}
      current={search.page ?? 1}
      active={selected}
      refreshing={refreshing}
      rowKey={(r) => r.owner_id}
      onPage={onPage}
      filtered
      onReset={reset}
      makeColumns={(compact, narrow) => [
        {
          key: "账号",
          title: t("account"),
          width: narrow ? 128 : compact ? 180 : 235,
          render: (_, r) => (
            <AccountLabel
              id={r.owner_id}
              name={r.display_name}
              query={search.search}
            />
          )
        },
        {
          key: "owner_type",
          hidden: narrow,
          title: t("owner_type"),
          width: en ? 148 : compact ? 95 : 124,
          render: (_, r) => t(r.owner_type)
        },
        {
          key: "balance",
          title: t(narrow ? "balance" : "balance_coins"),
          width: large ? 245 : narrow ? 108 : compact ? 138 : 160,
          align: "right",
          render: (_, r) => (
            <>
              <strong>{numberText(r.balance)}</strong>
              {narrow && (
                <div className="coins-muted">
                  {r.account_status !== "active"
                    ? t("unavailable")
                    : t(
                        r.status === "open"
                          ? "active"
                          : r.status === "closed"
                            ? "wallet_ended"
                            : "wallet_paused"
                      )}
                </div>
              )}
            </>
          )
        },
        {
          key: "account_status",
          hidden: narrow,
          title: t("account_status"),
          width: en ? 150 : compact ? 115 : 132,
          align: "center",
          render: (_, r) => (
            <span
              className={
                "coins-dot" + (r.account_status === "active" ? "" : " inactive")
              }
            >
              {t(r.account_status === "active" ? "active" : "unavailable")}
            </span>
          )
        },
        {
          key: "状态",
          hidden: narrow,
          title: t("wallet_status"),
          width: compact ? 116 : 132,
          align: "center",
          render: (_, r) => <WalletStatus row={r} />
        },
        {
          key: "操作",
          title: t("action"),
          width: narrow ? (en ? 84 : 62) : en ? 228 : compact ? 156 : 169,
          fixed: "right",
          render: (_, r) =>
            narrow ? (
              <RowAction onClick={() => onOpen(r, false)}>
                {t("view")}
              </RowAction>
            ) : (
              <div className="coins-row-actions">
                <RowAction onClick={() => onOpen(r, false)}>
                  {t("entries")}
                </RowAction>
                {allowed(r) && (
                  <RowAction onClick={() => onOpen(r, true)}>
                    {t("issue")}
                  </RowAction>
                )}
              </div>
            )
        }
      ]}
    />
  );
}
