import { describe, expect, it } from "vitest";
import { issueEntryRoute, issueSearchRoute } from "./issueRoutes";

describe("查词问题处理入口", () => {
  it("查重保留用户提交的完整词面", () => {
    expect(issueSearchRoute("give up")).toBe("/lexicon-next?headword=give+up");
  });

  it("已有词条从问题单进入对应编辑页", () => {
    expect(issueEntryRoute("entry-123")).toBe("/lexicon-next/entry-123");
  });

  it("带反馈义项时打开发布预览并定位义项", () => {
    expect(issueEntryRoute("entry-123", "sense-1")).toBe(
      "/lexicon-next/entry-123?published_sense=sense-1"
    );
  });
});
