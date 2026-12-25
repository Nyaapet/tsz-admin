import { useState } from "react";
import { Trash2Icon } from "lucide-react";
import type { NextWorkspaceEntry } from "@tsz/types";
import { Badge, Button, Tag } from "@tsz/ui/admin/display";
import { Drawer } from "@tsz/ui/admin/overlays";
import type { TableColumnsType } from "@tsz/ui/admin/table";
import { AdminTable } from "@/components/AdminTable";
import { useLexiconListTranslation } from "@/features/dictionary/i18n/list";

export const ENTRY_BATCH_LIMIT = 50;

type SelectionProps = {
  rows: NextWorkspaceEntry[];
  label: (row: NextWorkspaceEntry) => string;
  posDisplayName: (code: string) => string;
};

export function EntryStatus({ status }: Pick<NextWorkspaceEntry, "status">) {
  const { t } = useLexiconListTranslation();
  return (
    <Badge
      status={status === "published" ? "success" : "default"}
      text={t(`status_${status}`)}
    />
  );
}

type SelectionDetails = {
  currentIds?: Set<string>;
  blockedIds: Set<string>;
  remove: (id: string) => void;
};

// 已选抽屉和最终确认共用同一份词条展示；只有抽屉能移除勾选。
export function EntrySelectionTable({
  rows,
  label,
  details,
  posDisplayName
}: SelectionProps & {
  details?: SelectionDetails;
}) {
  const { t, i18n } = useLexiconListTranslation();
  const columns: TableColumnsType<NextWorkspaceEntry> = [
    {
      key: "label",
      title: t("entry_name"),
      width: 164,
      render: (_, row) => (
        <span className="tsz-words">
          {label(row)}
          {row.annotation_visible && row.annotation && (
            <sup className="word-list-name-annotation">{row.annotation}</sup>
          )}
        </span>
      )
    },
    {
      key: "gloss",
      title: t("column_common_meaning"),
      render: (_, row) => row.gloss || "—"
    },
    {
      key: "part_of_speech",
      title: t("pos"),
      width: 124,
      render: (_, row) =>
        row.part_of_speech.map(posDisplayName).join(" / ") || "—"
    },
    {
      key: "status",
      title: t("column_entry_status"),
      width: 102,
      render: (_, row) => (
        <>
          <EntryStatus status={row.status} />
          {details?.blockedIds.has(row.id) && (
            <Tag color="warning">{t("next_selection_denied")}</Tag>
          )}
        </>
      )
    }
  ];
  if (details) {
    columns.push(
      {
        key: "location",
        title: t("next_selection_page"),
        width: 88,
        render: (_, row) =>
          details.currentIds
            ? t(
                details.currentIds.has(row.id)
                  ? "next_selection_here"
                  : "next_selection_other"
              )
            : "—"
      },
      {
        key: "remove",
        title: t("actions"),
        width: i18n.language.startsWith("en") ? 88 : 68,
        render: (_, row) => (
          <Button
            type="link"
            size="small"
            aria-label={t("next_selection_remove_label", {
              label: [label(row), row.annotation_visible && row.annotation]
                .filter(Boolean)
                .join(" ")
            })}
            onClick={(event) => {
              const current = event.currentTarget.closest("tr");
              const neighbor =
                current?.nextElementSibling ?? current?.previousElementSibling;
              neighbor?.querySelector("button")?.focus({ preventScroll: true });
              details.remove(row.id);
            }}
          >
            {t("next_selection_remove")}
          </Button>
        )
      }
    );
  }
  return (
    <AdminTable<NextWorkspaceEntry>
      tableId={
        details ? "lexicon-next-selection" : "lexicon-next-archive-review"
      }
      className="lexicon-archive-review"
      rowKey="id"
      dataSource={rows}
      showColumnSettings={false}
      pagination={false}
      size="small"
      scroll={
        details
          ? { x: 640, y: "var(--ui-drawer-viewport)" }
          : { y: "min(360px, 45vh)" }
      }
      columns={columns}
    />
  );
}

export function EntrySelectionBar({
  rows,
  label,
  posDisplayName,
  currentIds,
  blockedIds,
  remove,
  clear,
  archive,
  limitWarning
}: SelectionProps &
  SelectionDetails & {
    clear: () => void;
    archive: () => void;
    limitWarning?: string;
  }) {
  const { t } = useLexiconListTranslation();
  const [open, setOpen] = useState(false);
  const here = rows.filter((row) => currentIds?.has(row.id)).length;
  const scope = currentIds
    ? t("next_selection_scope", { here, other: rows.length - here })
    : t("loading");
  const blocked =
    blockedIds.size > 0
      ? t("next_selection_blocked", { count: blockedIds.size })
      : undefined;
  return (
    <div
      className="lexicon-batch"
      role="group"
      aria-label={t("next_batch_actions")}
    >
      <div className="lexicon-batch-count" role="status">
        <strong>
          {t("next_selection_count", {
            count: rows.length,
            limit: ENTRY_BATCH_LIMIT
          })}
        </strong>
        <span>{scope}</span>
      </div>
      <Button onClick={() => setOpen(true)}>{t("next_selection_view")}</Button>
      <Button type="text" onClick={clear}>
        {t("clear_selection")}
      </Button>
      <Button
        danger
        icon={<Trash2Icon />}
        disabled={!!blocked}
        onClick={archive}
      >
        {t("archive")}({rows.length})
      </Button>
      {blocked && (
        <span className="lexicon-batch-notice" role="status">
          {blocked}
        </span>
      )}
      {limitWarning && (
        <span className="lexicon-batch-notice" role="alert">
          {limitWarning}
        </span>
      )}
      <Drawer
        open={open}
        title={t("next_selection_title", { count: rows.length })}
        size={800}
        classNames={{ body: "lexicon-selection-body" }}
        onClose={() => setOpen(false)}
        destroyOnHidden
        footer={
          <div className="lexicon-batch-footer">
            <span role="status">{scope}</span>
            <Button type="primary" onClick={() => setOpen(false)}>
              {t("next_selection_done")}
            </Button>
          </div>
        }
      >
        <EntrySelectionTable
          rows={rows}
          label={label}
          posDisplayName={posDisplayName}
          details={{ currentIds, blockedIds, remove }}
        />
      </Drawer>
    </div>
  );
}
