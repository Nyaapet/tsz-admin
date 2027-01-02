import { useState } from "react";
import { CheckListPicker } from "@nyaapet/ui/admin/controls";

export default function Example() {
  const [value, set] = useState(["design"]);
  return (
    <CheckListPicker
      label="选择团队"
      value={value}
      onChange={set}
      options={[
        { value: "design", label: "设计" },
        { value: "engineering", label: "研发" },
        { value: "ops", label: "运营" }
      ]}
    />
  );
}
