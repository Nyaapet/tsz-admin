import {
  useLexiconEditorTranslation,
  LexiconEditorText
} from "@/features/dictionary/i18n/editor";
import { Button, Tabs } from "@nyaapet/ui/admin/display";
import { App, Tooltip } from "@nyaapet/ui/admin/overlays";
import { CircleMinusIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import {
  SortableTabs,
  type SortableRowsController
} from "@nyaapet/ui/admin/editor";
import "../posTabs.css";

interface BasicPosTab {
  key: string;
  label: string;
  posId?: string;
  disabled?: boolean;
  badges?: ReactNode;
  fallbackControl?: ReactNode;
  remove?: {
    onConfirm: () => void;
    disabled?: boolean;
    hint?: ReactNode;
  };
  children: ReactNode;
}

export function V3BasicPosTabs({
  items,
  variant,
  activeKey,
  onChange,
  sorting,
  addControl,
  entryHeading,
  deleteDescription,
  className
}: {
  items: BasicPosTab[];
  variant?: ComponentProps<typeof Tabs>["variant"];
  activeKey?: string;
  onChange?: (key: string) => void;
  sorting: SortableRowsController;
  addControl?: ReactNode;
  entryHeading?: ReactNode;
  deleteDescription?: ReactNode;
  className?: string;
}) {
  const { t } = useLexiconEditorTranslation();
  const { modal } = App.useApp();

  return (
    <SortableTabs
      {...{
        variant,
        activeKey,
        onChange,
        sorting,
        addControl,
        entryHeading,
        className
      }}
      dragLabel={(label) => t("drag_item", { label })}
      dragHelp={t("drag_help")}
      singleItemTitle={t("two_pos_required")}
      items={items.map(({ posId, remove, label, ...item }) => ({
        ...item,
        id: posId,
        label,
        actions: remove && (
          <Tooltip title={remove.hint}>
            <Button
              aria-label={t("delete_item", { label })}
              danger
              disabled={remove.disabled}
              icon={<CircleMinusIcon />}
              onClick={() =>
                modal.confirm({
                  title: (
                    <LexiconEditorText
                      message="delete_pos_title"
                      params={{ label }}
                    />
                  ),
                  content: deleteDescription ?? (
                    <LexiconEditorText message="remove_pos_impact" />
                  ),
                  okText: <LexiconEditorText message="delete" />,
                  okButtonProps: { danger: true },
                  onOk: remove.onConfirm
                })
              }
              size="small"
              type="text"
            />
          </Tooltip>
        )
      }))}
    />
  );
}
