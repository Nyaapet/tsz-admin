import { useId, useState } from "react";
import dayjs, { type Dayjs } from "dayjs";
import { SearchIcon } from "lucide-react";
import {
  DisclosureButton,
  HighlightedText,
  RemovableTag
} from "@nyaapet/ui/admin/controls";
import { FilterForm } from "@nyaapet/ui/admin/editor";
import { Button } from "@nyaapet/ui/admin/display";
import { DatePicker, Form, Input, Select } from "@nyaapet/ui/admin/forms";
import type {
  CoinOperationsQuery,
  ManualCoinOperation,
  ManualCoinOperationPage
} from "@tsz/types";
import { AccountLabel, Change, RecordStatus, numberText } from "./AccountLabel";
import { CoinTable, RowAction } from "./CoinTable";
import { coinSourceLabel, CoinText, useCoinTranslation } from "./i18n";

export type HistoryFilters = Pick<
  CoinOperationsQuery,
  "owner_type" | "owner_search" | "actor_search" | "source_type"
> & { time?: [Dayjs | null, Dayjs | null] | null };
type HistoryForm = ReturnType<typeof Form.useForm<HistoryFilters>>[0];
export function OperationFilters({
  form,
  filters,
  submit,
  reset
}: {
  form: HistoryForm;
  filters: CoinOperationsQuery;
  submit: (f: CoinOperationsQuery) => void;
  reset: () => void;
}) {
  const { t } = useCoinTranslation();
  const [more, setMore] = useState(false);
  const id = useId();
  const values = Form.useWatch([], form);
  const dirty =
    values &&
    ((values.owner_search?.trim() || undefined) !== filters.owner_search ||
      (values.actor_search?.trim() || undefined) !== filters.actor_search ||
      values.owner_type !== filters.owner_type ||
      values.source_type !== filters.source_type ||
      values.time?.[0]?.toISOString() !== filters.created_from ||
      values.time?.[1]?.toISOString() !== filters.created_to);
  return (
    <FilterForm
      form={form}
      onFinish={(v) =>
        submit({
          owner_search: v.owner_search?.trim() || undefined,
          actor_search: v.actor_search?.trim() || undefined,
          owner_type: v.owner_type,
          source_type: v.source_type,
          created_from: v.time?.[0]?.toISOString(),
          created_to: v.time?.[1]?.toISOString(),
          page: 1
        })
      }
      actions={
        <>
          <Button htmlType="submit" icon={<SearchIcon />}>
            {t("query")}
          </Button>
          <Button type="text" onClick={reset}>
            {t("reset")}
          </Button>
          <DisclosureButton
            expanded={more}
            onExpandedChange={setMore}
            controls={id}
            expandText={t("more_filters")}
            collapseText={t("fewer_filters")}
          />
        </>
      }
    >
      <Form.Item
        name="owner_search"
        label={t("account")}
        getValueProps={(value) => ({ value: value ?? "" })}
      >
        <Input
          allowClear
          maxLength={200}
          placeholder={t("owner_placeholder")}
        />
      </Form.Item>
      <Form.Item name="source_type" label={t("type")}>
        <Select
          allowClear
          placeholder={t("all_types")}
          options={["manual_purchase", "manual_reward", "manual_reversal"].map(
            (value) => ({ value, label: coinSourceLabel(value, t) })
          )}
        />
      </Form.Item>
      <Form.Item
        name="time"
        label={t("operation_time")}
        rules={[
          {
            validator: (_, value: HistoryFilters["time"]) =>
              !value ||
              (value[0]?.isValid() &&
                value[1]?.isValid() &&
                !value[0].isAfter(value[1]))
                ? Promise.resolve()
                : Promise.reject(<CoinText message="complete_time" />)
          }
        ]}
      >
        <DatePicker.RangePicker
          showTime
          onCalendarChange={(v) => {
            if (v && Boolean(v[0]) !== Boolean(v[1]))
              form.setFieldValue("time", v);
          }}
        />
      </Form.Item>
      <div
        id={id}
        className="coins-more"
        hidden={!more}
        inert={!more}
        aria-hidden={!more}
      >
        <Form.Item
          name="actor_search"
          label={t("actor")}
          getValueProps={(value) => ({ value: value ?? "" })}
        >
          <Input
            allowClear
            maxLength={200}
            placeholder={t("actor_placeholder")}
          />
        </Form.Item>
        <Form.Item name="owner_type" label={t("owner_type")}>
          <Select
            allowClear
            placeholder={t("all_accounts")}
            options={[
              { value: "user", label: t("user") },
              { value: "admin", label: t("admin") }
            ]}
          />
        </Form.Item>
      </div>
      {dirty && (
        <div className="coins-pending" role="status">
          {t("filter_changed")}
        </div>
      )}
    </FilterForm>
  );
}

