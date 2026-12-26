import { expect, it, vi } from "vitest";
import {
  focusPublicationIssue,
  publicationIssueLocation
} from "./publicationIssueFocus";

it("按语言标识展开折叠的英文释义，再聚焦正确的添加按钮", async () => {
  const container = document.createElement("div");
  container.innerHTML = `
    <article data-v3-node-id="meaning" data-v3-field="meaning" tabindex="-1">
      <section role="region" aria-label="Simplified Chinese explanation" data-definition-locale="zh-Hans">
        <button data-v3-field="definitions">Add explanation</button>
      </section>
      <section role="region" aria-label="British English definition" data-definition-locale="en-GB">
        <button class="word-meaning-section-title" aria-expanded="false">Expand</button>
        <div inert><button data-v3-field="definitions">Add definition</button></div>
      </section>
    </article>`;
  document.body.append(container);
  const toggle = container.querySelector(".word-meaning-section-title")!;
  const preferred = container.querySelector(
    '[data-definition-locale="en-GB"] [data-v3-field="definitions"]'
  )!;
  const expand = vi.fn(() => {
    toggle.setAttribute("aria-expanded", "true");
    preferred.parentElement!.removeAttribute("inert");
  });
  toggle.addEventListener("click", expand);
  const scroll = vi.fn();
  for (const node of container.querySelectorAll("article, button")) {
    Object.defineProperty(node, "scrollIntoView", { value: scroll });
  }
  const controller = new AbortController();
  const location = publicationIssueLocation(
    {
      schema_version: 1,
      headword: "centre",
      forms: [],
      meanings: [
        {
          id: "meaning",
          part_of_speech: "noun",
          definitions: [],
          equivalents: []
        }
      ]
    },
    { node_id: "meaning", field: "definitions", message: "" },
    "en-GB"
  );

  try {
    await new Promise<void>((resolve) =>
      focusPublicationIssue(location, controller.signal, resolve)
    );
    expect(expand).toHaveBeenCalledOnce();
    expect(preferred).toHaveFocus();
  } finally {
    controller.abort();
    container.remove();
  }
});

it("混合旧稿的发布检查在当前口音下聚焦共用释义正文", async () => {
  const definitions = ["en", "en-GB", "en-US"].map((locale) => ({
    id: locale,
    locale,
    text: "a job",
    style: "sentence" as const
  }));
  const location = publicationIssueLocation(
    {
      schema_version: 1,
      headword: "job",
      forms: [],
      meanings: [
        { id: "meaning", part_of_speech: "noun", definitions, equivalents: [] }
      ]
    },
    { node_id: "en", field: "associations", message: "待关联" },
    "en-US"
  );
  const item = document.createElement("div");
  item.innerHTML =
    '<div data-v3-node-id="en"><button data-v3-field="audio_assets">正文</button></div>';
  document.body.append(item);
  const button = item.querySelector("button")!;
  button.scrollIntoView = vi.fn();
  try {
    expect(location.warning?.canLocate).toBe(true);
    expect(location.locale).toBe("en-US");
    await new Promise<void>((resolve) =>
      focusPublicationIssue(location, new AbortController().signal, resolve)
    );
    expect(button).toHaveFocus();
  } finally {
    item.remove();
  }
});

it("结构正文完整时仍可按词性内编号定位失效标签", () => {
  const grammar_structures = ["noun", "verb", "noun"].map(
    (part_of_speech, index) => ({
      id: String(index),
      part_of_speech,
      variants: ["en-GB", "en-US"].map((locale) => ({
        id: index + locale,
        locale,
        content: { version: 2 as const, text: "work", annotations: [] }
      }))
    })
  );
  expect(
    publicationIssueLocation(
      {
        schema_version: 1,
        headword: "work",
        forms: [],
        meanings: [],
        grammar_structures
      },
      { node_id: "2", field: "sub_pos", message: "" },
      "en-US"
    )
  ).toMatchObject({
    focusNodeId: "2",
    focusField: "sub_pos",
    locale: "en-US",
    warning: { canLocate: true, label: "名词 · 语法结构 2" }
  });
});

it("Step 4 的问题位置与跨词性目录使用相同的词义序号", () => {
  const pos = {
    schema_version: 1 as const,
    headword: "run",
    forms: [],
    meanings: ["verb", "noun"].map((part_of_speech) => ({
      id: part_of_speech,
      part_of_speech,
      definitions: [],
      equivalents: []
    }))
  };
  expect(
    publicationIssueLocation(
      pos,
      { node_id: "noun", field: "level", message: "" },
      "en-GB"
    ).warning?.label
  ).toBe("名词 · 词义 2");
});
