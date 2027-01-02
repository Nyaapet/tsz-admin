import dayjs from "dayjs";
import { useCallback, useEffect, useState } from "react";
import { hashKey, useQuery, useQueryClient } from "@tanstack/react-query";
import { LockKeyholeIcon, RotateCwIcon, SearchIcon } from "lucide-react";
import { FilterForm } from "@nyaapet/ui/admin/editor";
import {
  Alert,
  Button,
  Card,
  Flex,
  PageHeader,
  Result,
  RetryAlert
} from "@nyaapet/ui/admin/display";
import { Form, Input, Segmented } from "@nyaapet/ui/admin/forms";
import { Modal } from "@nyaapet/ui/admin/overlays";
import { useReloadProtection } from "@tsz/shared/recovery";
import { hasAdminPermission } from "@tsz/shared/auth";
import { HttpError } from "@tsz/api-client";
import type {
  AdminProfile,
  CoinAccount,
  CoinAccountsQuery,
  CoinOperationsQuery,
  ManualCoinOperation
} from "@tsz/types";
import { api, useAuthStore } from "@/lib/auth";
import { TableEmptyState } from "@/components/TableEmptyState";
import {
  CoinText,
  formatCoinAmount,
  useCoinTranslation,
  type CoinKey
} from "@/features/coins/i18n";
import { AccountTable } from "@/features/coins/AccountTable";
import { AccountDrawer } from "@/features/coins/AccountDrawer";
import { CoinLoading } from "@/features/coins/CoinTable";
import {
  OperationHistory,
  OperationFilters,
  type HistoryFilters
} from "@/features/coins/OperationHistory";
import { OperationDrawer } from "@/features/coins/OperationDrawer";
import { CoinConfirmation } from "@/features/coins/CoinConfirmation";
import {
  useCoinSubmission,
  type PendingCheck
} from "@/features/coins/useCoinSubmission";
import {
  creditRestriction,
  reverseRestriction,
  isForbidden,
  initialCredit,
  ownerOf,
  hasDraft,
  type Intent
} from "@/features/coins/model";
import "@/components/AccountList.css";
import "@/components/ManagementList.css";
import "@/features/coins/coins.css";

function Denied({ revoked = false }: { revoked?: boolean }) {
  const { t } = useCoinTranslation();
  return (
    <Flex vertical className="admin-list-page management-list">
      <PageHeader className="account-list-header" title={t("management")} />
      <Card>
        <Result
          status="403"
          title={t(revoked ? "revoked" : "no_access")}
          subTitle={t("access_help")}
        />
      </Card>
    </Flex>
  );
}
export function CoinsPage() {
  const profile = useAuthStore((s) => s.profile);
  if (!profile || !hasAdminPermission(profile, "coins.access"))
    return <Denied />;
  const credit = hasAdminPermission(profile, "coins.credit"),
    reverse = hasAdminPermission(profile, "coins.reverse");
  return (
    <Management
      key={JSON.stringify([profile.id, profile.role, credit, reverse])}
      profile={profile}
      readOnly={!credit && !reverse}
    />
  );
}

