import { useId, useState } from "react";
import { SettingRow } from "@nyaapet/ui/admin/controls";
import { Switch } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const id = useId();
  const [value, set] = useState(true);
  return (
    <SettingRow title="自动保存" htmlFor={id} description="离开时保留编辑内容">
      <Switch id={id} checked={value} onChange={set} />
    </SettingRow>
  );
}
