import { useState, type ReactNode } from "react";
import { SearchIcon, MarsIcon, VenusIcon } from "lucide-react";
import type { AdminSpeechVoice } from "@tsz/types";
import { Button, Card, Space } from "@tsz/ui/admin/display";
import { Checkbox, Input, Select } from "@tsz/ui/admin/forms";
import { SearchFilters } from "@tsz/ui/admin/editor";
import { RemovableTag } from "@tsz/ui/admin/controls";
import {
  useVoiceTranslation,
  voiceLabel,
  voiceSearchText,
  defaultVoiceTranslation
} from "./i18n";
import {
  accentNames,
  accentKeys,
  ageNames,
  modelNames,
  genderNames,
  voiceAccent,
  language,
  region,
  interfaceNames
} from "./VoiceCatalogInfo";
import { scenarioNames, styleNames } from "./voice-labels";

const genderIcons: Record<string, ReactNode> = {
  male: <MarsIcon aria-hidden className="voice-catalog-gender-male" />,
  female: <VenusIcon aria-hidden className="voice-catalog-gender-female" />,
  neutral: (
    <span aria-hidden className="voice-catalog-gender-neutral">
      ⚲
    </span>
  )
};
const missing = "__missing__";
const none = "__none__";
type FilterKey =
  | "language"
  | "region"
  | "accent"
  | "gender"
  | "age"
  | "scenario"
  | "model"
  | "style"
  | "role";
export type Filters = Partial<Record<FilterKey, string[]>>;

export const filterValues = (
  voice: AdminSpeechVoice,
  key: FilterKey
): string[] => {
  const info = voice.metadata;
  switch (key) {
    case "language":
      return [language(voice)];
    case "region":
      return [region(voice)];
    case "accent":
      return [voiceAccent(voice)];
    case "gender":
      return [voice.gender.toLowerCase() || missing];
    case "age":
      return [info?.age_group ?? missing];
    case "scenario":
      return info?.scenarios == null
        ? [missing]
        : info.scenarios.length
          ? [
              ...new Set(
                info.scenarios.map(
                  (value) => scenarioNames[value.toLowerCase()] ?? value
                )
              )
            ]
          : [none];
    case "model":
      return [info?.model ?? voice.capability_evidence?.model ?? missing];
    case "style":
      return ["neutral", ...voice.capabilities.styles];
    case "role": {
      const roles = voice.capability_evidence
        ? voice.capability_evidence.roles
        : info?.roles;
      return roles == null ? [missing] : roles.length ? roles : [none];
    }
  }
};

