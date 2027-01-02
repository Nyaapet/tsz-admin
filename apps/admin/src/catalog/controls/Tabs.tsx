import { Tabs } from "@nyaapet/ui/admin/display";

export default function Example() {
  return (
    <Tabs
      variant="pill"
      items={[
        { key: "recent", label: "最近", children: "最近访问的内容" },
        { key: "saved", label: "收藏", children: "已收藏的内容" }
      ]}
    />
  );
}
