import { useId, useState } from "react";
import { SortableDragHandle, useSortableRows } from "@nyaapet/ui/admin/editor";
import { Flex } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [items, set] = useState(["摘要", "正文", "附录"]);
  const scopeId = useId();
  const sorting = useSortableRows({
    getKey: (row) => row,
    items,
    onChange: set,
    scopeId,
    dragType: "application/x-section"
  });
  return (
    <Flex vertical gap="small">
      {items.map((label, index) => (
        <div
          key={label}
          data-drag-row=""
          onDragLeave={sorting.handleDragLeave}
          onDragOver={(e) => sorting.handleDragOver(e, index)}
          onDrop={(e) => sorting.handleDrop(e, index)}
        >
          <SortableDragHandle
            label={"拖动" + label}
            index={index}
            sorting={sorting}
            dragImageSelector="[data-drag-row]"
          />{" "}
          {label}
        </div>
      ))}
    </Flex>
  );
}
