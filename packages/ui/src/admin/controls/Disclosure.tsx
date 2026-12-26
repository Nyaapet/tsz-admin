import { ChevronDown, ChevronUp } from "lucide-react";
import type { ReactNode, ComponentProps } from "react";
import { Button } from "../display";
import "./disclosure.css";

export function DisclosureButton({
  expanded,
  onExpandedChange,
  controls,
  expandText = "展开",
  collapseText = "收起",
  ...props
}: Omit<
  ComponentProps<typeof Button>,
  | "onClick"
  | "children"
  | "type"
  | "aria-expanded"
  | "aria-controls"
  | "htmlType"
  | "href"
> & {
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  controls?: string;
  expandText?: ReactNode;
  collapseText?: ReactNode;
}) {
  return (
    <Button
      {...props}
      type="text"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={() => onExpandedChange(!expanded)}
    >
      {expanded ? collapseText : expandText}
      {expanded ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
    </Button>
  );
}

/** 默认保留已挂载的输入。展开状态由宿主控制，同一个按钮可位于面板外部。 */
export function DisclosurePanel({
  open,
  children,
  id,
  className = "",
  innerClassName,
  unmountOnClose = false
}: {
  open: boolean;
  children: ReactNode;
  id?: string;
  className?: string;
  innerClassName?: string;
  unmountOnClose?: boolean;
}) {
  if (unmountOnClose && !open) return null;
  return (
    <div
      id={id}
      className={("ui-disclosure-panel " + className).trim()}
      aria-hidden={!open}
      inert={!open}
    >
      <div className={innerClassName}>{children}</div>
    </div>
  );
}
