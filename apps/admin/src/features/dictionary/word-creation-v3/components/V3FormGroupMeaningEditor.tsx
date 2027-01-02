import { useOnlineVoiceDraft } from "@tsz/voice-editor/online-draft";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { CircleHelpIcon, TriangleAlertIcon } from "lucide-react";
import {
  Button,
  Empty,
  Flex,
  Tag,
  Typography
} from "@nyaapet/ui/admin/display";
import { Checkbox } from "@nyaapet/ui/admin/forms";
import { Popover } from "@nyaapet/ui/admin/overlays";
import { useState } from "react";
import type {
  WordFormGroupV3,
  WordPosFormsV3,
  WordMeaningWritableV3
} from "@tsz/types";
import { boundFormGroupIds, definitionSummary } from "../meaningsModel";

export function V3FormGroupMeaningEditor({
  pos,
  group,
  meanings: allMeanings,
  savedMeaningIds,
  labelForMeaning = definitionSummary,
  onConfirm,
  onCancel,
  onGoToMeanings,
  onRestoreGeneral
}: {
  pos: WordPosFormsV3;
  group: WordFormGroupV3;
  meanings: readonly WordMeaningWritableV3[];
  savedMeaningIds?: ReadonlySet<string>;
  labelForMeaning?: (
    meaning: WordMeaningWritableV3,
    fallback: string
  ) => string;
  onConfirm: (meaningIds: string[]) => void;
  onCancel: () => void;
  onGoToMeanings?: () => void;
  onRestoreGeneral?: () => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const meanings = allMeanings.filter(
    (meaning) =>
      savedMeaningIds?.has(meaning.id) ||
      boundFormGroupIds(meaning).length > 0 ||
      labelForMeaning(meaning, "待填写释义") !== "待填写释义"
  );
  const [selected, setSelected] = useState(() =>
    meanings
      .filter((meaning) => boundFormGroupIds(meaning).includes(group.id))
      .map((meaning) => meaning.id)
  );
  const available = meanings.filter(
    (meaning) => !savedMeaningIds || savedMeaningIds.has(meaning.id)
  );
  const validIds = selected.filter((id) =>
    available.some((meaning) => meaning.id === id)
  );
  const onlineDraft = useOnlineVoiceDraft();
  const editing = group.scope === "dedicated";
  return (
    <section
      className="v3-group-meaning-editor"
      aria-label={t("dedicated_group_editor", {
        group: pos.form_groups.findIndex((item) => item.id === group.id) + 1
      })}
    >
      <Flex align="center" justify="space-between" gap="small" wrap>
        <Flex align="center" gap={4}>
          <Typography.Text strong>
            {t(onlineDraft ? "forms_assign_meanings" : "dedicated_meanings")}
          </Typography.Text>
          <Popover
            trigger="click"
            placement="bottomLeft"
            destroyOnHidden
            content={
              <Typography.Paragraph
                type="secondary"
                style={{
                  maxWidth: "min(360px, calc(100vw - 48px))",
                  marginBottom: 0
                }}
              >
                <Typography.Text type="warning">
                  <TriangleAlertIcon aria-hidden="true" />
                </Typography.Text>{" "}
                {t("dedicated_help")}
                <br />
                {t("dedicated_requirements")}
              </Typography.Paragraph>
            }
          >
            <Button
              type="text"
              size="small"
              icon={<CircleHelpIcon />}
              aria-label={t("dedicated_help_label")}
            />
          </Popover>
        </Flex>
        <Typography.Text type="secondary">
          {t("selected_meanings", { count: validIds.length })}
        </Typography.Text>
      </Flex>
      <Flex vertical gap="middle">
        {meanings.length === 0 ? (
          <Empty description={t("no_meanings_yet")}>
            {onGoToMeanings ? (
              <Button type="primary" onClick={onGoToMeanings}>
                {t("go_add_meanings")}
              </Button>
            ) : null}
          </Empty>
        ) : (
          <Flex vertical gap="small" className="v3-group-meaning-options">
            {meanings.map((meaning, index) => {
              const unsaved =
                savedMeaningIds && !savedMeaningIds.has(meaning.id);
              return (
                <Checkbox
                  key={meaning.id}
                  checked={validIds.includes(meaning.id)}
                  disabled={Boolean(unsaved)}
                  onChange={(event) =>
                    setSelected(
                      event.target.checked
                        ? [...validIds, meaning.id]
                        : validIds.filter((id) => id !== meaning.id)
                    )
                  }
                >
                  <span className="v3-group-meaning-option">
                    <span>
                      <Tag>{meaning.level}</Tag>
                      {index + 1}.{" "}
                      {labelForMeaning(meaning, t("empty_definition"))}
                    </span>
                    {unsaved ? (
                      <Typography.Text type="secondary">
                        {t("save_meanings_first")}
                      </Typography.Text>
                    ) : null}
                  </span>
                </Checkbox>
              );
            })}
          </Flex>
        )}
        {savedMeaningIds &&
        meanings.some((meaning) => !savedMeaningIds.has(meaning.id)) &&
        onGoToMeanings ? (
          <Button type="link" onClick={onGoToMeanings}>
            {t("go_save_meanings")}
          </Button>
        ) : null}
        {editing && validIds.length === 0 ? (
          <Typography.Text type="warning">
            {t("dedicated_one_required")}
          </Typography.Text>
        ) : null}
      </Flex>
      <Flex
        className="v3-group-meaning-editor-actions"
        align="center"
        justify="space-between"
        gap="small"
        wrap
      >
        {editing && onRestoreGeneral ? (
          <Button type="text" onClick={onRestoreGeneral}>
            {t("all_meanings")}
          </Button>
        ) : (
          <span />
        )}
        <Flex gap="small">
          <Button onClick={onCancel}>{t("cancel")}</Button>
          {(!onlineDraft || meanings.length > 0) && (
            <Button
              type="primary"
              disabled={validIds.length === 0}
              onClick={() => onConfirm(validIds)}
            >
              {t("confirm_selection")}
            </Button>
          )}
        </Flex>
      </Flex>
    </section>
  );
}
