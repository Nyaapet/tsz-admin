import { useState } from "react";
import { UndoRedo } from "@nyaapet/ui/admin/controls";
import { Space } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [changed, set] = useState(true);
  return (
    <Space>
      <UndoRedo
        onUndo={changed ? () => set(false) : undefined}
        onRedo={!changed ? () => set(true) : undefined}
      />
      {changed ? "已修改" : "已还原"}
    </Space>
  );
}
