import { useState } from "react";
import { SortableDirectory } from "@nyaapet/ui/admin/editor";

export default function Example() {
  const [items, set] = useState([
    { id: "a", title: "概览", note: "本周动态" },
    { id: "b", title: "任务", note: "待处理事项" },
    { id: "c", title: "成员", note: "团队与权限" }
  ]);
  const [active, select] = useState("a");
  return (
    <SortableDirectory
      title="栏目顺序"
      items={items}
      activeId={active}
      describe={(item) => item}
      onSelect={select}
      onOrder={set}
    />
  );
}
