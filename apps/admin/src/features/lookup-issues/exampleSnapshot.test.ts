import { expect, it } from "vitest";
import type { NextPublication } from "@tsz/types";
import { exampleFromPublication } from "./exampleSnapshot";

const publication = {
  id: "version-1",
  snapshot: {
    sentence_resources: [
      {
        id: "sentence-1",
        draft: {
          variants: [
            {
              content: { text: "I see a bird." },
              translations: [{ content: { text: "我看见一只鸟。" } }]
            }
          ]
        }
      }
    ]
  }
} as unknown as NextPublication;

it("从反馈指定的发布版本读取对应例句及译文", () => {
  expect(
    exampleFromPublication(publication, "version-1", "sentence-1")
  ).toEqual(["I see a bird.", "我看见一只鸟。"]);
});

it("发布版本不一致时不把新版本当作反馈原文", () => {
  expect(
    exampleFromPublication(publication, "older-version", "sentence-1")
  ).toBeNull();
});
