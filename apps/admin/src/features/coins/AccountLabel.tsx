import { HighlightedText } from "@nyaapet/ui/admin/controls";
import { Typography, Tag } from "@nyaapet/ui/admin/display";
import type { CoinAccount, ManualCoinOperation } from "@tsz/types";
import { useCoinTranslation } from "./i18n";

export function Identifier({
  value,
  short = false
}: {
  value: string;
  short?: boolean;
}) {
  return (
    <Typography.Text
      className="coins-id"
      title={value}
      copyable={{ text: value }}
    >
      {short && value.length > 16
        ? value.slice(0, 8) + "…" + value.slice(-4)
        : value}
    </Typography.Text>
  );
}
export function AccountLabel({
  name,
  id,
  type,
  fullId = false,
  query
}: {
  name?: string | null;
  id: string;
  type?: CoinAccount["owner_type"];
  fullId?: boolean;
  query?: string;
}) {
  const { t } = useCoinTranslation();
  return (
    <div className={"coins-cell" + (fullId ? " coins-full" : "")}>
      <strong title={name || undefined}>
        {name ? (
          <HighlightedText query={query}>{name}</HighlightedText>
        ) : (
          t("account_missing")
        )}
      </strong>
      <small>
        {type && <span>{t(type)}</span>}
        <Identifier value={id} short={!fullId} />
      </small>
    </div>
  );
}
export function WalletStatus({ row }: { row: CoinAccount }) {
  const { t } = useCoinTranslation();
  return row.status === "open" ? (
    <Tag color="success">{t("active")}</Tag>
  ) : row.status === "closed" ? (
    <Tag>{t("wallet_ended")}</Tag>
  ) : (
    <Tag color="warning">{t("wallet_paused")}</Tag>
  );
}
export function RecordStatus({ row }: { row: ManualCoinOperation }) {
  const { t } = useCoinTranslation();
  return row.reverses_operation_id ? (
    <Tag>{t("deducted")}</Tag>
  ) : row.reversed_by_operation_id ? (
    <Tag>{t("status_reversed")}</Tag>
  ) : (
    <Tag color="success">{t("status_credited")}</Tag>
  );
}
export function numberText(n: string) {
  return BigInt(n).toLocaleString("en-US");
}
export function Change({ value }: { value: string }) {
  return (
    <span className={value.startsWith("-") ? "coins-loss" : "coins-gain"}>
      {value.startsWith("-") ? "" : "+"}
      {numberText(value)}
    </span>
  );
}
