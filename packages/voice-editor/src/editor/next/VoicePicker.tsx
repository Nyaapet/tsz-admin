import { useState, type ReactNode } from "react";
import { SearchIcon } from "lucide-react";
import { Button, EmptyState, Spin } from "@nyaapet/ui/admin/display";
import { Checkbox, Input, Segmented } from "@nyaapet/ui/admin/forms";
import { Table, type TableColumnsType } from "@nyaapet/ui/admin/table";
import type {
  VoiceOption,
  VoiceRecommendation,
  VoiceSetting
} from "@nyaapet/tsz-frontend-core/voice/types";
import { useVoiceEditorTranslation } from "../i18n";
import { PoolVoiceName, PoolVoiceRate, PoolVoiceVolume } from "./VoiceDisplay";
import "./voicePicker.css";

interface Props {
  side: "uk" | "us";
  accent: string;
  recommendations: VoiceRecommendation[];
  voices: VoiceOption[];
  loading: boolean;
  onRetry?: () => void;
  preferAvailable?: boolean;
  getChoice: (item: VoiceRecommendation) => {
    checked: boolean;
    disabled: boolean;
    onChange: (checked: boolean) => void;
  };
  preview: (setting: VoiceSetting) => ReactNode;
  catalog: ReactNode;
  help: ReactNode;
}

export function VoicePicker({
  side,
  accent,
  recommendations,
  voices,
  loading,
  onRetry,
  preferAvailable,
  getChoice,
  preview,
  catalog,
  help
}: Props) {
  const { t } = useVoiceEditorTranslation();
  const [choice, setChoice] = useState<"recommended" | "catalog">();
  const tab =
    choice ??
    (preferAvailable && !loading && !onRetry && !recommendations.length
      ? "catalog"
      : "recommended");
  const [queries, setQueries] = useState({ uk: "", us: "" });
  const query = queries[side];
  const keyword = query.trim().toLowerCase();
  const byId = new Map(voices.map((voice) => [voice.id, voice]));
  const groups = new Set(recommendations.map((item) => item.groupName));
  const commonGroup =
    groups.size === 1 ? recommendations[0]?.groupName : undefined;
  const names = new Set<string>();
  const duplicates = new Set<string>();
  for (const { name } of recommendations) {
    if (names.has(name)) duplicates.add(name);
    names.add(name);
  }
  const visible = recommendations.filter((item) => {
    if (!keyword) return true;
    const voice = byId.get(item.setting.voice_id);
    return [
      item.name,
      item.groupName,
      voice?.label,
      voice?.displayName,
      voice?.providerVoiceId,
      item.setting.voice_id
    ].some((part) => part?.toLowerCase().includes(keyword));
  });
  const columns: TableColumnsType<VoiceRecommendation> = [
    {
      key: "voice",
      title: t("voice"),
      width: "28%",
      render: (_, item) => {
        const voice = byId.get(item.setting.voice_id);
        const choice = getChoice(item);
        const name =
          voice?.displayName ?? voice?.label ?? item.setting.voice_id;
        return (
          <Checkbox
            checked={choice.checked}
            disabled={choice.disabled}
            onChange={(e) => choice.onChange(e.target.checked)}
            aria-label={
              duplicates.has(item.name)
                ? [item.name, name, item.groupName].join(" · ")
                : item.name
            }
          >
            <PoolVoiceName voice={voice} fallback={item.setting.voice_id} />
          </Checkbox>
        );
      }
    },
    {
      key: "recommendation",
      title: t("recommended_label"),
      width: "28%",
      render: (_, item) => (
        <div className="tsz-ve-suggestion-name">
          {item.name === t("unnamed_recommendation") ? (
            <span title={item.name}>—</span>
          ) : (
            item.name
          )}
          {!commonGroup && <small>{item.groupName}</small>}
        </div>
      )
    },
    {
      key: "rate",
      title: t("rate"),
      width: 62,
      align: "center",
      render: (_, item) => <PoolVoiceRate setting={item.setting} />
    },
    {
      key: "volume",
      title: t("volume"),
      width: 54,
      align: "center",
      render: (_, item) => <PoolVoiceVolume setting={item.setting} />
    },
    {
      key: "audition",
      title: t("audition"),
      width: 60,
      align: "center",
      render: (_, item) => (
        <span>
          {preview({
            ...item.setting,
            version_name: item.name,
            version_id: item.id
          })}
        </span>
      )
    }
  ];
  return (
    <div className="tsz-ve-chooser">
      <div className="tsz-ve-chooser-nav">
        <Segmented<"recommended" | "catalog">
          aria-label={t("voice_source_picker")}
          value={tab}
          onChange={setChoice}
          options={[
            { value: "recommended", label: t("recommended_voices") },
            { value: "catalog", label: t("full_voice_catalogue") }
          ]}
        />
        {help}
      </div>
      <section hidden={tab !== "recommended"} className="tsz-ve-suggestions">
        {!!recommendations.length && (
          <div className="tsz-ve-suggestion-filter">
            <Input
              type="search"
              allowClear
              prefix={<SearchIcon aria-hidden />}
              aria-label={t("search_recommendations")}
              placeholder={t("search_recommendations_hint")}
              value={query}
              onChange={(event) =>
                setQueries({ ...queries, [side]: event.target.value })
              }
            />
            <span role="status">
              {t(
                keyword ? "matching_recommendations" : "recommendation_count",
                { p0: visible.length }
              )}
            </span>
          </div>
        )}
        {commonGroup && (
          <div className="tsz-ve-common-group">
            <span>{t("source_group")}</span> {commonGroup}
          </div>
        )}
        <div
          className="tsz-ve-suggestion-list"
          role="group"
          aria-label={accent + " " + t("local_recommendation")}
        >
          {visible.length > 0 && (
            <Table<VoiceRecommendation>
              aria-label={accent + " " + t("local_recommendation")}
              className="tsz-ve-suggestion-table"
              columns={columns}
              dataSource={visible}
              pagination={false}
              rowKey="id"
              rowClassName={(item) =>
                getChoice(item).checked
                  ? "ui-table-row-active tsz-ve-suggestion-selected"
                  : ""
              }
              size="middle"
              tableLayout="fixed"
            />
          )}
          {!visible.length &&
            (onRetry ? (
              <EmptyState description={t("recommendation_load_failed")}>
                <Button onClick={onRetry}>{t("try_again")}</Button>
              </EmptyState>
            ) : loading ? (
              <Spin size="small" aria-label={t("loading_recommendations")} />
            ) : (
              <EmptyState
                description={t(
                  keyword
                    ? "no_matching_voices"
                    : preferAvailable
                      ? "form_no_recommendations"
                      : "empty_recommendations"
                )}
              />
            ))}
        </div>
      </section>
      <div
        hidden={tab !== "catalog"}
        onFocusCapture={() => setChoice("catalog")}
        onChangeCapture={() => setChoice("catalog")}
      >
        {catalog}
      </div>
    </div>
  );
}
