import { useState } from "react";
import { Modal } from "@nyaapet/ui/admin/overlays";
import { Button, Space } from "@nyaapet/ui/admin/display";
import { Input } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const [name, save] = useState("周报");
  const [draft, edit] = useState<string>();
  return (
    <Space wrap>
      <span>{name}</span>
      <Button onClick={() => edit(name)}>编辑名称</Button>
      <Modal
        title="编辑名称"
        width={480}
        open={draft !== undefined}
        okText="应用"
        okButtonProps={{ disabled: !draft?.trim() }}
        onCancel={() => edit(undefined)}
        onOk={() => {
          if (draft?.trim()) {
            save(draft.trim());
            edit(undefined);
          }
        }}
      >
        <Input
          aria-label="名称"
          value={draft ?? ""}
          onChange={(e) => edit(e.target.value)}
          maxLength={20}
        />
      </Modal>
    </Space>
  );
}
