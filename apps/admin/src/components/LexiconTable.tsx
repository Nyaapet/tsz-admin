import type {
  ComponentPropsWithoutRef,
  CSSProperties,
  ReactNode,
  Ref
} from "react";
import "./LexiconTable.css";

export interface LexiconColumn<Row> {
  key: string;
  title: ReactNode;
  width?: number;
  pin?: CSSProperties;
  ellipsis?: boolean;
  render: (row: Row, index: number) => ReactNode;
}

type RowProps = ComponentPropsWithoutRef<"tr"> & {
  [attribute: `data-${string}`]: string | boolean | undefined;
};

interface LexiconTableProps<Row extends { id: string }> {
  ariaLabel: string;
  columns: LexiconColumn<Row>[];
  rows: Row[];
  rowProps?: (row: Row) => RowProps;
  emptyText?: ReactNode;
  rowMessage?: (row: Row) => ReactNode;
  loading?: boolean;
  scrollRef?: Ref<HTMLDivElement>;
  width?: number;
  fit?: boolean;
  legacy?: boolean;
}

/** 词库列表和嵌入式配音表共用的表格。列偏好、批量选择和分页由列表页管理。 */
export function LexiconTable<Row extends { id: string }>({
  ariaLabel,
  columns,
  rows,
  rowProps,
  emptyText,
  rowMessage,
  loading,
  scrollRef,
  width,
  fit,
  legacy
}: LexiconTableProps<Row>) {
  return (
    <div
      className={
        legacy ? "word-table-scroll" : "word-table-scroll lexicon-table"
      }
      ref={scrollRef}
      aria-busy={loading}
      data-fit={fit || undefined}
    >
      <table
        className="word-table"
        style={width === undefined ? undefined : { width }}
        aria-label={ariaLabel}
      >
        {columns.some((column) => column.width !== undefined) && (
          <colgroup>
            {columns.map((column) => (
              <col key={column.key} style={{ width: column.width }} />
            ))}
          </colgroup>
        )}
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                data-column-key={column.key}
                style={column.pin}
              >
                {column.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const message = rowMessage?.(row);
            return (
              <tr key={row.id} {...rowProps?.(row)}>
                {message != null ? (
                  <td colSpan={columns.length}>{message}</td>
                ) : (
                  columns.map((column) => (
                    <td
                      key={column.key}
                      data-column-key={column.key}
                      style={column.pin}
                      className={
                        column.ellipsis ? "word-cell-ellipsis" : undefined
                      }
                    >
                      {column.render(row, index)}
                    </td>
                  ))
                )}
              </tr>
            );
          })}
          {!rows.length && (
            <tr>
              <td colSpan={columns.length}>{emptyText}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
