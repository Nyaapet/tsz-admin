import type { ReactNode } from "react";
import { Redo2, Undo2 } from "lucide-react";
import { Button, type ButtonProps } from "../display";
import { Tooltip } from "../overlays";
import "./actions.css";

export function UndoRedo({
  onUndo,
  onRedo,
  undoLabel = "撤销",
  redoLabel = "重做"
}: {
  onUndo?: () => void;
  onRedo?: () => void;
  undoLabel?: string;
  redoLabel?: string;
}) {
  return (
    <>
      <Button
        type="text"
        icon={<Undo2 />}
        aria-label={undoLabel}
        title={undoLabel}
        disabled={onUndo ? undefined : true}
        onClick={onUndo}
      />
      <Button
        type="text"
        icon={<Redo2 />}
        aria-label={redoLabel}
        title={redoLabel}
        disabled={onRedo ? undefined : true}
        onClick={onRedo}
      />
    </>
  );
}
export function IndexBadge({
  children,
  label,
  className = ""
}: {
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  return (
    <span className={("ui-index-badge " + className).trim()} aria-label={label}>
      {children}
    </span>
  );
}

/** 仅在明确禁用时提示原因，权限判断由调用者提供。 */
interface GatedButtonProps extends ButtonProps {
  /** 置灰原因：disabled 时作为悬浮提示展示；enabled 时不显示提示。 */
  reason?: string;
}

export function GatedButton({ reason, disabled, ...rest }: GatedButtonProps) {
  return (
    <Tooltip title={disabled ? (reason ?? "") : ""}>
      <Button disabled={disabled} {...rest} />
    </Tooltip>
  );
}
