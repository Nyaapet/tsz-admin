import { useAdminDisabled } from "@tsz/ui/admin/context";
import type { NextSenseGroup, SenseGroupV3 } from "@tsz/types";
import { Button, Card, Flex, Space } from "@tsz/ui/admin/display";
import { Input } from "@tsz/ui/admin/forms";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { sortableRowClass, useSortableRows } from "../sortableRows";
import { V3SortableRowIndex } from "./V3SortableRowIndex";

const SENSE_GROUP_DRAG_TYPE = "application/x-tsz-v3-sense-group";
const SORTABLE_ROW_SELECTOR =
  ".word-sense-group-item, .word-grammar-row, .word-definition-row, .word-sentence-row";

type SubtitleField = "subtitle_zh" | "subtitle_en";
type EditableSenseGroup = SenseGroupV3 & Pick<NextSenseGroup, SubtitleField>;

export function V3SenseGroupsCard({
  groups,
  subtitlesAvailable = false,
  wordId,
  headerAction,
  change,
  idFactory,
  onDelete
}: {
  groups: EditableSenseGroup[];
  subtitlesAvailable?: boolean;
  wordId?: string;
  headerAction?: React.ReactNode;
  change: (mutation: (groups: EditableSenseGroup[]) => void) => void;
  onDelete: (id: string) => void;
  idFactory: () => string;
}) {
  const { t } = useLexiconEditorTranslation();
  const disabled = useAdminDisabled();
  const sorting = useSortableRows({
    items: disabled ? [] : groups,
    scopeId: wordId ?? "current-entry",
    dragType: SENSE_GROUP_DRAG_TYPE,
    onChange: (next) =>
      change((draft) => {
        // 按拖拽结果重排 draft 里已有的区间；draft 中晚于本次渲染快照新增的
        // 区间不在 next 里，保留在尾部而不是被整体重建时静默抹掉。
        const order = new Map(next.map((group, index) => [group.id, index]));
        const ordered = [
          ...draft
            .filter((group) => order.has(group.id))
            .sort((a, b) => order.get(a.id)! - order.get(b.id)!),
          ...draft.filter((group) => !order.has(group.id))
        ];
        draft.splice(0, draft.length, ...ordered);
      })
  });
  function subtitleInput(
    group: EditableSenseGroup,
    groupIndex: number,
    field: SubtitleField
  ) {
    const english = field === "subtitle_en";
    return (
      <Input
        aria-label={t(
          english ? "group_subtitle_english" : "group_subtitle_chinese",
          {
            index: groupIndex + 1
          }
        )}
        className={english ? "tsz-entry-en" : undefined}
        data-v3-field={field}
        data-v3-node-id={group.id}
        onChange={(event) => {
          const value = event.target.value;
          change((draft) => {
            const target = draft.find((candidate) => candidate.id === group.id);
            if (!target) return;
            if (value) target[field] = value;
            else delete target[field];
          });
        }}
        placeholder={t("group_subtitle_placeholder")}
        value={group[field] ?? ""}
      />
    );
  }

  return (
    <Card
      className="word-sense-groups-card"
      data-v3-field="sense_groups"
      data-v3-node-id={wordId ?? "current-entry"}
      size="small"
      title={
        <Flex align="center" gap="small">
          <span>{t("sense_groups")}</span>
          {headerAction}
        </Flex>
      }
    >
      <div className="word-sense-group-list">
        {/* 列名只出一次：每行都重复「中文 / 英文」会把下一行的输入框推远，
            行与行之间的留白就跟着不对称了。 */}
        <div className="word-sense-group-heads">
          <span />
          <span>{t("chinese")}</span>
          <span>{t("english")}</span>
          <span />
        </div>
        {groups.map((group, groupIndex) => (
          <div
            className={sortableRowClass(
              "word-sense-group-item word-sortable-row",
              sorting,
              groupIndex
            )}
            data-v3-node-id={group.id}
            key={group.id}
            onDragLeave={sorting.handleDragLeave}
            onDragOver={(event) => sorting.handleDragOver(event, groupIndex)}
            onDrop={(event) => sorting.handleDrop(event, groupIndex)}
          >
            <V3SortableRowIndex
              dragImageSelector={SORTABLE_ROW_SELECTOR}
              index={groupIndex}
              indexLabel={t("group_index", { index: groupIndex + 1 })}
              label={t("drag_group", { index: groupIndex + 1 })}
              singleItemTitle={t("two_groups_required")}
              sorting={sorting}
            />
            <div className="word-sense-group-field">
              <Input
                aria-label={t("group_chinese", { index: groupIndex + 1 })}
                data-v3-field="name_zh"
                data-v3-node-id={group.id}
                onChange={(event) =>
                  change((draft) => {
                    const target = draft.find(
                      (candidate) => candidate.id === group.id
                    );
                    if (target) target.name_zh = event.target.value;
                  })
                }
                placeholder={t("group_placeholder_zh")}
                value={group.name_zh}
              />
              {subtitlesAvailable &&
                subtitleInput(group, groupIndex, "subtitle_zh")}
            </div>
            <div className="word-sense-group-field">
              <Input
                aria-label={t("group_english", { index: groupIndex + 1 })}
                className="tsz-entry-en"
                data-v3-field="name_en"
                data-v3-node-id={group.id}
                onChange={(event) =>
                  change((draft) => {
                    const target = draft.find(
                      (candidate) => candidate.id === group.id
                    );
                    if (target) {
                      target.name_en = event.target.value;
                      if (target.name_en_rich) {
                        target.name_en_rich = {
                          version: 2,
                          text: event.target.value,
                          annotations: []
                        };
                      }
                    }
                  })
                }
                placeholder={t("group_placeholder_en")}
                value={group.name_en}
              />
              {subtitlesAvailable &&
                subtitleInput(group, groupIndex, "subtitle_en")}
            </div>
            <Space
              className="word-sort-actions"
              orientation="horizontal"
              size={8}
            >
              <Button
                aria-label={t("delete_group", { index: groupIndex + 1 })}
                danger
                disabled={disabled || groups.length <= 1}
                icon={<Trash2Icon />}
                onClick={() => onDelete(group.id)}
                size="small"
                type="text"
              />
            </Space>
          </div>
        ))}
      </div>
      <Button
        block
        className="word-section-add-button"
        icon={<PlusIcon aria-hidden />}
        onClick={() =>
          change((draft) => {
            draft.push({
              id: idFactory(),
              name_zh: "",
              name_en: ""
            });
          })
        }
        type="dashed"
      >
        {t("add_sense_group")}
      </Button>
    </Card>
  );
}
