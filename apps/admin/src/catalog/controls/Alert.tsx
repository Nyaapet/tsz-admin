import { useState } from "react";
import { Alert, Button } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [ok, set] = useState(false);
  return (
    <Alert
      showIcon
      type={ok ? "success" : "error"}
      title={ok ? "示例加载完成" : "加载失败，已保留输入"}
      action={
        <Button size="small" onClick={() => set(!ok)}>
          {ok ? "模拟失败" : "重试"}
        </Button>
      }
    />
  );
}
