import { useState } from "react";
import { GatedButton } from "@nyaapet/ui/admin/controls";
import { Space } from "@nyaapet/ui/admin/display";
import { Checkbox } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const [selected, setSelected] = useState(false);
  return (
    <Space wrap>
      <Checkbox
        checked={selected}
        onChange={(event) => setSelected(event.target.checked)}
      >
        已核对内容
      </Checkbox>
      <GatedButton
        disabled={!selected || undefined}
        reason="请先核对内容"
        onClick={() => setSelected(false)}
      >
        标记完成
      </GatedButton>
    </Space>
  );
}
