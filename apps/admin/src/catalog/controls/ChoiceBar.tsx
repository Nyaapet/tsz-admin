import { useState } from "react";
import { ChoiceBar } from "@nyaapet/ui/admin/controls";

export default function Example() {
  const [value, set] = useState("all");
  return (
    <ChoiceBar
      label="任务状态"
      value={value}
      onChange={set}
      options={[
        { value: "all", label: "全部" },
        { value: "todo", label: "待办", count: 2 },
        { value: "done", label: "已办", count: 0, disabled: true }
      ]}
    />
  );
}
