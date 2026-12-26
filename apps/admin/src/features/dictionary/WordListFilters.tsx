import { FilterChip, RemovableTag } from "@tsz/ui/admin/controls";
import { SearchFilters } from "@tsz/ui/admin/editor";
import dayjs from "dayjs";
import { Button, Card } from "@tsz/ui/admin/display";
import {
  DatePicker,
  Form,
  Input,
  Segmented,
  Select
} from "@tsz/ui/admin/forms";
import {
  CalendarDaysIcon,
  SquarePenIcon,
  UserRoundIcon,
  SearchIcon
} from "lucide-react";
import type { AdminWordKind } from "@tsz/types";
import { CEFR_OPTIONS } from "./labels";
import { useLexiconListTranslation } from "./i18n/list";
import type { WordFilterValues } from "./listQuery";
const { RangePicker } = DatePicker;
const beijingDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai"
});
const instantFilterFields: (keyof WordFilterValues)[] = [
  "level",
  "pos",
  "updatedBy",
  "kind",
  "createdBy"
];
interface Options {
  value: string;
  label: string;
}
interface QueryState {
  isError: boolean;
  isPending: boolean;
  refetch: () => unknown;
}
function PendingSearch({ filters }: { filters: WordFilterValues }) {
  const { t } = useLexiconListTranslation();
  const form = Form.useFormInstance<WordFilterValues>();
  const values = Form.useWatch([], form);
  const pending =
    values &&
    ((values.headword?.trim() || undefined) !==
      (filters.headword ?? filters.keyword) ||
      (values.gloss?.trim() || undefined) !== filters.gloss ||
      [0, 1].some(
        (i) =>
          values.range?.[i]?.format("YYYY-MM-DD") !==
          filters.range?.[i]?.format("YYYY-MM-DD")
      ));
  return (
    <div role="status" className="lexicon-pending-search">
      {pending && t("next_search_pending")}
    </div>
  );
}

