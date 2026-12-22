import { expect, it } from "vitest";
import { dictionaryTags } from "./dictionaryLabels";

it("组合时态和分词标签，不改变其他原始标签及顺序", () => {
  const tags = ["rare", "past", "participle", "source-only"];
  expect(dictionaryTags(tags, "zh-Hans")).toBe("罕用、过去分词、source-only");
  expect(dictionaryTags(["participle", "present"], "zh-Hant")).toBe("現在分詞");
  expect(dictionaryTags(tags, "en-US")).toBe(
    "rare, past, participle, source-only"
  );
  expect(tags).toEqual(["rare", "past", "participle", "source-only"]);
});
