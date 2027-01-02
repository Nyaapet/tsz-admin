import { useState } from "react";
import { Popconfirm } from "@nyaapet/ui/admin/overlays";
import { Button } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [pinned, setPinned] = useState(false);
  const action = pinned ? "取消置顶" : "置顶";
  return (
    <Popconfirm
      title={pinned ? "取消这条记录的置顶？" : "置顶这条记录？"}
      okText={action}
      cancelText="返回"
      onConfirm={() => setPinned(!pinned)}
    >
      <Button>{action}</Button>
    </Popconfirm>
  );
}
