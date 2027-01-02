import { useId, useState } from "react";
import { Button } from "@nyaapet/ui/admin/display";
import { Form, Input } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const name = useId();
  const [saved, setSaved] = useState("");
  return (
    <Form<{ title: string }>
      name={name}
      layout="vertical"
      onFinish={({ title }) => setSaved(title.trim())}
      onValuesChange={() => setSaved("")}
    >
      <Form.Item
        label="项目名称"
        name="title"
        rules={[
          { required: true, whitespace: true, message: "请输入项目名称" }
        ]}
      >
        <Input placeholder="输入项目名称" maxLength={30} allowClear />
      </Form.Item>
      <Button htmlType="submit">保存示例</Button>
      {saved && <p role="status">本次预览已保存「{saved}」</p>}
    </Form>
  );
}
