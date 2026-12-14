import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { Button, Card, Tag, Typography } from "@tsz/ui/admin/display";
import type { ReactNode } from "react";
import "./V3SenseSection.css";

interface SenseSectionProps {
  label: string;
  count: number;
  unit: string;
  collapsed: boolean;
  onToggle: () => void;
  extra?: ReactNode;
  headerAction?: ReactNode;
  definitionLocale?: string;
  children: ReactNode;
}

export function SenseSection({
  children,
  headerAction,
  definitionLocale,
  ...props
}: SenseSectionProps) {
  return (
    <Card
      size="small"
      role="region"
      aria-label={props.label}
      data-definition-locale={definitionLocale}
      className={`word-sense-section word-sense-section-card${props.collapsed ? " is-collapsed" : ""}`}
      title={<SenseSectionTitle {...props} />}
      extra={headerAction}
    >
      <SenseSectionBody collapsed={props.collapsed}>
        {children}
      </SenseSectionBody>
    </Card>
  );
}

export function SenseSectionTitle({
  label,
  count,
  unit,
  collapsed,
  onToggle,
  extra
}: Omit<SenseSectionProps, "children">) {
  const { t } = useLexiconEditorTranslation();
  return (
    <div
      aria-expanded={!collapsed}
      aria-label={t("toggle_section", { label: label })}
      className="word-sense-section-title is-interactive"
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
      <Typography.Text strong>{label}</Typography.Text>
      <div className="word-sense-section-title-actions">
        {extra}
        <Tag>{`${count} ${unit}`}</Tag>
        <Button
          aria-label={t("toggle_label", {
            action: collapsed ? t("expand") : t("collapse"),
            label: label
          })}
          className="word-sense-section-collapse"
          icon={collapsed ? <ChevronDownIcon /> : <ChevronUpIcon />}
          iconPlacement="end"
          onClick={(event) => {
            event.stopPropagation();
            onToggle();
          }}
          size="small"
          type="text"
        >
          {collapsed ? t("expand") : t("collapse")}
        </Button>
      </div>
    </div>
  );
}

export function SenseSectionBody({
  collapsed,
  children
}: {
  collapsed: boolean;
  children: ReactNode;
}) {
  return (
    <div
      aria-hidden={collapsed}
      className={`word-sense-section-body${collapsed ? " is-collapsed" : ""}`}
      inert={collapsed}
    >
      <div className="word-sense-section-body-inner">{children}</div>
    </div>
  );
}
