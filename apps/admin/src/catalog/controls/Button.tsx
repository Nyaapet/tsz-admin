import { useState } from "react";
import { Button, Space } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [saved, set] = useState(false);
  return (
    <Space wrap>
      <Button
        type="primary"
        onClick={() => set(true)}
        disabled={saved || undefined}
      >
        {saved ? "已保存" : "保存"}
      </Button>
      <Button onClick={() => set(false)}>还原</Button>
      <Button disabled>禁用</Button>
    </Space>
  );
}
