import "./examples.css";
import { useState } from "react";
import { RemovableTag } from "@nyaapet/ui/admin/controls";
import {
  EditorContainer,
  SearchFilters,
  SelectionBar
} from "@nyaapet/ui/admin/editor";
import { Button, Card, Empty, Tag } from "@nyaapet/ui/admin/display";
import { Input, Select, Checkbox } from "@nyaapet/ui/admin/forms";
import { Search } from "lucide-react";

const data = [
  { name: "light", gloss: "光，光线", type: "名词" },
  { name: "bright", gloss: "明亮的", type: "形容词" },
  { name: "sunlight", gloss: "日光", type: "名词" }
];
const empty = { name: "", gloss: "", kind: "全部" };
const labels = { name: "词条", gloss: "释义", kind: "词性" };

export default function Filters() {
  const [expanded, expand] = useState(false);
  const [selected, select] = useState(["light"]);
  const [viewSelected, showSelected] = useState(false);
  const [draft, change] = useState(empty);
  const [filters, apply] = useState(empty);
  const active = (["name", "gloss", "kind"] as const).filter(
    (key) => filters[key] !== empty[key]
  );
  const matches = data.filter(
    (row) =>
      row.name.includes(filters.name.toLowerCase()) &&
      row.gloss.includes(filters.gloss) &&
      (filters.kind === "全部" || filters.kind === row.type)
  );
  const visibleCount = matches.filter((row) =>
    selected.includes(row.name)
  ).length;
  const rows = viewSelected
    ? data.filter((row) => selected.includes(row.name))
    : matches;

  function clear() {
    change(empty);
    apply(empty);
    showSelected(false);
  }

  function updateSelection(next: string[]) {
    select(next);
    if (!next.length) showSelected(false);
  }

  return (
    <EditorContainer className="catalog-example">
      <Card>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            apply({
              ...draft,
              name: draft.name.trim(),
              gloss: draft.gloss.trim()
            });
            showSelected(false);
          }}
        >
          <SearchFilters
            expanded={expanded}
            onToggle={() => expand(!expanded)}
            actions={
              <>
                <Button htmlType="submit" icon={<Search />}>
                  搜索
                </Button>
                <Button type="text" onClick={clear}>
                  清空条件
                </Button>
              </>
            }
            advanced={
              <Select
                aria-label="词性"
                options={["全部", "名词", "形容词"].map((value) => ({
                  value,
                  label: value === "全部" ? "全部词性" : value
                }))}
                value={draft.kind}
                onChange={(kind) => change({ ...draft, kind })}
              />
            }
          >
            <Input
              type="search"
              aria-label="词条"
              placeholder="搜索词条"
              value={draft.name}
              onChange={(e) => change({ ...draft, name: e.target.value })}
            />
            <Input
              type="search"
              aria-label="释义"
              placeholder="搜索释义"
              value={draft.gloss}
              onChange={(e) => change({ ...draft, gloss: e.target.value })}
            />
          </SearchFilters>
        </form>
        {!!active.length && (
          <div className="example-applied" role="group" aria-label="已应用条件">
            {active.map((key) => (
              <RemovableTag
                key={key}
                label={labels[key] + "：" + filters[key]}
                onRemove={() => {
                  change({ ...draft, [key]: empty[key] });
                  apply({ ...filters, [key]: empty[key] });
                  showSelected(false);
                }}
              />
            ))}
          </div>
        )}
        <div className="example-selection">
          {!!selected.length && (
            <SelectionBar
              label="批量操作"
              count={"已选 " + selected.length + " 项"}
              scope={
                "当前结果 " +
                visibleCount +
                " 项 · 其他结果 " +
                (selected.length - visibleCount) +
                " 项"
              }
            >
              <Button
                aria-pressed={viewSelected}
                onClick={() => showSelected(!viewSelected)}
              >
                {viewSelected ? "返回筛选结果" : "查看已选"}
              </Button>
              <Button type="text" onClick={() => updateSelection([])}>
                清空选择
              </Button>
            </SelectionBar>
          )}
          <h2 className="example-results-heading" aria-live="polite">
            {viewSelected ? "已选词条" : "筛选结果"} · {rows.length}
          </h2>
          {rows.map((row) => (
            <div key={row.name} className="example-result">
              <Checkbox
                checked={selected.includes(row.name)}
                onChange={(e) =>
                  updateSelection(
                    e.target.checked
                      ? [...selected, row.name]
                      : selected.filter((n) => n !== row.name)
                  )
                }
              >
                <span className="tsz-words">{row.name}</span>
              </Checkbox>
              <Tag>{row.type}</Tag>
              {row.gloss}
            </div>
          ))}
          {!rows.length && <Empty description="没有符合条件的词条" />}
        </div>
      </Card>
    </EditorContainer>
  );
}
