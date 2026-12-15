import { expect, it } from "vitest";
import { statusIntent, publicationResult, uniqueEntry } from "./entryStatus";

it.each([
  ["当前这个词条发布了没？", {}],
  ["那我刚改的这版呢？", { follow: true }],
  ["最新版本发布了吗", {}],
  ["现在呢？", { follow: true }],
  ["这些都发布了吗？", { all: true }],
  ["帮我看看 center 发布了吗？", { word: "center" }],
  ["查询“take off”的发布状态", { word: "take off" }],
  ["bank 有未发布的修改吗？", { word: "bank" }],
  ["center 现在是什么状态？", { word: "center" }],
  ["center v9 发布了没", { word: "center", version: 9 }],
  ["这个能发布吗？", { details: true }],
  ["center 发布了没，为什么不能发布？", { word: "center", details: true }],
  ["解释 publish 的词义", undefined],
  ["把‘这个发布了吗’翻译成英文", undefined],
  ["帮我发布这个词条", undefined],
  ["写一个关于发布会的例句", undefined],
  ["现在分词是什么？", undefined],
  ["如何发布一个新词条？", undefined]
])("分辨发布查询和普通编辑 %s", (question, want) => {
  expect(statusIntent(question as string)).toEqual(want);
});
it("按状态和变更标记判断，版本一致也可能有变更，归档后旧记录不再生效", () => {
  const row = {
    revision: 9,
    current: { id: "p", revision: 9 },
    status: "published" as const,
    has_unpublished_changes: false
  };
  expect(publicationResult(row)).toBe("live");
  expect(publicationResult({ ...row, has_unpublished_changes: true })).toBe(
    "changed"
  );
  expect(
    publicationResult({ ...row, revision: 10, has_unpublished_changes: true })
  ).toBe("newDraft");
  expect(publicationResult({ ...row, status: "archived" })).toBe("archived");
  expect(
    publicationResult({
      ...row,
      status: "draft",
      current: null,
      has_unpublished_changes: true
    })
  ).toBe("draft");
  expect(publicationResult({ ...row, current: null })).toBe("unknown");
  expect(publicationResult({ ...row, revision: 10 })).toBe("unknown");
  expect(publicationResult(undefined)).toBe("missing");
});
it("完整结果中只有一个完整词头才可直接查", () => {
  const row = { headword: "center" };
  expect(uniqueEntry("Center", [row, { headword: "centered" }], 2)).toBe(row);
  expect(uniqueEntry("Center", [row, row], 2)).toBeUndefined();
  expect(uniqueEntry("Center", [row], 21)).toBeUndefined();
  expect(uniqueEntry("cent", [row], 1)).toBeUndefined();
});
it.each([
  ["center 发了没？", { word: "center" }],
  ["center 是否已经发布？", { word: "center" }],
  ["有没有未发布的修改？", {}],
  ["最新一版上线了吗？", {}],
  ["center的状态怎么样？", { word: "center" }],
  ["这个词条目前处于什么状态？", {}],
  ["center的线上版本是多少？", { word: "center" }],
  ["center 和 bank 发布了吗", { words: ["center", "bank"] }],
  ["把 center 发布", undefined],
  ["怎么判断一个词条是否已发布", undefined],
  ["这个词条的发布规则是什么", undefined],
  ["现在的版本是多少？", {}],
  ["center是否可以发布？", { word: "center", details: true }],
  ["center 有没发布的修改？", { word: "center" }],
  ["最新修改生效了吗？", {}]
])("保守路由 %s", (q, expected) =>
  expect(statusIntent(q as string)).toEqual(expected)
);
