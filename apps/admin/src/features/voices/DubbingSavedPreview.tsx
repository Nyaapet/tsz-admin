import type { AdminSpeechVoice } from "@tsz/types";
import { LexiconTable, type LexiconColumn } from "@/components/LexiconTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { EmptyState, Tag } from "@nyaapet/ui/admin/display";
import { styleNames } from "./voice-labels";
import { voiceLabel, useVoiceTranslation } from "./i18n";
import {
  sideName,
  sides,
  type DubbingDraft,
  type DubbingSide
} from "./dubbing-model";
import { VoiceName, VoiceRate, VoiceVolume } from "./VoiceDisplay";

type PreviewRow = {
  id: string;
  side: DubbingSide;
  item?: DubbingDraft["uk"][number];
};

function previewRows(group: DubbingDraft): PreviewRow[] {
  return sides.flatMap<PreviewRow>((side) =>
    group[side].length
      ? group[side].map((item) => ({ id: `${side}-${item.id}`, side, item }))
      : [{ id: side, side }]
  );
}

/** 直接读取分组查询的快照。所有推荐按组内次序展示，未选用项也可核对。 */
export function DubbingSavedPreview({
  groups,
  voices,
  detailAreas
}: {
  groups: DubbingDraft[];
  voices: AdminSpeechVoice[];
  detailAreas?: { value: string; label: string }[];
}) {
  const { t } = useVoiceTranslation();
  if (!groups.length)
    return (
      <EmptyState description={t("no_recommendations_yet_add_one_first")} />
    );
  const columns: LexiconColumn<PreviewRow>[] = [
    {
      key: "accent",
      title: t("accent"),
      render: ({ side }) => (
        <>
          <span
            className={`voice-accent-dot voice-accent-${side}`}
            aria-hidden="true"
          />{" "}
          {sideName(side, t)}
        </>
      )
    },
    {
      key: "voice",
      title: t("voice"),
      render: ({ item }) => {
        if (!item) return null;
        const voice = voices.find((v) => v.alias === item.voice_alias);
        return voice ? (
          <VoiceName voice={voice} />
        ) : (
          t("unavailable_voice", { alias: item.voice_alias })
        );
      }
    },
    {
      key: "name",
      title: t("recommendation_name"),
      render: ({ item }) => {
        if (!item) return null;
        const params = item.parameters;
        return (
          <>
            {item.name}
            {detailAreas && (
              <small className="dubbing-preview-parameters">
                {t("saved_parameters", {
                  pitch: params.pitch_semitones,
                  style: params.style
                    ? voiceLabel(styleNames[params.style] ?? params.style, t)
                    : t("default"),
                  degree: params.style_degree ?? "—",
                  role: params.role ?? t("default")
                })}
              </small>
            )}
          </>
        );
      }
    },
    {
      key: "rate",
      title: t("rate"),
      render: ({ item }) => item && <VoiceRate parameters={item.parameters} />
    },
    {
      key: "volume",
      title: t("volume"),
      render: ({ item }) => item && <VoiceVolume parameters={item.parameters} />
    },
    {
      key: "status",
      title: t("selection_status"),
      render: ({ item }) =>
        item && (
          <Tag color={item.selected === false ? "default" : "success"}>
            {t(item.selected === false ? "not_selected_834924" : "selected")}
          </Tag>
        )
    }
  ];
  return (
    <div className="dubbing-scope-preview">
      {groups.map((group) => (
        <section key={group.id}>
          <h3>
            {group.name} {group.is_global && <Tag>{t("global_fallback")}</Tag>}
          </h3>
          {detailAreas && !group.is_global && (
            <div className="dubbing-preview-areas">
              {group.areas.length
                ? group.areas.map((id) => (
                    <Tag key={id}>
                      {detailAreas.find((area) => area.value === id)?.label ??
                        id}
                    </Tag>
                  ))
                : t("no_areas_selected")}
            </div>
          )}
          <LexiconTable
            ariaLabel={t("group_preview", { name: group.name })}
            columns={columns}
            rows={previewRows(group)}
            rowMessage={({ item, side }) =>
              item ? null : (
                <TableEmptyState
                  message={t("no_side_voices", { side: sideName(side, t) })}
                />
              )
            }
          />
        </section>
      ))}
    </div>
  );
}
