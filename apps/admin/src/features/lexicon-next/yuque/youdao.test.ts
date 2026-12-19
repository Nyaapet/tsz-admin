import { it, expect, vi } from "vitest";
import { prepare, convert } from "./youdao";
const page = {
  url: "https://dict.youdao.com/result?word=we&lang=en",
  headword: "we",
  blocks: ["代词", "我们", "We sing. 我们唱歌。"]
};
const sense = {
  pos: "代词",
  label: "我们",
  level: "A1",
  zh: "说话者和其他人",
  en: "the speaker and others",
  examples: [{ text: "We sing.", translation: "我们唱歌。", level: "A1" }]
};
it("校验有道来源与词头，过长资料不静默截断", () => {
  for (const p of [
    { ...page, url: "https://dict.youdao.com.fake/" },
    { ...page, headword: "us" },
    { ...page, blocks: ["x".repeat(24001)] }
  ])
    expect(() => prepare(p, "we")).toThrow();
  expect(
    prepare({ ...page, blocks: ["a".repeat(13000)] }, "we")
      .references.map((r) => r.text)
      .join("")
  ).toHaveLength(13000);
});
it("保留原始资料，教学稿单独生成并校验", async () => {
  const chat = vi
    .fn()
    .mockResolvedValue(JSON.stringify({ headword: "we", senses: [sense] }));
  const doc = await convert(page, "we", chat, new AbortController().signal);
  expect(chat.mock.calls[0]![0].references[0].text).toContain("We sing.");
  expect(doc.blocks.map((b) => b.text)).toEqual(page.blocks);
  expect(doc.senses[0]?.definitions.map((d) => d.text)).toEqual([
    sense.zh,
    sense.en
  ]);
  expect(doc.senses[0]?.examples[0]?.text).toBe("We sing.");
  for (const invalid of [
    { headword: "us", senses: [sense] },
    { headword: "we", senses: [{ ...sense, level: "Z9" }] }
  ]) {
    chat.mockResolvedValue(JSON.stringify(invalid));
    await expect(
      convert(page, "we", chat, new AbortController().signal)
    ).rejects.toThrow();
  }
});

it("已审阅的侧栏教学稿直接映射，不再调用模型，拒绝错词", async () => {
  const chat = vi.fn();
  const reviewed = { headword: "we", senses: [sense] };
  const signal = new AbortController().signal;
  const doc = await convert({ ...page, reviewed }, "we", chat, signal);
  expect(doc.senses[0]?.label).toBe("我们");
  await expect(
    convert(
      { ...page, reviewed: { ...reviewed, headword: "us" } },
      "we",
      chat,
      signal
    )
  ).rejects.toThrow();
  expect(chat).not.toHaveBeenCalled();
});
