import { expect, it } from "vitest";
import type { NextEntryView } from "@tsz/types";
import { reviewGloss } from "./ReviewWorkspace";

it("审核目录优先显示媒介语释义而不是译词", () => {
  const meaning = {
    id: "meaning",
    equivalents: [{ id: "equivalent", locale: "zh-Hans", text: "译词" }],
    medium_definitions: [
      { id: "definition", locale: "zh-Hans", text: "媒介语释义" }
    ],
    target_definitions: [
      { id: "target", locale: "en-GB", text: "target definition" }
    ]
  } as NextEntryView["meanings"][number];

  expect(reviewGloss(meaning, "en-GB")).toBe("媒介语释义");
});
