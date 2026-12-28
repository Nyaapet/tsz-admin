import { useAdminDisabled } from "../context";
import { IndexBadge } from "../controls/Actions";
import type { ComponentProps } from "react";
import { SortableDragHandle } from "./SortableDragHandle";
import { sortableRowClass, type SortableRowsController } from "./sortableRows";
/** 行内及编辑器标题共用的圆形序号，index 从 0 开始。 */
export function RowIndex({ index, label }: { index: number; label?: string }) {
  return (
    <IndexBadge className="word-grammar-index" label={label}>
      {index + 1}
    </IndexBadge>
  );
}

export function SortableTableRow({
  sorting,
  index,
  label,
  help,
  singleItemTitle,
  className = "ui-editor-row",
  children,
  ...props
}: ComponentProps<"tr"> & {
  sorting: SortableRowsController;
  index: number;
  label: string;
  help?: string;
  singleItemTitle?: string;
}) {
  const canDrop = !useAdminDisabled() && sorting.canReorder;
  return (
    <tr
      {...props}
      role="row"
      className={sortableRowClass(className, sorting, index)}
      onDragLeave={sorting.handleDragLeave}
      onDragOver={
        canDrop ? (event) => sorting.handleDragOver(event, index) : undefined
      }
      onDrop={canDrop ? (event) => sorting.handleDrop(event, index) : undefined}
    >
      <td role="cell">
        <span className="word-sort-leading lexicon-next-sort-leading">
          <SortableDragHandle
            index={index}
            label={label}
            help={help}
            singleItemTitle={singleItemTitle}
            sorting={sorting}
            dragImageSelector="tr"
          />
          <RowIndex index={index} />
        </span>
      </td>
      {children}
    </tr>
  );
}
