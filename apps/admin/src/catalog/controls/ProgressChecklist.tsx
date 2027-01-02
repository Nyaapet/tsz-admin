import { ProgressChecklist } from "@nyaapet/ui/admin/editor";
export default function Example() {
  return (
    <ProgressChecklist
      currentKey="members"
      items={[
        {
          key: "info",
          label: "基本信息",
          value: "已完成",
          completed: true,
          details: "项目名称和负责人已填写。"
        },
        {
          key: "members",
          label: "成员邀请",
          value: "2 / 3",
          details: "还有一位成员未确认。"
        },
        {
          key: "review",
          label: "确认设置",
          value: "待处理",
          details: "请检查共享范围。"
        }
      ]}
    />
  );
}
