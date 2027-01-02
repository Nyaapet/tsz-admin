import { useState } from "react";
import { Button, Flex, Tag } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [vertical, setVertical] = useState(false);
  return (
    <Flex gap="middle" align="center" wrap>
      <Flex gap="small" vertical={vertical} wrap>
        <Tag>设计</Tag>
        <Tag>开发</Tag>
        <Tag>测试</Tag>
      </Flex>
      <Button type="text" onClick={() => setVertical(!vertical)}>
        {vertical ? "改为横排" : "改为竖排"}
      </Button>
    </Flex>
  );
}
