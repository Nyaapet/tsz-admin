import { useState } from "react";
import { Drawer, FloatButton } from "@nyaapet/ui/admin/overlays";
import { CircleHelp } from "lucide-react";

export default function Example() {
  const [open, set] = useState(false);
  return (
    <>
      <FloatButton
        aria-label="查看快捷键"
        tooltip={{ title: "查看快捷键" }}
        icon={<CircleHelp />}
        onClick={() => set(true)}
      />
      <Drawer title="快捷键" open={open} size={480} onClose={() => set(false)}>
        <p>
          <kbd>Tab</kbd> 切换焦点
        </p>
        <p>
          <kbd>Esc</kbd> 关闭抽屉
        </p>
      </Drawer>
    </>
  );
}
