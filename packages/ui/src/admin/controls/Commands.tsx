import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "../display";
import { useAdminDisabled } from "../context";
import "./commands.css";

interface Command<T> {
  value: T;
  label: string;
  description?: ReactNode;
  shortcut?: string;
  icon?: ReactNode;
}
/** 由输入框持有焦点，宿主决定触发前缀、可选项和关闭时机。 */
export function useCommandList<T extends string | number>({
  items,
  label,
  open,
  onSelect,
  onClose
}: {
  items: readonly Command<T>[];
  label: string;
  open: boolean;
  onSelect: (value: T) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [cursor, setCursor] = useState(0);
  const disabled = useAdminDisabled();
  const visible = open && !disabled && items.length > 0;
  const current = visible ? cursor % items.length : 0;
  const reset = () => setCursor(0);
  function pick(choice: Command<T>) {
    if (!visible) return;
    reset();
    onSelect(choice.value);
  }
  function accept() {
    if (visible) pick(items[current]!);
  }
  function keyDown(e: KeyboardEvent) {
    if (!visible || e.nativeEvent.isComposing) return false;
    switch (e.key) {
      case "ArrowUp":
      case "ArrowDown": {
        const next =
          (current + items.length + (e.key === "ArrowUp" ? -1 : 1)) %
          items.length;
        setCursor(next);
        document
          .getElementById(id + next)
          ?.scrollIntoView?.({ block: "nearest" });
        break;
      }
      case "Escape":
        e.stopPropagation();
        reset();
        onClose();
        break;
      case "Enter":
      case "Tab":
        if (e.shiftKey) return false;
        accept();
        break;
      default:
        return false;
    }
    e.preventDefault();
    return true;
  }
  return {
    open: visible,
    keyDown,
    reset,
    accept,
    controls: visible
      ? { "aria-controls": id, "aria-activedescendant": id + current }
      : {},
    list: visible && (
      <div
        role="listbox"
        id={id}
        className="studio-skill-options"
        aria-label={label}
      >
        {items.map((item, i) => (
          <Button
            type="text"
            role="option"
            tabIndex={-1}
            key={item.value}
            id={id + i}
            aria-label={item.label}
            aria-selected={i === current}
            icon={item.icon}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(item)}
          >
            <span className="studio-skill-name">{item.label}</span>
            {item.description && (
              <span className="studio-skill-description">
                {item.description}
              </span>
            )}
            {item.shortcut && (
              <span className="studio-skill-command">{item.shortcut}</span>
            )}
          </Button>
        ))}
      </div>
    )
  };
}
