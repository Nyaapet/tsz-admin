import { cefrRank } from "@tsz/shared";
import { useState, type ReactNode } from "react";
import { ChevronDownIcon, ChevronUpIcon, Trash2Icon } from "lucide-react";
import {
  Button,
  Collapse,
  Space,
  Tag,
  Typography
} from "@nyaapet/ui/admin/display";
import { Modal, Tooltip } from "@nyaapet/ui/admin/overlays";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import {
  sortableRowClass,
  useSortableRows,
  type SortableRowsController
} from "../sortableRows";
import { referenceBlockedHint } from "../referenceGuardContext";
import { SortableDragHandle } from "./SortableDragHandle";
import { V3ReferenceBadge } from "./V3ReferenceBadge";

export function SortableRows<T extends { id: string }>({
  items,
  scopeId,
  dragType,
  onChange,
  children
}: {
  items: readonly T[];
  scopeId: string;
  dragType: string;
  onChange: (next: T[]) => void;
  children: (sorting: SortableRowsController) => ReactNode;
}) {
  const sorting = useSortableRows({
    getKey: (row) => row.id,
    items,
    scopeId,
    dragType,
    onChange
  });
  return children(sorting);
}

export function MeaningEditorShell({
  children,
  index,
  level,
  summary,
  subPosLabel,
  sorting,
  expanded,
  onExpandedChange,
  onDelete,
  confirmDelete,
  canDelete,
  deleteDisabledReason,
  nodeId,
  referenceCount = 0
}: {
  children: ReactNode;
  index: number;
  level: string;
  summary: string;
  subPosLabel?: string;
  sorting: SortableRowsController;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onDelete: () => void;
  confirmDelete: boolean;
  canDelete: boolean;
  deleteDisabledReason?: string;
  nodeId: string;
  /** 指向本词义的引用数；大于 0 时不能删除。 */
  referenceCount?: number;
}) {
  const { t } = useLexiconEditorTranslation();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const safeLevel = cefrRank(level) !== undefined ? level : "A1";
  return (
    <div
      data-v3-field="meaning"
      data-v3-node-id={nodeId}
      tabIndex={-1}
      className={sortableRowClass("word-meaning-sortable", sorting, index)}
      onDragOver={(event) => sorting.handleDragOver(event, index)}
      onDragLeave={sorting.handleDragLeave}
      onDrop={(event) => sorting.handleDrop(event, index)}
    >
      <Collapse
        activeKey={expanded ? [nodeId] : []}
        className={`word-meaning-editor word-meaning-editor-v3 word-meaning-editor-${safeLevel.toLowerCase()}`}
        onChange={(keys) =>
          onExpandedChange(
            (Array.isArray(keys) ? keys : [keys]).includes(nodeId)
          )
        }
        items={[
          {
            key: nodeId,
            showArrow: false,
            label: (
              <div className="word-meaning-header-label">
                <div className="word-meaning-header-content">
                  <span
                    className="word-sort-leading"
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    <SortableDragHandle
                      sorting={sorting}
                      index={index}
                      label={t("drag_meaning", { index: index + 1 })}
                      singleItemTitle={t("two_meanings_required")}
                      dragImageSelector=".word-meaning-sortable"
                    />
                  </span>
                  {level && (
                    <Tag className="word-meaning-level-badge">{level}</Tag>
                  )}
                  <Typography.Text className="word-meaning-summary tsz-entry-en">
                    {index + 1}. {summary}
                  </Typography.Text>
                  {subPosLabel ? (
                    <Tag className="word-meaning-sub-pos-badge">
                      {subPosLabel}
                    </Tag>
                  ) : null}
                  <V3ReferenceBadge label={t("meaning")} nodeIds={[nodeId]} />
                </div>
                <span className="word-form-card-toggle-state">
                  <span>{expanded ? t("collapse") : t("expand")}</span>
                  {expanded ? <ChevronUpIcon /> : <ChevronDownIcon />}
                </span>
              </div>
            ),
            extra: (
              <Space
                className="word-meaning-header-actions"
                size={2}
                onClick={(event) => event.stopPropagation()}
              >
                <Tooltip
                  title={
                    !canDelete
                      ? (deleteDisabledReason ?? t("one_meaning_required"))
                      : referenceCount > 0
                        ? referenceBlockedHint(referenceCount, t)
                        : undefined
                  }
                >
                  <Button
                    aria-label={t("delete_meaning", { index: index + 1 })}
                    icon={<Trash2Icon />}
                    disabled={!canDelete || undefined}
                    danger
                    size="small"
                    type="text"
                    onClick={() => {
                      if (!canDelete) return;
                      if (confirmDelete) setDeleteOpen(true);
                      else onDelete();
                    }}
                  />
                </Tooltip>
              </Space>
            ),
            children
          }
        ]}
      />
      <Modal
        title={t("delete_meaning_title")}
        open={deleteOpen}
        style={{ top: 48 }}
        maskClosable={false}
        okText={t("delete_confirm")}
        cancelText={t("cancel")}
        okButtonProps={{ danger: true, disabled: !canDelete }}
        cancelButtonProps={{ autoFocus: true }}
        onCancel={() => setDeleteOpen(false)}
        onOk={() => {
          setDeleteOpen(false);
          if (canDelete) onDelete();
        }}
      >
        <Typography.Text>{summary}</Typography.Text>
      </Modal>
    </div>
  );
}
