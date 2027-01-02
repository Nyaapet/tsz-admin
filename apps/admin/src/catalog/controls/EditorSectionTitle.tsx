import { useState } from "react";
import {
  EditorSectionTitle,
  EditorSectionBody
} from "@nyaapet/ui/admin/editor";

export default function Example() {
  const [collapsed, set] = useState(false);
  return (
    <div>
      <EditorSectionTitle
        label="修订记录"
        count={2}
        unit="项"
        collapsed={collapsed}
        onToggle={() => set(!collapsed)}
      />
      <EditorSectionBody collapsed={collapsed}>
        修订标题、补充摘要
      </EditorSectionBody>
    </div>
  );
}
