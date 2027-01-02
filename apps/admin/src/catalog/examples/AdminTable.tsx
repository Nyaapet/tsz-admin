import { useState } from "react";
import { Search } from "lucide-react";
import { AdminTable } from "@/components/AdminTable";
import { Button, Card, Tag } from "@nyaapet/ui/admin/display";
import { Input, Segmented } from "@nyaapet/ui/admin/forms";
import { Drawer } from "@nyaapet/ui/admin/overlays";

const entries = [
  {
    id: 1,
    name: "light",
    gloss: "光，光线",
    pos: "名词",
    examples: 6,
    published: true
  },
  {
    id: 2,
    name: "bright",
    gloss: "明亮的",
    pos: "形容词",
    examples: 3,
    published: false
  },
  {
    id: 3,
    name: "sunlight",
    gloss: "日光",
    pos: "名词",
    examples: 2,
    published: true
  },
  {
    id: 4,
    name: "shine",
    gloss: "照耀",
    pos: "动词",
    examples: 5,
    published: true
  },
  {
    id: 5,
    name: "glow",
    gloss: "发光",
    pos: "动词",
    examples: 1,
    published: false
  },
  {
    id: 6,
    name: "shadow",
    gloss: "影子",
    pos: "名词",
    examples: 4,
    published: false
  },
  {
    id: 7,
    name: "lamp",
    gloss: "灯",
    pos: "名词",
    examples: 2,
    published: true
  }
];
type Entry = (typeof entries)[number];

export default function Example() {
  const [search, filter] = useState("");
  const [status, choose] = useState("全部");
  const [current, page] = useState(1);
  const [detail, show] = useState<Entry>();
  const term = search.trim().toLowerCase();
  const rows = entries.filter(
    (row) =>
      (status === "全部" || row.published === (status === "已发布")) &&
      (row.name.includes(term) || row.gloss.includes(term))
  );
  return (
    <Card>
      <AdminTable<Entry>
        tableId="catalog-sample-entries"
        rowKey="id"
        caption={<span className="sr-only">词条管理</span>}
        scroll={{ x: 620 }}
        dataSource={rows}
        pagination={{
          current,
          pageSize: 4,
          showSizeChanger: false,
          onChange: page,
          showTotal: (total) => `共 ${total} 条`
        }}
        toolbar={
          <Segmented
            aria-label="发布状态"
            value={status}
            options={["全部", "已发布", "草稿"]}
            onChange={(value) => {
              choose(value);
              page(1);
            }}
          />
        }
        toolbarExtra={
          <Input
            aria-label="搜索词条"
            placeholder="搜索词条或释义"
            prefix={<Search />}
            type="search"
            allowClear
            value={search}
            onChange={(e) => {
              filter(e.target.value);
              page(1);
            }}
          />
        }
        locale={{ emptyText: "没有符合条件的词条" }}
        columns={[
          {
            title: "词条",
            dataIndex: "name",
            width: 122,
            sorter: (a, b) => a.name.localeCompare(b.name),
            render: (_, row) => (
              <strong className="tsz-words">{row.name}</strong>
            )
          },
          { title: "词性", dataIndex: "pos", width: 90 },
          { title: "释义", dataIndex: "gloss" },
          {
            title: "例句数",
            dataIndex: "examples",
            width: 98,
            sorter: (a, b) => a.examples - b.examples
          },
          {
            title: "状态",
            dataIndex: "published",
            width: 105,
            render: (_, row) =>
              row.published ? (
                <Tag color="success">已发布</Tag>
              ) : (
                <Tag>草稿</Tag>
              )
          },
          {
            title: "操作",
            key: "actions",
            width: 80,
            render: (_, row) => (
              <Button
                type="link"
                size="small"
                aria-label={"查看 " + row.name}
                onClick={() => show(row)}
              >
                查看
              </Button>
            )
          }
        ]}
      />
      <Drawer
        open={!!detail}
        title={detail?.name}
        size={480}
        onClose={() => show(undefined)}
      >
        {detail && (
          <>
            <Tag>{detail.pos}</Tag> {detail.gloss}
            <p>例句 {detail.examples} 条</p>
          </>
        )}
      </Drawer>
    </Card>
  );
}
