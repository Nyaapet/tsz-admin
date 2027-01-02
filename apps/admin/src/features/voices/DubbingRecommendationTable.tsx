import { useState, type DragEvent } from "react";
import { GripVerticalIcon } from "lucide-react";
import { speechAccentGroup } from "@tsz/shared";
import type { AdminDubbingRecommendation, AdminSpeechVoice } from "@tsz/types";
import { AudioPlayButton } from "@nyaapet/ui/admin/controls";
import { Button, Typography } from "@nyaapet/ui/admin/display";
import { Checkbox, Input } from "@nyaapet/ui/admin/forms";
import { LexiconTable, type LexiconColumn } from "@/components/LexiconTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { DubbingRecommendationActions } from "./DubbingRecommendationActions";
import { VoiceName, VoiceRate, VoiceVolume } from "./VoiceDisplay";
import {
  recommendationError,
  recommendationVoiceCounts,
  recommendationVoiceIdentity,
  sideName,
  type DubbingDraft,
  type DubbingSide
} from "./dubbing-model";
import { useVoiceTranslation } from "./i18n";

type Recommendation = AdminDubbingRecommendation;

interface Props {
  group: DubbingDraft;
  side: DubbingSide;
  voices: AdminSpeechVoice[];
  canEdit: boolean;
  editable: boolean;
  canAudition: boolean;
  activeId?: string;
  onAudition: (voice: AdminSpeechVoice, item: Recommendation) => void;
  onEdit: (item: Recommendation) => void;
  onChange: (update: (items: Recommendation[]) => Recommendation[]) => void;
  onMove: (id: string, targetId: string, after: boolean) => void;
}

function dropAfter(event: DragEvent<HTMLTableRowElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientY > rect.top + rect.height / 2;
}

