import { useState } from "react";
import { DisclosureButton } from "@tsz/ui/admin/controls";

export default function Example() {
  const [open, set] = useState(false);
  return (
    <DisclosureButton
      expanded={open}
      onExpandedChange={set}
      expandText="更多选项"
      collapseText="收起选项"
    />
  );
}
