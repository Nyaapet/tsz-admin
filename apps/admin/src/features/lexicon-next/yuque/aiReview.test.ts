import { it, expect } from "vitest";
import { defaultSelection } from "../../lexicon-studio/usage";
import {
  reviewRequest,
  currentSuggestion,
  reviewItems,
  readSuggestions,
  availablePicks
} from "./aiReview";
import { parseDocument } from "./parseDocument";
import { title, body } from "./yuque.test.helper";
import type { ImportRow } from "./merge";
import { encodeProgress, getProgress } from "./review";

const legacy = ["A1", "A2", "B1", "B2", "C1", "C2"];
const doc = parseDocument({ title, body_html: body });
const ex = doc.meanings[0]!.examples[0]!;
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
const items = reviewItems(doc, rows, ["meanings", "examples"]);
const suggestions = [
  { id: "e01_0", value: "A1", reason: "基础句式" },
  { id: "s01", value: "PRON", reason: "目录中的人称代词上位项" }
];
it("按原始行号关联乱序建议，人工选择、跳过、取消板块和已改译文都受到保护", () => {
  const answers = readSuggestions(
    JSON.stringify({ suggestions: [...suggestions].reverse() }),
    items,
    legacy
  );
  expect(availablePicks(items, answers, {}, legacy)).toEqual({
    "example:01:0": "A1",
    "sub:01:new": "PRON"
  });
  expect(
    availablePicks(
      items,
      answers,
      {
        "example:01:0": "B2",
        "sub:01:new": "skip"
      },
      legacy
    )
  ).toEqual({});
  expect(reviewItems(doc, rows, ["examples"])).toHaveLength(1);
  const changed = structuredClone(rows);
  const c = changed[0]!.content;
  if (c?.kind === "examples") c.value.translation = "改译";
  expect(
    availablePicks(reviewItems(doc, changed, ["examples"]), answers, {}, legacy)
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
      readSuggestions(JSON.stringify({ suggestions: invalid }), items, legacy),
      {},
      legacy
    )
  ).toEqual({ "sub:01:new": "PRON" });
  expect(
    readSuggestions(
      JSON.stringify({
        suggestions: suggestions.map((s) => ({ ...s, value: "D9" }))
      }),
      items,
      legacy
    )
  ).toEqual({});
  expect(() => readSuggestions("invalid", items, legacy)).toThrow();
});

it("审核只请求并接受当前可编辑的等级，恢复的启蒙建议也要重新核验", () => {
  const enabled = ["Pre-A1", ...legacy];
  expect(reviewRequest(items, defaultSelection, legacy).question).not.toContain(
    "Pre-A1"
  );
  expect(reviewRequest(items, defaultSelection, enabled).question).toContain(
    "Pre-A1"
  );
  const reply = JSON.stringify({
    suggestions: [
      { id: "e01_0", value: "Pre-A1", reason: "熟悉的极短表达" },
      suggestions[1]
    ]
  });
  const approved = readSuggestions(reply, items, enabled);
  expect(availablePicks(items, approved, {}, enabled)).toEqual({
    "example:01:0": "Pre-A1",
    "sub:01:new": "PRON"
  });
  expect(readSuggestions(reply, items, legacy)).not.toHaveProperty("e01_0");
  expect(currentSuggestion(items[0]!, approved, legacy)).toBeUndefined();
  expect(availablePicks(items, approved, {}, legacy)).toEqual({
    "sub:01:new": "PRON"
  });
});

it("旧导入进度恢复审核建议、区间选择和当前行，写回旧格式并保留证据原文", () => {
  const key = "tsz:yuque:1:review-compat";
  const choice = 'sense_group_id:01:id:["sense:old","meaning:new"]';
  const current = 'meaning_group_id:01:id:["sense:old","meaning:new"]';
  const saved = {
    url: "",
    digest: "d",
    revision: 1,
    anchor: "",
    bindings: [],
    history: [],
    excluded: [],
    edits: {},
    choices: { [choice]: "use", "omit:sense:02": "skip" },
    view: { filter: "all", auto: true, source: choice },
    suggestions: Object.fromEntries(
      items.map(({ id, input: { meaning, ...rest } }) => {
        const { id: identifier, ...details } = rest;
        return [
          id,
          {
            value: id === "s01" ? "PRON" : "A1",
            reason: "sense 与 meaning",
            source: JSON.stringify({
              id: identifier,
              sense: meaning,
              ...details
            })
          }
        ];
      })
    ),
    snapshot: JSON.stringify(["a", 1, { senses: [] }, "1", ["senses"]])
  };
  sessionStorage.setItem(key, JSON.stringify(saved));
  try {
    const progress = getProgress(key)!;
    expect(
      availablePicks(items, progress.suggestions!, progress.choices, legacy)
    ).toEqual({ "example:01:0": "A1", "sub:01:new": "PRON" });
    expect(progress.choices).toEqual({
      [current]: "use",
      "omit:meaning:02": "skip"
    });
    expect(progress.view.source).toBe(current);
    expect(JSON.parse(encodeProgress(progress))).toEqual(saved);
    sessionStorage.setItem(
      key,
      JSON.stringify({
        ...saved,
        choices: { [choice]: "use", [current]: "skip" }
      })
    );
    expect(getProgress(key)).toBeUndefined();
  } finally {
    sessionStorage.removeItem(key);
  }
});
