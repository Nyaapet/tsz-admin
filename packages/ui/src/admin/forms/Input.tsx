import { Input as ShadcnInput } from "../../components/ui";
import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type TextareaHTMLAttributes
} from "react";
import { Eye, EyeOff, X } from "lucide-react";
import { useFieldDisabled } from "./Form";
import { useAdminControlSize } from "../context";
import { useInterfaceTranslation } from "@tsz/shared/i18n/react";

export type TextAreaRef = {
  textArea: HTMLTextAreaElement;
  resizableTextArea: { textArea: HTMLTextAreaElement };
  focus: () => void;
  blur: () => void;
};

type Size = "small" | "middle" | "large";
type InputStyle = {
  size?: Size;
  status?: "error" | "warning" | "";
  variant?: "outlined" | "borderless" | "filled" | "underlined";
};
type ClearableProps = {
  allowClear?: boolean;
  onClear?: () => void;
};
type InputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "prefix" | "size"
> &
  InputStyle &
  ClearableProps & {
    prefix?: ReactNode;
    suffix?: ReactNode;
    addonBefore?: ReactNode;
    addonAfter?: ReactNode;
    onPressEnter?: (event: KeyboardEvent<HTMLInputElement>) => void;
  };

function fieldClass(
  prefix: string,
  { size, variant, status }: InputStyle,
  className = ""
) {
  return [
    prefix,
    className,
    size &&
      `${prefix}-${size === "small" ? "sm" : size === "large" ? "lg" : "md"}`,
    variant && `${prefix}-${variant}`,
    status && `${prefix}-status-${status}`
  ]
    .filter(Boolean)
    .join(" ");
}

function clearValue<T extends HTMLInputElement | HTMLTextAreaElement>(
  input: T | null,
  onChange: ((event: ChangeEvent<T>) => void) | undefined,
  onClear: (() => void) | undefined
) {
  if (!input) return;
  input.value = "";
  onChange?.({
    target: input,
    currentTarget: input
  } as ChangeEvent<T>);
  onClear?.();
  input.focus();
}

