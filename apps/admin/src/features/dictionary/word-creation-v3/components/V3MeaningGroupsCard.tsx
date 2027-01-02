import { useAdminDisabled } from "@nyaapet/ui/admin/context";
import type { NextMeaningGroup, MeaningGroupV3 } from "@tsz/types";
import { Button, Card, Flex, Space } from "@nyaapet/ui/admin/display";
import { Input } from "@nyaapet/ui/admin/forms";
import { ChevronRightIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { sortableRowClass, useSortableRows } from "../sortableRows";
import { V3SortableRowIndex } from "./V3SortableRowIndex";

const MEANING_GROUP_DRAG_TYPE = "application/x-tsz-v3-meaning-group";
const SORTABLE_ROW_SELECTOR =
  ".word-meaning-group-item, .word-grammar-row, .word-definition-row, .word-sentence-row";
// 与 word-creation.css 的窄屏布局同步，让按钮的 Tab 顺序与视觉顺序一致。
const NARROW_MEANING_GROUP_QUERY = "(max-width: 900px)";

function subscribeToMeaningGroupLayout(notify: () => void) {
  const media = window.matchMedia(NARROW_MEANING_GROUP_QUERY);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

type SubtitleField = "subtitle_zh" | "subtitle_en";
type EditableMeaningGroup = MeaningGroupV3 &
  Pick<NextMeaningGroup, SubtitleField>;

function MeaningGroupFieldLabel({
  context,
  text
}: {
  context: string;
  text: string;
}) {
  return (
    <span className="word-meaning-group-label">
      <span className="sr-only">{context}：</span>
      {text}
    </span>
  );
}

function MeaningGroupSubtitle({
  group,
  groupIndex,
  field,
  narrow,
  onChange
}: {
  group: EditableMeaningGroup;
  groupIndex: number;
  field: SubtitleField;
  narrow: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const [editing, setEditing] = useState(false);
  const english = field === "subtitle_en";
  const index = groupIndex + 1;
  const value = group[field] ?? "";
  const context = t(english ? "group_english" : "group_chinese", { index });
  if (narrow && !value && !editing) {
    const action = t("add_group_subtitle");
    return (
      <Button
        aria-label={`${action} · ${context}`}
        className="word-meaning-group-add-subtitle"
        icon={<PlusIcon aria-hidden />}
        onClick={() => setEditing(true)}
        size="small"
        type="link"
      >
        {action}
      </Button>
    );
  }
  return (
    <label className="word-meaning-group-control word-meaning-group-subtitle">
      {narrow ? (
        <MeaningGroupFieldLabel
          context={context}
          text={t("group_subtitle_label")}
        />
      ) : null}
      <Input
        aria-label={
          narrow
            ? undefined
            : t(english ? "group_subtitle_english" : "group_subtitle_chinese", {
                index
              })
        }
        autoFocus={editing}
        className={english ? "tsz-entry-en" : undefined}
        data-v3-field={field}
        data-v3-node-id={group.id}
        onBlur={() => setEditing(false)}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setEditing(true)}
        placeholder={narrow ? undefined : t("group_subtitle_placeholder")}
        size={narrow ? "small" : undefined}
        value={value}
      />
    </label>
  );
}

export function V3MeaningGroupsCard({
  groups,
  subtitlesAvailable = false,
  wordId,
  headerAction,
  change,
  idFactory,
  onEdit,
  onDelete
}: {
  groups: EditableMeaningGroup[];
  subtitlesAvailable?: boolean;
  wordId?: string;
  headerAction?: React.ReactNode;
  change: (mutation: (groups: EditableMeaningGroup[]) => void) => void;
  onEdit?: (id: string) => void;
  onDelete: (id: string) => void;
  idFactory: () => string;
}) {
  const { t } = useLexiconEditorTranslation();
  const disabled = useAdminDisabled();
  const narrow = useSyncExternalStore(
    subscribeToMeaningGroupLayout,
    () => window.matchMedia(NARROW_MEANING_GROUP_QUERY).matches,
    () => false
  );
  const sorting = useSortableRows({
    getKey: (row) => row.id,
    items: disabled ? [] : groups,
    scopeId: wordId ?? "current-entry",
    dragType: MEANING_GROUP_DRAG_TYPE,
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

  function deleteAction(groupId: string, groupIndex: number) {
    return (
      <Space
        className="word-sort-actions"
        key="delete"
        orientation="horizontal"
        size={8}
      >
        {onEdit && (
          <Button
            aria-label={
              t("meaning_group_details") +
              " · " +
              t("meaning_edit_group") +
              " · " +
              (groups[groupIndex]?.name_zh ||
                groups[groupIndex]?.name_en ||
                groupIndex + 1)
            }
            className="word-meaning-group-details"
            disabled={false}
            icon={<ChevronRightIcon />}
            iconPlacement="end"
            onClick={() => onEdit(groupId)}
            size="small"
            type="text"
          >
            {t("meaning_group_details")}
          </Button>
        )}
        <Button
          aria-label={t("delete_group", { index: groupIndex + 1 })}
          danger
          disabled={disabled || groups.length <= 1}
          icon={<Trash2Icon />}
          onClick={() => onDelete(groupId)}
          size="small"
          type="text"
        />
      </Space>
    );
  }

  function subtitleInput(
    group: EditableMeaningGroup,
    groupIndex: number,
    field: SubtitleField
  ) {
    return (
      <MeaningGroupSubtitle
        group={group}
        groupIndex={groupIndex}
        field={field}
        narrow={narrow}
        onChange={(value) => {
          change((draft) => {
            const target = draft.find((candidate) => candidate.id === group.id);
            if (!target) return;
            if (value) target[field] = value;
            else delete target[field];
          });
        }}
      />
    );
  }

  return (
    <Card
      className="word-meaning-groups-card"
      data-v3-field="meaning_groups"
      data-v3-node-id={wordId ?? "current-entry"}
      size="small"
      title={
        <Flex align="center" gap="small">
          <span>{t(onEdit ? "meaning_shared" : "meaning_groups")}</span>
          {headerAction}
        </Flex>
      }
    >
      <div className="word-meaning-group-list">
        {/* 列名只出一次：每行都重复「中文 / 英文」会把下一行的输入框推远，
            行与行之间的留白就跟着不对称了。 */}
        {groups.length > 0 && (
          <div className="word-meaning-group-heads">
            <span />
            <span>{t("chinese")}</span>
            <span>{t("english")}</span>
            <span />
          </div>
        )}
        {groups.map((group, groupIndex) => (
          <div
            className={sortableRowClass(
              "word-meaning-group-item word-sortable-row",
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
              indexText={
                narrow
                  ? t("group_short_index", { index: groupIndex + 1 })
                  : undefined
              }
              label={t("drag_group", { index: groupIndex + 1 })}
              singleItemTitle={t("two_groups_required")}
              sorting={sorting}
            />
            {narrow ? deleteAction(group.id, groupIndex) : null}
            <div
              className="word-meaning-group-field"
              role={narrow ? "group" : undefined}
              aria-label={narrow ? t("chinese") : undefined}
            >
              {narrow ? (
                <h3 className="word-meaning-group-language">{t("chinese")}</h3>
              ) : null}
              <label className="word-meaning-group-control word-meaning-group-name">
                {narrow ? (
                  <MeaningGroupFieldLabel
                    context={t("group_chinese", { index: groupIndex + 1 })}
                    text={t("group_name_label")}
                  />
                ) : null}
                <Input
                  aria-label={
                    narrow
                      ? undefined
                      : t("group_chinese", { index: groupIndex + 1 })
                  }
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
              </label>
              {subtitlesAvailable &&
                subtitleInput(group, groupIndex, "subtitle_zh")}
            </div>
            <div
              className="word-meaning-group-field"
              role={narrow ? "group" : undefined}
              aria-label={narrow ? t("english") : undefined}
            >
              {narrow ? (
                <h3 className="word-meaning-group-language">{t("english")}</h3>
              ) : null}
              <label className="word-meaning-group-control word-meaning-group-name">
                {narrow ? (
                  <MeaningGroupFieldLabel
                    context={t("group_english", { index: groupIndex + 1 })}
                    text={t("group_name_label")}
                  />
                ) : null}
                <Input
                  aria-label={
                    narrow
                      ? undefined
                      : t("group_english", { index: groupIndex + 1 })
                  }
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
              </label>
              {subtitlesAvailable &&
                subtitleInput(group, groupIndex, "subtitle_en")}
            </div>
            {!narrow ? deleteAction(group.id, groupIndex) : null}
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
        {t("add_meaning_group")}
      </Button>
    </Card>
  );
}