function Management({
  profile,
  readOnly
}: {
  profile: AdminProfile;
  readOnly: boolean;
}) {
  const { t } = useCoinTranslation();
  const client = useQueryClient();
  const [history, showHistory] = useState(false);
  const [accountForm] = Form.useForm<CoinAccountsQuery>();
  const [historyForm] = Form.useForm<HistoryFilters>();
  const [search, setSearch] = useState<CoinAccountsQuery>();
  const [filters, setFilters] = useState<CoinOperationsQuery>({});
  const [selected, select] = useState<string>();
  const [detailId, inspect] = useState<string>();
  const [issue, edit] = useState(false);
  const [draft, write] = useState(initialCredit);
  const [discard, warn] = useState(false);
  const [issued, setIssued] = useState<string>();
  const [notice, notify] = useState<{ name: string; amount: string }>();
  const [revoked, revoke] = useState(false);
  const [blocked, block] = useState<{
    kind: Intent["kind"];
    version: number;
  }>();
  const [accountDirty, mark] = useState(false);
  const deny = useCallback(() => revoke(true), []);
  const accounts = useQuery({
    retry: false,
    queryKey: ["admin-coins", "admin", profile.id, "accounts", search],
    enabled: !!search && !revoked,
    queryFn: ({ signal }) => api.coinManagement.accounts(search!, { signal })
  });
  const operations = useQuery({
    retry: false,
    queryKey: ["admin-coins", "admin", profile.id, "operations", filters],
    enabled: history && !revoked,
    queryFn: ({ signal }) =>
      api.coinManagement.operations(
        { ...filters, page_size: 20, include_names: true },
        { signal }
      )
  });
  const account = accounts.isSuccess
    ? accounts.data.items.find((r) => r.owner_id === selected)
    : undefined;
  const detail = operations.isSuccess
    ? operations.data.items.find((r) => r.id === detailId)
    : undefined;
  const denied =
    revoked || isForbidden(accounts.error) || isForbidden(operations.error);
  const submit = useCoinSubmission(saved);
  const { intent, pending, busy, error, close: closeConfirmation } = submit;
  const stale =
    !busy &&
    intent &&
    error === undefined &&
    (intent.kind === "reverse"
      ? !detail ||
        detail.id !== intent.record.id ||
        !!reverseRestriction(profile, detail)
      : !account ||
        account.owner_id !== intent.account.owner_id ||
        account.balance !== intent.account.balance ||
        !!creditRestriction(profile, account));
  const dirty = hasDraft(draft) || !!submit.reason.trim();
  useReloadProtection(
    "coin-operation",
    busy ? "saving" : dirty || intent || pending.length ? "dirty" : "clean"
  );
  useEffect(() => {
    if (denied) {
      revoke(true);
      client.removeQueries({ queryKey: ["admin-coins", "admin", profile.id] });
    }
  }, [client, denied, profile.id]);
  useEffect(() => {
    if (stale) closeConfirmation();
    if (!busy && !dirty && !intent) {
      if (operations.isError) inspect(undefined);
      if (accounts.isError) select(undefined);
    }
  }, [
    operations.isError,
    accounts.isError,
    stale,
    busy,
    dirty,
    intent,
    closeConfirmation
  ]);
  if (denied) return <Denied revoked />;
  const held =
    blocked?.version === profile.permission_version ? blocked.kind : undefined;
  function creditBlock(row: CoinAccount): CoinKey | undefined {
    return (
      creditRestriction(profile, row) ??
      (held === "credit"
        ? "no_credit"
        : pending.some(
              ({ intent: i }) =>
                i.kind === "credit" &&
                i.account.owner_id === row.owner_id &&
                i.account.owner_type === row.owner_type
            )
          ? "pending"
          : undefined)
    );
  }
  function reverseBlock(row: ManualCoinOperation): CoinKey | undefined {
    return (
      reverseRestriction(profile, row) ??
      (held === "reverse"
        ? "no_reverse"
        : pending.some(
              ({ intent: i }) => i.kind === "reverse" && i.record.id === row.id
            )
          ? "pending"
          : undefined)
    );
  }
  function close() {
    select(undefined);
    inspect(undefined);
    setIssued(undefined);
    edit(false);
    write(initialCredit);
    submit.setReason("");
    warn(false);
  }
  function requestClose() {
    if (!busy && !intent) {
      if (dirty) warn(true);
      else close();
    }
  }
  function open(row: CoinAccount, credit: boolean) {
    close();
    select(row.owner_id);
    edit(credit);
  }
  function saved(action: Intent) {
    if (action.kind === "credit") {
      write(initialCredit);
      edit(false);
      setIssued(action.body.amount);
      if (!selected || !account) {
        const target = {
          owner_type: action.account.owner_type,
          search: action.account.owner_id,
          page: 1
        };
        accountForm.setFieldsValue(target);
        setSearch(target);
        select(action.account.owner_id);
        showHistory(false);
      }
    } else {
      close();
      notify({
        name: action.record.owner_display_name || action.record.owner_id,
        amount: action.record.delta
      });
      setFilters((f) => ({ ...f, page: 1 }));
    }
  }
  function filter(query: CoinOperationsQuery) {
    inspect(undefined);
    notify(undefined);
    if (hashKey([filters]) === hashKey([query])) void operations.refetch();
    setFilters(query);
  }
  function resetHistory() {
    historyForm.resetFields();
    filter({});
  }
  function lookup() {
    if (!intent || busy) return;
    const target = ownerOf(intent);
    const query = {
      owner_type: target.owner_type,
      owner_search: target.owner_id,
      page: 1
    };
    submit.lookup(filters);
    close();
    historyForm.resetFields();
    historyForm.setFieldsValue(query);
    filter(query);
    showHistory(true);
    void client.invalidateQueries({
      queryKey: ["admin-coins", "admin", profile.id, "operations"]
    });
  }
  function resume(check: PendingCheck) {
    const pending = check.intent;
    close();
    if (pending.kind === "credit") {
      const { account: target, body } = pending;
      const q = {
        owner_type: target.owner_type,
        search: target.owner_id,
        page: 1
      };
      accountForm.setFieldsValue(q);
      setSearch(q);
      select(target.owner_id);
      edit(true);
      showHistory(false);
      write({
        category: body.category,
        amount: body.amount,
        event_id: body.event_id,
        reason: body.reason,
        evidence_ref: body.evidence_ref
      });
    } else {
      const original = check.filters;
      historyForm.resetFields();
      historyForm.setFieldsValue({
        ...original,
        time:
          original.created_from && original.created_to
            ? [dayjs(original.created_from), dayjs(original.created_to)]
            : null
      });
      filter(original);
      inspect(pending.record.id);
      submit.setReason(pending.body.reason);
      showHistory(true);
    }
    submit.resume(check);
  }
  const missingDetail = intent?.kind === "reverse" && !detail;
  function back() {
    if (busy || !intent) return;
    submit.close();
    if (isForbidden(error))
      block({ kind: intent.kind, version: profile.permission_version });
    if (
      missingDetail ||
      isForbidden(error) ||
      (error instanceof HttpError &&
        [
          "coin_wallet_unavailable",
          "coin_account_unavailable",
          "coin_source_conflict",
          "coin_reversal_invalid"
        ].includes(error.code ?? ""))
    ) {
      close();
      void client.invalidateQueries({ queryKey: ["admin-coins"] });
    }
  }
  function resetAccount() {
    accountForm.resetFields();
    mark(false);
    setSearch(undefined);
    close();
  }
  // 暂时读不到原目标时，保留草稿和 ID，只允许重新读取或明确放弃。
  const interrupted =
    dirty &&
    !intent &&
    !busy &&
    ((selected && !account) || (detailId && !detail));
  const refreshing = history ? operations.isRefetching : accounts.isRefetching;

  return (
    <Flex
      vertical
      className={
        "admin-list-page management-list coins-page " +
        (history ? "coins-history" : "coins-accounts")
      }
    >
      <PageHeader
        className="account-list-header"
        title={t("management")}
        actions={
          <Button
            icon={<RotateCwIcon />}
            disabled={!history && !search}
            loading={refreshing}
            onClick={() => {
              notify(undefined);
              void client.invalidateQueries({ queryKey: ["admin-coins"] });
            }}
          >
            {t("refresh")}
          </Button>
        }
      >
        <Segmented
          className="coins-mode"
          aria-label={t("management")}
          options={[
            { value: "accounts", label: t("accounts_tab") },
            { value: "history", label: t("history") }
          ]}
          value={history ? "history" : "accounts"}
          onChange={(v) => showHistory(v === "history")}
        />
        {readOnly && (
          <span className="coins-muted coins-inline">
            <LockKeyholeIcon size={14} />
            {t("read_only")}
          </span>
        )}
      </PageHeader>
      {history ? (
        <OperationFilters
          form={historyForm}
          filters={filters}
          submit={filter}
          reset={resetHistory}
        />
      ) : (
        <FilterForm
          form={accountForm}
          initialValues={{ owner_type: "user" }}
          onValuesChange={() => mark(true)}
          onFinish={(v) => {
            close();
            mark(false);
            const q = {
              owner_type: v.owner_type,
              search: v.search.trim(),
              page: 1
            };
            if (
              search?.owner_type === q.owner_type &&
              search.search === q.search &&
              search.page === 1
            )
              void accounts.refetch();
            setSearch(q);
          }}
          actions={
            <>
              <Button htmlType="submit" icon={<SearchIcon />}>
                {t("find")}
              </Button>
              <Button type="text" onClick={resetAccount}>
                {t("reset")}
              </Button>
            </>
          }
        >
          <Form.Item name="owner_type" label={t("owner_type")}>
            <Segmented
              variant="surface"
              aria-label={t("owner_type")}
              options={[
                { value: "user", label: t("user") },
                { value: "admin", label: t("admin") }
              ]}
            />
          </Form.Item>
          <Form.Item
            name="search"
            label={t("account_search")}
            rules={[
              {
                required: true,
                whitespace: true,
                message: <CoinText message="search_required" />
              }
            ]}
          >
            <Input
              allowClear
              maxLength={200}
              placeholder={t("search_placeholder")}
            />
          </Form.Item>
          {search && accountDirty && (
            <div role="status" className="coins-pending">
              {t("filter_changed")}
            </div>
          )}
        </FilterForm>
      )}
      <Card size="small" className="management-results">
        {pending.map((check) => {
          const pending = check.intent;
          const waiting =
            pending.kind === "credit" ? pending.body : pending.record;
          return (
            <Alert
              key={pending.body.idempotency_key}
              showIcon
              type="warning"
              title={t("pending")}
              description={
                <span className="coins-inline">
                  {pending.kind === "credit"
                    ? pending.account.display_name
                    : pending.record.owner_display_name ||
                      pending.record.owner_id}{" "}
                  · {waiting.event_id} ·{" "}
                  {formatCoinAmount(
                    pending.kind === "credit"
                      ? pending.body.amount
                      : "-" + pending.record.delta,
                    t
                  )}
                </span>
              }
              action={
                <Button onClick={() => resume(check)}>{t("resume")}</Button>
              }
            />
          );
        })}
        {issued && !account && !history && (
          <Alert
            showIcon
            type="success"
            title={t("credited_amount", {
              amount: formatCoinAmount(issued, t)
            })}
          />
        )}
        {notice && history && (
          <Alert
            showIcon
            type="success"
            title={t("reverse_amount", {
              name: notice.name,
              amount: formatCoinAmount(notice.amount, t)
            })}
            closable
            onClose={() => notify(undefined)}
          />
        )}
        {interrupted ? null : history ? (
          operations.isError ? (
            <RetryAlert
              showIcon
              title={t(
                operations.data ? "refresh_failed" : "operations_failed"
              )}
              retryLabel={t("retry")}
              onRetry={() => void operations.refetch()}
            />
          ) : operations.isPending ? (
            <CoinLoading history />
          ) : (
            <OperationHistory
              data={operations.data}
              filters={filters}
              form={historyForm}
              selected={detailId}
              refreshing={refreshing}
              submit={filter}
              reset={resetHistory}
              onOpen={(r) => {
                close();
                inspect(r.id);
              }}
            />
          )
        ) : !search ? (
          <div className="coins-initial">
            <h2>{t("results")}</h2>
            <TableEmptyState message={t("no_search")} />
          </div>
        ) : accounts.isError ? (
          <RetryAlert
            showIcon
            title={t("accounts_failed")}
            retryLabel={t("retry")}
            onRetry={() => void accounts.refetch()}
          />
        ) : accounts.isPending ? (
          <CoinLoading />
        ) : (
          <AccountTable
            data={accounts.data}
            search={search}
            refreshing={refreshing}
            selected={selected}
            onOpen={open}
            allowed={(p) => !creditBlock(p)}
            reset={resetAccount}
            onPage={(page) => setSearch({ ...search, page })}
          />
        )}
      </Card>
      {/* 回查时先展示原请求，延后挂载可能晚到的详情，避免两层弹窗争抢焦点。 */}
      {account && !submit.resumed && (
        <AccountDrawer
          key={account.owner_id + ":" + String(!!issued)}
          account={account}
          adminId={profile.id}
          issued={issued}
          restricted={creditBlock(account)}
          issue={issue}
          draft={draft}
          onChange={write}
          onMode={(v) => {
            if (v) setIssued(undefined);
            edit(v);
          }}
          onClose={requestClose}
          onDenied={deny}
          busy={busy}
          onReview={() => {
            if (!creditBlock(account) && !intent && !busy)
              submit.credit(account, draft);
          }}
        />
      )}
      {detail && !submit.resumed && (
        <OperationDrawer
          record={detail}
          restricted={reverseBlock(detail)}
          onClose={requestClose}
          busy={busy}
          onReverse={() => {
            if (!reverseBlock(detail) && !intent && !busy)
              submit.reverse(detail);
          }}
        />
      )}
      {intent && !stale && (
        <CoinConfirmation
          intent={intent}
          missingDetail={missingDetail}
          busy={busy}
          error={error}
          onConfirm={() => void submit.submit()}
          onBack={back}
          onCheck={lookup}
          editReason={submit.editReason}
        />
      )}
      {interrupted ? (
        <Modal
          open
          centered
          width={480}
          className="coins-confirm"
          title={t("draft_retained")}
          closable={false}
          mask={{ closable: false }}
          keyboard={false}
          okText={t("retry")}
          confirmLoading={refreshing}
          onOk={() => void (selected ? accounts : operations).refetch()}
          cancelText={t("discard")}
          onCancel={close}
          cancelButtonProps={{ danger: true, disabled: refreshing }}
        >
          {t(
            selected
              ? accounts.isError
                ? "accounts_failed"
                : "account_not_found"
              : operations.isError
                ? "refresh_failed"
                : "record_not_found"
          )}
        </Modal>
      ) : (
        discard && (
          <Modal
            centered
            open
            width={480}
            className="coins-confirm"
            title={t(detail ? "discard_reason" : "discard_credit")}
            onOk={close}
            onCancel={() => warn(false)}
            mask={{ closable: false }}
            okText={t("discard")}
            cancelText={t("continue")}
            okButtonProps={{ danger: true }}
          >
            {t("discard_note", {
              name:
                account?.display_name ||
                detail?.owner_display_name ||
                detail?.owner_id ||
                account?.owner_id
            })}
          </Modal>
        )
      )}
    </Flex>
  );
}
