import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import type { NextDefinition, NextDraft, NextSentence } from "@tsz/types";
import { partOfSpeechCatalogFixture } from "@/features/dictionary/word-creation/partOfSpeech.test.helper";
import { EntryLayout } from "./EntryLayout";

it("步骤条显示正确标题且不显示副标题", () => {
  render(
    <MemoryRouter>
      <EntryLayout step="basics" exists={false}>
        正文
      </EntryLayout>
    </MemoryRouter>
  );

  const nav = screen.getByRole("navigation", { name: "词条编辑步骤" });
  const steps = within(nav);
  expect(
    screen.getByRole("heading", { name: "创建词条", level: 1 })
  ).toBeVisible();
  expect(steps.getByRole("button", { name: "词条信息" })).toBeVisible();
  expect(steps.getByRole("button", { name: "词形与发音" })).toBeVisible();
  expect(steps.getByRole("button", { name: "词义与例句" })).toBeVisible();
  expect(steps.getByRole("button", { name: "预览并发布" })).toBeVisible();
  expect(nav.querySelectorAll("small")).toHaveLength(0);
  expect(steps.queryByText(/基本词性|目标语言|结构核对/)).toBeNull();
});

it("词条概览使用可拖动的悬浮球入口", () => {
  render(
    <MemoryRouter>
      <EntryLayout step="basics" exists={false}>
        正文
      </EntryLayout>
    </MemoryRouter>
  );

  expect(screen.getByRole("button", { name: "展开词条概览" })).toHaveClass(
    "word-summary-ball"
  );
});

const draft: NextDraft = {
  schema_version: 1,
  headword: "centre",
  forms: [{ id: "common", locale: "en", text: "centre" }],
  meaning_groups: [
    { id: "position", name_zh: "位置", name_en: "Position" },
    { id: "unfinished", name_zh: "机构", name_en: " " }
  ],
  grammar_structures: [
    {
      id: "grammar",
      part_of_speech: "noun",
      variants: [
        { id: "uk", locale: "en-GB", content: richText("the centre") },
        { id: "us", locale: "en-US", content: richText("the center") }
      ]
    }
  ],
  meanings: [
    {
      id: "meaning1",
      part_of_speech: "noun",
      meaning_group_id: "position",
      definitions: [
        {
          id: "en1",
          locale: "en",
          text: "middle",
          style: "definition",
          grammar_structure_id: "grammar"
        },
        {
          id: "en2",
          locale: "en",
          text: "central point",
          style: "definition",
          grammar_unbound: true
        },
        {
          id: "zh",
          locale: "zh-Hans",
          text: "中央",
          style: "definition",
          grammar_unbound: true
        }
      ],
      equivalents: [{ id: "equivalent", locale: "zh-Hans", text: "中心" }],
      sentence_ids: ["linked"]
    },
    {
      id: "meaning2",
      part_of_speech: "noun",
      meaning_group_id: "position",
      definitions: [],
      equivalents: [],
      sentence_ids: ["linked"]
    }
  ]
};

function richText(text: string) {
  return { version: 2 as const, text, annotations: [] };
}

function example(id: string, uk: string, us: string): NextSentence {
  return {
    id,
    owner_id: "editor",
    updated_at: "2026-12-17T00:00:00Z",
    revision: 1,
    reference_count: 1,
    target_language: "en",
    draft: {
      schema_version: 1,
      variants: [
        {
          id: `${id}-uk`,
          locale: "en-GB",
          level: "A1",
          content: richText(uk),
          translations: []
        },
        {
          id: `${id}-us`,
          locale: "en-US",
          level: "A1",
          content: richText(us),
          translations: []
        }
      ]
    }
  };
}

function editor(
  value: NextDraft,
  options: {
    target?: string;
    medium?: string;
    sentenceResources?: Record<string, NextSentence>;
  } = {}
) {
  return (
    <MemoryRouter>
      <EntryLayout draft={value} step="meanings" {...options}>
        正文
      </EntryLayout>
    </MemoryRouter>
  );
}

