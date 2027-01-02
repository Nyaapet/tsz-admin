import { useState } from "react";
import { AdminControls } from "@nyaapet/ui/admin/context";
import { Button, Space } from "@nyaapet/ui/admin/display";
import { Input, Switch } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const [locked, set] = useState(true);
  const [value, edit] = useState("初稿");
  return (
    <Space orientation="vertical">
      <Space>
        只读
        <Switch aria-label="只读" checked={locked} onChange={set} />
      </Space>
      <AdminControls componentDisabled={locked} componentSize="small">
        <Space.Compact>
          <Input
            aria-label="项目名称"
            value={value}
            onChange={(e) => edit(e.target.value)}
          />
          <Button onClick={() => edit("初稿")}>还原</Button>
        </Space.Compact>
      </AdminControls>
    </Space>
  );
}
