import { useState } from "react";
import { CheckList } from "@nyaapet/ui/admin/controls";

export default function Example() {
  const [value, set] = useState([1]);
  return (
    <CheckList
      label="通知方式"
      value={value}
      onChange={set}
      options={[
        { value: 1, label: "站内通知" },
        { value: 2, label: "邮件" }
      ]}
    />
  );
}
