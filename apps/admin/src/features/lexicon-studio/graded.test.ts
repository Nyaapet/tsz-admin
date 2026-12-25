import { it, expect } from "vitest";
import { auditPreview, wordGuard } from "./graded";
const meaning = {
  id: "S1",
  level: "A2",
  kind: "core",
  zh: "光线",
  definitions: {
    A1: "what helps you see",
    A2: "what lets us see things",
    B1: "brightness that allows us to see",
    B2: "visible energy from a source",
    C1: "radiation perceived by our eyes",
    C2: "the visible portion of electromagnetic radiation"
  },
  examples: [
    {
      id: "E1",
      level: "B1",
      ref: "S1",
      scene: "自然光",
      en: "Light came through the window.",
      zh: "光从窗户照进来。"
    }
  ]
};
const entry = {
  word: "light",
  groups: [
    { id: "N1", pos: "noun", zh: "光线", en: "Brightness", meanings: [meaning] }
  ],
  pending: ["语义须审核"]
};

it("按内容复算数量而不接受模型自评，展示六档和人工审核项", () => {
  const a = auditPreview(JSON.stringify(entry), "生成单词 light 的名词");
  expect(a.valid).toBe(true);
  expect(a.counts).toEqual({
    groups: 1,
    meanings: 1,
    definitions: 6,
    examples: 1
  });
  expect(a.data?.pending).toHaveLength(1);
  expect(
    auditPreview(JSON.stringify({ ...entry, passed: true }), "").valid
  ).toBe(false);
});
it("在实际词义定位禁用词、例句断链、缺失词性和重复编号，整词判断不误伤后缀", () => {
  const wrong = {
    ...meaning,
    definitions: {
      ...meaning.definitions,
      A1: "Having plenty of LIGHT; bright",
      A2: "delightful",
      B2: "a pale color (light blue)"
    },
    examples: [{ ...meaning.examples[0], ref: "absent" }]
  };
  const row = { ...entry.groups[0], meanings: [wrong, wrong] };
  const a = auditPreview(
    JSON.stringify({ ...entry, groups: [row] }),
    "请生成单词 light 的词条数据，覆盖名词、形容词和动词"
  );
  expect(a.valid).toBe(false);
  const issue = (code: string) =>
    a.issues.filter((i) => i.code === code).map((i) => i.at);
  expect(issue("wordLeak")).toEqual(
    expect.arrayContaining(["S1 · A1", "S1 · B2"])
  );
  expect(issue("wordLeak")).not.toContain("S1 · A2");
  expect(issue("badRef")).toContain("E1");
  expect(issue("duplicateId")).toContain("S1");
  expect(issue("missingPos")).toEqual(
    expect.arrayContaining(["verb", "adjective"])
  );
});
it("缺档、同一句机械复制、空例句、错误目标词和不完整 JSON 均不得判为通过", () => {
  const inspect = (s: unknown, q = "") =>
    auditPreview(
      JSON.stringify({
        ...entry,
        groups: [{ ...entry.groups[0], meanings: [s] }]
      }),
      q
    );
  expect(inspect({ ...meaning, definitions: { A1: "bright" } }).valid).toBe(
    false
  );
  expect(
    inspect({
      ...meaning,
      definitions: { ...meaning.definitions, C2: meaning.definitions.C1 }
    }).valid
  ).toBe(false);
  expect(inspect({ ...meaning, examples: [] }).valid).toBe(false);
  expect(inspect(meaning, "生成单词 bank 的词条").valid).toBe(false);
  expect(auditPreview("{", "").valid).toBe(false);
});
it("识别不规则动词、大小写和缺少目标词的例句", () => {
  const lit = {
    ...meaning,
    definitions: { ...meaning.definitions, B1: "the area LIT by a lamp" }
  };
  const result = auditPreview(
    JSON.stringify({
      ...entry,
      groups: [
        {
          ...entry.groups[0],
          meanings: [
            {
              ...lit,
              examples: [{ ...meaning.examples[0], en: "We sat in the sun." }]
            }
          ]
        }
      ]
    }),
    "light"
  );
  expect(result.issues).toContainEqual({ code: "wordLeak", at: "S1 · B1" });
  expect(result.issues).toContainEqual({ code: "noTarget", at: "E1" });
});
it("区间与全局待审核项都可见，同时报告缺少独立的例句与词义难度及禁词", () => {
  const partial = {
    ...meaning,
    level: undefined,
    definitions: { ...meaning.definitions, A1: "light from the sun" },
    examples: [{ ...meaning.examples[0], level: undefined }]
  };
  const result = auditPreview(
    JSON.stringify({
      ...entry,
      groups: [
        { ...entry.groups[0], meanings: [partial], pending: ["按场景复核"] }
      ]
    }),
    "light"
  );
  expect(result.data?.pending).toEqual(["语义须审核", "N1 · 按场景复核"]);
  expect(result.counts.definitions).toBe(6);
  expect(
    result.issues.filter((i) => i.code === "missingRating").map((i) => i.at)
  ).toEqual(["S1", "E1"]);
  expect(result.issues).toContainEqual({ code: "wordLeak", at: "S1 · A1" });
});
it("从本次词头生成分级释义禁词提示，不依赖前一个词，不拆短语", async () => {
  const { wordGuard } = await import("./graded");
  const guard = wordGuard("请生成单词 run 的词条数据。");
  expect(guard).toMatch(/\bran\b/);
  expect(guard).toMatch(/\brunning\b/);
  expect(wordGuard("按照规则，词头为「show up」。")).toContain("show up");
  expect(wordGuard("请继续")).toBeUndefined();
});

it("复查回归：带弯撇号的词头在提示和生成校验中使用完整词形", () => {
  const question = "按照当前规则生成词条数据，词头为「we’ll」。";
  const answer = JSON.stringify({
    ...entry,
    word: "we’ll",
    groups: [
      {
        ...entry.groups[0],
        meanings: [
          {
            ...meaning,
            examples: [{ ...meaning.examples[0], en: "We’ll go home." }]
          }
        ]
      }
    ]
  });
  expect(wordGuard(question)).toBe(wordGuard(question.replace("’", "'")));
  expect(
    auditPreview(answer, question).issues.map((i) => i.code)
  ).not.toContain("wordMismatch");
  expect(
    auditPreview(answer, question.replace("we’ll", "we")).issues.map(
      (i) => i.code
    )
  ).toContain("wordMismatch");
});

it("accepts optional Pre-A1 without dropping the six required definitions", () => {
  const data = structuredClone(entry);
  const item = data.groups[0]!.meanings[0]!;
  item.level = "Pre-A1";
  item.examples[0]!.level = "Pre-A1";
  expect(auditPreview(JSON.stringify(data), "").valid).toBe(true);
  Object.assign(item.definitions, { "Pre-A1": "what makes a room bright" });
  expect(auditPreview(JSON.stringify(data), "").counts.definitions).toBe(7);
  item.definitions.A1 = "";
  expect(auditPreview(JSON.stringify(data), "").valid).toBe(false);
});

it("reads historical and current graded results but rejects mixed fields", () => {
  const group = { id: "N1", pos: "noun", zh: "光线", en: "Brightness" };
  const read = (items: object) =>
    auditPreview(
      JSON.stringify({ ...entry, groups: [{ ...group, ...items }] }),
      "light"
    );
  const rows = entry.groups[0]!.meanings;
  expect(read({ senses: rows }).data?.groups[0]).toEqual({
    ...group,
    meanings: rows
  });
  expect(read({ meanings: rows }).valid).toBe(true);
  expect(read({ senses: rows, meanings: rows }).valid).toBe(false);
});
