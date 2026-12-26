import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button, Space, Tag } from "../display";
import { Checkbox } from "../forms";
import { useFieldDisabled } from "../forms/Form";
import { Popover } from "../overlays";
import "./pickers.css";

type Value = string | number;
interface CheckListProps<V extends Value> {
  label: string;
  options: readonly { value: V; label: string }[];
  value: readonly V[];
  onChange: (value: V[]) => void;
  disabled?: boolean;
  allText?: string;
}

export function CheckList<V extends Value>({
  label,
  options,
  value,
  onChange,
  disabled,
  allText = "全选",
  allLabel,
  children
}: CheckListProps<V> & {
  allLabel?: string;
  children?: ReactNode;
}) {
  const off = useFieldDisabled() || disabled;
  const selected = new Set(value);
  const available = new Set(options.map((item) => item.value));
  const hidden = value.filter((item) => !available.has(item));
  const all =
    options.length > 0 && options.every((item) => selected.has(item.value));
  return (
    <div className="ui-check-list" role="group" aria-label={label}>
      <Checkbox
        aria-label={allLabel}
        checked={all}
        indeterminate={!all && options.some((item) => selected.has(item.value))}
        disabled={off || !options.length}
        onChange={(event) =>
          onChange(event.target.checked ? [...hidden, ...available] : hidden)
        }
      >
        {allText}
      </Checkbox>
      {options.map((item) => (
        <Checkbox
          key={item.value}
          checked={selected.has(item.value)}
          disabled={off}
          onChange={(event) =>
            onChange(
              event.target.checked
                ? [...value, item.value]
                : value.filter((key) => key !== item.value)
            )
          }
        >
          {item.label}
        </Checkbox>
      ))}
      {children}
    </div>
  );
}

export function CheckListPicker<V extends Value>({
  label,
  options,
  value,
  onChange,
  disabled,
  allText = "全选",
  closeText = "完成",
  placeholder = "未选择",
  unavailableText = "选项不可用",
  className = ""
}: CheckListProps<V> & {
  closeText?: string;
  placeholder?: string;
  unavailableText?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const names = new Map(options.map((item) => [item.value, item.label]));
  // 原选择已不在可选目录时保留回显，避免全选或取消操作误删旧值。
  const off =
    useFieldDisabled() ||
    !!disabled ||
    !options.length ||
    value.some((key) => !names.has(key));
  useEffect(() => {
    if (off) setOpen(false);
  }, [off]);
  const selected = value.map((key) => ({
    key,
    name: names.get(key) ?? unavailableText
  }));
  return (
    <Popover
      title={label}
      trigger="click"
      open={open}
      disabled={off}
      onOpenChange={setOpen}
      placement="bottomLeft"
      content={
        <CheckList
          label={label}
          options={options}
          value={value}
          onChange={onChange}
          allText={allText}
          allLabel={`${label} ${allText}`}
          disabled={off}
        >
          <Button
            size="small"
            onClick={() => {
              setOpen(false);
              trigger.current?.focus({ preventScroll: true });
            }}
          >
            {closeText}
          </Button>
        </CheckList>
      }
    >
      <Button
        ref={trigger}
        className={("ui-check-list-trigger " + className).trim()}
        aria-label={label}
        aria-description={
          selected.map((item) => item.name).join(", ") || undefined
        }
        disabled={off}
      >
        {selected.length ? (
          <span className="ui-check-list-tags">
            {selected.map((item) => (
              <Tag key={item.key}>{item.name}</Tag>
            ))}
          </span>
        ) : (
          placeholder
        )}
        <ChevronDown aria-hidden size={14} />
      </Button>
    </Popover>
  );
}

/** 一组互斥的按压按钮。选项和数量由调用方提供，零值不会隐藏。 */
export function ChoiceBar<V extends Value>({
  label,
  options,
  value,
  onChange,
  disabled,
  className = "",
  variant = "tinted"
}: {
  label: string;
  options: readonly {
    value: V;
    label: ReactNode;
    count?: number;
    disabled?: boolean;
  }[];
  value?: V;
  onChange: (value: V) => void;
  disabled?: boolean;
  className?: string;
  variant?: "tinted" | "plain";
}) {
  const off = useFieldDisabled() || disabled;
  return (
    <Space
      className={("ui-choice-bar " + className).trim()}
      data-variant={variant}
      wrap
      role="group"
      aria-label={label}
    >
      {options.map((item) => (
        <Button
          key={item.value}
          aria-pressed={item.value === value}
          disabled={off || item.disabled}
          onClick={() => onChange(item.value)}
        >
          {item.count === undefined ? (
            item.label
          ) : (
            <>
              {item.label} · {item.count}
            </>
          )}
        </Button>
      ))}
    </Space>
  );
}