function ClearButton({
  onClick,
  label
}: {
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className="ui-input-clear-icon"
      aria-label={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <X size={12} aria-hidden="true" />
    </button>
  );
}

const TextInput = forwardRef<HTMLInputElement, InputProps>(function TextInput(
  {
    disabled,
    size,
    status,
    variant,
    className,
    allowClear,
    onClear,
    onPressEnter,
    onKeyDown,
    prefix,
    suffix,
    addonBefore,
    addonAfter,
    value,
    defaultValue,
    onChange,
    ...props
  },
  ref
) {
  const { t } = useInterfaceTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uncontrolledValue, setUncontrolledValue] = useState(
    defaultValue === undefined ? "" : String(defaultValue)
  );
  const resolvedSize = useAdminControlSize(size);
  const resolvedDisabled = useFieldDisabled(disabled);
  const currentValue = value === undefined ? uncontrolledValue : String(value);
  const hasValue = currentValue.length > 0;
  const hasAffix = prefix !== undefined || suffix !== undefined || !!allowClear;
  const hasAddon = addonBefore !== undefined || addonAfter !== undefined;
  const inputClassName = fieldClass(
    "ui-input",
    { size: resolvedSize, status, variant },
    className
  );

  // 增减包裹层时 React 会重建输入节点，搜索和外部聚焦都要指向新节点。
  useImperativeHandle(ref, () => inputRef.current!, [hasAffix, hasAddon]);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    if (value === undefined) setUncontrolledValue(event.target.value);
    onChange?.(event);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    onKeyDown?.(event);
    if (event.key === "Enter" && !event.defaultPrevented) onPressEnter?.(event);
  }

  const input = (
    <ShadcnInput
      {...props}
      unstyled
      ref={inputRef}
      data-shadcn-input="true"
      data-ui-clearable={allowClear || undefined}
      className={inputClassName}
      disabled={resolvedDisabled}
      value={value}
      defaultValue={defaultValue}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
    />
  );

  let content = input;
  if (hasAffix) {
    content = (
      <span
        className={[
          "ui-input-affix-wrapper",
          "ui-input-shadcn-affix",
          resolvedDisabled && "ui-input-affix-wrapper-disabled",
          resolvedSize &&
            `ui-input-${resolvedSize === "small" ? "sm" : resolvedSize === "large" ? "lg" : "md"}`,
          status && `ui-input-status-${status}`,
          variant && `ui-input-${variant}`,
          resolvedSize && `ui-input-affix-wrapper-${resolvedSize}`,
          status && `ui-input-affix-wrapper-status-${status}`,
          variant && `ui-input-affix-wrapper-${variant}`,
          className
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {prefix !== undefined && (
          <span className="ui-input-prefix">{prefix}</span>
        )}
        {input}
        {allowClear && hasValue && !resolvedDisabled && !props.readOnly && (
          <ClearButton
            label={t("actions.clear")}
            onClick={() => {
              if (value === undefined) setUncontrolledValue("");
              clearValue(inputRef.current, onChange, onClear);
            }}
          />
        )}
        {suffix !== undefined && (
          <span className="ui-input-suffix">{suffix}</span>
        )}
      </span>
    );
  }

  if (!hasAddon) return content;

  return (
    <span className="ui-input-group-wrapper">
      <span className="ui-input-group">
        {addonBefore !== undefined && (
          <span className="ui-input-group-addon">{addonBefore}</span>
        )}
        {content}
        {addonAfter !== undefined && (
          <span className="ui-input-group-addon">{addonAfter}</span>
        )}
      </span>
    </span>
  );
});

type TextAreaAutoSize = boolean | { minRows?: number; maxRows?: number };
type TextAreaCount =
  | boolean
  | {
      formatter?: (info: {
        value: string;
        count: number;
        maxLength?: number;
      }) => ReactNode;
    };
type TextAreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "size"> &
  Pick<InputStyle, "status"> &
  ClearableProps & {
    autoSize?: TextAreaAutoSize;
    showCount?: TextAreaCount;
    style?: CSSProperties;
  };

const TextArea = forwardRef<TextAreaRef, TextAreaProps>(function TextArea(
  {
    disabled,
    status,
    className,
    allowClear,
    onClear,
    onChange,
    autoSize,
    showCount,
    ...props
  },
  ref
) {
  const { t } = useInterfaceTranslation();
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const [uncontrolledValue, setUncontrolledValue] = useState(
    props.defaultValue === undefined ? "" : String(props.defaultValue)
  );
  const resolvedDisabled = useFieldDisabled(disabled);
  const hasValue =
    props.value === undefined
      ? uncontrolledValue.length > 0
      : String(props.value).length > 0;

  useLayoutEffect(() => {
    const element = textAreaRef.current;
    if (!element || !autoSize) return;
    element.style.height = "auto";
    const lineHeight =
      Number.parseFloat(getComputedStyle(element).lineHeight) || 20;
    const minRows = typeof autoSize === "object" ? autoSize.minRows : undefined;
    const maxRows = typeof autoSize === "object" ? autoSize.maxRows : undefined;
    const minHeight = minRows ? lineHeight * minRows : 0;
    const maxHeight = maxRows ? lineHeight * maxRows : Number.POSITIVE_INFINITY;
    const contentHeight = Math.max(element.scrollHeight, minHeight);
    element.style.overflowY = contentHeight > maxHeight ? "auto" : "hidden";
    element.style.height = `${Math.min(contentHeight, maxHeight)}px`;
  }, [autoSize, props.value, uncontrolledValue]);

  useImperativeHandle(
    ref,
    () => ({
      get textArea() {
        return textAreaRef.current as HTMLTextAreaElement;
      },
      get resizableTextArea() {
        return { textArea: textAreaRef.current as HTMLTextAreaElement };
      },
      focus: () => textAreaRef.current?.focus(),
      blur: () => textAreaRef.current?.blur()
    }),
    []
  );

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    if (props.value === undefined) setUncontrolledValue(event.target.value);
    onChange?.(event);
  }

  const textValue =
    props.value === undefined ? uncontrolledValue : String(props.value);
  const count = textValue.length;
  const countContent =
    typeof showCount === "object" && showCount.formatter
      ? showCount.formatter({
          value: textValue,
          count,
          maxLength: props.maxLength
        })
      : `${count}${props.maxLength ? `/${props.maxLength}` : ""}`;

  const textarea = (
    <textarea
      {...props}
      ref={textAreaRef}
      className={fieldClass("ui-input", { status }, className)}
      disabled={resolvedDisabled}
      onChange={handleChange}
    />
  );

  if (!allowClear && !showCount) return textarea;

  return (
    <span className="ui-input-textarea-affix-wrapper">
      {textarea}
      {allowClear && hasValue && !resolvedDisabled && !props.readOnly && (
        <ClearButton
          label={t("actions.clear")}
          onClick={() => {
            if (props.value === undefined) setUncontrolledValue("");
            clearValue(textAreaRef.current, onChange, onClear);
          }}
        />
      )}
      {showCount && (
        <span className="ui-input-textarea-count">{countContent}</span>
      )}
    </span>
  );
});

