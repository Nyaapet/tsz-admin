import { useEffect, useRef } from "react";
import {
  ChevronDownIcon,
  Globe2Icon,
  LockKeyholeIcon,
  Trash2Icon
} from "lucide-react";
import { Button } from "@tsz/ui/admin/display";
import { Dropdown } from "@tsz/ui/admin/overlays";
import type { AdminWordlist } from "@tsz/types";
import { useContentTranslation } from "@/features/content/i18n";

export interface WordlistAction {
  kind: "visibility" | "delete";
  row: AdminWordlist;
  opener: HTMLButtonElement | null;
}

interface Props {
  row: AdminWordlist;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locked: boolean;
  canDelete: boolean;
  canVisibility: boolean;
  onView: (row: AdminWordlist) => void;
  onAction: (action: WordlistAction) => void;
}

export function WordlistActions({
  row,
  open,
  onOpenChange,
  locked,
  canDelete,
  canVisibility,
  onView,
  onAction
}: Props) {
  const { t } = useContentTranslation();
  const trigger = useRef<HTMLButtonElement>(null);
  const published = row.wordlist.state === "published";
  const showVisibility = published || row.wordlist.owner_user_id === null;
  const disabled =
    locked || (!canDelete && (!showVisibility || !canVisibility));
  // 纯悬停时焦点仍可能在搜索框。菜单内的键盘操作和回焦由共享浮层处理。
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented)
        onOpenChange(false);
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open, onOpenChange]);
  function select(kind: WordlistAction["kind"]) {
    onOpenChange(false);
    onAction({ kind, row, opener: trigger.current });
  }
  return (
    <div className="account-list-actions">
      <Button
        size="small"
        type="link"
        aria-label={t("wordlist_view_named", { name: row.wordlist.name })}
        onClick={() => {
          onOpenChange(false);
          onView(row);
        }}
      >
        {t("view")}
      </Button>
      <Dropdown
        trigger="hover"
        placement="bottomRight"
        open={open}
        disabled={disabled}
        onOpenChange={onOpenChange}
        classNames={{ root: "wordlists-menu account-list-action-menu" }}
        menu={{
          items: [
            ...(showVisibility
              ? [
                  {
                    key: "visibility",
                    label: t(published ? "make_private" : "make_public"),
                    icon: published ? <LockKeyholeIcon /> : <Globe2Icon />,
                    disabled: !canVisibility,
                    onClick: () => select("visibility")
                  },
                  { type: "divider" as const }
                ]
              : []),
            {
              key: "delete",
              danger: true,
              disabled: !canDelete,
              label: t("delete_wordlist"),
              icon: <Trash2Icon />,
              onClick: () => select("delete")
            }
          ]
        }}
      >
        <Button
          ref={trigger}
          type="text"
          size="small"
          disabled={disabled}
          title={disabled && !locked ? t("wordlist_readonly") : undefined}
          className="account-list-more"
          aria-label={t("wordlist_more_named", { name: row.wordlist.name })}
        >
          {t("wordlist_more")}
          <ChevronDownIcon />
        </Button>
      </Dropdown>
    </div>
  );
}
