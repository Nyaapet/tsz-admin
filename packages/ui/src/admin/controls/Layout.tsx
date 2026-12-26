import type { CSSProperties, Key, ReactNode, AriaAttributes } from "react";
import "./layout.css";

export function SplitPane({
  aside,
  side = "start",
  children,
  className = "",
  align = "stretch",
  sideWidth
}: {
  aside?: ReactNode;
  side?: "start" | "end";
  children: ReactNode;
  className?: string;
  align?: "start" | "stretch";
  sideWidth?: number;
}) {
  const single = aside == null || typeof aside === "boolean";
  return (
    <div
      className={("ui-split-pane " + className).trim()}
      data-single={single || undefined}
      data-align={align}
      data-side={side}
      style={
        sideWidth && !single
          ? ({ "--pane-width": `${sideWidth}px` } as CSSProperties)
          : undefined
      }
    >
      {side === "start" && aside}
      {children}
      {side === "end" && aside}
    </div>
  );
}
export interface ResultColumn<T> {
  key: string;
  title: ReactNode;
  render: (row: T, index: number) => ReactNode;
  className?: string;
}
export function ResultGrid<T>({
  columns,
  rows,
  rowKey,
  classNames,
  empty,
  ...aria
}: Pick<AriaAttributes, "aria-label" | "aria-labelledby"> & {
  columns: readonly ResultColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => Key;
  classNames?: Partial<Record<"root" | "header" | "row", string>>;
  empty?: ReactNode;
}) {
  return (
    <div
      {...aria}
      className={("ui-result-grid " + (classNames?.root ?? "")).trim()}
      role="table"
    >
      <div role="row" className={classNames?.header}>
        {columns.map((col) => (
          <span role="columnheader" key={col.key}>
            {col.title}
          </span>
        ))}
      </div>
      {rows.map((row, i) => (
        <div role="row" className={classNames?.row} key={rowKey(row)}>
          {columns.map((col) => (
            <div className={col.className} role="cell" key={col.key}>
              {col.render(row, i)}
            </div>
          ))}
        </div>
      ))}
      {!rows.length && empty != null && (
        <div role="row">
          <div role="cell" aria-colspan={columns.length}>
            {empty}
          </div>
        </div>
      )}
    </div>
  );
}

/** 可独立放在 Card 中。标签和操作相互独立，避免按钮或开关被嵌套进另一个交互元素。 */
export function SettingRow({
  title,
  description,
  htmlFor,
  children,
  action,
  className = ""
}: {
  title: ReactNode;
  description?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={("ui-setting-row " + className).trim()}>
      <div className="ui-setting-label">
        {htmlFor ? <label htmlFor={htmlFor}>{title}</label> : title}
        {description != null && (
          <div className="ui-setting-note">{description}</div>
        )}
      </div>
      <div className="ui-setting-value">{children}</div>
      {action != null && <div className="ui-setting-action">{action}</div>}
    </div>
  );
}
