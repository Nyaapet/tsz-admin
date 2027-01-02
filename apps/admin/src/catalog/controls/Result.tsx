import { useState } from "react";
import { Result, Button } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [current, set] = useState(false);
  return (
    <Result
      status={current ? "success" : "403"}
      title={current ? "我的文件" : "无权查看此文件"}
      subTitle={current ? "仅显示当前账号的文件。" : "此文件仅对受邀成员开放。"}
      extra={
        <Button onClick={() => set(!current)}>
          {current ? "查看受限文件" : "返回我的文件"}
        </Button>
      }
    />
  );
}
