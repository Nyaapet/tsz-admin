import { Descriptions } from "@nyaapet/ui/admin/display";

export default function Example() {
  return (
    <Descriptions
      bordered
      column={2}
      items={[
        { key: "owner", label: "负责人", children: "林晓" },
        { key: "group", label: "小组", children: "设计" },
        { key: "title", label: "项目", children: "组件规范整理", span: 2 }
      ]}
    />
  );
}
