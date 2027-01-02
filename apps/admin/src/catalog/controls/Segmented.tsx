import { useState } from "react";
import { Segmented } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const [value, set] = useState("全部");
  return (
    <Segmented
      aria-label="显示范围"
      variant="surface"
      value={value}
      onChange={set}
      options={["全部", "进行中", "已完成"]}
    />
  );
}
