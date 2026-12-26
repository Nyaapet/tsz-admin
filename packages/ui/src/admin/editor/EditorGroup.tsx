import { useId, type ReactNode, type ComponentProps } from "react";
import { DisclosureButton } from "../controls";
import { Card, Flex } from "../display";
import "./group.css";

export function EditorGroup({
  title,
  legacy,
  empty,
  count,
  actions,
  more,
  actionProps,
  collapsed,
  onToggle,
  toggleLabel,
  toggleText,
  bodyId,
  children,
  className = "",
  ...props
}: Omit<
  ComponentProps<typeof Card>,
  "title" | "children" | "extra" | "size"
> & {
  legacy?: boolean;
  title: ReactNode;
  empty?: boolean;
  count?: ReactNode;
  actions?: ReactNode;
  more?: ReactNode;
  actionProps?: ComponentProps<typeof Flex> & Record<`data-${string}`, string>;
  collapsed: boolean;
  onToggle: () => void;
  toggleLabel?: string;
  toggleText?: string;
  bodyId?: string;
  children: ReactNode | (() => ReactNode);
}) {
  const generated = useId();
  const id = bodyId ?? generated;
  return (
    <Card
      {...props}
      data-editor-group={legacy ? undefined : true}
      className={("v3-form-group-card " + className).trim()}
      data-empty-overview={empty || undefined}
      size="small"
      title={
        <span className="v3-form-group-heading">
          {title}
          {count != null && (
            <span className="v3-form-group-count">· {count}</span>
          )}
        </span>
      }
      extra={
        <Flex
          align="center"
          gap="small"
          wrap
          className="v3-form-group-scope"
          {...actionProps}
        >
          {actions}
          {!empty && (
            <DisclosureButton
              size="small"
              className="v3-form-group-menu word-form-card-toggle-state"
              aria-label={toggleLabel}
              controls={id}
              expanded={!collapsed}
              onExpandedChange={onToggle}
              expandText={toggleText}
              collapseText={toggleText}
            />
          )}
          {more}
        </Flex>
      }
    >
      {!collapsed && !empty ? (
        <Flex id={id} vertical>
          {typeof children === "function" ? children() : children}
        </Flex>
      ) : null}
    </Card>
  );
}
