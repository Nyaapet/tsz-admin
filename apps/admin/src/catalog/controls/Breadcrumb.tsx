import { Breadcrumb } from "@nyaapet/ui/admin/display";

export default function Example() {
  return (
    <Breadcrumb
      aria-label="当前位置"
      items={[
        { title: "项目管理" },
        { title: "设计系统" },
        { title: <span aria-current="page">版本记录</span> }
      ]}
    />
  );
}
