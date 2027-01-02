import { useState } from "react";
import { SortableTabs } from "@nyaapet/ui/admin/editor";

export default function Example() {
  const [tabs, setTabs] = useState([
    { key: "inbox", label: "收件箱" },
    { key: "saved", label: "收藏" },
    { key: "sent", label: "已发送" }
  ]);
  return <SortableTabs variant="pill" items={tabs} onReorder={setTabs} />;
}
