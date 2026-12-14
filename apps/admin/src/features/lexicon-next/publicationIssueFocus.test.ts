import { expect, it, vi } from "vitest";
import {
  focusPublicationIssue,
  publicationIssueLocation
} from "./publicationIssueFocus";

it("按语言标识展开折叠的英文释义，再聚焦正确的添加按钮", async () => {
  const container = document.createElement("div");
  container.innerHTML = `
    <article data-v3-node-id="sense" data-v3-field="sense" tabindex="-1">
      <section role="region" aria-label="Simplified Chinese explanation" data-definition-locale="zh-Hans">
        <button data-v3-field="definitions">Add explanation</button>
      </section>
      <section role="region" aria-label="British English definition" data-definition-locale="en-GB">
        <button class="word-sense-section-title" aria-expanded="false">Expand</button>
        <div inert><button data-v3-field="definitions">Add definition</button></div>
      </section>
    </article>`;
  document.body.append(container);
  const toggle = container.querySelector(".word-sense-section-title")!;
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
      senses: [
        {
          id: "sense",
          part_of_speech: "noun",
          definitions: [],
          equivalents: []
        }
      ]
    },
    { node_id: "sense", field: "definitions", message: "" },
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
