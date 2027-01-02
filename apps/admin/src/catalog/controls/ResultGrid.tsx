import { ResultGrid } from "@nyaapet/ui/admin/controls";

export default function Example() {
  return (
    <ResultGrid
      aria-label="团队成员"
      rowKey={(row) => row.id}
      rows={[
        { id: 1, name: "李青", role: "设计" },
        { id: 2, name: "林晓", role: "开发" }
      ]}
      columns={[
        { key: "name", title: "姓名", render: (row) => row.name },
        { key: "role", title: "岗位", render: (row) => row.role }
      ]}
    />
  );
}
