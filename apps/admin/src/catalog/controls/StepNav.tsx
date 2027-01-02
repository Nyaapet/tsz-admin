import { useState } from "react";
import { StepNav } from "@nyaapet/ui/admin/controls";

export default function Example() {
  const [current, set] = useState("setup");
  return (
    <StepNav
      label="设置流程"
      current={current}
      onChange={set}
      items={[
        { key: "setup", title: "设置" },
        { key: "check", title: "确认" },
        { key: "done", title: "完成" }
      ]}
    />
  );
}
