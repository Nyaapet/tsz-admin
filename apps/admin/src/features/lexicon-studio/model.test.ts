import { it, expect } from "vitest";
import {
  addVersion,
  freshThread,
  decode,
  encode,
  history,
  words,
  effectiveRules,
  type Turn,
  type Studio
} from "./model";
import { extract } from "./extract";
import { zipSync, strToU8 } from "fflate";

it("送到压缩器前保留早期完整成功对话，批量预览不重复引用旧预览", () => {
  const thread = freshThread();
  const turn: Turn = {
    question: "例句",
    answer: "用过去式",
    mode: "chat",
    status: "done",
    sources: []
  };
  thread.turns = [
    ...Array.from({ length: 10 }, (_, i) => ({ ...turn, question: String(i) })),
    { ...turn, status: "stopped" },
    { ...turn, mode: "preview" }
  ];
  const messages = history(thread, true);
  expect(messages).toHaveLength(20);
  expect(messages[0]?.content).toBe("0");
  expect(messages[15]?.content).toBe("用过去式");
});
it("同名模板分板块版本，临时要求不改已保存版本", () => {
  const one = addVersion([], "中考", "examples", "使用过去式");
  const two = addVersion(one, "中考", "examples", "使用将来式");
  const three = addVersion(two, "中考", "definitions", "分级解释");
  expect(three.map((v) => v.version)).toEqual([1, 2, 1]);
  expect(effectiveRules([two[0]!], "本次在学校")).toContain("使用将来式");
  expect(two[0]?.text).toBe("使用将来式");
  expect(effectiveRules([], "")).toBe("");
});
it("损坏或超限的文档不可作为空白覆盖", () => {
  const data: Studio = {
    format: 1,
    threads: [freshThread()],
    templates: [],
    library: []
  };
  expect(decode(encode(data))).toEqual(data);
  expect(() => decode('{"format":2}')).toThrow();
  expect(() =>
    encode({
      ...data,
      threads: [
        {
          ...freshThread(),
          turns: [
            {
              question: "q",
              answer: "词".repeat(11200000),
              mode: "chat",
              sources: [],
              status: "done"
            }
          ]
        }
      ]
    })
  ).toThrow();
});
it("批量处理按词去重，保留短语，超出限制明确失败", () => {
  expect(words("open, open，show up\nbank")).toEqual([
    "open",
    "show up",
    "bank"
  ]);
  expect(() =>
    words(Array.from({ length: 11 }, (_, i) => String(i)).join(","))
  ).toThrow();
});
it("从 Word 读取段落，Excel 解析共享字符串，不执行公式", async () => {
  const read = (name: string, files: Record<string, string>) => {
    const bin = zipSync(
      Object.fromEntries(
        Object.entries(files).map(([key, value]) => [key, strToU8(value)])
      )
    );
    return extract(new File([Uint8Array.from(bin)], name));
  };
  expect(
    await read("规范.docx", {
      "word/document.xml":
        '<doc xmlns:w="test"><w:p><w:t>A2</w:t><w:t> 词汇</w:t></w:p></doc>'
    })
  ).toBe("A2 词汇");
  const sheet = await read("词表.xlsx", {
    "xl/sharedStrings.xml": "<sst><si><t>动词</t></si></sst>",
    "xl/worksheets/sheet1.xml":
      '<worksheet><row r="1"><c t="s"><v>0</v></c><c><f>secret()</f><v>2</v></c></row></worksheet>'
  });
  expect(sheet).toContain("动词");
  expect(sheet).not.toContain("secret");
});

it("试生成的正文能接着追问，批量任务不携带上次试生成的内容", () => {
  const thread = freshThread();
  thread.turns = [
    {
      mode: "preview",
      question: "bank",
      answer: "银行",
      status: "done",
      sources: []
    }
  ];
  expect(history(thread).at(-1)?.content).toBe("银行");
  expect(history(thread, true)).toEqual([]);
});

it("命名时已有版本号，重开时显示唯一版本后缀", async () => {
  const { templateLabel } = await import("./model");
  expect(templateLabel("释义规范 V1", 1)).toBe("释义规范 V1");
  expect(templateLabel("释义规范 V1", 2)).toBe("释义规范 V2");
});

it("长会话超过原来的 2 MiB、八轮和单条 8000 字仍完整可读", async () => {
  const { memoryOverflow, requirements } = await import("./model");
  const thread = freshThread();
  thread.turns = Array.from({ length: 90 }, (_, i) => ({
    question: "要求" + i + "规则".repeat(220),
    answer: "原文".repeat(4500) + "末尾" + i,
    mode: "chat",
    sources: [],
    status: "done"
  }));
  const data: Studio = {
    format: 1,
    threads: [thread],
    templates: [],
    library: []
  };
  const restored = decode(encode(data)).threads[0]!;
  expect(history(restored)).toHaveLength(180);
  expect(history(restored)[1]?.content.endsWith("末尾0")).toBe(true);
  expect(memoryOverflow(requirements(restored))).toBe(false);
});

it("preserves old studio documents while exposing the meaning section", () => {
  const thread = { ...freshThread(), section: "senses", title: "senses" };
  const raw = { format: 2, threads: [thread], templates: [], library: [] };
  const current = decode(JSON.stringify(raw));
  expect(current.threads[0]).toMatchObject({
    section: "meanings",
    title: "senses"
  });
  expect(JSON.parse(encode(current))).toEqual(raw);
});
