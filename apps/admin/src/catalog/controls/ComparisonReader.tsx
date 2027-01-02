import { ComparisonReader } from "@nyaapet/ui/admin/editor";

export default function Example() {
  return (
    <ComparisonReader
      title="历史版本"
      labels={{ comparison: "当前版本", compare: "对照当前版本" }}
      comparison={<p>申请提交后，两个工作日内完成复核。</p>}
      items={[
        {
          id: "2",
          title: "第二版",
          excerpt: "明确复核时限",
          detail: <p>申请提交后，三个工作日内完成复核。</p>
        },
        {
          id: "1",
          title: "第一版",
          excerpt: "初始说明",
          detail: <p>申请提交后，工作人员将进行复核。</p>
        }
      ]}
    />
  );
}
