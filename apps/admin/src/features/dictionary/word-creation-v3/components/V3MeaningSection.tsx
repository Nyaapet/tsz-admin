import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { Button, Card, Tag, Typography } from "@tsz/ui/admin/display";
import type { ReactNode } from "react";
import "./V3MeaningSection.css";

interface MeaningSectionProps {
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

export function MeaningSection({
  children,
  headerAction,
  definitionLocale,
  ...props
}: MeaningSectionProps) {
  return (
    <Card
      size="small"
      role="region"
      aria-label={props.label}
      data-definition-locale={definitionLocale}
      className={`word-meaning-section word-meaning-section-card${props.collapsed ? " is-collapsed" : ""}`}
      title={<MeaningSectionTitle {...props} />}
      extra={headerAction}
    >
      <MeaningSectionBody collapsed={props.collapsed}>
        {children}
      </MeaningSectionBody>
    </Card>
  );
}

export function MeaningSectionTitle({
  label,
  count,
  unit,
  collapsed,
  onToggle,
  extra
}: Omit<MeaningSectionProps, "children">) {
  const { t } = useLexiconEditorTranslation();
  return (
    <div
      aria-expanded={!collapsed}
      aria-label={t("toggle_section", { label: label })}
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
      <Typography.Text strong>{label}</Typography.Text>
      <div className="word-meaning-section-title-actions">
        {extra}
        <Tag>{`${count} ${unit}`}</Tag>
        <Button
          aria-label={t("toggle_label", {
            action: collapsed ? t("expand") : t("collapse"),
            label: label
          })}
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
          {collapsed ? t("expand") : t("collapse")}
        </Button>
      </div>
    </div>
  );
}

export function MeaningSectionBody({
  collapsed,
  children
}: {
  collapsed: boolean;
  children: ReactNode;
}) {
  return (
    <div
      aria-hidden={collapsed}
      className={`word-meaning-section-body${collapsed ? " is-collapsed" : ""}`}
      inert={collapsed}
    >
      <div className="word-meaning-section-body-inner">{children}</div>
    </div>
  );
}
