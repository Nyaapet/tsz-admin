import { useState } from "react";
import { Drawer } from "@nyaapet/ui/admin/overlays";
import { Button } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [open, set] = useState(false);
  return (
    <>
      <Button onClick={() => set(true)}>打开抽屉</Button>
      <Drawer
        title="详细信息"
        size={480}
        open={open}
        onClose={() => set(false)}
      >
        这里可以放任意内容。
      </Drawer>
    </>
  );
}
