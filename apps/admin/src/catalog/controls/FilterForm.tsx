import { useState } from "react";
import { FilterForm, FilterActions } from "@nyaapet/ui/admin/editor";
import { Form, Input, Select } from "@nyaapet/ui/admin/forms";
import { Space } from "@nyaapet/ui/admin/display";
type Fields = { keyword?: string; state: string };
const initial = { state: "全部" };
export default function Example() {
  const [form] = Form.useForm<Fields>();
  const [query, apply] = useState<Fields>(initial);
  return (
    <Space orientation="vertical">
      <FilterForm
        form={form}
        initialValues={initial}
        onFinish={apply}
        actions={
          <FilterActions
            submitLabel="搜索"
            resetLabel="重置"
            onReset={() => {
              form.resetFields();
              apply(initial);
            }}
          />
        }
      >
        <Form.Item name="keyword" label="关键词">
          <Input allowClear placeholder="输入标题" />
        </Form.Item>
        <Form.Item name="state" label="状态">
          <Select
            options={["全部", "草稿", "已发布"].map((value) => ({
              label: value,
              value
            }))}
          />
        </Form.Item>
      </FilterForm>
      <output>
        当前条件 · {query.state}
        {query.keyword?.trim() && " / " + query.keyword.trim()}
      </output>
    </Space>
  );
}
