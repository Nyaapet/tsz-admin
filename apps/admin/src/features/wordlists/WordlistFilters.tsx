import { SearchIcon } from "lucide-react";
import dayjs, { type Dayjs } from "dayjs";
import type { AdminWordlist, WordlistManagementQuery } from "@tsz/types";
import { FilterForm } from "@nyaapet/ui/admin/editor";
import { RemovableTag } from "@nyaapet/ui/admin/controls";
import { Button } from "@nyaapet/ui/admin/display";
import { DatePicker, Form, Input, Select } from "@nyaapet/ui/admin/forms";
import {
  useContentTranslation,
  type ContentKey
} from "@/features/content/i18n";

export type Filters = Pick<
  WordlistManagementQuery,
  "q" | "public" | "review_state" | "recommended"
> & {
  dates?: [Dayjs, Dayjs];
};
type FormState = ReturnType<typeof Form.useForm<Filters>>[0];
type FilterKey = keyof Filters;
export const reviewKeys: Record<AdminWordlist["review_state"], ContentKey> = {
  none: "not_applied",
  pending: "pending",
  approved: "review_approved",
  rejected: "review_rejected"
};
function normalize(values: Filters) {
  const range = values.dates;
  return {
    q: values.q?.trim() || undefined,
    public: values.public,
    review_state: values.review_state,
    recommended: values.recommended,
    created_from: range?.[0]?.startOf("day").toISOString(),
    created_before: range?.[1]?.add(1, "day").startOf("day").toISOString()
  };
}
export function useWordlistFilters(
  query: WordlistManagementQuery,
  update: (q: WordlistManagementQuery) => void
) {
  const { t } = useContentTranslation();
  const [form] = Form.useForm<Filters>();
  function apply(filters: WordlistManagementQuery) {
    update({ ...filters, page: 1, page_size: query.page_size });
  }
  function reset(resetSize: boolean) {
    form.resetFields();
    update({ page: 1, page_size: resetSize ? 20 : query.page_size });
  }
  const active: Partial<Record<FilterKey, string>> = {
    q: query.q,
    public:
      query.public === undefined
        ? undefined
        : t(query.public ? "public" : "private"),
    review_state: query.review_state
      ? t(reviewKeys[query.review_state])
      : undefined,
    recommended:
      query.recommended === undefined
        ? undefined
        : t(
            query.recommended
              ? "wordlist_recommended"
              : "wordlist_unrecommended"
          ),
    dates:
      query.created_from && query.created_before
        ? [
            dayjs(query.created_from),
            dayjs(query.created_before).subtract(1, "day")
          ]
            .map((d) => d.format("YYYY-MM-DD"))
            .join(" – ")
        : undefined
  };
  // 移除一个已提交的条件时，不将其他尚未搜索的输入提交给服务端。
  function remove(key: FilterKey) {
    const next = { ...query };
    if (key === "dates") {
      delete next.created_from;
      delete next.created_before;
    } else delete next[key];
    form.setFieldValue(key, key === "q" ? "" : undefined);
    apply(next);
  }
  const tags = (Object.keys(active) as FilterKey[]).flatMap((key) => {
    const value = active[key];
    return value
      ? [
          <RemovableTag
            key={key}
            label={value}
            removeLabel={t("wordlist_remove_filter", { value })}
            onRemove={() => remove(key)}
          />
        ]
      : [];
  });
  return {
    tags,
    resetFilters: () => reset(false),
    panel: (
      <FilterForm
        form={form}
        onFinish={(values: Filters) => apply(normalize(values))}
        actions={
          <>
            <Button htmlType="submit" icon={<SearchIcon />}>
              {t("search")}
            </Button>
            <Button type="text" onClick={() => reset(true)}>
              {t("reset")}
            </Button>
          </>
        }
      >
        <Form.Item
          name="q"
          label={t("keyword")}
          getValueProps={(value: string | undefined) => ({
            value: value ?? ""
          })}
        >
          <Input
            aria-label={t("search_wordlists")}
            maxLength={100}
            placeholder={t("wordlist_search_placeholder")}
            allowClear
          />
        </Form.Item>
        <Form.Item name="public" label={t("visibility")}>
          <Select
            aria-label={t("visibility")}
            allowClear
            placeholder={t("all")}
            options={[
              { value: true, label: t("public") },
              { value: false, label: t("private") }
            ]}
          />
        </Form.Item>
        <Form.Item name="review_state" label={t("review_state")}>
          <Select
            aria-label={t("review_state")}
            allowClear
            placeholder={t("all")}
            options={Object.entries(reviewKeys).map(([value, label]) => ({
              value,
              label: t(label)
            }))}
          />
        </Form.Item>
        <Form.Item name="recommended" label={t("recommended")}>
          <Select
            aria-label={t("recommended")}
            allowClear
            placeholder={t("all")}
            options={[
              { value: true, label: t("yes") },
              { value: false, label: t("no") }
            ]}
          />
        </Form.Item>
        <Form.Item name="dates" label={t("created_at")}>
          <DatePicker.RangePicker />
        </Form.Item>
        <PendingSearch form={form} query={query} />
      </FilterForm>
    )
  };
}
export function PendingSearch({
  form,
  query
}: {
  form: FormState;
  query: WordlistManagementQuery;
}) {
  const { t } = useContentTranslation();
  const values = Form.useWatch([], form);
  if (!values) return null;
  const draft = normalize(values);
  const changed = (Object.keys(draft) as (keyof typeof draft)[]).some(
    (key) => draft[key] !== query[key]
  );
  return changed ? (
    <div className="wordlists-pending" role="status">
      {t("wordlist_search_pending")}
    </div>
  ) : null;
}