interface FilterProps {
  voices: AdminSpeechVoice[];
  loading: boolean;
  metadataEditing: boolean;
  query: string;
  commonOnly: boolean;
  filters: Filters;
  setQuery: (value: string) => void;
  setCommonOnly: (value: boolean) => void;
  setFilters: (values: Filters) => void;
  reset: () => void;
}
export function VoiceCatalogFilters({
  voices,
  loading,
  metadataEditing,
  query,
  commonOnly,
  filters,
  setQuery,
  setCommonOnly,
  setFilters,
  reset
}: FilterProps) {
  const { t, i18n } = useVoiceTranslation();
  const [expanded, setExpanded] = useState(false);
  const selectedAccents = filters.accent ?? [];
  function selectFilter(key: FilterKey, values: string[]) {
    setFilters({ ...filters, [key]: values });
  }
  function options(key: FilterKey, labels: Record<string, string> = {}) {
    const byValue = new Map<string, AdminSpeechVoice>();
    for (const voice of voices) {
      for (const value of filterValues(voice, key)) {
        if (!byValue.has(value)) byValue.set(value, voice);
      }
    }
    return [...byValue.keys()].sort().map((value) => {
      const canonicalLabel =
        value === missing
          ? defaultVoiceTranslation("not_provided")
          : value === none
            ? defaultVoiceTranslation("none")
            : (labels[value] ?? value);
      const label = voiceLabel(canonicalLabel, t);
      const matching = byValue.get(value);
      const localizedLabel =
        matching && key === "language"
          ? language(matching, i18n.language)
          : matching && key === "region"
            ? voiceLabel(region(matching, i18n.language), t)
            : label;
      return {
        value,
        localizedLabel,
        searchText: [
          localizedLabel,
          label,
          value,
          voiceSearchText(canonicalLabel),
          ...(matching && (key === "language" || key === "region")
            ? Object.keys(interfaceNames).map((locale) =>
                key === "language"
                  ? language(matching, locale)
                  : region(matching, locale)
              )
            : [])
        ].join(" "),
        label:
          key === "gender" ? (
            <Space size={6}>
              {genderIcons[value]}
              {localizedLabel}
            </Space>
          ) : (
            localizedLabel
          )
      };
    });
  }
  function filter(
    key: FilterKey,
    label: string,
    labels?: Record<string, string>
  ) {
    const single = key === "style" || key === "role";
    return (
      <div className="voice-catalog-field" key={key}>
        <span>{label}</span>
        <Select
          mode={single ? undefined : "multiple"}
          disabled={metadataEditing}
          aria-label={label}
          placeholder={t("all")}
          allowClear
          showSearch
          maxTagCount="responsive"
          value={single ? filters[key]?.[0] : (filters[key] ?? [])}
          options={options(key, labels)}
          optionFilterProp="searchText"
          onChange={(value) =>
            selectFilter(
              key,
              typeof value === "string" ? [value] : (value ?? [])
            )
          }
        />
      </div>
    );
  }
  const fieldChoices = [
    ["age", t("age_group"), ageNames],
    ["region", t("official_region")],
    ["scenario", t("suggested_scenarios")],
    ["model", t("model"), modelNames],
    ["style", t("available_styles"), styleNames],
    ["role", t("available_roles")]
  ] as const;
  const summaries = expanded
    ? []
    : fieldChoices.flatMap(([key, label, names]) => {
        const selected = filters[key];
        if (!selected?.length) return [];
        const choices = options(key, names);
        return selected.map((value) => ({
          key,
          value,
          label:
            label +
            " · " +
            (choices.find((o) => o.value === value)?.localizedLabel ?? value)
        }));
      });
  return (
    <Card
      className="voice-catalog-filters"
      aria-label={t("catalog_filters")}
      loading={loading}
    >
      <div className="voice-catalog-quick">
        <div
          role="group"
          aria-label={t("accent_classification")}
          className="voice-catalog-accents"
        >
          <Button
            type="text"
            aria-pressed={!selectedAccents.length}
            disabled={metadataEditing}
            onClick={() => selectFilter("accent", [])}
          >
            {t("catalog_all_accents")}
          </Button>
          {accentKeys.map((key) => {
            const active = selectedAccents.includes(key);
            return (
              <Button
                type="text"
                key={key}
                disabled={metadataEditing}
                aria-pressed={active}
                onClick={() =>
                  selectFilter(
                    "accent",
                    active
                      ? selectedAccents.filter((item) => item !== key)
                      : [...selectedAccents, key]
                  )
                }
              >
                {voiceLabel(accentNames[key], t)}
              </Button>
            );
          })}
        </div>
        <Checkbox
          disabled={metadataEditing}
          checked={commonOnly}
          onChange={(e) => {
            setCommonOnly(e.target.checked);
          }}
        >
          {t("common_voices_only")}
        </Checkbox>
      </div>
      <SearchFilters
        expanded={expanded}
        onToggle={() => setExpanded(!expanded)}
        expandText={
          t("catalog_more_filters") +
          (summaries.length ? " (" + summaries.length + ")" : "")
        }
        collapseText={t("catalog_less_filters")}
        actions={
          <Button
            type="text"
            aria-label={t("catalog_reset")}
            onClick={reset}
            disabled={metadataEditing}
          >
            {t("catalog_reset")}
          </Button>
        }
        advanced={
          expanded
            ? fieldChoices.map(([key, label, names]) =>
                filter(key, label, names)
              )
            : null
        }
      >
        <div className="voice-catalog-field">
          <span>{t("voice")}</span>
          <Input
            type="search"
            prefix={<SearchIcon />}
            aria-label={t("search_voices")}
            disabled={metadataEditing}
            placeholder={t("search_names_descriptions_or_listening_notes")}
            value={query}
            allowClear
            onChange={(e) => {
              setQuery(e.target.value);
            }}
          />
        </div>
        {filter("language", t("language"))}
        {filter("gender", t("gender"), genderNames)}
      </SearchFilters>
      {!expanded && !!summaries.length && (
        <div className="voice-catalog-chips">
          {summaries.map(({ key, value, label }) => (
            <RemovableTag
              key={key + ":" + value}
              label={label}
              removeLabel={t("catalog_remove_filter", { filter: label })}
              disabled={metadataEditing}
              onRemove={() =>
                selectFilter(
                  key,
                  filters[key]!.filter((item) => item !== value)
                )
              }
            />
          ))}
        </div>
      )}
    </Card>
  );
}
