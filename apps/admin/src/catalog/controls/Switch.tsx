import { useState } from "react";
import { Switch } from "@nyaapet/ui/admin/forms";
import { Space } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [value, set] = useState(true);
  return (
    <Space>
      接收提醒
      <Switch aria-label="接收提醒" checked={value} onChange={set} />
    </Space>
  );
}