function expand(label: string) {
  fireEvent.click(screen.getByRole("button", { name: `展开${label}` }));
  return within(screen.getByRole("region", { name: `${label}摘要` }));
}

it("按旧版顺序展示七项，释义和译词按所属词义计数", () => {
  render(editor(draft));
  fireEvent.click(screen.getByRole("button", { name: "展开词条概览" }));

  const rows = within(
    screen.getByRole("dialog", { name: "词条概览" })
  ).getAllByRole("button", { name: /^展开(?!词条概览)/ });
  expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual([
    "展开语言识别",
    "展开基本词性",
    "展开词形变化",
    "展开语义区间",
    "展开语法结构",
    "展开多维词义",
    "展开多维例句"
  ]);
  expect(
    rows.map((row) => row.querySelector(".word-progress-index")?.textContent)
  ).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
  expect(screen.getByText("4/7")).toBeVisible();
  expect(expand("语言识别").getByText(/English/)).toBeVisible();
  expect(expand("基本词性").getByText("名词")).toBeVisible();
  const meanings = expand("多维词义");
  expect(meanings.getByRole("button").parentElement).toHaveTextContent("2 项");
  expect(meanings.getByText("中央")).toBeVisible();
  expect(meanings.getByText("未填写释义")).toBeVisible();
  expect(meanings.getByRole("button")).toHaveAttribute(
    "data-readiness-state",
    "incomplete"
  );
});

it("词条概览在同一条语法结构上列出所有细分词性", () => {
  const value = structuredClone(draft);
  value.grammar_structures![0]!.sub_pos_codes = ["N-COUNT", "N-UNCOUNT"];
  render(
    <MemoryRouter>
      <EntryLayout
        draft={value}
        step="meanings"
        catalog={partOfSpeechCatalogFixture}
      >
        正文
      </EntryLayout>
    </MemoryRouter>
  );
  fireEvent.click(screen.getByRole("button", { name: "展开词条概览" }));
  const grammar = expand("语法结构");
  expect(grammar.getByText(/可数名词.+不可数名词.+the centre/)).toBeVisible();
  expect(grammar.getByText("1 项")).toBeVisible();
});

it("明细即时更新，保留空语义区间的待填状态并忽略空白词形", () => {
  const { rerender } = render(editor(draft));
  fireEvent.click(screen.getByRole("button", { name: "展开词条概览" }));
  const forms = expand("词形变化");
  const groups = expand("语义区间");
  const grammar = expand("语法结构");
  expect(forms.getByText("1 项")).toBeVisible();
  expect(forms.getByText("通用英语：centre")).toBeVisible();
  expect(groups.getByText("位置 · Position")).toBeVisible();
  expect(groups.getByText("机构").closest("li")).toHaveAttribute(
    "data-pending",
    "true"
  );
  expect(grammar.getByText("the centre")).toBeVisible();

  rerender(
    editor(
      {
        ...draft,
        forms: [{ id: "blank", locale: "en-US", text: " " }],
        meaning_groups: [
          { id: "position", name_zh: "位置", name_en: "Position" },
          { id: "unfinished", name_zh: "机构", name_en: "Institution" }
        ]
      },
      { target: "en-US" }
    )
  );
  expect(forms.getByText("0 项")).toBeVisible();
  expect(forms.getByText("暂未添加")).toBeVisible();
  expect(groups.getByText("机构 · Institution").closest("li")).toHaveAttribute(
    "data-pending",
    "false"
  );
  expect(groups.getByRole("button")).toHaveAttribute(
    "data-readiness-state",
    "complete"
  );
  expect(grammar.getByText("the center")).toBeVisible();
  expect(grammar.queryByText("the centre")).toBeNull();
});

