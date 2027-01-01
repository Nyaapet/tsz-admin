import { describe, expect, it } from "vitest";
import { resolveActionColumnWidth } from "./WordListTable";

describe("操作列宽度", () => {
  it("按本页最长操作内容计算宽度，并保留无测量结果时的默认值", () => {
    expect(
      resolveActionColumnWidth(
        [
          { primary: 52, more: 60, gap: 8, padding: 12 },
          { primary: 86, more: 60, gap: 8, padding: 12 }
        ],
        170
      )
    ).toBe(166);
    expect(resolveActionColumnWidth([], 132)).toBe(132);
  });
});
