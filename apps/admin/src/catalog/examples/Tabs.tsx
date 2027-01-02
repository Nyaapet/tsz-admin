import "./examples.css";
import { useState } from "react";
import {
  EditorContainer,
  SortableTabs,
  useSortableRows
} from "@nyaapet/ui/admin/editor";
import { Button, Card } from "@nyaapet/ui/admin/display";
import { CircleMinus, Plus } from "lucide-react";
const options = [
  ["名词", "光，光线"],
  ["动词", "点燃，照亮"],
  ["形容词", "轻的，浅色的"],
  ["副词", "轻装地"]
] as const;
export default function Tabs() {
  const [items, set] = useState(options.slice(0, 3));
  const [active, choose] = useState<string>("名词");
  const sorting = useSortableRows({
    getKey: (row) => row[0],
    items,
    scopeId: "pos",
    dragType: "application/x-example-tab",
    onChange: set
  });
  const missing = options.find((item) => !items.includes(item));
  return (
    <EditorContainer className="catalog-example">
      <Card>
        <SortableTabs
          variant="pill"
          entryHeading={<h2 className="tsz-words">light</h2>}
          sorting={sorting}
          activeKey={active}
          onChange={choose}
          addControl={
            <Button
              icon={<Plus />}
              disabled={!missing}
              onClick={() => {
                if (missing) {
                  set([...items, missing]);
                  choose(missing[0]);
                }
              }}
            >
              添加词性
            </Button>
          }
          items={items.map(([label, value]) => ({
            key: label,
            label,
            actions: (
              <Button
                type="text"
                size="small"
                aria-label={"删除" + label}
                icon={<CircleMinus />}
                disabled={items.length === 1}
                onClick={() => {
                  const next = items.filter(([key]) => key !== label);
                  set(next);
                  if (label === active) choose(next[0]![0]);
                }}
              />
            ),
            children: <p className="example-reading">{value}</p>
          }))}
        />
      </Card>
    </EditorContainer>
  );
}
