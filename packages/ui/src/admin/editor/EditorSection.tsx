import { DisclosurePanel } from "../controls/Disclosure";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { Button, Card, Tag, Typography } from "../display";
import { useRef, type ReactNode } from "react";
import "./EditorSection.css";

interface EditorSectionProps {
  label: string;
  count: number;
  unit: string;
  collapsed: boolean;
  onToggle: () => void;
  extra?: ReactNode;
  headerAction?: ReactNode;
  locale?: string;
  toggleLabel?: string;
  actionLabel?: string;
  actionText?: string;
  children: ReactNode;
}

export function EditorSection({
  children,
  headerAction,
  locale,
  ...props
}: EditorSectionProps) {
  return (
    <Card
      size="small"
      role="region"
      aria-label={props.label}
      data-definition-locale={locale}
      className={`word-meaning-section word-meaning-section-card${props.collapsed ? " is-collapsed" : ""}`}
      title={<EditorSectionTitle {...props} />}
      extra={headerAction}
    >
      <EditorSectionBody collapsed={props.collapsed}>
        {children}
      </EditorSectionBody>
    </Card>
  );
}

export function EditorSectionTitle({
  label,
  count,
  unit,
  collapsed,
  onToggle,
  extra,
  toggleLabel = label,
  actionText = collapsed ? "展开" : "收起",
  actionLabel = actionText + label
}: Omit<EditorSectionProps, "children">) {
  const titleRef = useRef<HTMLElement>(null);
  return (
    <div
      className="word-meaning-section-bar is-interactive"
      onClick={(event) => {
        // 标题、计数、摘要和留白均可切换；额外操作及其浮层独立处理。
        const target = event.target;
        if (
          event.defaultPrevented ||
          !(target instanceof Element) ||
          !event.currentTarget.contains(target)
        )
          return;
        if (
          target.closest(
            'button, a, input, select, textarea, label, [role="button"], [role="switch"], [role="checkbox"], [contenteditable="true"]'
          )
        )
          return;
        titleRef.current?.focus({ preventScroll: true });
        onToggle();
      }}
    >
      <div className="word-meaning-section-title-group">
        <Typography.Text
          ref={titleRef}
          strong
          aria-expanded={!collapsed}
          aria-label={toggleLabel}
          className="word-meaning-section-title is-interactive"
          onClick={onToggle}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            onToggle();
          }}
          role="button"
          tabIndex={0}
        >
          {label}
        </Typography.Text>
        <div className="word-meaning-section-title-actions">
          <Tag>{`${count} ${unit}`}</Tag>
          <Button
            aria-expanded={!collapsed}
            aria-label={actionLabel}
            className="word-meaning-section-collapse"
            icon={collapsed ? <ChevronDownIcon /> : <ChevronUpIcon />}
            iconPlacement="end"
            onClick={(event) => {
              event.stopPropagation();
              onToggle();
            }}
            size="small"
            type="text"
          >
            {actionText}
          </Button>
        </div>
        {extra}
      </div>
    </div>
  );
}

export function EditorSectionBody({
  collapsed,
  children
}: {
  collapsed: boolean;
  children: ReactNode;
}) {
  return (
    <DisclosurePanel
      open={!collapsed}
      className={`word-meaning-section-body${collapsed ? " is-collapsed" : ""}`}
      innerClassName="word-meaning-section-body-inner"
    >
      {children}
    </DisclosurePanel>
  );
}
