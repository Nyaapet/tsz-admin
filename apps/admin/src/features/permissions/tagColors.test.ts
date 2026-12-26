import { describe, expect, it } from "vitest";
import { customTagTint } from "./tagColors";

describe("自定义标签颜色", () => {
  it.each(["#FFFFFF", "#000000", "#Ff0000"])("保留有效底色 %s", (color) => {
    expect(customTagTint(color)).toBe(color);
  });
  it.each(["blue", "default", "#fff", "#12345678", undefined])(
    "预设或无效值 %s 沿用普通标签",
    (color) => {
      expect(customTagTint(color)).toBeUndefined();
    }
  );
});
