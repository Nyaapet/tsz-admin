import { Table } from "@nyaapet/ui/admin/table";
import { Tag } from "@nyaapet/ui/admin/display";

const projects = [
  { id: 1, name: "设计系统", owner: "李青", progress: 80 },
  { id: 2, name: "用户访谈", owner: "张然", progress: 100 },
  { id: 3, name: "界面评审", owner: "林晓", progress: 45 },
  { id: 4, name: "素材归档", owner: "徐立", progress: 15 },
  { id: 5, name: "文档整理", owner: "陈晨", progress: 60 },
  { id: 6, name: "版本验收", owner: "王雨", progress: 35 }
];

export default function Example() {
  return (
    <Table
      caption={<span className="sr-only">项目进度</span>}
      rowKey="id"
      size="middle"
      dataSource={projects}
      scroll={{ x: 420 }}
      pagination={{ pageSize: 3, showSizeChanger: false }}
      rowSelection={{
        getCheckboxProps: (row) => ({ "aria-label": "选择" + row.name })
      }}
      columns={[
        { title: "项目", dataIndex: "name" },
        { title: "负责人", dataIndex: "owner" },
        {
          title: "完成度",
          dataIndex: "progress",
          sorter: (a, b) => a.progress - b.progress,
          render: (_, row) => row.progress + "%"
        },
        {
          title: "状态",
          key: "status",
          render: (_, row) =>
            row.progress === 100 ? (
              <Tag color="success">已完成</Tag>
            ) : (
              <Tag color="processing">进行中</Tag>
            )
        }
      ]}
    />
  );
}
