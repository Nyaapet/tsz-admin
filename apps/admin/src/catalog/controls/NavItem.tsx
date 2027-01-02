import { useState } from "react";
import { NavItem } from "@nyaapet/ui/admin/controls";

export default function Example() {
  const [active, set] = useState(true);
  return (
    <NavItem
      marker="1"
      title="个人资料"
      description="头像和显示名称"
      active={active}
      onClick={() => set(!active)}
    />
  );
}
