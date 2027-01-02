import { CopyableText } from "@nyaapet/ui/admin/display";

export default function Example() {
  return (
    <CopyableText
      value="设计系统更新记录与组件兼容性检查报告（含桌面端浅色及深色主题对照）"
      ellipsis
      tooltips={["复制完整标题", "已复制标题"]}
    />
  );
}
