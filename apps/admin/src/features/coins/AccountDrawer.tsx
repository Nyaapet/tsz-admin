import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, RetryAlert, Skeleton } from "@nyaapet/ui/admin/display";
import { Input, Segmented } from "@nyaapet/ui/admin/forms";
import { Drawer } from "@nyaapet/ui/admin/overlays";
import { Pagination } from "@nyaapet/ui/admin/table";
import type { CoinAccount } from "@tsz/types";
import { api } from "@/lib/auth";
import { EntriesTable } from "./EntriesTable";
import { Identifier, WalletStatus, numberText } from "./AccountLabel";
import {
  isForbidden,
  creditErrors,
  expectedBalance,
  hasDraft,
  type CreditDraft
} from "./model";
import { formatCoinAmount, useCoinTranslation, type CoinKey } from "./i18n";

type Props = {
  adminId: string;
  account: CoinAccount;
  restricted?: CoinKey;
  issued?: string;
  issue: boolean;
  draft: CreditDraft;
  onChange: (v: CreditDraft) => void;
  onMode: (v: boolean) => void;
  onReview: () => void;
  onClose: () => void;
  onDenied: () => void;
  busy: boolean;
};
export function AccountDrawer({
  adminId,
  account: p,
  restricted,
  issued,
  issue,
  draft,
  onChange,
  onMode,
  onReview,
  onClose,
  onDenied,
  busy
}: Props) {
  const { t } = useCoinTranslation();
  const [page, setPage] = useState(1);
  const [snapshot, setSnapshot] = useState<string>();
  const [checked, check] = useState(false);
  const entries = useQuery({
    retry: false,
    queryKey: [
      "admin-coins",
      "admin",
      adminId,
      "entries",
      p.owner_type,
      p.owner_id,
      page,
      snapshot
    ],
    queryFn: ({ signal }) =>
      api.coinManagement.entries(
        p.owner_type,
        p.owner_id,
        { page, page_size: 20, snapshot },
        { signal }
      ),
    refetchOnMount: "always"
  });
  const denied = isForbidden(entries.error);
  useEffect(() => {
    if (denied) onDenied();
  }, [denied, onDenied]);
  if (denied) return null;
  const editing = issue && !restricted;
  const expected = expectedBalance(p.balance, draft.amount);
  const errors = creditErrors(draft, p.balance);
  const total = entries.data?.pagination.total ?? 0;
  const move = (n: number) => {
    setSnapshot(entries.data?.snapshot);
    setPage(n);
  };
  function review() {
    check(true);
    const first = Object.keys(errors)[0];
    if (first) {
      document.getElementById("coins-" + first)?.focus();
      return;
    }
    onReview();
  }
  function field(
    k: "amount" | "event_id" | "reason" | "evidence_ref",
    label: CoinKey,
    placeholder: CoinKey,
    limit?: number,
    help?: CoinKey
  ) {
    const error = checked && errors[k];
    const id = "coins-" + k;
    const props = {
      id,
      "aria-label": t(label),
      value: draft[k] ?? "",
      placeholder: t(placeholder),
      maxLength: k === "amount" ? undefined : limit,
      "aria-required": k !== "evidence_ref",
      "aria-invalid": !!error,
      "aria-describedby": id + "-info",
      status: error ? ("error" as const) : undefined,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
      ) => onChange({ ...draft, [k]: e.target.value })
    };
    return (
      <div className="coins-field">
        <label htmlFor={id}>
          {t(label)}
          {k === "reason" && (
            <small aria-hidden>
              {draft.reason.length} / {limit}
            </small>
          )}
        </label>
        {k === "reason" ? (
          <Input.TextArea {...props} rows={3} />
        ) : (
          <Input
            {...props}
            inputMode={k === "amount" ? "numeric" : undefined}
            suffix={k === "amount" ? t("coins") : undefined}
          />
        )}
        <span
          className={error ? "coins-warning" : "coins-help"}
          id={id + "-info"}
          role={error ? "alert" : undefined}
        >
          {error ? t(error) : help ? t(help) : null}
        </span>
      </div>
    );
  }
  return (
    <Drawer
      open
      size={800}
      rootClassName="coins-drawer"
      closable={!busy}
      onClose={onClose}
      title={
        <div className="coins-inline">
          <span>{p.display_name || t("account_missing")}</span>
          <span className="coins-muted">{t(p.owner_type)}</span>
          <WalletStatus row={p} />
        </div>
      }
      footer={
        editing ? (
          <div className="coins-between">
            <div className="coins-inline coins-muted" aria-live="polite">
              <span>{t("expected")}</span>{" "}
              <strong>{expected ? numberText(expected) : "—"}</strong>
              {t("coins")}
            </div>
            <div className="coins-actions">
              <Button onClick={onClose}>{t("cancel")}</Button>
              <Button type="primary" onClick={review}>
                {t("review_credit")}
              </Button>
            </div>
          </div>
        ) : entries.isSuccess && total > 20 ? (
          <div className="coins-between">
            <span className="coins-muted">{t("total", { count: total })}</span>
            <Pagination
              current={page}
              pageSize={20}
              total={total}
              showSizeChanger={false}
              onChange={move}
              size="small"
            />
          </div>
        ) : null
      }
    >
      <div className="coins-between coins-summary">
        <div>
          <div className="coins-muted">{t("account_id")}</div>
          <Identifier value={p.owner_id} />
        </div>
        {issued && busy ? (
          <span className="coins-muted" role="status">
            {t("wallet_loading")}
          </span>
        ) : (
          <div>
            <div className="coins-muted">{t("current")}</div>
            <strong>{numberText(p.balance)}</strong>
          </div>
        )}
      </div>
      {issued && !editing && (
        <Alert
          type="success"
          showIcon
          title={t("credited_amount", { amount: formatCoinAmount(issued, t) })}
        />
      )}
      {restricted ? (
        <Alert
          type={
            p.status !== "open" || p.account_status !== "active"
              ? "warning"
              : "info"
          }
          showIcon
          title={t(restricted)}
        />
      ) : (
        <div className="coins-inline coins-switch">
          <Segmented
            aria-label={t("selected")}
            disabled={busy}
            value={editing ? "credit" : "entries"}
            onChange={(v) => onMode(v === "credit")}
            options={[
              { value: "entries", label: t("entries") },
              { value: "credit", label: t("issue_tab") }
            ]}
          />
          {!editing && hasDraft(draft) && (
            <span className="coins-muted">{t("draft")}</span>
          )}
        </div>
      )}
      {editing ? (
        <form
          className="coins-form"
          onSubmit={(e) => {
            e.preventDefault();
            review();
          }}
        >
          <div className="coins-pair">
            <div className="coins-field">
              <label id="coins-category">{t("credit_type")}</label>
              <Segmented<CreditDraft["category"]>
                variant="surface"
                aria-labelledby="coins-category"
                value={draft.category}
                options={[
                  { label: t("manual_purchase"), value: "purchase" },
                  { label: t("manual_reward"), value: "reward" }
                ]}
                onChange={(category) => onChange({ ...draft, category })}
              />
            </div>
            {field("amount", "amount", "positive_required")}
          </div>
          {field(
            "event_id",
            "event_id",
            draft.category === "purchase" ? "purchase_help" : "reward_help",
            200,
            "event_help"
          )}
          {field("reason", "credit_reason", "reason_help", 1000)}
          {field(
            "evidence_ref",
            "evidence_optional",
            "evidence",
            500,
            "evidence_help"
          )}
        </form>
      ) : entries.isError ? (
        <RetryAlert
          showIcon
          title={t("entries_failed")}
          description={t("entries_retry")}
          onRetry={() => void entries.refetch()}
          retryLabel={t("retry")}
        />
      ) : entries.isPending ? (
        <Skeleton active title={false} paragraph={{ rows: 6 }} />
      ) : (
        <EntriesTable
          management
          data={entries.data}
          loading={entries.isFetching}
          onPage={move}
        />
      )}
    </Drawer>
  );
}
