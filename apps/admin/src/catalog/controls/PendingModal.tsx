import { useEffect, useState } from "react";
import { Button } from "@nyaapet/ui/admin/display";
import { Modal, pendingModalProps } from "@nyaapet/ui/admin/overlays";
export default function Example() {
  const [open, show] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = window.setTimeout(() => {
      setBusy(false);
      show(false);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [busy]);
  return (
    <>
      <Button onClick={() => show(true)}>打开提交示例</Button>
      <Modal
        title="确认应用"
        open={open}
        okText="应用"
        cancelText="取消"
        {...pendingModalProps(busy)}
        onOk={() => setBusy(true)}
        onCancel={() => show(false)}
      >
        {busy ? "正在应用设置…" : "应用后将在本示例中模拟一次提交。"}
      </Modal>
    </>
  );
}
