import { useState } from "react";
import { Progress, Button, Flex } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [percent, set] = useState(60);
  return (
    <Flex align="center" gap="middle">
      <Progress aria-label="处理进度" percent={percent} />
      <Button onClick={() => set(percent === 100 ? 0 : percent + 20)}>
        {percent === 100 ? "重新开始" : "继续"}
      </Button>
    </Flex>
  );
}
