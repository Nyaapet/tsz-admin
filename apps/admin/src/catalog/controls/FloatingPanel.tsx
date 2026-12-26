import { useState } from "react";
import { FloatingPanel } from "@tsz/ui/admin/editor";
import { Button } from "@tsz/ui/admin/display";
import { Input } from "@tsz/ui/admin/forms";
export default function Example() {
  const [open, set] = useState(false);
  return (
    <>
      <Button onClick={() => set(true)}>打开浮窗</Button>
      {open && (
        <FloatingPanel title="临时笔记" onClose={() => set(false)}>
          <Input.TextArea
            aria-label="笔记内容"
            placeholder="折叠窗口后仍会保留输入"
            rows={4}
          />
        </FloatingPanel>
      )}
    </>
  );
}
