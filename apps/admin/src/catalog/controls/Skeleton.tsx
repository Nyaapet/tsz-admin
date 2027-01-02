import { useState } from "react";
import { Skeleton, Button, Flex } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [loading, set] = useState(true);
  return (
    <Flex vertical gap="small">
      {loading ? (
        <Skeleton active paragraph={{ rows: 2 }} />
      ) : (
        <p>本周安排已更新。</p>
      )}
      <div>
        <Button onClick={() => set(!loading)}>
          {loading ? "显示内容" : "显示骨架"}
        </Button>
      </div>
    </Flex>
  );
}