export function DubbingRecommendationTable({
  group,
  side,
  voices,
  canEdit,
  editable,
  canAudition,
  activeId,
  onAudition,
  onEdit,
  onChange,
  onMove
}: Props) {
  const { t } = useVoiceTranslation();
  const label = sideName(side, t);
  const rows = group[side];
  const counts = recommendationVoiceCounts(rows, voices);
  // 每个分组、口音独立挂载，只有发起拖动的表格会响应落点。
  const [dragging, setDragging] = useState<string>();
  const [target, setTarget] = useState<{ id: string; after: boolean }>();
  const canReorder = editable && rows.length > 1;
  function finishDrag() {
    setDragging(undefined);
    setTarget(undefined);
  }
  function patch(
    id: string,
    fields: Partial<Pick<Recommendation, "name" | "selected">>
  ) {
    onChange((items) =>
      items.map((item) => (item.id === id ? { ...item, ...fields } : item))
    );
  }
  function move(index: number, step: number) {
    const from = rows[index],
      to = rows[index + step];
    if (canReorder && from && to) onMove(from.id, to.id, step > 0);
  }
  const columns: LexiconColumn<Recommendation>[] = [
    {
      key: "use",
      title: t("use_recommendation"),
      render: (item) => (
        <Checkbox
          aria-label={t("select_side_recommendation", {
            side: label,
            name: item.name
          })}
          disabled={!editable}
          checked={item.selected !== false}
          onChange={(e) => patch(item.id, { selected: e.target.checked })}
        />
      )
    },
    {
      key: "order",
      title: t("order"),
      render: (item, index) => (
        <div className="dubbing-item-order">
          <span>{index + 1}</span>
          {editable && (
            <Button
              size="small"
              type="text"
              data-dubbing-drag-handle=""
              aria-label={t("drag_recommendation", {
                side: label,
                name: item.name
              })}
              title={t("drag_recommendation_help")}
              icon={<GripVerticalIcon aria-hidden />}
              draggable={canReorder}
              disabled={!canReorder}
              onKeyDown={(e) => {
                if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                e.preventDefault();
                move(index, e.key === "ArrowUp" ? -1 : 1);
              }}
            />
          )}
        </div>
      )
    },
    {
      key: "voice",
      title: t("voice"),
      render: (item) => {
        const voice = voices.find((v) => v.alias === item.voice_alias);
        const issue = recommendationError(group.name, side, item, voice, t);
        const duplicate =
          (counts.get(recommendationVoiceIdentity(item.voice_alias, voice)) ??
            0) > 1;
        const accent = voice
          ? speechAccentGroup(voice.locale, voice.accent)
          : "other";
        return (
          <>
            <div className="dubbing-item-voice" title={issue ?? undefined}>
              <AudioPlayButton
                type="text"
                size="small"
                label={t("audition_side", { side: label, name: item.name })}
                className={`voice-accent-${accent}`}
                disabled={!canAudition || !!issue || duplicate}
                onPlay={() => voice && onAudition(voice, item)}
              />
              <span className="dubbing-side-identity">
                {voice ? (
                  <VoiceName voice={voice} />
                ) : (
                  t("unavailable_voice", { alias: item.voice_alias })
                )}
              </span>
            </div>
            {issue && (
              <Typography.Text type="danger" className="dubbing-item-issue">
                {issue}
              </Typography.Text>
            )}
            {duplicate && (
              <Typography.Text type="danger" className="dubbing-item-issue">
                {t("recommendation_duplicate_voice")}
              </Typography.Text>
            )}
          </>
        );
      }
    },
    {
      key: "name",
      title: t("recommendation_column"),
      render: (item, index) =>
        canEdit ? (
          <div className="dubbing-name-field" data-name={item.name}>
            <Input.TextArea
              rows={1}
              disabled={!editable}
              className="dubbing-name"
              aria-label={`${label} ${index + 1} ${t("recommendation_name")}`}
              value={item.name}
              title={item.name}
              maxLength={40}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing)
                  e.preventDefault();
              }}
              onChange={(e) =>
                patch(item.id, { name: e.target.value.replace(/[\r\n]/g, "") })
              }
            />
          </div>
        ) : (
          item.name
        )
    },
    {
      key: "rate",
      title: t("rate"),
      render: (item) => <VoiceRate parameters={item.parameters} />
    },
    {
      key: "volume",
      title: t("volume_column"),
      render: (item) => <VoiceVolume parameters={item.parameters} />
    }
  ];
  if (canEdit)
    columns.push({
      key: "action",
      title: t("actions"),
      render: (item, index) => (
        <DubbingRecommendationActions
          name={item.name}
          side={label}
          disabled={!editable}
          onEdit={() => onEdit(item)}
          onMoveUp={index > 0 ? () => move(index, -1) : undefined}
          onMoveDown={
            index + 1 < rows.length ? () => move(index, 1) : undefined
          }
          onRemove={() =>
            onChange((items) => items.filter((value) => value.id !== item.id))
          }
        />
      )
    });
  return (
    <LexiconTable
      ariaLabel={t("side_recommendations", { side: label, name: group.name })}
      columns={columns}
      rows={rows}
      emptyText={
        <TableEmptyState message={t("no_side_voices", { side: label })} />
      }
      rowProps={(item) => ({
        "data-recommendation-id": item.id,
        draggable: canReorder,
        "aria-current": activeId === item.id || undefined,
        className: [
          activeId === item.id && "ui-table-row-active",
          canReorder &&
            dragging === item.id &&
            "dubbing-recommendation-dragging"
        ]
          .filter(Boolean)
          .join(" "),
        "data-drop-position":
          canReorder && target?.id === item.id
            ? target.after
              ? "after"
              : "before"
            : undefined,
        onDragStart: (event) => {
          const control = (event.target as HTMLElement).closest(
            'input, textarea, button, a, [role="checkbox"]'
          );
          if (
            !canReorder ||
            (control && !control.hasAttribute("data-dubbing-drag-handle"))
          ) {
            event.preventDefault();
            return;
          }
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", item.id);
          event.dataTransfer.setDragImage(event.currentTarget, 24, 24);
          setDragging(item.id);
        },
        onDragEnd: finishDrag,
        onDragOver: (event) => {
          if (!canReorder || !dragging || dragging === item.id) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setTarget({ id: item.id, after: dropAfter(event) });
        },
        onDragLeave: (event) => {
          if (!(
            event.relatedTarget instanceof Node &&
            event.currentTarget.contains(event.relatedTarget)
          ))
            setTarget(undefined);
        },
        onDrop: (event) => {
          if (!canReorder || !dragging) return;
          event.preventDefault();
          onMove(dragging, item.id, dropAfter(event));
          finishDrag();
        }
      })}
    />
  );
}