it("多维例句按关联资源去重，随口音、解除关联和可见权限更新", () => {
  const sentenceResources = {
    linked: example(
      "linked",
      "Meet me at the centre.",
      "Meet me at the center."
    ),
    unused: example("unused", "Unlinked example.", "Unlinked example.")
  };
  const { rerender } = render(editor(draft, { sentenceResources }));
  fireEvent.click(screen.getByRole("button", { name: "展开词条概览" }));
  const examples = expand("多维例句");
  expect(examples.getByText("1 项")).toBeVisible();
  expect(examples.getByText("Meet me at the centre.")).toBeVisible();
  expect(examples.queryByText("Unlinked example.")).toBeNull();

  rerender(editor(draft, { sentenceResources, target: "en-US" }));
  expect(examples.getByText("Meet me at the center.")).toBeVisible();
  rerender(editor(draft));
  expect(examples.queryByText("Meet me at the centre.")).toBeNull();
  expect(examples.queryByText("1 项")).toBeNull();

  rerender(
    editor(
      {
        ...draft,
        meanings: draft.meanings.map((meaning) => ({
          ...meaning,
          sentence_ids: []
        }))
      },
      { sentenceResources }
    )
  );
  expect(examples.getByText("0 项")).toBeVisible();
  expect(examples.getByText("暂未添加")).toBeVisible();
});

it("已有无译词声明按所属媒介语言计入词义完成情况", () => {
  const meaning = draft.meanings[0]!;
  const saved: NextDraft = {
    ...draft,
    meanings: [
      {
        ...meaning,
        definitions: meaning.definitions.filter((row) => row.locale === "en"),
        equivalents: [],
        no_equivalents: ["zh-Hans"]
      }
    ]
  };
  const { rerender } = render(editor(saved));
  fireEvent.click(screen.getByRole("button", { name: "展开词条概览" }));
  const summary = screen.getByRole("region", { name: "多维词义摘要" });
  const progress = within(summary).getByRole("button");
  expect(progress).toHaveAttribute("data-readiness-state", "complete");
  rerender(editor(saved, { medium: "zh-Hant" }));
  expect(progress).toHaveAttribute("data-readiness-state", "incomplete");
});

it.each([
  {
    reason: "语法结构不存在",
    selectedId: "removed-grammar",
    repair: { grammar_structure_id: "grammar" }
  },
  {
    reason: "语法结构词性不匹配",
    selectedId: "verb-grammar",
    repair: { grammar_unbound: true as const }
  }
])("释义的$reason时，所属词义不计为完成", ({ selectedId, repair }) => {
  const meaning = draft.meanings[0]!;
  const withBinding = (
    binding: Pick<NextDefinition, "grammar_structure_id" | "grammar_unbound">
  ): NextDraft => ({
    ...draft,
    grammar_structures: [
      ...draft.grammar_structures!,
      {
        id: "verb-grammar",
        part_of_speech: "verb",
        variants: [
          { id: "verb-text", locale: "en", content: richText("to centre") }
        ]
      }
    ],
    meanings: [
      {
        ...meaning,
        definitions: [
          ...meaning.definitions,
          {
            id: "us-definition",
            locale: "en-US",
            text: "the middle part",
            style: "definition",
            ...binding
          }
        ]
      }
    ]
  });

  const { rerender } = render(
    editor(withBinding({ grammar_structure_id: selectedId }))
  );
  fireEvent.click(screen.getByRole("button", { name: "展开词条概览" }));
  const meanings = expand("多维词义");
  expect(meanings.getByText("中央").closest("li")).toHaveAttribute(
    "data-pending",
    "true"
  );
  expect(screen.getByText("4/7")).toBeVisible();

  rerender(editor(withBinding(repair)));
  expect(meanings.getByText("中央").closest("li")).toHaveAttribute(
    "data-pending",
    "false"
  );
  expect(screen.getByText("5/7")).toBeVisible();
});
