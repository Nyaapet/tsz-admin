import { expect, it } from "vitest";
import { parseCandidates } from "./dictation-candidates";

const header =
  "\uFEFF编号,词条ID,当前发布ID,词条修订,生命周期修订,词义ID,例句ID,例句修订,变体ID,口音,等级,声音,音频来源,计费字符,朗读正文,答案";
const id = (i: number) => "d2f1042a-226b-4774-81e4-acbb05e0945" + i;
const row = `0001,${id(1)},${id(2)},2,3,${id(3)},${id(4)},1,${id(5)},us,A2,outdated,仅上轮离线包,0,"He said, ""Hi!""",Hi`;
it("旧名单按编号保留前导零与引号，忽略旧报价、试音来源和旧音色", () => {
  expect(parseCandidates([header, row, ""].join("\r\n"))).toEqual([
    {
      source_id: "0001",
      entry_id: id(1),
      publication_id: id(2),
      meaning_id: id(3),
      sentence_id: id(4),
      accent: "us",
      min_level: "A2",
      sentence: 'He said, "Hi!"',
      answer: "Hi"
    }
  ]);
});
it.each([
  header,
  header.replace("词条ID", "例句ID") + "\n" + row,
  header + "\n" + row.replace(",us,", ",xx,"),
  header + "\n" + row.replace(id(3), ""),
  header + "\n" + row + '\n"unclosed',
  header + "\n" + row.replace(",A2,", ",A0,"),
  header + "\n" + row.replace(",Hi", ",Missing"),
  [header, row, row.replace("0001,", "0002,")].join("\n"),
  [header, row, row].join("\n")
])("缺列、空表、无效口音、缺失 ID、未闭合引号或重复行时整批拦截", (csv) => {
  expect(() => parseCandidates(csv)).toThrow();
});
