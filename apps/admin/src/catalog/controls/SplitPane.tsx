import { useState } from "react";
import { SplitPane } from "@tsz/ui/admin/controls";
import { Card, Flex } from "@tsz/ui/admin/display";
import { Segmented } from "@tsz/ui/admin/forms";

export default function Example() {
  const [side, setSide] = useState<"start" | "end">("start");
  return (
    <Flex vertical gap="middle">
      <Flex>
        <Segmented
          aria-label="辅助栏位置"
          value={side}
          options={[
            { value: "start", label: "左侧目录" },
            { value: "end", label: "右侧材料" }
          ]}
          onChange={setSide}
        />
      </Flex>
      <SplitPane
        side={side}
        aside={<Card>{side === "start" ? "目录" : "参考材料"}</Card>}
      >
        <Card>详情</Card>
      </SplitPane>
    </Flex>
  );
}