export function WordListFilters({
  form,
  filters,
  applyFilters,
  applyInstantFilters,
  trashMode,
  advancedExpanded,
  setAdvancedExpanded,
  advancedPanelId,
  kindOptions,
  partOfSpeechOptions,
  partOfSpeechCatalog,
  creators,
  currentAdminId,
  creatorOptions: creatorsList,
  updaters,
  updaterOptions: updatersList = [],
  showLevel = true,
  kindLabel,
  posDisplayName,
  languages
}: {
  form: ReturnType<typeof Form.useForm<WordFilterValues>>[0];
  filters: WordFilterValues;
  applyFilters: (values: WordFilterValues) => void;
  applyInstantFilters?: (values: WordFilterValues) => void;
  trashMode: boolean;
  advancedExpanded: boolean;
  setAdvancedExpanded: (update: (current: boolean) => boolean) => void;
  advancedPanelId: string;
  kindOptions: Options[];
  partOfSpeechOptions: Options[];
  partOfSpeechCatalog: QueryState;
  creators: QueryState;
  creatorOptions: Options[];
  currentAdminId?: string;
  updaters?: QueryState;
  updaterOptions?: Options[];
  showLevel?: boolean;
  kindLabel: (kind: AdminWordKind) => string;
  posDisplayName: (code: string) => string;
  languages?: {
    targets: Options[];
    media: Options[];
    onTargetChange: (target?: string) => void;
  };
}) {
  const { t } = useLexiconListTranslation();
  // 快捷条件可先于人员选项加载，不能让已选值显示为账号 ID。
  function withCurrentAdmin(options: Options[], value?: string) {
    if (
      !currentAdminId ||
      value !== currentAdminId ||
      options.some((item) => item.value === value)
    )
      return options;
    return [{ value: currentAdminId, label: t("next_me") }, ...options];
  }
  const creatorOptions = withCurrentAdmin(creatorsList, filters.createdBy);
  const updaterOptions = withCurrentAdmin(updatersList, filters.updatedBy);
  const today = beijingDate.format(new Date());
  const todayActive =
    filters.rangeTimezone === "Asia/Shanghai" &&
    filters.range?.[0]?.format("YYYY-MM-DD") === today &&
    filters.range[1]?.format("YYYY-MM-DD") === today;
  function quickFilter(patch: WordFilterValues) {
    form.setFieldsValue(patch);
    applyInstantFilters?.({ ...filters, ...patch });
  }
  const filterSummaries: Array<{ key: keyof WordFilterValues; label: string }> =
    [
      ...(languages && filters.targetLanguage
        ? [
            {
              key: "targetLanguage" as const,
              label: t("filter_target_language", {
                value:
                  languages.targets.find(
                    (item) => item.value === filters.targetLanguage
                  )?.label ?? filters.targetLanguage
              })
            }
          ]
        : []),
      ...(languages && filters.mediumLocale
        ? [
            {
              key: "mediumLocale" as const,
              label: t("filter_medium_language", {
                value:
                  languages.media.find(
                    (item) => item.value === filters.mediumLocale
                  )?.label ?? filters.mediumLocale
              })
            }
          ]
        : []),
      ...(filters.headword || filters.keyword
        ? [
            {
              key: "headword" as const,
              label: t("filter_entry", {
                value: filters.headword || filters.keyword
              })
            }
          ]
        : []),
      ...(filters.gloss
        ? [
            {
              key: "gloss" as const,
              label: t("filter_gloss", { value: filters.gloss })
            }
          ]
        : []),
      ...(filters.kind
        ? [
            {
              key: "kind" as const,
              label: t("filter_kind", { value: kindLabel(filters.kind) })
            }
          ]
        : []),
      ...(filters.pos
        ? [
            {
              key: "pos" as const,
              label: t("filter_pos", {
                value: posDisplayName(filters.pos)
              })
            }
          ]
        : []),
      ...(filters.level
        ? [
            {
              key: "level" as const,
              label: t("filter_level", { value: filters.level })
            }
          ]
        : []),
      ...(filters.createdBy
        ? [
            {
              key: "createdBy" as const,
              label: t("filter_creator", {
                value:
                  creatorOptions.find(
                    (item) => item.value === filters.createdBy
                  )?.label ?? filters.createdBy.slice(-8)
              })
            }
          ]
        : []),
      ...(filters.updatedBy
        ? [
            {
              key: "updatedBy" as const,
              label: t("filter_updated_by", {
                value:
                  updaterOptions.find(
                    (item) => item.value === filters.updatedBy
                  )?.label ?? filters.updatedBy.slice(-8)
              })
            }
          ]
        : []),
      ...(filters.range?.some(Boolean)
        ? [
            {
              key: "range" as const,
              label: t("filter_date", {
                zone: filters.rangeTimezone ? t("beijing_parenthesis") : "",
                start: filters.range[0]?.format("YYYY-MM-DD") ?? t("unlimited"),
                end: filters.range[1]?.format("YYYY-MM-DD") ?? t("unlimited")
              })
            }
          ]
        : [])
    ];
  const updaterFilter = updaters && (
    <Form.Item
      name="updatedBy"
      label={t("updated_by")}
      className="word-search-updated-by-filter"
      help={
        updaters.isError ? (
          <span>
            {t("updaters_failed")}
            <Button
              type="link"
              size="small"
              onClick={() => void updaters.refetch()}
            >
              {t("reload_updaters")}
            </Button>
          </span>
        ) : undefined
      }
    >
      <Select
        placeholder={t("unlimited")}
        options={updaterOptions}
        allowClear
        showSearch={{ optionFilterProp: "label" }}
        loading={updaters.isPending}
        disabled={updaters.isError}
      />
    </Form.Item>
  );
  const FilterPanel = applyInstantFilters ? Card : "section";
  return (
    <FilterPanel
      role="region"
      className={
        applyInstantFilters
          ? "word-list-filter-panel"
          : "word-list-panel word-list-filter-panel"
      }
      aria-label={t("filters")}
    >
      {applyInstantFilters ? (
        <Segmented<"all" | NonNullable<WordFilterValues["status"]>>
          variant="surface"
          aria-label={t("status_filters")}
          value={filters.status ?? "all"}
          options={[
            { value: "all", label: t("all_entries") },
            { value: "draft", label: t("status_draft") },
            { value: "published", label: t("status_published") },
            ...(filters.status === "archived"
              ? [{ value: "archived" as const, label: t("status_archived") }]
              : [])
          ]}
          onChange={(value) =>
            quickFilter({ status: value === "all" ? undefined : value })
          }
        />
      ) : (
        !trashMode && (
          <div
            className="word-status-filters"
            role="group"
            aria-label={t("status_filters")}
          >
            {(
              [
                { value: undefined, label: t("all_entries") },
                { value: "draft", label: t("status_draft") },
                { value: "published", label: t("status_published") }
              ] as const
            ).map((item) => (
              <button
                key={item.value ?? "all"}
                type="button"
                aria-pressed={filters.status === item.value}
                onClick={() =>
                  applyFilters({ ...form.getFieldsValue(), status: item.value })
                }
              >
                {item.label}
              </button>
            ))}
            {filters.status === "archived" && (
              <button type="button" aria-pressed="true">
                {t("status_archived")}
              </button>
            )}
          </div>
        )
      )}
      {applyInstantFilters && (
        <div
          className="lexicon-quick-filters"
          role="group"
          aria-label={t("next_quick_filters")}
        >
          {currentAdminId &&
            (["createdBy", "updatedBy"] as const).map((field) => (
              <FilterChip
                key={field}
                icon={
                  field === "createdBy" ? <UserRoundIcon /> : <SquarePenIcon />
                }
                pressed={filters[field] === currentAdminId}
                onPressedChange={() =>
                  quickFilter({
                    [field]:
                      filters[field] === currentAdminId
                        ? undefined
                        : currentAdminId
                  })
                }
              >
                {t(
                  field === "createdBy"
                    ? "next_created_by_me"
                    : "next_updated_by_me"
                )}
              </FilterChip>
            ))}
          <FilterChip
            icon={<CalendarDaysIcon />}
            pressed={todayActive}
            title={t("beijing_time")}
            onPressedChange={() => {
              const date = dayjs(beijingDate.format(new Date()));
              quickFilter({
                range: todayActive ? null : [date, date],
                rangeTimezone: todayActive ? undefined : "Asia/Shanghai"
              });
            }}
          >
            {t("next_created_today")}
          </FilterChip>
        </div>
      )}
      <Form
        form={form}
        initialValues={{
          ...filters,
          headword: filters.headword ?? filters.keyword
        }}
        layout="horizontal"
        labelCol={{ flex: "72px" }}
        wrapperCol={{ flex: 1 }}
        labelAlign="left"
        colon={false}
        onFinish={applyFilters}
        onValuesChange={(changed) => {
          if (
            applyInstantFilters &&
            instantFilterFields.some((field) => Object.hasOwn(changed, field))
          ) {
            applyInstantFilters({ ...filters, ...changed });
          }
        }}
        className="word-search-form"
      >
        {languages && (
          <div className="word-search-languages">
            <Form.Item name="targetLanguage" label={t("target_language")}>
              <Select
                placeholder={t("all")}
                options={languages.targets}
                allowClear
                onChange={languages.onTargetChange}
              />
            </Form.Item>
            <Form.Item name="mediumLocale" label={t("medium_language")}>
              <Select
                placeholder={t("all")}
                options={languages.media}
                allowClear
              />
            </Form.Item>
          </div>
        )}
        <SearchFilters
          panelId={advancedPanelId}
          expanded={advancedExpanded}
          onToggle={() => setAdvancedExpanded((value) => !value)}
          expandText={t("more_filters")}
          collapseText={t("collapse_filters")}
          advancedClassName={
            applyInstantFilters
              ? "lexicon-advanced-filters"
              : updaters
                ? "word-search-advanced--v2"
                : undefined
          }
          actions={
            <>
              <Button
                type={applyInstantFilters ? "default" : "primary"}
                htmlType="submit"
                icon={<SearchIcon />}
              >
                {t("search")}
              </Button>
              <Button
                type="text"
                onClick={() => {
                  form.resetFields();
                  applyFilters({});
                }}
              >
                {t("reset")}
              </Button>
            </>
          }
          advanced={
            <>
              {!updaters ? (
                <Form.Item
                  name="kind"
                  label={t("entry_kind")}
                  className="word-search-kind-filter"
                >
                  <Select
                    placeholder={t("all")}
                    options={kindOptions}
                    allowClear
                  />
                </Form.Item>
              ) : null}
              <Form.Item
                name="pos"
                label={t("pos")}
                className="word-search-pos-filter"
              >
                <Select
                  placeholder={t("all")}
                  options={partOfSpeechOptions}
                  loading={partOfSpeechCatalog.isPending}
                  disabled={partOfSpeechCatalog.isError}
                  allowClear
                />
              </Form.Item>
              {!applyInstantFilters && updaterFilter}
              {updaters ? (
                <Form.Item
                  name="kind"
                  label={t("entry_kind")}
                  className="word-search-kind-filter"
                >
                  <Select
                    placeholder={t("all")}
                    options={kindOptions}
                    allowClear
                  />
                </Form.Item>
              ) : null}
              {showLevel ? (
                <Form.Item name="level" label={t("meaning_level")}>
                  <Select
                    placeholder={t("all")}
                    options={CEFR_OPTIONS}
                    allowClear
                  />
                </Form.Item>
              ) : null}
              {!trashMode && (
                <Form.Item
                  name="status"
                  hidden
                  getValueProps={(value) => ({ value: value ?? "" })}
                >
                  <input type="hidden" />
                </Form.Item>
              )}
              <Form.Item
                name="createdBy"
                label={t("creator")}
                className="word-search-creator-filter"
                help={
                  creators.isError ? (
                    <span>
                      {t("creators_failed")}
                      <Button
                        type="link"
                        size="small"
                        onClick={() => void creators.refetch()}
                      >
                        {t("reload_creators")}
                      </Button>
                    </span>
                  ) : undefined
                }
              >
                <Select
                  placeholder={t("unlimited")}
                  options={creatorOptions}
                  allowClear
                  showSearch={{ optionFilterProp: "label" }}
                  loading={creators.isPending}
                />
              </Form.Item>
              {applyInstantFilters && updaterFilter}
              <Form.Item
                name="rangeTimezone"
                hidden
                getValueProps={(value) => ({ value: value ?? "" })}
              >
                <input type="hidden" />
              </Form.Item>
              <Form.Item
                name="range"
                label={t("created_at")}
                className="word-search-date"
                help={filters.rangeTimezone ? t("beijing_time") : undefined}
              >
                <RangePicker
                  {...(applyInstantFilters && {
                    separator: (
                      <span aria-hidden="true">{t("next_date_separator")}</span>
                    ),
                    format: ["YYYY/MM/DD", "YYYY-MM-DD"]
                  })}
                  style={{ width: "100%" }}
                />
              </Form.Item>
            </>
          }
        >
          <Form.Item
            name="headword"
            label={t("entry")}
            labelCol={{ flex: "none" }}
          >
            <Input
              type="search"
              className="tsz-words"
              placeholder={t(
                applyInstantFilters ? "next_search_entry" : "search_entry"
              )}
            />
          </Form.Item>
          <Form.Item
            name="gloss"
            label={t("meaning")}
            labelCol={{ flex: "none" }}
          >
            <Input
              type="search"
              placeholder={t(
                applyInstantFilters ? "next_search_meaning" : "search_meaning"
              )}
            />
          </Form.Item>
        </SearchFilters>
        {applyInstantFilters && <PendingSearch filters={filters} />}
      </Form>
      {filterSummaries.length > 0 && (
        <div className="word-active-filters" aria-label={t("active_filters")}>
          <span>{t("filtered")}</span>
          {filterSummaries.map((item) => (
            <RemovableTag
              label={item.label}
              variant={applyInstantFilters ? "tinted" : "outline"}
              key={item.key}
              removeLabel={t("remove_filter", { label: item.label })}
              onRemove={() => {
                if (applyInstantFilters && item.key === "range") {
                  quickFilter({ range: null, rangeTimezone: undefined });
                  return;
                }
                const next = { ...filters };
                delete next[item.key];
                if (item.key === "headword") delete next.keyword;
                if (item.key === "range") delete next.rangeTimezone;
                if (
                  applyInstantFilters &&
                  instantFilterFields.includes(item.key)
                ) {
                  form.setFieldValue(item.key, undefined);
                  applyInstantFilters(next);
                  return;
                }
                applyFilters(next);
              }}
            />
          ))}
          <button
            type="button"
            className="word-clear-filters"
            onClick={() => {
              form.resetFields();
              applyFilters({});
            }}
          >
            {t("clear_filters")}
          </button>
        </div>
      )}
    </FilterPanel>
  );
}
