import { useId, useState } from "react";
import { SortableTableRow, useSortableRows } from "@nyaapet/ui/admin/editor";

export default function Example() {
  const [items, set] = useState(["需求确认", "界面评审", "版本验收"]);
  const scopeId = useId();
  const sorting = useSortableRows({
    getKey: (row) => row,
    items,
    scopeId,
    dragType: "application/x-project-stage",
    onChange: set
  });
  return (
    <table aria-label="阶段顺序">
      <thead>
        <tr>
          <th scope="col">排序</th>
          <th scope="col">阶段</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item, index) => (
          <SortableTableRow
            key={item}
            label={"拖动" + item}
            sorting={sorting}
            index={index}
          >
            <td>{item}</td>
          </SortableTableRow>
        ))}
      </tbody>
    </table>
  );
}
