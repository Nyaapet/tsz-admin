import { useRef, useState } from "react";
import { ArrowUp, ArrowDown, ChevronDown, Trash2 } from "lucide-react";
import { Button } from "@nyaapet/ui/admin/display";
import { Dropdown, Modal } from "@nyaapet/ui/admin/overlays";
import { useVoiceTranslation } from "./i18n";

export function DubbingRecommendationActions({
  name,
  side,
  onEdit,
  onMoveUp,
  onMoveDown,
  onRemove,
  disabled
}: {
  name: string;
  side: string;
  onEdit: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRemove: () => void;
  disabled: boolean;
}) {
  const { t } = useVoiceTranslation();
  const [confirming, setConfirming] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className="word-list-row-actions">
      <Button
        type="link"
        className="word-list-row-action"
        size="small"
        aria-label={t("edit_side", { side, name })}
        onClick={onEdit}
        disabled={disabled}
      >
        {t("adjust")}
      </Button>
      <Dropdown
        trigger={["hover", "click"]}
        placement="bottomRight"
        classNames={{ root: "word-list-action-menu lexicon-row-menu" }}
        disabled={disabled || confirming}
        menu={{
          items: [
            {
              key: "up",
              icon: <ArrowUp size={14} />,
              label: t("move_up"),
              disabled: !onMoveUp,
              onClick: onMoveUp
            },
            {
              key: "down",
              icon: <ArrowDown size={14} />,
              label: t("move_down"),
              disabled: !onMoveDown,
              onClick: onMoveDown
            },
            { key: "divider", type: "divider" },
            {
              key: "remove",
              icon: <Trash2 size={14} />,
              label: t("remove_item"),
              danger: true,
              onClick: () => setConfirming(true)
            }
          ],
          onClick: ({ domEvent }) => {
            if (domEvent.type === "keydown") domEvent.preventDefault();
          }
        }}
      >
        <Button
          ref={trigger}
          size="small"
          type="text"
          aria-haspopup="menu"
          className="word-list-more-action"
          disabled={disabled}
          aria-label={t("more_recommendation", { side, name })}
        >
          {t("more")}
          <ChevronDown />
        </Button>
      </Dropdown>
      {confirming && (
        <Modal
          open
          width={480}
          title={t("delete_side_recommendation", { side, name })}
          okText={t("delete")}
          cancelText={t("cancel")}
          okButtonProps={{ danger: true, disabled }}
          onCancel={() => setConfirming(false)}
          unmountFocusTarget={trigger.current}
          onOk={() => {
            const add = trigger.current
              ?.closest("section")
              ?.querySelector<HTMLButtonElement>("[data-add-recommendation]");
            setConfirming(false);
            onRemove();
            // 确认后该行连同原触发器一起卸载，焦点回到本侧。
            queueMicrotask(() => add?.focus());
          }}
        >
          {t("remove_item_help")}
        </Modal>
      )}
    </div>
  );
}
