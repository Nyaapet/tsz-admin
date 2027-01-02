import { useState } from "react";
import { Spin, Button, Space } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [loading, set] = useState(false);
  return (
    <Space>
      {loading && <Spin description="加载中" />}
      <Button onClick={() => set(!loading)}>
        {loading ? "停止加载" : "开始加载"}
      </Button>
    </Space>
  );
}