export function OperationHistory({
  data,
  filters,
  form,
  selected,
  refreshing,
  submit,
  reset,
  onOpen
}: {
  data: ManualCoinOperationPage;
  filters: CoinOperationsQuery;
  form: HistoryForm;
  selected?: string;
  refreshing: boolean;
  submit: (f: CoinOperationsQuery) => void;
  reset: () => void;
  onOpen: (row: ManualCoinOperation) => void;
}) {
  const { t, i18n } = useCoinTranslation();
  const en = i18n.language.startsWith("en");
  const large = data.items.some(
    (r) => r.delta.length > 10 || r.balance_after.length > 10
  );
  const tags = (["actor_search", "owner_type"] as const).map((k) => {
    const label = t(k === "actor_search" ? "actor" : "owner_type");
    const value =
      k === "actor_search"
        ? filters.actor_search
        : filters.owner_type && t(filters.owner_type);
    return value ? (
      <RemovableTag
        key={k}
        label={label + " · " + value}
        removeLabel={t("remove", { label })}
        onRemove={() => {
          if (
            form.getFieldValue(k) === filters[k] ||
            (k === "actor_search" &&
              form.getFieldValue(k)?.trim() === filters[k])
          )
            form.setFieldValue(k, undefined);
          submit({ ...filters, [k]: undefined, page: 1 });
        }}
      />
    ) : null;
  });
  return (
    <CoinTable
      history
      items={data.items}
      current={filters.page ?? 1}
      total={data.pagination.total}
      filtered={
        !!(
          filters.owner_type ||
          filters.actor_search ||
          filters.owner_search ||
          filters.source_type ||
          filters.created_from ||
          filters.created_to
        )
      }
      active={selected}
      rowKey={(r) => r.id}
      refreshing={refreshing}
      onReset={reset}
      onPage={(page) => submit({ ...filters, page })}
      filters={tags}
      makeColumns={(compact, narrow) => [
        {
          key: "账号",
          title: t("account"),
          width: narrow ? 128 : en ? 215 : compact ? 176 : 182,
          render: (_, r) => (
            <AccountLabel
              name={r.owner_display_name}
              id={r.owner_id}
              type={narrow ? undefined : r.owner_type}
              query={filters.owner_search}
            />
          )
        },
        {
          key: "source_type",
          hidden: narrow,
          title: t("type"),
          width: en ? 153 : compact ? 79 : large ? 88 : 103,
          render: (_, r) => coinSourceLabel(r.source_type, t)
        },
        {
          key: "变动",
          title: t(narrow ? "change" : "change_coins"),
          align: "right",
          width: large ? 246 : narrow ? (en ? 142 : 100) : en ? 136 : 119,
          render: (_, r) => (
            <>
              <Change value={r.delta} />
              {narrow && (
                <div className="coins-muted">
                  {coinSourceLabel(r.source_type, t)}
                </div>
              )}
            </>
          )
        },
        {
          key: "balance_after",
          hidden: narrow,
          title: t("operation_balance"),
          align: "right",
          width: large ? 241 : en ? 165 : compact ? 94 : 108,
          render: (_, r) => numberText(r.balance_after)
        },
        {
          key: "reason",
          hidden: narrow,
          title: t("reason_ref"),
          className: "coins-reference",
          width: compact ? 148 : large ? 171 : 232,
          render: (_, r) => (
            <div className="coins-cell">
              <span title={r.reason}>{r.reason}</span>
              <small title={r.event_id}>
                {r.reverses_operation_id
                  ? t("original_short") +
                    " " +
                    r.reverses_operation_id.slice(0, 8) +
                    "…" +
                    r.reverses_operation_id.slice(-4)
                  : r.event_id}
              </small>
            </div>
          )
        },
        {
          key: "操作人",
          hidden: narrow,
          title: t("actor_time"),
          width: en ? 173 : compact ? 139 : large ? 147 : 164,
          render: (_, r) => (
            <div className="coins-cell">
              <span title={r.actor_display_name ?? r.actor_id}>
                <HighlightedText query={filters.actor_search}>
                  {r.actor_display_name || t("account_missing")}
                </HighlightedText>
              </span>
              <small
                title={new Date(r.created_at).toLocaleString(i18n.language)}
              >
                {dayjs(r.created_at).format("YYYY-MM-DD HH:mm")}
              </small>
            </div>
          )
        },
        {
          key: "created_at",
          title: t("operation_time"),
          hidden: true,
          width: 186,
          render: (_, r) => dayjs(r.created_at).format("YYYY-MM-DD HH:mm:ss")
        },
        {
          key: "状态",
          hidden: narrow,
          title: t("status"),
          align: "center",
          width: en ? 110 : compact ? 72 : large ? 76 : 88,
          render: (_, r) => <RecordStatus row={r} />
        },
        {
          key: "操作",
          title: t("action"),
          align: "center",
          fixed: "right",
          width: narrow
            ? en
              ? 84
              : 62
            : en
              ? 120
              : compact
                ? 80
                : large
                  ? 84
                  : 91,
          render: (_, r) => (
            <RowAction onClick={() => onOpen(r)}>
              {t(narrow ? "detail" : "view_details")}
            </RowAction>
          )
        }
      ]}
    />
  );
}
