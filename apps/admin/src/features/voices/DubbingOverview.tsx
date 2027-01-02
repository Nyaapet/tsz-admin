import { useRef, useState } from "react";
import { ChevronDown, ListOrdered, LockKeyhole } from "lucide-react";
import { Button, Tag } from "@nyaapet/ui/admin/display";
import { Modal } from "@nyaapet/ui/admin/overlays";
import { type DubbingDraft, sides, sideName } from "./dubbing-model";
import { useVoiceTranslation } from "./i18n";

export function GroupStats({
  groups,
  dirtyCount
}: {
  groups: DubbingDraft[];
  dirtyCount: number;
}) {
  const { t } = useVoiceTranslation();
  const rows = groups.flatMap((group) => [...group.uk, ...group.us]);
  return (
    <div className="dubbing-stats" role="group" aria-label={t("group_stats")}>
      <span>
        {t("groups_label")}
        <strong>{groups.length}</strong>
      </span>
      <span>
        {t("recommendations_total")}
        <strong>{rows.length}</strong>
      </span>
      <span>
        {t("selected")}
        <strong>{rows.filter((row) => row.selected !== false).length}</strong>
      </span>
      {dirtyCount > 0 && (
        <span>
          {t("unsaved")}
          <strong>{dirtyCount}</strong>
        </span>
      )}
    </div>
  );
}

export function GroupNumber({
  index,
  group
}: {
  index: number;
  group: DubbingDraft;
}) {
  const { t } = useVoiceTranslation();
  return (
    <span
      className="dubbing-group-number"
      aria-hidden="true"
      title={group.is_global ? t("global_fallback") : undefined}
    >
      {group.is_global ? <LockKeyhole size={14} /> : index + 1}
    </span>
  );
}

export function GroupLocator({
  groups,
  drafts,
  onLocate,
  orderControls
}: {
  groups: DubbingDraft[];
  drafts: Record<string, DubbingDraft>;
  onLocate: (id: string) => void;
  orderControls?: (group: DubbingDraft) => React.ReactNode;
}) {
  const { t } = useVoiceTranslation();
  const [open, setOpen] = useState(false);
  const [sorting, setSorting] = useState(false);
  const target = useRef<string | undefined>(undefined);
  const sortMode = sorting && !!orderControls;
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        type="text"
        ref={trigger}
        icon={<ListOrdered />}
        onClick={() => {
          setSorting(false);
          setOpen(true);
        }}
      >
        {t("locate_group")}
        <ChevronDown size={14} />
      </Button>
      <Modal
        open={open}
        width={480}
        title={t(sortMode ? "sort_groups" : "locate_group")}
        onCancel={() => setOpen(false)}
        afterClose={() => {
          const id = target.current;
          target.current = undefined;
          if (id) onLocate(id);
          else trigger.current?.focus({ preventScroll: true });
        }}
        footer={
          <div className="dubbing-settings-footer">
            <div>
              {orderControls && (
                <Button type="text" onClick={() => setSorting(!sorting)}>
                  {t(sortMode ? "locate_group" : "sort_groups")}
                </Button>
              )}
            </div>
            <Button onClick={() => setOpen(false)}>
              {t(sortMode ? "done" : "close_groups")}
            </Button>
          </div>
        }
      >
        {sortMode && <p className="dubbing-order-note">{t("order_effect")}</p>}
        {groups.map((group, index) => {
          const name = (
            <>
              <GroupNumber index={index} group={group} />
              <span className="dubbing-locator-name">{group.name}</span>
              {drafts[group.id] && <Tag color="warning">{t("unsaved")}</Tag>}
            </>
          );
          return sortMode ? (
            <div key={group.id} className="dubbing-locator-row">
              {name}
              {orderControls(group)}
            </div>
          ) : (
            <Button
              type="text"
              key={group.id}
              className="dubbing-locator-row"
              aria-label={[
                group.name,
                drafts[group.id] ? t("unsaved") : "",
                ...sides.map(
                  (side) => `${sideName(side, t)} ${group[side].length}`
                )
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => {
                target.current = group.id;
                setOpen(false);
              }}
            >
              {name}
              {sides.map((side) => (
                <span className="dubbing-locator-total" key={side}>
                  {sideName(side, t)} {group[side].length}
                </span>
              ))}
            </Button>
          );
        })}
      </Modal>
    </>
  );
}
