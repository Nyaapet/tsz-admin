import { useState } from "react";
import { EditorSection } from "@nyaapet/ui/admin/editor";
import { Input } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const [closed, collapse] = useState(false);
  return (
    <EditorSection
      label="备注"
      count={1}
      unit="条"
      collapsed={closed}
      onToggle={() => collapse(!closed)}
    >
      <Input aria-label="备注内容" defaultValue="下周一核对进度" />
    </EditorSection>
  );
}
