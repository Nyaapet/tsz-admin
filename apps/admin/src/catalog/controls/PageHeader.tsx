import { useState } from "react";
import { Button, PageHeader } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [editing, setEditing] = useState(false);
  return (
    <PageHeader
      headingLevel={2}
      role="presentation"
      title={editing ? "编辑项目" : "项目详情"}
      actions={
        <Button onClick={() => setEditing(!editing)}>
          {editing ? "退出编辑" : "编辑项目"}
        </Button>
      }
    >
      项目编号 PRJ-104
    </PageHeader>
  );
}
