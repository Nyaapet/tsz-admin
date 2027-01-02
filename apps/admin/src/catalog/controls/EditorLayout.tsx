import { useState } from "react";
import { EditorLayout } from "@nyaapet/ui/admin/editor";
import { StepNav } from "@nyaapet/ui/admin/controls";
import { Card, Tag } from "@nyaapet/ui/admin/display";
export default function Example() {
  const [step, set] = useState("a");
  return (
    <EditorLayout
      heading={<strong>编辑项目</strong>}
      tools={<Tag>草稿</Tag>}
      steps={
        <StepNav
          label="项目流程"
          current={step}
          onChange={set}
          items={[
            { key: "a", title: "基本信息" },
            { key: "b", title: "复核" }
          ]}
        />
      }
    >
      <Card>{step === "a" ? "编辑项目资料" : "确认项目信息"}</Card>
    </EditorLayout>
  );
}
