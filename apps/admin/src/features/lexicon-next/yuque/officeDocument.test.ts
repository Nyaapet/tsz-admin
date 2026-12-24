import { it, expect } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { readOffice } from "./officeDocument";
import { parseDocument } from "./parseDocument";
const p = (v: string) => "<w:p><w:r><w:t>" + v + "</w:t></w:r></w:p>";
const tr = (...cells: string[]) =>
  "<w:tr>" + cells.map((v) => "<w:tc>" + p(v) + "</w:tc>").join("") + "</w:tr>";
function docx(body: string) {
  return zipSync({
    "word/document.xml": strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        body +
        "</w:body></w:document>"
    )
  });
}
it("Word 使用原文词头，保留合并列、纵向合并行和双语例句的对应关系", async () => {
  const content =
    p("智能词条 we 信息汇总") +
    p("(一) 语义区间") +
    p("我们 —— 群体</w:t><w:br/><w:t>We – Group") +
    p("(二) 词义列表") +
    "<w:tbl>" +
    tr("编号", "具体词义", "词义等级", "语义区间", "细分词性", "依赖语境") +
    tr("01", "我们", "A1", "我们", "代词", "否") +
    "</w:tbl>" +
    p("[01] pron. 我们") +
    "<w:tbl>" +
    tr("英文例句", "中文译文") +
    tr("We &amp; you.", "我们与你。") +
    "</w:tbl>" +
    '<w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr>' +
    p("合并") +
    '</w:tc></w:tr><w:tr><w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr>' +
    p("共享") +
    "</w:tc><w:tc>" +
    p("甲") +
    "</w:tc></w:tr><w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr></w:tc><w:tc>" +
    p("乙") +
    "</w:tc></w:tr></w:tbl>";
  const doc = parseDocument(await readOffice("test.DOCX", docx(content)));
  expect(doc.headword).toBe("we");
  expect(doc.groups[0]).toMatchObject({ zh: "我们", en: "We" });
  expect(doc.meanings[0]?.examples[0]).toMatchObject({
    text: "We & you.",
    translation: "我们与你。"
  });
  expect(doc.blocks.at(-1)?.rows).toEqual([
    ["合并", "合并"],
    ["共享", "甲"],
    ["共享", "乙"]
  ]);
});
it("不把损坏、错格式或无正文的附件当成词条", async () => {
  await expect(readOffice("we.pages", docx(p("we")))).rejects.toThrow();
  await expect(readOffice("we.docx", new Uint8Array([5]))).rejects.toThrow();
  await expect(readOffice("we.docx", docx(""))).rejects.toThrow();
});

it("Pages 按正文引用读取 IWA，保留段落和双语换行", async () => {
  const {
    buildIwa,
    encodeStringField,
    encodeMessageField,
    encodeVarintField,
    TYPE
  } = await import("@mdgate/iwork-common");
  const iwa = buildIwa([
    {
      id: 1,
      type: TYPE.TP_DOCUMENT,
      payload: new Uint8Array(encodeMessageField(4, encodeVarintField(1, 2)))
    },
    {
      id: 2,
      type: TYPE.TSWP_STORAGE,
      payload: new Uint8Array(
        encodeStringField(
          3,
          "智能词条 we 信息汇总\n(一) 语义区间\n我们 —— 群体\u2028We – Group\n"
        )
      )
    }
  ]);
  const file = zipSync({ "Index/Document.iwa": iwa });
  const doc = parseDocument(await readOffice("sample.pages", file));
  expect(doc.headword).toBe("we");
  expect(doc.groups[0]).toMatchObject({
    zh: "我们",
    en: "We",
    subZh: "群体",
    subEn: "Group"
  });
});
