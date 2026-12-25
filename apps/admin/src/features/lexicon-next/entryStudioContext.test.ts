import { expect, it } from "vitest";
import type { NextDraft } from "@tsz/types";
import { entryReference, entryPrompt, entryInput } from "./entryStudioContext";

const draft: NextDraft = {
  schema_version: 1,
  headword: "bank",
  forms: [],
  meanings: [
    {
      id: "selected",
      part_of_speech: "noun",
      definitions: [
        {
          id: "internal-id",
          locale: "zh-Hans",
          text: "岸边",
          style: "definition"
        }
      ],
      equivalents: Array.from({ length: 49 }, (_, index) => ({
        id: "internal-id-" + index,
        locale: "zh-Hans",
        text: "译词" + (index + 1)
      }))
    }
  ]
};

it("整词上下文包含完整词义、译词和可见例句，排除内部 ID 和无关例句", () => {
  const text = entryReference(
    {
      ...draft,
      meanings: [{ ...draft.meanings[0]!, sentence_ids: ["sentence-id"] }]
    },
    "en-GB",
    "zh-Hans",
    [
      {
        id: "sentence-id",
        text: "The river bank.",
        translation: "河岸",
        level: "A1"
      },
      { id: "unrelated", text: "Do not send", translation: "无关", level: "A2" }
    ]
  );
  expect(text).toContain("岸边");
  expect(text).toContain("译词1");
  expect(text).toContain("译词49");
  expect(text).toContain("The river bank.");
  expect(text).not.toMatch(/internal-id|selected|sentence-id|Do not send|无关/);
});
it("长词条按引用长度截断，带入的词典资料遵守引用总限制", () => {
  const text = entryReference(
    {
      ...draft,
      meanings: Array.from({ length: 20 }, () => draft.meanings[0]!)
    },
    "en-US",
    "zh-Hans"
  );
  expect(text.length).toBeLessThanOrEqual(12000);
  expect(text).toContain("已省略");
  const body = entryInput(
    {
      mode: "chat",
      question: "核对用法",
      instructions: "",
      request_id: "run",
      history: [],
      references: [{ name: "notes", text: "x".repeat(12000) }]
    },
    "按语境解释",
    { name: "bank", text },
    [{ source: "有道", status: "found", locator: "", excerpt: "x".repeat(100) }]
  );
  expect(
    body.references.reduce((n, r) => n + r.text.length, 0)
  ).toBeLessThanOrEqual(24000);
  expect(body.requirements).toEqual(["按语境解释"]);
});
it("试生成和提炼只切换聊天模式", () => {
  expect(entryPrompt("试生成这个词条", "chat").mode).toBe("preview");
  expect(entryPrompt("总结为模板", "template").mode).toBe("template");
});
