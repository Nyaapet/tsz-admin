import { useState } from "react";
import { EmptyState, Button } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [empty, set] = useState(true);
  return (
    <EmptyState empty={empty} description="暂无收藏">
      <Button onClick={() => set(!empty)}>
        {empty ? "加入示例收藏" : "取消示例收藏"}
      </Button>
    </EmptyState>
  );
}
