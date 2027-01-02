import { Collapse } from "@nyaapet/ui/admin/display";

export default function Example() {
  return (
    <Collapse
      accordion
      items={[
        { key: "scope", label: "可见范围", children: "仅团队成员可见。" },
        { key: "history", label: "更新记录", children: "已调整目录顺序。" }
      ]}
    />
  );
}
