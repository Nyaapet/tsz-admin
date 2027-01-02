import { useState } from "react";
import { Menu } from "@nyaapet/ui/admin/overlays";
const items = ["全部记录", "我的收藏", "最近打开"].map((label) => ({
  label,
  key: label
}));
export default function Example() {
  const [current, select] = useState("全部记录");
  return (
    <Menu
      aria-label="记录范围"
      mode="vertical"
      selectedKeys={[current]}
      items={items}
      onClick={({ key }) => select(key)}
    />
  );
}
