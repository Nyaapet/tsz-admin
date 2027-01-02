import "./examples.css";
import { useLayoutEffect, useRef, useState } from "react";
import { Pencil, Check } from "lucide-react";
import {
  EditorContainer,
  EditorSection,
  DirectoryBadge,
  DirectoryLayout,
  SortableDirectory
} from "@nyaapet/ui/admin/editor";
import { Button, Card, Tag, Space } from "@nyaapet/ui/admin/display";
import { Input, type TextAreaRef } from "@nyaapet/ui/admin/forms";

const entries = [
  [
    "光，光线",
    "A1",
    "the energy from the sun, a lamp, or a flame that makes it possible to see things",
    "The morning light came through the window.",
    "晨光透过窗户照了进来。"
  ],
  [
    "灯，光源",
    "A1",
    "something that produces light",
    "Can you turn on the light?",
    "你能把灯打开吗？"
  ],
  [
    "交通信号灯",
    "A2",
    "a signal that tells traffic when to stop and go",
    "Turn left at the next light.",
    "在下一个红绿灯处左转。"
  ],
  [
    "浅色的",
    "A2",
    "pale in colour",
    "He wore a light blue shirt.",
    "他穿了一件浅蓝色衬衣。"
  ],
  [
    "轻的",
    "A2",
    "not weighing much",
    "This bag is very light.",
    "这个包很轻。"
  ],
  [
    "少量的",
    "B1",
    "small in quantity or degree",
    "We had a light lunch.",
    "我们简单吃了顿午餐。"
  ],
  [
    "点燃",
    "B1",
    "to make something start burning",
    "She lit a candle.",
    "她点燃了一支蜡烛。"
  ],
  [
    "照亮",
    "B2",
    "to provide light for a place",
    "Lanterns lit the path.",
    "灯笼照亮了小路。"
  ]
] as const;
const initial = entries.map(
  ([title, level, definition, example, translation], i) => ({
    id: String(i),
    title,
    level,
    definition: String(definition),
    example,
    translation,
    kind: i < 3 ? "名词" : i < 6 ? "形容词" : "动词"
  })
);
export default function Directory() {
  const [items, setItems] = useState(initial);
  const [id, select] = useState("0");
  const [folded, fold] = useState(false);
  const [examplesClosed, toggle] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const current = items.find((row) => row.id === id)!;
  const text = drafts[id];
  const editing = text !== undefined;
  const editor = useRef<TextAreaRef>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useLayoutEffect(() => {
    if (editing && !folded) editor.current?.focus();
    if (returnFocus.current) {
      returnFocus.current = false;
      trigger.current?.focus();
    }
  }, [editing, folded, id]);

  function edit(value: string) {
    setDrafts((old) => ({ ...old, [id]: value }));
    fold(false);
  }

  function finish(save: boolean) {
    if (save && text !== undefined) {
      setItems((old) =>
        old.map((row) => (row.id === id ? { ...row, definition: text } : row))
      );
    }
    returnFocus.current = true;
    setDrafts((old) => {
      const next = { ...old };
      delete next[id];
      return next;
    });
  }

  return (
    <EditorContainer className="catalog-example">
      <DirectoryLayout
        directory={
          <SortableDirectory
            title="词义"
            items={items}
            activeId={id}
            onSelect={(next) => {
              if (drafts[next] !== undefined) fold(false);
              select(next);
            }}
            onOrder={setItems}
            labels={{ search: "搜索词义或释义" }}
            describe={(item) => ({
              title: item.title,
              note:
                item.kind +
                (drafts[item.id] === undefined ? " · 1 条例句" : " · 编辑中"),
              keywords: [item.definition, item.kind],
              badgeLabel: item.level,
              badge: (
                <DirectoryBadge
                  color={item.level.startsWith("A") ? "success" : "processing"}
                >
                  {item.level}
                </DirectoryBadge>
              )
            })}
          />
        }
      >
        <Card
          title={
            <h2>
              <span className="tsz-words">light</span> · {current.title}
            </h2>
          }
          extra={
            <Space wrap>
              <Tag>{current.kind}</Tag>
              {editing ? (
                <>
                  <Button type="text" onClick={() => finish(false)}>
                    取消
                  </Button>
                  <Button icon={<Check />} onClick={() => finish(true)}>
                    完成
                  </Button>
                </>
              ) : (
                <Button
                  ref={trigger}
                  icon={<Pencil />}
                  onClick={() => edit(current.definition)}
                >
                  编辑释义
                </Button>
              )}
            </Space>
          }
        >
          <div className="example-stack">
            <EditorSection
              label="英文释义"
              count={1}
              unit="条"
              collapsed={folded}
              onToggle={() => fold(!folded)}
            >
              {editing ? (
                <Input.TextArea
                  ref={editor}
                  aria-label="英文释义"
                  rows={3}
                  value={text}
                  onChange={(e) => edit(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      finish(false);
                    }
                  }}
                />
              ) : (
                <p className="example-reading">
                  {current.definition || "未填写释义"}
                </p>
              )}
            </EditorSection>
            <EditorSection
              label="例句"
              count={1}
              unit="条"
              collapsed={examplesClosed}
              onToggle={() => toggle(!examplesClosed)}
            >
              <p className="example-reading">{current.example}</p>
              <p className="example-note">{current.translation}</p>
            </EditorSection>
          </div>
        </Card>
      </DirectoryLayout>
    </EditorContainer>
  );
}
