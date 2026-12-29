import type { ComponentPropsWithRef, ReactNode } from "react";
import "./empty-state.css";

/** 空集合或无匹配：标题、描述和操作均可省略，不生成占位图或默认文案。 */
export function EmptyState({
  empty = true,
  title,
  description,
  action,
  children,
  className = "",
  ...props
}: ComponentPropsWithRef<"div"> & {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  empty?: boolean;
}) {
  return (
    <div
      {...props}
      className={
        [empty && "tsz-empty-state", className].filter(Boolean).join(" ") ||
        undefined
      }
    >
      {empty && title != null && <div className="tsz-empty-title">{title}</div>}
      {empty && description != null && (
        <div className="tsz-empty-description">{description}</div>
      )}
      {empty && action != null && (
        <div className="tsz-empty-actions">{action}</div>
      )}
      {children}
    </div>
  );
}
