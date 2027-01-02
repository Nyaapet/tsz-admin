import { useState } from "react";
import { ReviewDirectory } from "@nyaapet/ui/admin/editor";

const items = [
  "封面",
  "目录",
  "摘要",
  "正文",
  "附录",
  "索引",
  "参考资料",
  "修订记录"
].map((title, index) => ({
  id: title,
  index,
  title,
  note: index < 2 ? "已校对" : "待校对"
}));

export default function Example() {
  const [active, select] = useState("封面");
  const [query, search] = useState("");
  const matches = items.filter((item) => item.title.includes(query.trim()));
  return (
    <ReviewDirectory
      title="校对目录"
      items={matches}
      total={items.length}
      search={query}
      onSearch={search}
      activeId={matches.find((row) => row.id === active)?.id ?? matches[0]?.id}
      onSelect={select}
    />
  );
}
