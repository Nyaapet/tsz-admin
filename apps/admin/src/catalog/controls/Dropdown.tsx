import { useState } from "react";
import { Dropdown } from "@nyaapet/ui/admin/overlays";
import { Button } from "@nyaapet/ui/admin/display";
import { ChevronDown } from "lucide-react";

export default function Example() {
  const [order, setOrder] = useState("按名称");
  return (
    <Dropdown
      trigger={["click"]}
      menu={{
        items: ["按名称", "按更新时间", "按创建时间"].map((label) => ({
          label,
          key: label
        })),
        selectedKeys: [order],
        selectable: true,
        onClick: ({ key }) => setOrder(key)
      }}
    >
      <Button icon={<ChevronDown />} iconPlacement="end">
        {order}
      </Button>
    </Dropdown>
  );
}
