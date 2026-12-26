import { useState } from "react";
import { SelectionBar } from "@tsz/ui/admin/editor";
import { Button, Flex } from "@tsz/ui/admin/display";
import { Segmented } from "@tsz/ui/admin/forms";

export default function Example() {
  const [all, set] = useState(false);
  const [variant, setVariant] = useState<"edge" | "inset">("inset");
  return (
    <Flex vertical gap="middle">
      <Flex>
        <Segmented
          aria-label="批量操作栏布局"
          value={variant}
          options={[
            { value: "inset", label: "内嵌" },
            { value: "edge", label: "贴边" }
          ]}
          onChange={setVariant}
        />
      </Flex>
      <SelectionBar
        variant={variant}
        label="批量操作"
        count={`已选 ${all ? 8 : 2} 项`}
        scope="共 8 项"
      >
        <Button onClick={() => set(!all)}>
          {all ? "恢复初选" : "选择全部"}
        </Button>
      </SelectionBar>
    </Flex>
  );
}
