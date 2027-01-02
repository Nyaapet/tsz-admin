import { useState } from "react";
import { EditorGroup } from "@nyaapet/ui/admin/editor";
import { Input } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const [closed, collapse] = useState(false);
  const [name, set] = useState("每周计划");
  return (
    <EditorGroup
      title="项目设置"
      collapsed={closed}
      onToggle={() => collapse(!closed)}
    >
      <Input
        aria-label="项目名称"
        value={name}
        onChange={(e) => set(e.target.value)}
      />
    </EditorGroup>
  );
}
