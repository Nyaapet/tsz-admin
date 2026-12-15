import { expect, it } from "vitest";
import { sectionReference, type SectionContext } from "./sectionStudioContext";

const base: SectionContext = {
  binding: { section: "equivalents", senseId: "selected", equivalentBatch: 1 },
  draft: {
    schema_version: 1,
    headword: "bank",
    forms: [],
    senses: [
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
  },
  medium: "zh-Hans",
  target: "en-GB",
  examples: [],
  configuredExamples: []
};

it("工作台只带入本批译词和当前义项摘要", () => {
  const context = sectionReference(base);
  expect(context).toContain("岸边");
  expect(context).toContain("译词25");
  expect(context).toContain("译词48");
  expect(context).not.toMatch(/译词24|译词49|internal-id|selected/);
});

it("迷你工作台引用与英式释义编辑器一致的通用英文，专属行优先", () => {
  const draft = structuredClone(base.draft);
  const definitions = draft.senses[0]!.definitions;
  definitions.push({
    id: "shared",
    locale: "en",
    text: "shared text",
    style: "definition"
  });
  const context = () =>
    sectionReference({
      ...base,
      draft,
      binding: { section: "definitions", senseId: "selected", locale: "en-GB" }
    });
  expect(context()).toContain("shared text");
  definitions.push({
    id: "regional",
    locale: "en-GB",
    text: "regional text",
    style: "definition"
  });
  expect(context()).toContain("regional text");
  expect(context()).not.toContain("shared text");
});

it("翻译工作台只带入目标例句和属于它的候选，不引用其他例句或内部标识", () => {
  const context = sectionReference({
    ...base,
    binding: { section: "translations", sentenceId: "selected" },
    examples: [
      { id: "other", text: "Another one." },
      { id: "selected", text: "The river bank." }
    ],
    sectionCandidates: {
      translations: [
        { example: 0, text: "河岸" },
        { example: 1, text: "另一个" }
      ]
    }
  });
  expect(context).toContain("The river bank.");
  expect(context).toContain("河岸");
  expect(context).not.toMatch(/Another one|另一个|selected|岸边/);
});
