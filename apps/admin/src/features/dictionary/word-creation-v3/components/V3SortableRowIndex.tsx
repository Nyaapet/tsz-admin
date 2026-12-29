import type { ComponentProps } from "react";
import { SortableDragHandle } from "./SortableDragHandle";
import { V3RowIndex } from "./V3RowIndex";

export function V3SortableRowIndex({
  indexLabel,
  indexText,
  ...handle
}: ComponentProps<typeof SortableDragHandle> & {
  indexLabel: string;
  indexText?: string;
}) {
  return (
    <span className="word-sort-leading lexicon-next-sort-leading">
      <SortableDragHandle {...handle} />
      {indexText ? (
        <span className="word-sort-index-text" aria-label={indexLabel}>
          {indexText}
        </span>
      ) : (
        <V3RowIndex index={handle.index} label={indexLabel} />
      )}
    </span>
  );
}
