import { useState } from "react";
import { DisclosureButton, DisclosurePanel } from "@nyaapet/ui/admin/controls";
import { Input } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const [open, set] = useState(true);
  return (
    <div>
      <DisclosureButton
        controls="notes"
        expanded={open}
        onExpandedChange={set}
      />
      <DisclosurePanel id="notes" open={open}>
        <Input aria-label="备注" placeholder="输入备注后收起试试" />
      </DisclosurePanel>
    </div>
  );
}
