import { useState } from "react";
import { Empty, Button } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [filtered, set] = useState(true);
  return filtered ? (
    <Empty description="没有符合条件的记录">
      <Button onClick={() => set(false)}>清除筛选</Button>
    </Empty>
  ) : (
    <Button onClick={() => set(true)}>重新筛选</Button>
  );
}
