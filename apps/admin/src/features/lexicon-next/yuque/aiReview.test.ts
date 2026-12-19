import { it, expect } from "vitest";
import { reviewItems, readSuggestions, availablePicks } from "./aiReview";
import { parseDocument } from "./parseDocument";
import { title, body } from "./yuque.test.helper";
import type { ImportRow } from "./merge";

const doc = parseDocument({ title, body_html: body });
const ex = doc.senses[0]!.examples[0]!;
const rows: ImportRow[] = [
  {
    key: "example:01:0",
    number: "01",
    field: "examples",
    choice: "level",
    status: "review",
    after: ex.text,
    source: ex.source,
    content: { kind: "examples", value: ex }
  },
  {
    key: "sub:01:new",
    number: "01",
    field: "sub",
    choice: "sub",
    status: "review",
    after: "复数人称代词",
    source: ex.source,
    options: [{ label: "代词", value: "PRON" }]
  }
];
const items = reviewItems(doc, rows, ["senses", "examples"]);
const suggestions = [
  { id: "e01_0", value: "A1", reason: "基础句式" },
  { id: "s01", value: "PRON", reason: "目录中的人称代词上位项" }
];
it("按原始行号关联乱序建议，人工选择、跳过、取消板块和已改译文都受到保护", () => {
  const answers = readSuggestions(
    JSON.stringify({ suggestions: [...suggestions].reverse() }),
    items
  );
  expect(availablePicks(items, answers, {})).toEqual({
    "example:01:0": "A1",
    "sub:01:new": "PRON"
  });
  expect(
    availablePicks(items, answers, {
      "example:01:0": "B2",
      "sub:01:new": "skip"
    })
  ).toEqual({});
  expect(reviewItems(doc, rows, ["examples"])).toHaveLength(1);
  const changed = structuredClone(rows);
  const c = changed[0]!.content;
  if (c?.kind === "examples") c.value.translation = "改译";
  expect(
    availablePicks(reviewItems(doc, changed, ["examples"]), answers, {})
  ).toEqual({});
});
it("模型越界、重复和臆造编号不采纳，允许单独重试遗漏项目", () => {
  const invalid = [
    ...suggestions,
    suggestions[0],
    { id: "e88_9", value: "C1", reason: "未知" }
  ];
  expect(
    availablePicks(
      items,
      readSuggestions(JSON.stringify({ suggestions: invalid }), items),
      {}
    )
  ).toEqual({ "sub:01:new": "PRON" });
  expect(
    readSuggestions(
      JSON.stringify({
        suggestions: suggestions.map((s) => ({ ...s, value: "D9" }))
      }),
      items
    )
  ).toEqual({});
  expect(() => readSuggestions("invalid", items)).toThrow();
});
