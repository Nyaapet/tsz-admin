import { useState } from "react";
import { Checkbox } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const [value, set] = useState(true);
  return (
    <Checkbox checked={value} onChange={(e) => set(e.target.checked)}>
      仅显示已启用
    </Checkbox>
  );
}