function Password(props: InputProps) {
  const { t } = useInterfaceTranslation();
  const [visible, setVisible] = useState(false);
  const disabled = useFieldDisabled(props.disabled);
  return (
    <TextInput
      {...props}
      type={visible ? "text" : "password"}
      suffix={
        <button
          className="ui-input-password-icon"
          type="button"
          disabled={disabled}
          aria-label={t(
            visible ? "controls.hidePassword" : "controls.showPassword"
          )}
          aria-pressed={visible}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setVisible(!visible)}
        >
          {visible ? (
            <EyeOff size={16} aria-hidden="true" />
          ) : (
            <Eye size={16} aria-hidden="true" />
          )}
        </button>
      }
    />
  );
}

type SearchProps = Omit<InputProps, "onSearch"> & {
  onSearch?: (value: string) => void;
  enterButton?: ReactNode;
  loading?: boolean;
};

function Search({
  onSearch,
  enterButton,
  loading,
  disabled: providedDisabled,
  onPressEnter,
  style,
  className,
  onChange,
  size,
  status,
  ...props
}: SearchProps) {
  const { t } = useInterfaceTranslation();
  const resolvedSize = useAdminControlSize(size);
  const ref = useRef<HTMLInputElement>(null);
  const disabled = useFieldDisabled(providedDisabled);
  const search = () => {
    if (!disabled && !loading) onSearch?.(ref.current?.value ?? "");
  };
  return (
    <span
      className={[
        "ui-input-search",
        fieldClass("ui-input-search", { size: resolvedSize, status }, className)
      ]
        .filter(Boolean)
        .join(" ")}
      style={style}
    >
      <TextInput
        type="search"
        {...props}
        size={resolvedSize}
        status={status}
        ref={ref}
        disabled={disabled}
        onChange={onChange}
        onClear={() => {
          props.onClear?.();
          if (!disabled && !loading) onSearch?.("");
        }}
        onPressEnter={(event) => {
          onPressEnter?.(event);
          if (!event.defaultPrevented && !event.nativeEvent.isComposing) {
            event.preventDefault();
            search();
          }
        }}
      />
      <button
        type="button"
        className="ui-input-search-button"
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        onClick={search}
      >
        {enterButton === true || !enterButton
          ? t("controls.search")
          : enterButton}
      </button>
    </span>
  );
}

export const Input = Object.assign(TextInput, { TextArea, Password, Search });

type NumericValue = number | string;
export interface InputNumberProps<T extends NumericValue = number> extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "defaultValue" | "onChange" | "size" | "min" | "max" | "step"
> {
  size?: Size;
  status?: InputStyle["status"];
  value?: T | null;
  defaultValue?: T | null;
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  controls?: boolean;
  suffix?: ReactNode;
  formatter?: (value: T | null | undefined) => string;
  parser?: (value: string) => T | null;
  onChange?: (value: T | null) => void;
  onStep?: (value: T, info: { offset: number; type: "up" | "down" }) => void;
}

