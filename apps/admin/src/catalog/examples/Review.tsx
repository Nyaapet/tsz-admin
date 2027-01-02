import "./examples.css";
import { useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { FilterChip } from "@nyaapet/ui/admin/controls";
import {
  EditorContainer,
  ReviewDirectory,
  ReviewFilters,
  ReviewLayout,
  DirectoryBadge
} from "@nyaapet/ui/admin/editor";
import { Button, Card, Empty, Progress, Tag } from "@nyaapet/ui/admin/display";
import { Segmented } from "@nyaapet/ui/admin/forms";

const entries = (
  [
    ["中心，中央", "Stand in the centre of the room.", "站在房间中央。"],
    ["市中心", "They live near the city centre.", "他们住在市中心附近。"],
    ["活动中心", "We met at the community centre.", "我们在社区活动中心见面。"],
    ["研究中心", "The research centre opened today.", "研究中心今天正式开放。"],
    ["体育中心", "The sports centre is nearby.", "体育中心就在附近。"],
    ["焦点", "She was the centre of attention.", "她是大家关注的焦点。"],
    ["中锋", "He plays centre for our team.", "他在我们队里打中锋。"],
    ["使居中", "Please centre the title.", "请将标题居中。"]
  ] as const
).map(([title, example, translation], index) => ({
  id: String(index),
  index,
  title,
  example,
  translation,
  kind: index === 7 ? "动词" : "名词",
  level: index < 3 ? "A2" : "B1"
}));

export default function Review() {
  const [id, select] = useState("0");
  const [query, filter] = useState("");
  const [closed, collapse] = useState(false);
  const [accent, change] = useState("英式");
  const [reviewed, setReviewed] = useState<string[]>([]);
  const [pendingOnly, onlyPending] = useState(false);
  const word = accent === "英式" ? "centre" : "center";
  const matches = entries.filter(
    (entry) =>
      entry.title.includes(query.trim()) &&
      (!pendingOnly || !reviewed.includes(entry.id))
  );
  const current = matches.find((row) => row.id === id) ?? matches[0];
  const confirmed = current && reviewed.includes(current.id);

  function toggleReview() {
    if (!current) return;
    if (pendingOnly) {
      const index = matches.indexOf(current);
      select(matches[index + 1]?.id ?? matches[index - 1]?.id ?? current.id);
    }
    setReviewed(
      confirmed
        ? reviewed.filter((key) => key !== current.id)
        : [...reviewed, current.id]
    );
  }

  return (
    <EditorContainer className="catalog-example">
      <div className="example-stack">
        <div className="example-review-tools">
          <div className="example-review-progress">
            <span role="status">
              已核对 {reviewed.length} / {entries.length}
            </span>
            <Progress
              aria-label="核对进度"
              percent={(100 * reviewed.length) / entries.length}
              showInfo={false}
            />
          </div>
          <FilterChip pressed={pendingOnly} onPressedChange={onlyPending}>
            仅看待核对
          </FilterChip>
        </div>
        <ReviewLayout
          directory={
            <ReviewDirectory
              title="词义目录"
              items={matches.map((row) => ({
                ...row,
                note:
                  row.kind +
                  (reviewed.includes(row.id) ? " · 已核对" : " · 待核对"),
                badge: (
                  <DirectoryBadge color="processing">
                    {row.level}
                  </DirectoryBadge>
                )
              }))}
              total={entries.length}
              search={query}
              onSearch={filter}
              activeId={current?.id}
              onSelect={select}
              labels={{ search: "搜索词义" }}
            />
          }
        >
          {current ? (
            <Card
              title={
                <h2>
                  词义 {current.index + 1}　{current.title}
                </h2>
              }
              extra={
                <Tag color={confirmed ? "success" : "warning"}>
                  {confirmed ? "已核对" : "待核对"}
                </Tag>
              }
              className="example-review-detail"
            >
              <ReviewFilters
                title="拼写与例句"
                collapsed={closed}
                onToggle={() => collapse(!closed)}
                filters={
                  <Segmented
                    aria-label="口音"
                    options={["英式", "美式"]}
                    value={accent}
                    onChange={(v) => {
                      change(v);
                      collapse(false);
                    }}
                  />
                }
              >
                <div>
                  <h2 className="tsz-words">{word}</h2>
                  <p className="example-reading">
                    {current.example.replace("centre", word)}
                  </p>
                  <p className="example-note">{current.translation}</p>
                </div>
              </ReviewFilters>
              <div className="example-review-actions">
                <Button
                  icon={confirmed ? <RotateCcw /> : <Check />}
                  onClick={toggleReview}
                >
                  {confirmed ? "撤销核对" : "标为已核对"}
                </Button>
              </div>
            </Card>
          ) : (
            <Card className="example-review-empty">
              <Empty
                description={
                  reviewed.length === entries.length && pendingOnly
                    ? "全部词义已核对"
                    : "没有符合条件的词义"
                }
              />
              <Button
                onClick={() => {
                  filter("");
                  onlyPending(false);
                }}
              >
                清空筛选
              </Button>
            </Card>
          )}
        </ReviewLayout>
      </div>
    </EditorContainer>
  );
}
