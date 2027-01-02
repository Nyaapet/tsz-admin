import { Tag, Space } from "@nyaapet/ui/admin/display";

export default function Example() {
  return (
    <Space wrap>
      <Tag color="processing">进行中</Tag>
      <Tag color="success">已完成</Tag>
      <Tag color="warning">待处理</Tag>
      <Tag color="error">失败</Tag>
    </Space>
  );
}
