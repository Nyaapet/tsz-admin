import type { ReactNode } from "react";
import { X } from "lucide-react";
import { useAdminDisabled } from "../context";
import { Button } from "../display";
import "./chips.css";

export function FilterChip({
  pressed,
  onPressedChange,
  disabled,
  children,
  icon,
  title
}: {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
  icon?: ReactNode;
  title?: string;
}) {
  return (
    <Button
      className="ui-filter-chip"
      size="small"
      icon={icon}
      title={title}
      disabled={disabled}
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
    >
      {children}
    </Button>
  );
}

export function RemovableTag({
  label,
  onRemove,
  removeLabel,
  disabled,
  variant = "tinted"
}: {
  label: string;
  onRemove: () => void;
  removeLabel?: string;
  disabled?: boolean;
  variant?: "tinted" | "outline";
}) {
  const inherited = useAdminDisabled();
  return (
    <button
      type="button"
      className="ui-removable-tag"
      data-tone={variant}
      aria-label={removeLabel ?? "移除" + label}
      disabled={disabled ?? inherited}
      onClick={onRemove}
    >
      <span>{label}</span>
      <X aria-hidden="true" />
    </button>
  );
}
