import "./examples.css";
import { useState } from "react";
import { EditorContainer } from "@nyaapet/ui/admin/editor";
import { ResultGrid } from "@nyaapet/ui/admin/controls";
import { Button, Card, Tag } from "@nyaapet/ui/admin/display";
import { Drawer } from "@nyaapet/ui/admin/overlays";
const rows = [
  {
    name: "book",
    category: "名词",
    description: "书，书籍",
    example: "I borrowed a book."
  },
  {
    name: "book",
    category: "动词",
    description: "预订，预约",
    example: "We need to book a room."
  }
];
export default function Matches() {
  const [current, set] = useState<(typeof rows)[number]>();
  return (
    <EditorContainer className="catalog-example">
      <Card title={<h2 id="matches">相似词条</h2>}>
        <ResultGrid
          aria-labelledby="matches"
          rows={rows}
          rowKey={(row) => row.category}
          columns={[
            {
              key: "state",
              title: "状态",
              render: () => <Tag color="success">已发布</Tag>
            },
            {
              key: "name",
              title: "词条",
              render: (row) => <strong className="tsz-words">{row.name}</strong>
            },
            {
              key: "gloss",
              title: "常用释义",
              render: (row) => row.description
            },
            { key: "kind", title: "词性", render: (row) => row.category },
            {
              key: "open",
              title: "操作",
              render: (row) => (
                <Button type="link" onClick={() => set(row)}>
                  查看词条
                </Button>
              )
            }
          ]}
        />
        <Drawer
          open={!!current}
          title={current?.name}
          size={480}
          onClose={() => set(undefined)}
        >
          <Tag>{current?.category}</Tag> {current?.description}
          <p className="example-reading">{current?.example}</p>
        </Drawer>
      </Card>
    </EditorContainer>
  );
}
