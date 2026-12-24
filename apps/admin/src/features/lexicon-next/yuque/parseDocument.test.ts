import { it, expect } from "vitest";
import { body, title, url } from "./yuque.test.helper";
import { parseDocument } from "./parseDocument";
import { detectYuque, documentReferences } from "./source";
it("只识别本次明确输入的语雀文章链接，区分锚点、多个来源和无效路径", () => {
  expect(
    detectYuque("[" + url + "](" + url + ")\n帮我看看这块有啥内容")
  ).toMatchObject({
    url: "https://www.yuque.com/editor/words/test_123",
    anchor: "groups",
    question: "帮我看看这块有啥内容"
  });
  expect(detectYuque(url + " https://www.yuque.com/a/b/c")).toEqual({
    error: "multiple"
  });
  for (const bad of [
    "http://www.yuque.com/a/b/c",
    "https://www.yuque.com/a/b/../c",
    "https://www.yuque.com/a/b/c/d"
  ])
    expect(detectYuque(bad)).toEqual({ error: "invalid" });
  expect(
    detectYuque("https://www.yuque.com.evil.example/a/b/c")
  ).toBeUndefined();
});
it("跨章按编号匹配，跨行单元格展开，排除项、搭配、图片和未知表格有去向", () => {
  const d = parseDocument({ title, body_html: body });
  expect(d.headword).toBe("we");
  expect(d.groups).toMatchObject([
    { zh: "我们", en: "We", subZh: "群体", subEn: "Group" }
  ]);
  expect(d.forms).toMatchObject([
    { style: "strong", ipa: "wiː" },
    { style: "weak", ipa: "wi", actual: "wɪ" }
  ]);
  expect(d.meanings.map((s) => s.number)).toEqual(["01", "02"]);
  const s = d.meanings[0]!;
  expect(s.definitions.map((row) => row.lang)).toEqual(["en", "en"]);
  expect(s.equivalents.map((row) => row.word)).toEqual(["我们", "咱们"]);
  expect(s.examples).toMatchObject([
    { text: "We can sing.", level: "" },
    { text: "We can try.", level: "" }
  ]);
  expect(s.relations).toMatchObject([
    { kind: "synonym", word: "us", score: "80" }
  ]);
  expect(d.blocks.filter((b) => b.rows)).toHaveLength(12);
  expect(d.blocks.filter((b) => b.kind === "excluded")).toHaveLength(1);
  expect(d.blocks.filter((b) => b.kind === "unknown")).toHaveLength(1);
  expect(d.blocks.some((b) => b.kind === "image")).toBe(true);
  expect(JSON.stringify(d)).not.toMatch(/never/);
  expect(d.meanings[1]?.definitions[0]?.text).toBe("带领听者继续。");
  const excerpts = documentReferences(
    d,
    "groups",
    "帮我看看这块有啥内容",
    2000
  );
  expect(excerpts[0]?.name).toContain("语义区间");
  expect(excerpts[0]?.text).toContain("群体");
  expect(
    documentReferences(d, "groups", "词义 02 的释义", 600)[0]?.text
  ).toContain("带领听者继续");
});
it("对比两个词义时优先提供比较表与各自证据，即使在文档末尾", () => {
  const d = parseDocument({
    title,
    body_html:
      body +
      "<table><tr><th>比较维度</th><th>词义 01</th><th>词义 02</th></tr><tr><td>分类</td><td>群体</td><td>引导</td></tr></table>"
  });
  const excerpt = documentReferences(
    d,
    "groups",
    "第 01 和 02 为什么要分开",
    500
  )[0]!;
  expect(excerpt.text).toContain("比较维度");
  expect(excerpt.text).toContain("[01]");
  expect(excerpt.text).toContain("[02]");
  expect(excerpt.text.length).toBeLessThanOrEqual(500);
});

it("只识别行首语雀指令，缺少链接时留在本地，保留额外问题", () => {
  expect(detectYuque("@yuque")).toEqual({ error: "invalid" });
  expect(detectYuque("@YUQUE " + url + " 为什么？")).toEqual({
    ...detectYuque(url),
    question: "为什么？"
  });
  expect(detectYuque("联系 @yuque 作者")).toBeUndefined();
});
