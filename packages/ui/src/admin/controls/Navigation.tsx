import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../display";
import "./navigation.css";

export function NavItem({
  title,
  description,
  marker,
  badge,
  meta,
  active,
  disabled,
  onClick,
  label,
  tooltip
}: {
  title: ReactNode;
  description?: ReactNode;
  marker?: ReactNode;
  badge?: ReactNode;
  meta?: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  label?: string;
  tooltip?: string;
}) {
  return (
    <Button
      type="text"
      className="ui-nav-item"
      aria-current={active ? "location" : undefined}
      aria-label={label}
      title={tooltip}
      disabled={disabled}
      onClick={onClick}
    >
      {marker != null && <span className="ui-nav-marker">{marker}</span>}
      <strong>{title}</strong>
      {badge != null && <span className="ui-nav-badge">{badge}</span>}
      {description != null && (
        <span className="ui-nav-description">{description}</span>
      )}
      {meta != null && <span className="ui-nav-meta">{meta}</span>}
    </Button>
  );
}

export function ItemPager({
  current,
  total,
  onChange,
  compact = false,
  loop = false,
  previous = "上一项",
  next = "下一项",
  previousLabel,
  nextLabel,
  className = ""
}: {
  /** 从 1 开始。0 表示筛选后没有选中项。*/
  current: number;
  total: number;
  onChange: (page: number) => void;
  compact?: boolean;
  loop?: boolean;
  previous?: string;
  next?: string;
  previousLabel?: string;
  nextLabel?: string;
  className?: string;
}) {
  const valid = current > 0 && current <= total;
  const prev = valid && (loop || current > 1);
  const following = valid && (loop || current < total);
  const left = <ChevronLeft aria-hidden />,
    right = <ChevronRight aria-hidden />;
  return (
    <div
      className={("ui-item-pager " + className).trim()}
      data-compact={compact || undefined}
    >
      <Button
        type={compact ? "default" : "text"}
        size={compact ? "small" : undefined}
        icon={compact ? left : undefined}
        disabled={prev ? undefined : true}
        aria-label={previousLabel ?? previous}
        onClick={() => onChange(current === 1 ? total : current - 1)}
      >
        {compact ? null : (
          <>
            {left}
            {previous}
          </>
        )}
      </Button>
      <span aria-live="polite">
        {valid ? current : "—"} / {total}
      </span>
      <Button
        type={compact ? "default" : "text"}
        size={compact ? "small" : undefined}
        icon={compact ? right : undefined}
        disabled={following ? undefined : true}
        aria-label={nextLabel ?? next}
        onClick={() => onChange(current === total ? 1 : current + 1)}
      >
        {compact ? null : (
          <>
            {next}
            {right}
          </>
        )}
      </Button>
    </div>
  );
}
