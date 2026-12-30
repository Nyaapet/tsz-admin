import type { AdminSpeechVoice } from "@tsz/types";
import { EmptyState, Tag } from "@tsz/ui/admin/display";
import { useVoiceTranslation } from "./i18n";
import { sideName, sides, type DubbingDraft } from "./dubbing-model";
import { VoiceName, VoiceRate, VoiceVolume } from "./VoiceDisplay";

/** 直接读取分组查询的快照。所有推荐按组内次序展示，未选用项也可核对。 */
export function DubbingSavedPreview({
  groups,
  voices
}: {
  groups: DubbingDraft[];
  voices: AdminSpeechVoice[];
}) {
  const { t } = useVoiceTranslation();
  if (!groups.length)
    return (
      <EmptyState description={t("no_recommendations_yet_add_one_first")} />
    );
  return (
    <div className="dubbing-scope-preview">
      {groups.map((group) => (
        <section key={group.id}>
          <h3>
            {group.name} {group.is_global && <Tag>{t("global_fallback")}</Tag>}
          </h3>
          <div className="dubbing-lists-scroll">
            <table
              className="dubbing-preview-table"
              aria-label={t("group_preview", { name: group.name })}
            >
              <thead>
                <tr>
                  {(
                    [
                      "accent",
                      "voice",
                      "recommendation_name",
                      "rate",
                      "volume",
                      "selection_status"
                    ] as const
                  ).map((key) => (
                    <th key={key} scope="col">
                      {t(key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sides.map((side) =>
                  group[side].length ? (
                    group[side].map((item) => {
                      const voice = voices.find(
                        (v) => v.alias === item.voice_alias
                      );
                      return (
                        <tr key={side + item.id}>
                          <td>
                            <span
                              className={`voice-accent-dot voice-accent-${side}`}
                              aria-hidden="true"
                            />{" "}
                            {sideName(side, t)}
                          </td>
                          <td>
                            {voice ? (
                              <VoiceName voice={voice} />
                            ) : (
                              t("unavailable_voice", {
                                alias: item.voice_alias
                              })
                            )}
                          </td>
                          <td>{item.name}</td>
                          <td>
                            <VoiceRate parameters={item.parameters} />
                          </td>
                          <td>
                            <VoiceVolume parameters={item.parameters} />
                          </td>
                          <td>
                            <Tag
                              color={
                                item.selected === false ? "default" : "success"
                              }
                            >
                              {t(
                                item.selected === false
                                  ? "not_selected_834924"
                                  : "selected"
                              )}
                            </Tag>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr key={side}>
                      <td colSpan={6}>
                        {t("no_side_voices", { side: sideName(side, t) })}
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
