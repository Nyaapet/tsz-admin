import { useEditableLevels } from "@/features/lexicon-next/preA1";
import { useAdminDisabled } from "@nyaapet/ui/admin/context";
import type { ReactNode } from "react";
import type {
  PartOfSpeechCatalogItem,
  V3DraftValidationIssue
} from "@tsz/types";
import { Typography } from "@nyaapet/ui/admin/display";
import { InputNumber, Select, Switch } from "@nyaapet/ui/admin/forms";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { CEFR_OPTIONS } from "../../labels";
import { v3IssueMessage } from "../presentationErrors";

export interface MeaningMetadata {
  level?: string;
  meaning_group_id?: string;
  sub_pos?: string;
  frequency?: string;
  depends_on_context?: boolean;
}

export function V3MeaningMetadataFields({
  meaning,
  index,
  catalogPos,
  groupOptions,
  meaningLabels = false,
  showAdvanced = true,
  subPosIssue,
  frequencyIssue,
  groupsAvailable = true,
  subPosAvailable = true,
  onChange,
  children
}: {
  meaning: MeaningMetadata & { id: string };
  index: number;
  catalogPos?: PartOfSpeechCatalogItem;
  groupOptions: { value: string; label: string }[];
  meaningLabels?: boolean;
  showAdvanced?: boolean;
  subPosIssue?: V3DraftValidationIssue;
  frequencyIssue?: V3DraftValidationIssue;
  groupsAvailable?: boolean;
  subPosAvailable?: boolean;
  onChange: (patch: Partial<MeaningMetadata>) => void;
  children?: ReactNode;
}) {
  const { t } = useLexiconEditorTranslation();
  const editableLevels = useEditableLevels();
  const parts = catalogPos?.sub_parts ?? [];
  const selected = parts.find((part) => part.code === meaning.sub_pos);
  const extensible = catalogPos?.sub_parts_extensible ?? true;
  const required = catalogPos?.sub_pos_required ?? true;
  return (
    <div className="word-meaning-meta-grid">
      <label className="word-meaning-field">
        <Typography.Text type="secondary">{t("meaning_level")}</Typography.Text>
        <Select
          aria-label={t(
            meaningLabels
              ? "meaning_level_label"
              : "legacy_meaning_level_label",
            { index: index + 1 }
          )}
          data-v3-field="level"
          data-v3-node-id={meaning.id}
          onChange={(level: string) => onChange({ level })}
          options={CEFR_OPTIONS.filter((o) => editableLevels.includes(o.value))}
          value={meaning.level}
        />
      </label>
      {groupsAvailable && (
        <label className="word-meaning-field word-meaning-field-group">
          <Typography.Text type="secondary">
            {t("meaning_groups")}
          </Typography.Text>
          <Select
            aria-label={t(
              meaningLabels
                ? "meaning_group_label"
                : "legacy_meaning_group_label",
              { index: index + 1 }
            )}
            data-v3-field="meaning_group_id"
            data-v3-node-id={meaning.id}
            onChange={(id: string) =>
              onChange({ meaning_group_id: id || undefined })
            }
            options={[
              { label: t("no_meaning_group"), value: "" },
              ...groupOptions
            ]}
            labelRender={({ value }) =>
              value === ""
                ? t("no_meaning_group")
                : (groupOptions.find((option) => option.value === value)
                    ?.label ?? "")
            }
            placeholder={t("select_group")}
            value={
              groupOptions.some(
                (option) => option.value === meaning.meaning_group_id
              )
                ? meaning.meaning_group_id
                : undefined
            }
          />
        </label>
      )}
      {subPosAvailable &&
        (extensible || Boolean(meaning.sub_pos) || Boolean(subPosIssue)) && (
          <label className="word-meaning-field word-meaning-field-pos">
            <Typography.Text type="secondary">{t("sub_pos")}</Typography.Text>
            {extensible ? (
              <Select
                aria-label={t(
                  meaningLabels
                    ? "meaning_sub_pos_label"
                    : "legacy_meaning_sub_pos_label",
                  { index: index + 1 }
                )}
                data-v3-field="sub_pos"
                data-v3-node-id={meaning.id}
                onChange={(sub_pos: string) => onChange({ sub_pos })}
                options={[
                  ...(required ? [] : [{ label: t("no_sub_pos"), value: "" }]),
                  ...(!meaning.sub_pos || selected
                    ? []
                    : [
                        {
                          label: t("sub_pos_unconfigured"),
                          value: meaning.sub_pos
                        }
                      ]),
                  ...parts.map((part) => ({
                    label: part.name_zh,
                    value: part.code
                  }))
                ]}
                placeholder={t("select_sub_pos")}
                status={subPosIssue ? "error" : undefined}
                value={
                  required && !meaning.sub_pos ? undefined : meaning.sub_pos
                }
              />
            ) : (
              <Typography.Text
                data-v3-field="sub_pos"
                data-v3-node-id={meaning.id}
              >
                {selected?.name_zh ?? meaning.sub_pos}
              </Typography.Text>
            )}
            {subPosIssue && (
              <Typography.Text className="word-field-help" type="danger">
                {v3IssueMessage(subPosIssue, t)}
              </Typography.Text>
            )}
          </label>
        )}
      {showAdvanced && (
        <V3MeaningAdvancedFields
          meaning={meaning}
          index={index}
          meaningLabels={meaningLabels}
          frequencyIssue={frequencyIssue}
          onChange={onChange}
        />
      )}
      {children}
    </div>
  );
}

export function V3MeaningAdvancedFields({
  meaning,
  index,
  meaningLabels,
  frequencyIssue,
  onChange
}: {
  meaning: MeaningMetadata & { id: string };
  index: number;
  meaningLabels: boolean;
  frequencyIssue?: V3DraftValidationIssue;
  onChange: (patch: Partial<MeaningMetadata>) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const disabled = useAdminDisabled();
  return (
    <>
      <label className="word-meaning-field word-meaning-field-frequency">
        <Typography.Text type="secondary">{t("frequency")}</Typography.Text>
        <InputNumber
          aria-label={t(
            meaningLabels
              ? "meaning_frequency_label"
              : "legacy_meaning_frequency_label",
            { index: index + 1 }
          )}
          data-v3-field="frequency"
          data-v3-node-id={meaning.id}
          placeholder="0–100"
          max={100}
          min={0}
          onChange={(value) =>
            onChange({
              frequency: value === null ? undefined : String(value)
            })
          }
          precision={2}
          step={0.01}
          suffix="%"
          status={frequencyIssue ? "error" : undefined}
          value={
            meaning.frequency === undefined ? null : Number(meaning.frequency)
          }
        />
        {frequencyIssue && (
          <Typography.Text className="word-field-help" type="danger">
            {v3IssueMessage(frequencyIssue, t)}
          </Typography.Text>
        )}
      </label>
      <div className="word-meaning-context-toggle">
        <Typography.Text type="secondary">
          {t("context_dependent")}
        </Typography.Text>
        <div
          className="word-meaning-context-control"
          onKeyDown={(event) => {
            if (disabled) return;
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            onChange({ depends_on_context: !meaning.depends_on_context });
          }}
        >
          <Switch
            data-v3-field="depends_on_context"
            data-v3-node-id={meaning.id}
            aria-label={t(
              meaningLabels
                ? "meaning_context_label"
                : "legacy_meaning_context_label",
              { index: index + 1 }
            )}
            checked={meaning.depends_on_context ?? false}
            onChange={(depends_on_context) => onChange({ depends_on_context })}
          />
        </div>
      </div>
    </>
  );
}