export function InputNumber<T extends NumericValue = number>({
  size,
  status,
  disabled,
  className,
  style,
  suffix,
  min,
  max,
  step = 1,
  precision,
  controls = true,
  value,
  defaultValue,
  formatter,
  parser,
  onChange,
  onStep,
  onKeyDown,
  onFocus,
  onBlur,
  ...props
}: InputNumberProps<T>) {
  const resolvedSize = useAdminControlSize(size);
  const resolvedDisabled = useFieldDisabled(disabled);
  const [uncontrolledValue, setUncontrolledValue] = useState<T | null>(
    defaultValue ?? null
  );
  const [draftText, setDraftText] = useState(
    defaultValue == null ? "" : String(defaultValue)
  );
  const [editing, setEditing] = useState(false);
  const currentValue = value === undefined ? uncontrolledValue : value;

  function normalize(next: T | null): T | null {
    if (next == null) return null;
    const numeric = Number(next);
    if (!Number.isFinite(numeric)) return null;
    let result = numeric;
    if (min !== undefined) result = Math.max(result, min);
    if (max !== undefined) result = Math.min(result, max);
    if (precision !== undefined) result = Number(result.toFixed(precision));
    return result as T;
  }

  function parse(raw: string): T | null {
    if (!raw.trim()) return null;
    if (parser) return normalize(parser(raw));
    const numeric = Number(raw);
    return Number.isFinite(numeric) ? normalize(numeric as T) : null;
  }

  function display(next: T | null): string {
    if (next == null) return "";
    if (formatter) return formatter(next);
    if (precision !== undefined) return Number(next).toFixed(precision);
    return String(next);
  }

  function emit(next: T | null) {
    const normalized = normalize(next);
    if (value === undefined) setUncontrolledValue(normalized);
    setDraftText(display(normalized));
    onChange?.(normalized);
  }

  function stepBy(direction: "up" | "down") {
    const base = currentValue == null ? (min ?? 0) : Number(currentValue);
    const next = normalize((base + (direction === "up" ? step : -step)) as T);
    if (next == null) return;
    if (value === undefined) setUncontrolledValue(next);
    setDraftText(display(next));
    onChange?.(next);
    onStep?.(next, { offset: step, type: direction });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    onKeyDown?.(event);
    if (event.defaultPrevented || resolvedDisabled) return;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      stepBy(event.key === "ArrowUp" ? "up" : "down");
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const raw = event.target.value;
    setDraftText(raw);
    const parsed = parse(raw);
    if (parsed !== null || raw.trim() === "") onChange?.(normalize(parsed));
    if (value === undefined && parsed !== null) setUncontrolledValue(parsed);
  }

  return (
    <span
      className={fieldClass(
        "ui-input-number",
        { size: resolvedSize, status },
        className
      )}
      style={style}
    >
      <span className="ui-input-number-input-wrap">
        <ShadcnInput
          {...props}
          unstyled
          type="text"
          inputMode={props.inputMode ?? "decimal"}
          data-shadcn-input="true"
          className="ui-input ui-input-number-input"
          disabled={resolvedDisabled}
          value={editing ? draftText : display(currentValue)}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={
            currentValue == null ? undefined : Number(currentValue)
          }
          role="spinbutton"
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onFocus={(event) => {
            setEditing(true);
            setDraftText(display(currentValue));
            onFocus?.(event);
          }}
          onBlur={(event) => {
            emit(parse(event.target.value));
            setEditing(false);
            onBlur?.(event);
          }}
        />
        {suffix !== undefined && (
          <span className="ui-input-number-suffix">{suffix}</span>
        )}
      </span>
      {controls && (
        <span className="ui-input-number-actions" aria-hidden="true">
          <button
            type="button"
            className="ui-input-number-action"
            tabIndex={-1}
            disabled={resolvedDisabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => stepBy("up")}
          >
            ▴
          </button>
          <button
            type="button"
            className="ui-input-number-action"
            tabIndex={-1}
            disabled={resolvedDisabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => stepBy("down")}
          >
            ▾
          </button>
        </span>
      )}
    </span>
  );
}
