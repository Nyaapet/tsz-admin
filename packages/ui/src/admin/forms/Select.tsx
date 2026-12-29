import { ChevronDown, ChevronRight, X } from "lucide-react";
import RcSelect, {
  type SelectProps as RcSelectProps,
  type DefaultOptionType,
  type BaseOptionType
} from "@rc-component/select";
import RcCascader from "@rc-component/cascader";
import type { PanelProps } from "@rc-component/cascader/es/Panel";
import type { DefaultOptionType as CascadeOption } from "@rc-component/cascader/es/Cascader";
import {
  isValidElement,
  useEffect,
  type CSSProperties,
  type ReactElement,
  type ReactNode
} from "react";
import { useFieldDisabled } from "./Form";
import { EmptyState } from "../../components/ui/empty-state";
import { useAdminControlSize } from "../context";
import { useInterfaceTranslation } from "@tsz/shared/i18n/react";

type MenuParts<T> = Partial<
  Record<
    | "content"
    | "input"
    | "placeholder"
    | "suffix"
    | "prefix"
    | "item"
    | "itemContent"
    | "itemRemove"
    | "clear",
    T
  >
> & { popup?: { root?: T }; root?: T };
export type SelectProps<
  V = unknown,
  O extends BaseOptionType = DefaultOptionType
> = Omit<RcSelectProps<V, O>, "classNames" | "styles"> & {
  size?: "small" | "middle" | "large";
  status?: "error" | "warning" | "";
  variant?: "borderless" | "filled" | "outlined" | "underlined";
  fullLabel?: boolean;
  onOpenChange?: (open: boolean) => void;
  classNames?: MenuParts<string>;
  styles?: MenuParts<CSSProperties>;
};
export function Select<
  V = unknown,
  O extends BaseOptionType = DefaultOptionType
>({
  classNames,
  styles,
  size,
  status,
  variant,
  fullLabel,
  className,
  style,
  onOpenChange,
  onKeyDown,
  disabled,
  suffixIcon,
  allowClear,
  ...props
}: SelectProps<V, O>) {
  const { t } = useInterfaceTranslation();
  size = useAdminControlSize(size);
  const prefix = "ui-select";
  const { root: rootStyle, popup: popupStyles, ...parts } = styles ?? {};
  const { root: rootClass, popup: popupClasses, ...classes } = classNames ?? {};
  useEffect(() => {
    const handleOptionKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        !(target instanceof HTMLElement) ||
        target.getAttribute("role") !== "option" ||
        event.defaultPrevented
      )
        return;
      const list = target.closest('[role="listbox"]');
      if (!list) return;
      const options = [
        ...list.querySelectorAll<HTMLElement>('[role="option"]')
      ];
      const current = options.indexOf(target);
      if (current < 0) return;
      if (event.key === "Enter") {
        event.preventDefault();
        const popup = list.closest<HTMLElement>(".ui-select-dropdown");
        const visible = popup?.querySelectorAll<HTMLElement>(
          ".ui-select-item-option"
        )[current];
        (visible ?? target).click();
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const next = options[current + (event.key === "ArrowDown" ? 1 : -1)];
      if (!next) return;
      event.preventDefault();
      next.tabIndex = -1;
      next.focus();
    };
    document.addEventListener("keydown", handleOptionKeyDown);
    return () => document.removeEventListener("keydown", handleOptionKeyDown);
  }, []);
  return (
    <RcSelect<V, O>
      popupAlign={{
        offset: [0, 0],
        overflow: { adjustX: true, adjustY: true, shiftX: true, shiftY: true }
      }}
      {...props}
      prefixCls={prefix}
      className={[
        className,
        rootClass,
        variant && `${prefix}-${variant}`,
        fullLabel && `${prefix}-full-label`,
        status && `${prefix}-status-${status}`,
        size &&
          `${prefix}-${size === "small" ? "sm" : size === "large" ? "lg" : "md"}`
      ]
        .filter(Boolean)
        .join(" ")}
      style={{ ...rootStyle, ...style }}
      styles={parts}
      classNames={classes}
      disabled={useFieldDisabled(disabled)}
      suffixIcon={
        suffixIcon === undefined ? (
          <ChevronDown size="1em" aria-hidden="true" />
        ) : (
          suffixIcon
        )
      }
      allowClear={
        allowClear === true
          ? {
              clearIcon: <X size="1em" aria-hidden="true" />,
              label: t("actions.clear")
            }
          : allowClear && { label: t("actions.clear"), ...allowClear }
      }
      removeIcon={<X size="1em" aria-label={t("actions.remove")} />}
      notFoundContent={
        props.loading ? (
          props.notFoundContent === undefined ? (
            <span role="status">{t("status.loading")}</span>
          ) : (
            props.notFoundContent
          )
        ) : props.notFoundContent === undefined ||
          (typeof props.notFoundContent === "string" &&
            props.notFoundContent !== "") ? (
          <EmptyState
            description={props.notFoundContent ?? t("status.noData")}
          />
        ) : (
          props.notFoundContent
        )
      }
      onPopupVisibleChange={onOpenChange}
      onKeyDown={onKeyDown}
      popupClassName={popupClasses?.root}
      popupStyle={popupStyles?.root}
      getPopupContainer={
        props.getPopupContainer ??
        ((anchor: HTMLElement) =>
          anchor.closest<HTMLElement>('[role="dialog"]') ?? document.body)
      }
    />
  );
}
export function AutoComplete<O extends BaseOptionType = DefaultOptionType>({
  children,
  ...props
}: SelectProps<string, O> & { children?: ReactNode }) {
  const input = isValidElement(children)
    ? (children as ReactElement)
    : undefined;
  return (
    <Select<string, O>
      {...props}
      mode="combobox"
      suffixIcon={null}
      getInputElement={input ? () => input : undefined}
    />
  );
}
function Panel<O extends CascadeOption = CascadeOption>({
  disabled,
  ...props
}: PanelProps<O>) {
  const { t } = useInterfaceTranslation();
  return (
    <RcCascader.Panel<O>
      {...props}
      prefixCls="ui-cascader"
      notFoundContent={
        props.notFoundContent === undefined ||
        (typeof props.notFoundContent === "string" &&
          props.notFoundContent !== "") ? (
          <EmptyState
            description={props.notFoundContent ?? t("status.noData")}
          />
        ) : (
          props.notFoundContent
        )
      }
      disabled={useFieldDisabled(disabled)}
      expandIcon={<ChevronRight size="1em" aria-hidden="true" />}
      loadingIcon={<span aria-label={t("status.loading")}>…</span>}
    />
  );
}
export const Cascader = { Panel };
