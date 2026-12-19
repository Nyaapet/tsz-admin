import {
  body as yuqueBody,
  title as yuqueTitle,
  url as yuqueUrl
} from "./yuque/yuque.test.helper";
import { webcrypto } from "node:crypto";
import { useState, type ComponentProps } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { HttpError } from "@tsz/api-client";
import { lexiconStudio } from "@/lib/auth";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import { partOfSpeechCatalogFixture } from "@/features/dictionary/word-creation/partOfSpeech.test.helper";
import { deferred } from "@/features/dictionary/word-creation/wordCreation.test.helper";
import type {
  AssistantCandidatePos,
  NextAgentInput,
  NextAgentResult,
  NextDraft
} from "@tsz/types";
import { EntryAssistantButton } from "./GenerationActions";
import { GenerationPanel } from "./GenerationPanel";
import { GenerationResult } from "./GenerationResult";
import { fillGeneratedDraft } from "./generatedDraft";

function result(input: NextAgentInput): NextAgentResult {
  return {
    run_id: input.run_id,
    snapshot_id: input.snapshot_id,
    base_revision: input.base_revision,
    done: true,
    requires_human_review: true,
    steps: [{ section: "definitions", state: "completed", error: "" }],
    sources: [],
    proposals: {
      dialect: [],
      forms: [],
      senses: [],
      groups: [],
      grammar: [],
      definitions: [{ sense: 0, english: "Next day", explanation: "第二天" }],
      examples: [],
      translations: [],
      equivalents: [],
      relations: []
    }
  };
}
const draft: NextDraft = {
  schema_version: 1,
  headword: "tomorrow",
  forms: [],
  senses: []
};
afterEach(() => {
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith("tsz:yuque:1:")) sessionStorage.removeItem(key);
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("整词预览未经采纳不写入，失败时不提供局部重试", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
    const data = result(input);
    data.steps.push({
      section: "grammar",
      state: "failed",
      error: "provider_error"
    });
    data.proposals.senses.push({ pos: "noun", gloss: "明天", level: "A1" });
    data.steps.push({ section: "senses", state: "completed", error: "" });
    data.proposals.examples.push({
      sense: 0,
      text: "Not requested",
      level: "B1"
    });
    return data;
  });
  const onFill = vi.fn((_r: NextAgentResult) => true);
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      draft={draft}
      medium="zh-Hans"
      target="en-GB"
      sections={["senses", "definitions", "grammar"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      generate={generate}
      onFill={onFill}
    >
      <EntryAssistantButton />
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 工作台" }));
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  await waitFor(() => expect(generate).toHaveBeenCalledOnce());
  expect(onFill).not.toHaveBeenCalled();
  expect(await screen.findByText("第二天")).toBeVisible();
  expect(screen.getByText("明天")).toBeVisible();
  expect(screen.queryByText("Not requested")).toBeNull();
  expect(screen.queryByRole("button", { name: /重新生成语法/ })).toBeNull();
  const accept = screen.getByRole("button", { name: "采纳并写入草稿" });
  fireEvent.click(accept);
  fireEvent.click(accept);
  expect(onFill).toHaveBeenCalledOnce();
  expect(onFill.mock.calls[0]![0].proposals.examples).toEqual([]);
});

it("等待期间修改本地草稿会阻止迟到的回填", async () => {
  vi.stubGlobal("crypto", webcrypto);
  let finish: () => void = () => {};
  const generate = vi.fn(
    (_id: string, input: NextAgentInput) =>
      new Promise<NextAgentResult>((resolve) => {
        finish = () => resolve(result(input));
      })
  );
  const onFill = vi.fn(() => true);
  const props = {
    entryId: "entry",
    revision: 1,
    draft,
    medium: "zh-Hans",
    target: "en-GB",
    sections: ["definitions" as const],
    contextVersion: "1",
    examples: [],
    disabled: false,
    generate,
    onFill,
    children: <EntryAssistantButton />
  };
  const ui = render(<GenerationPanel {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "AI 工作台" }));
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  await waitFor(() => expect(generate).toHaveBeenCalledOnce());
  ui.rerender(
    <GenerationPanel {...props} draft={{ ...draft, headword: "tomorrows" }} />
  );
  finish();
  expect(screen.queryByRole("button", { name: "采纳并写入草稿" })).toBeNull();
  expect(onFill).not.toHaveBeenCalled();
});
it.each(["重试成功", "草稿改变", "权限收回", "生成能力关闭后恢复"])(
  "整词目录加载失败后复用生成结果：%s",
  async (scenario) => {
    vi.stubGlobal("crypto", webcrypto);
    const entry: NextDraft = {
      ...draft,
      senses: [
        {
          id: "sense",
          part_of_speech: "noun",
          definitions: [],
          equivalents: [{ id: "existing", locale: "zh-Hans", text: "次日" }]
        }
      ]
    };
    const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
      const view = result(input);
      view.steps = [{ section: "equivalents", state: "completed", error: "" }];
      view.proposals.definitions = [];
      view.proposals.equivalents.push({
        sense: 0,
        word: "明天",
        suggestion: { registers: [{ id: "spoken", name: "口语" }], domains: [] }
      });
      return view;
    });
    let releaseCatalog!: () => void;
    const loadEquivalentCatalog = vi
      .fn(async () => {
        await new Promise<void>((resolve) => {
          releaseCatalog = resolve;
        });
        return { registers: [], domains: [] };
      })
      .mockRejectedValueOnce(new Error("译词目录暂不可用"));
    const apply = vi.fn((view: NextAgentResult) =>
      fillGeneratedDraft(
        entry,
        view,
        partOfSpeechCatalogFixture,
        "en-GB",
        "zh-Hans",
        "editor"
      )
    );
    const onFill = (view: NextAgentResult) => !!apply(view);
    const props = {
      entryId: "entry",
      revision: 1,
      draft: entry,
      medium: "zh-Hans",
      target: "en-GB",
      sections: ["equivalents" as const],
      contextVersion: "1",
      examples: [],
      disabled: false,
      generate,
      loadEquivalentCatalog,
      onFill,
      children: <EntryAssistantButton />
    };
    const ui = render(<GenerationPanel {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "AI 工作台" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "生成整个词条" })
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "采纳并写入草稿" })
    );
    expect(await screen.findByText("译词目录暂不可用")).toBeVisible();
    expect(apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "重试回填" }));
    await waitFor(() => expect(loadEquivalentCatalog).toHaveBeenCalledTimes(2));
    if (scenario === "草稿改变")
      ui.rerender(
        <GenerationPanel {...props} draft={{ ...entry, headword: "today" }} />
      );
    if (scenario === "权限收回")
      ui.rerender(<GenerationPanel {...props} disabled />);
    if (scenario === "生成能力关闭后恢复") {
      ui.rerender(<GenerationPanel {...props} available={false} />);
      ui.rerender(<GenerationPanel {...props} />);
    }
    await act(async () => releaseCatalog());
    if (scenario === "重试成功") {
      await waitFor(() => expect(apply).toHaveBeenCalledOnce());
      expect(apply.mock.calls[0]![0].run_id).toBe(
        generate.mock.calls[0]![1].run_id
      );
      expect(
        apply.mock.results[0]!.value.draft.senses[0]!.equivalents
      ).toMatchObject([{ id: "existing", text: "次日" }, { text: "明天" }]);
    } else if (scenario === "生成能力关闭后恢复" || scenario === "草稿改变") {
      expect(apply).not.toHaveBeenCalled();
    } else {
      expect(
        await screen.findByText("草稿或编辑状态已变化，请重新生成。")
      ).toBeVisible();
      expect(apply).not.toHaveBeenCalled();
    }
    expect(generate).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole("button", { name: "重试回填" })
    ).not.toBeInTheDocument();
  }
);

it("生成途中范围冲突后可开始新批次而不是继续旧批次", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const generate = vi.fn(async (_id: string, input: NextAgentInput) =>
    result(input)
  );
  generate.mockImplementationOnce(async () => {
    throw new HttpError(
      409,
      "生成范围已变化，请重新生成",
      [],
      "revision_conflict"
    );
  });
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      draft={draft}
      target="en-GB"
      medium="zh-Hans"
      sections={["definitions"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      generate={generate}
      onFill={() => true}
    >
      <EntryAssistantButton />
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 工作台" }));
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  expect(await screen.findByText("生成范围已变化，请重新生成")).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "继续生成" })
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "生成整个词条" }));
  await waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
  expect(generate.mock.calls[0]![1].run_id).not.toBe(
    generate.mock.calls[1]![1].run_id
  );
});

it("整词生成确认回填后仍能刷新同一词头的参考资料", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
    const view = result(input);
    view.steps = [{ section: "forms", state: "completed", error: "" }];
    view.proposals.definitions = [];
    view.proposals.forms = [
      {
        pos: "noun",
        forms: [
          {
            form_type: "base",
            is_regular: true,
            uk: { spelling: "tomorrow", dict_phonetic: "təˈmɒrəʊ" },
            us: { spelling: "tomorrow", dict_phonetic: "təˈmɑːroʊ" }
          }
        ]
      }
    ];
    return view;
  });
  const refreshReference = vi.fn().mockResolvedValue({
    source: "Cambridge Dictionary",
    status: "found",
    locator: "https://dictionary.cambridge.org/dictionary/english/tomorrow",
    excerpt: "tomorrow · 英 [təˈmɒrəʊ] · 词性 noun"
  });
  function Editor() {
    const [value, setDraft] = useState(draft);
    return (
      <GenerationPanel
        entryId="entry"
        revision={1}
        draft={value}
        medium="zh-Hans"
        target="en-GB"
        sections={["forms"]}
        contextVersion="1"
        examples={[]}
        disabled={false}
        generate={generate}
        refreshReference={refreshReference}
        onFill={(generated) => {
          setDraft({
            ...value,
            forms: [
              {
                id: "form",
                locale: "en-GB",
                text: generated.proposals.forms[0]!.forms[0]!.uk.spelling
              }
            ]
          });
          return true;
        }}
      >
        <EntryAssistantButton />
        <output>{value.forms.length ? "已回填词形" : ""}</output>
      </GenerationPanel>
    );
  }
  render(<Editor />);
  fireEvent.click(screen.getByRole("button", { name: "AI 工作台" }));
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "采纳并写入草稿" })
  );
  expect(await screen.findByText("已回填词形")).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "词典参考" }));
  const references = within(screen.getByRole("region", { name: "词典参考" }));
  fireEvent.click(references.getByRole("button", { name: "剑桥" }));
  fireEvent.click(references.getByRole("button", { name: "刷新剑桥资料" }));
  expect(await references.findByText("[təˈmɒrəʊ]")).toBeVisible();
  expect(refreshReference).toHaveBeenCalledWith(
    "entry",
    { base_revision: 1, headword: "tomorrow", source: "Cambridge Dictionary" },
    expect.any(AbortSignal)
  );
  expect(generate).toHaveBeenCalledOnce();
});

it.each([
  {
    format: "旧摘录",
    english: "They wrote — “欢迎” — and smiled.",
    chinese: "AI 记录到他们写了“欢迎” — 然后笑了。",
    examples:
      "例句 They wrote — “欢迎” — and smiled. — AI 记录到他们写了“欢迎” — 然后笑了。"
  },
  {
    format: "新版摘录",
    english: "They wrote — “欢迎” — and smiled.",
    chinese: "AI 记录到他们写了“欢迎”。",
    examples:
      "例句原文 They wrote — “欢迎” — and smiled. · 例句译文 AI 记录到他们写了“欢迎”。"
  }
])(
  "有道刷新后分别标记$format里的例句语言",
  async ({ english, chinese, examples }) => {
    const locator = "https://dict.youdao.com/w/eng/warm%20welcome/";
    const refreshReference = vi.fn().mockResolvedValue({
      source: "有道",
      locator,
      status: "found",
      excerpt: `warm welcome · 释义 热烈欢迎 · ${examples} · 例句原文 They waved.`
    });
    render(
      <GenerationResult
        section="forms"
        headword="warm welcome"
        sources={[
          { source: "有道", locator, status: "unavailable", excerpt: "" }
        ]}
        forms={[]}
        refreshReference={refreshReference}
      />
    );

    fireEvent.click(screen.getByRole("tab", { name: "词典参考" }));
    const youdao = within(screen.getByRole("group", { name: "有道" }));
    expect(youdao.getByText("未能取得资料")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "刷新有道资料" }));
    expect(await youdao.findByText("热烈欢迎")).toBeVisible();
    const original = youdao.getByText(english);
    const translation = youdao.getByText(chinese);
    expect(original).toBeVisible();
    expect(original).toHaveAttribute("lang", "en");
    expect(translation).toBeVisible();
    expect(translation).toHaveAttribute("lang", "zh-Hans");
    expect(original.closest("li")).toHaveTextContent(`${english} — ${chinese}`);
    expect(youdao.getAllByRole("listitem")).toHaveLength(2);
    expect(youdao.getByText("They waved.")).toHaveAttribute("lang", "en");
    expect(youdao.getByText("已取得参考")).toBeVisible();
    expect(youdao.queryByText("未能取得资料")).not.toBeInTheDocument();
    for (const label of ["词性", "发音", "词形"]) {
      expect(youdao.getByText(label).nextElementSibling).toBeEmptyDOMElement();
    }
  }
);

it("常见译词预览按词义聚合并保留候选顺序", () => {
  const input: NextAgentInput = {
    run_id: "run",
    base_revision: 1,
    snapshot_id: "snapshot",
    headword: "cheap",
    target: "en-GB",
    sections: ["equivalents"],
    existing_pos: ["adjective", "adverb"],
    examples: [],
    senses: [
      { pos: "adjective", gloss: "价格低" },
      { pos: "adverb", gloss: "以低价" }
    ]
  };
  const { proposals } = result(input);
  proposals.equivalents = [
    { sense: 0, word: "便宜" },
    { sense: 1, word: "低价" },
    { sense: 0, word: "低价" },
    { sense: 0, word: "便宜" },
    {
      sense: 0,
      word: "廉价",
      suggestion: {
        commonness: 86.5,
        registers: [{ id: "written", name: "书面语" }],
        domains: [{ id: "retail", name: "零售" }]
      }
    }
  ];
  render(
    <GenerationResult
      section="equivalents"
      headword={input.headword}
      sources={[]}
      proposals={proposals}
      input={input}
      medium="zh-Hans"
      sectionLabel="简体中文常见译词"
    />
  );

  const first = within(screen.getByRole("region", { name: "词义 1 · 价格低" }));
  const second = within(
    screen.getByRole("region", { name: "词义 2 · 以低价" })
  );
  expect(
    first
      .getAllByRole("listitem")
      .map((item) => item.querySelector("[lang]")?.textContent)
  ).toEqual(["便宜", "低价", "廉价"]);
  expect(second.getByRole("listitem")).toHaveTextContent("低价");
  const suggestion = within(first.getAllByRole("listitem")[2]!);
  for (const text of [
    "常见度",
    "86.5",
    "语体色彩",
    "书面语",
    "行业领域",
    "零售"
  ])
    expect(suggestion.getByText(text)).toBeVisible();
  expect(
    screen
      .getByRole("heading", { name: "简体中文常见译词候选" })
      .compareDocumentPosition(
        screen.getByRole("heading", { name: "词典参考" })
      ) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
});

it("已加载旧文案的页面仍可分别查看韦氏变形和各词性的候选", () => {
  const row = (
    form_type: AssistantCandidatePos["forms"][number]["form_type"],
    spelling: string
  ) => ({
    form_type,
    is_regular: true,
    uk: { spelling, dict_phonetic: "" },
    us: { spelling, dict_phonetic: "" }
  });
  const previousTranslations = {
    "zh-Hans": {
      adminLexiconFormGeneration: {
        entry_ai_dictionary_references: "词典参考",
        entry_ai_source_merriam: "韦氏",
        entry_ai_generated_forms: "生成词形"
      },
      adminLexiconDictionaryReference: { summary: "词条摘要" }
    }
  };
  render(
    <InterfaceI18nProvider resources={previousTranslations}>
      <GenerationResult
        section="forms"
        headword="center"
        sources={[
          {
            source: "Merriam-Webster",
            locator: "https://www.merriam-webster.com/dictionary/center",
            status: "found",
            excerpt:
              "center · 词性 noun、verb · 读音标记 ˈsen-tər · 词形 noun [] · 词形 verb [centered、centering、centred]"
          }
        ]}
        forms={[
          {
            pos: "noun",
            forms: [row("base", "center"), row("plural", "centers")]
          },
          {
            pos: "verb",
            forms: [
              row("base", "center"),
              row("third_person_singular", "centers"),
              row("present_participle", "centering"),
              row("past_tense", "centered"),
              row("past_participle", "centered")
            ]
          }
        ]}
      />
    </InterfaceI18nProvider>
  );
  fireEvent.click(screen.getByRole("tab", { name: "词典参考" }));
  fireEvent.click(screen.getByRole("button", { name: "韦氏" }));
  const webster = within(screen.getByRole("group", { name: "韦氏" }));
  const noun = within(webster.getByRole("group", { name: "名词" }));
  const verb = within(webster.getByRole("group", { name: "动词" }));
  expect(noun.getByText("本次未返回变形")).toBeVisible();
  expect(noun.queryByText("centered")).not.toBeInTheDocument();
  expect(verb.getByText("4 项")).toBeVisible();
  expect(verb.getAllByRole("listitem").map((item) => item.textContent)).toEqual(
    ["现在分词centering", "过去式centered", "过去分词centered", "centred"]
  );
  expect(webster.getByText("原站读音标记")).toBeVisible();

  fireEvent.click(screen.getByRole("tab", { name: "生成词形" }));
  const nounForms = within(screen.getByRole("table", { name: "生成词形" }));
  expect(nounForms.getByText("复数")).toBeVisible();
  expect(nounForms.queryByText("过去式")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "动词" }));
  const verbForms = within(screen.getByRole("table", { name: "生成词形" }));
  expect(verbForms.getByText("过去式")).toBeVisible();
  expect(verbForms.getByText("过去分词")).toBeVisible();
  expect(verbForms.queryByText("复数")).not.toBeInTheDocument();
});

it("工作台模板只对本次明确选择的生成生效", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const generate = vi.fn(async (_id: string, input: NextAgentInput) =>
    result(input)
  );
  const loadStudio = vi.fn(async () => ({
    revision: 2,
    document: JSON.stringify({
      format: 1,
      threads: [],
      library: [],
      templates: [
        {
          id: "v1",
          name: "小学",
          section: "definitions",
          version: 1,
          text: "用 A1 词汇"
        }
      ]
    })
  }));
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      draft={draft}
      medium="zh-Hans"
      target="en-GB"
      sections={["definitions"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      generate={generate}
      onFill={() => true}
      loadStudio={loadStudio}
    >
      <EntryAssistantButton />
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 工作台" }));
  expect(loadStudio).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText("选择模板"));
  fireEvent.click(await screen.findByRole("checkbox", { name: /小学/ }));
  fireEvent.change(screen.getByLabelText("本次补充要求"), {
    target: { value: "校园场景" }
  });
  fireEvent.click(screen.getByRole("button", { name: "生成整个词条" }));
  await waitFor(() => expect(generate).toHaveBeenCalledOnce());
  expect(generate.mock.calls[0]?.[1]).toMatchObject({
    studio_instructions: "[definitions] 用 A1 词汇\n\n校园场景"
  });
});

function setupStudio(
  overrides: Partial<ComponentProps<typeof GenerationPanel>> = {}
) {
  vi.stubGlobal("crypto", webcrypto);
  vi.spyOn(lexiconStudio.scale, "receipt").mockRejectedValue(
    new Error("no receipt")
  );
  const onFill = vi.fn(() => true);
  const chat = vi.fn(
    async (_input: Parameters<typeof lexiconStudio.chat>[0]) =>
      "建议用校园场景。"
  );
  const generate = vi.fn(async (_id: string, input: NextAgentInput) =>
    result(input)
  );
  const props: ComponentProps<typeof GenerationPanel> = {
    entryId: "entry",
    revision: 2,
    draft,
    medium: "zh-Hans",
    target: "en-GB",
    sections: ["senses", "definitions", "examples", "translations"],
    contextVersion: "1",
    examples: [],
    disabled: false,
    generate,
    chat,
    onFill,
    children: <EntryAssistantButton />,
    ...overrides
  };
  const ui = render(<GenerationPanel {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "AI 工作台" }));
  return {
    onFill,
    chat,
    generate,
    update: (patch: Partial<typeof props>) =>
      ui.rerender(<GenerationPanel {...props} {...patch} />)
  };
}
async function askQuestion(text: string) {
  const input = await screen.findByRole("textbox", { name: "询问当前词条" });
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: "Enter" });
}
it("整词对话只提供建议，主动生成使用最新问答和全部允许的板块", async () => {
  const { chat, generate, onFill } = setupStudio({
    draft: {
      ...draft,
      forms: [{ id: "internal-form", locale: "en-GB", text: "tomorrows" }],
      senses: [
        {
          id: "private-sense",
          part_of_speech: "noun",
          definitions: [
            {
              id: "private-definition",
              locale: "en",
              style: "definition",
              text: "the following day"
            }
          ],
          equivalents: [
            { id: "private-word", locale: "zh-Hans", text: "明天" }
          ],
          sentence_ids: ["private-example"]
        }
      ]
    },
    configuredExamples: [
      {
        id: "private-example",
        text: "See you tomorrow.",
        translation: "明天见。",
        level: "A1"
      }
    ]
  });
  await askQuestion("如何讲解这个词？");
  await screen.findByText("建议用校园场景。");
  const body = chat.mock.calls[0]![0];
  expect(body.references[0]!.text).toContain("tomorrows");
  expect(body.references[0]!.text).toContain("the following day");
  expect(body.references[0]!.text).toContain("明天见。");
  expect(body.references[0]!.text).not.toMatch(/internal-|private-/);
  expect(generate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "生成整个词条" }));
  await screen.findByRole("button", { name: "采纳并写入草稿" });
  expect(generate.mock.calls[0]![1]).toMatchObject({
    sections: ["senses", "definitions", "examples", "translations"],
    studio_instructions: expect.stringContaining("建议用校园场景。")
  });
  expect(onFill).not.toHaveBeenCalled();
});
it("停止后忽略迟到结果，继续使用同一批次，切换词条丢弃预览", async () => {
  const first = deferred<NextAgentResult>();
  const { generate, onFill, update } = setupStudio();
  generate.mockImplementationOnce(() => first.promise);
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  await waitFor(() => expect(generate).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole("button", { name: "停止生成" }));
  const input = generate.mock.calls[0]![1];
  await act(async () => first.resolve(result(input)));
  expect(screen.queryByRole("button", { name: "采纳并写入草稿" })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "继续生成" }));
  await screen.findByRole("button", { name: "采纳并写入草稿" });
  expect(generate.mock.calls[1]![1]).toEqual(input);
  update({ entryId: "other", draft: { ...draft, headword: "yesterday" } });
  expect(screen.queryByText("第二天")).toBeNull();
  expect(onFill).not.toHaveBeenCalled();
});
it("响应批次不匹配时拒绝采纳，草稿变更后不能写入原结果", async () => {
  const { generate, onFill, update } = setupStudio();
  generate.mockImplementationOnce(async (_id, input) => ({
    ...result(input),
    run_id: "unrelated"
  }));
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  await screen.findByText("返回结果与当前草稿不匹配。");
  expect(screen.queryByRole("button", { name: "采纳并写入草稿" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "生成整个词条" }));
  await screen.findByRole("button", { name: "采纳并写入草稿" });
  update({ contextVersion: "changed" });
  expect(screen.queryByRole("button", { name: "采纳并写入草稿" })).toBeNull();
  expect(onFill).not.toHaveBeenCalled();
});

it("撤销例句权限后终止词典查询，迟到结果不得触发原对话", async () => {
  const release =
    deferred<
      Awaited<
        ReturnType<
          NonNullable<
            ComponentProps<typeof GenerationPanel>["refreshReference"]
          >
        >
      >
    >();
  const refreshReference = vi.fn(() => release.promise);
  const { chat, update } = setupStudio({
    configuredExamples: [
      { id: "s", text: "Private sentence.", level: "A1", translation: "私有" }
    ],
    draft: {
      ...draft,
      senses: [
        {
          id: "n",
          part_of_speech: "noun",
          definitions: [],
          equivalents: [],
          sentence_ids: ["s"]
        }
      ]
    },
    refreshReference
  });
  await askQuestion("用途是什么？");
  await waitFor(() => expect(refreshReference).toHaveBeenCalledOnce());
  update({
    configuredExamples: undefined,
    sections: ["senses", "definitions"]
  });
  await act(async () =>
    release.resolve({
      source: "Oxford Learner’s Dictionaries",
      status: "found",
      locator: "",
      excerpt: "the next day"
    })
  );
  expect(chat).not.toHaveBeenCalled();
  expect(screen.queryByText("用途是什么？")).toBeNull();
});
it("查看整词预览后回到对话，可以重新查看并采纳同一结果", async () => {
  const { generate, onFill } = setupStudio();
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  fireEvent.click(await screen.findByRole("button", { name: "返回对话" }));
  fireEvent.click(screen.getByRole("button", { name: "查看整词预览" }));
  fireEvent.click(screen.getByRole("button", { name: "采纳并写入草稿" }));
  expect(generate).toHaveBeenCalledOnce();
  expect(onFill).toHaveBeenCalledOnce();
});
it("关闭工作台后焦点回到顶部入口", async () => {
  setupStudio();
  const trigger = screen.getByRole("button", { name: "AI 工作台" });
  const close = await screen.findByRole("button", { name: "关闭" });
  close.focus();
  fireEvent.click(close);
  expect(trigger).toHaveFocus();
});

function openEntryChat(chat: typeof lexiconStudio.chat) {
  const { generate, update } = setupStudio({ chat });
  vi.spyOn(lexiconStudio.scale, "receipt").mockImplementation(
    async ({ request_id }) => ({
      request_id,
      call_id: crypto.randomUUID(),
      input_tokens: 42,
      output_tokens: 8,
      duration_ms: 1000,
      cache_hit_tokens: 0,
      cache_miss_tokens: 42
    })
  );

  const input = () => screen.getByRole("textbox", { name: "询问当前词条" });
  function send(text: string) {
    fireEvent.change(input(), { target: { value: text } });
    fireEvent.keyDown(input(), { key: "Enter" });
  }
  return {
    input,
    send,
    generate,
    changeEntry: () =>
      update({ entryId: "take", draft: { ...draft, headword: "take" } })
  };
}
it("整词工作台按一次 Escape 只收起技能列表，再按一次才关闭抽屉", async () => {
  const { input } = openEntryChat(vi.fn());
  fireEvent.change(input(), { target: { value: "/" } });
  expect(screen.getByRole("listbox", { name: "技能" })).toBeVisible();
  fireEvent.keyDown(input(), { key: "Escape" });
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(input()).toHaveValue("/");
  fireEvent.keyDown(input(), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("整词工作台按本轮模型和范围预估并发送，回执关联同一请求，切词清空上下文", async () => {
  const estimate = vi.spyOn(lexiconStudio.scale, "estimate").mockResolvedValue({
    input_tokens: 330,
    sent_tokens: 330,
    compressed: false,
    window_tokens: 1048576,
    output_tokens: 8192,
    history_messages: 0,
    recent_messages: 0,
    excerpt_messages: 0,
    fixed_tokens: 330,
    image_tokens: 0
  });
  const chat = vi.fn<typeof lexiconStudio.chat>().mockResolvedValue("核对完毕");
  const { input, generate, changeEntry } = openEntryChat(chat);
  fireEvent.click(
    screen.getByRole("button", { name: /DeepSeek Flash · 关闭/ })
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "DeepSeek V4 Pro" })
  );
  const slider = screen.getByRole("slider", { name: /推理强度/ });
  fireEvent.keyDown(slider, { key: "ArrowRight" });
  fireEvent.keyDown(slider, { key: "Escape" });
  fireEvent.change(input(), { target: { value: "请核对原形" } });
  fireEvent.click(screen.getByRole("button", { name: "当前上下文" }));
  const budget = await screen.findByText(/330 \/ 1,048,576/);
  const dialog = within(budget.closest<HTMLElement>('[role="dialog"]')!);
  expect(chat).not.toHaveBeenCalled();
  expect(generate).not.toHaveBeenCalled();
  fireEvent.click(dialog.getAllByRole("button", { name: "关闭" }).at(-1)!);
  fireEvent.keyDown(input(), { key: "Enter" });
  await screen.findByText("核对完毕");
  const { request_id, ...body } = chat.mock.calls[0]![0];
  expect(body).toMatchObject({
    model: "deepseek-v4-pro",
    reasoning_effort: "low",
    references: [
      expect.objectContaining({ text: expect.stringContaining("tomorrow") })
    ],
    instructions: expect.stringContaining("词形")
  });
  expect(estimate.mock.calls[0]![0]).toMatchObject(body);
  const usage = await screen.findByRole("button", { name: /用量回执/ });
  await waitFor(() => expect(usage).toHaveTextContent("50 tokens"));
  expect(lexiconStudio.scale.receipt).toHaveBeenCalledWith(
    { request_id },
    expect.anything()
  );
  changeEntry();
  expect(
    screen.getByRole("button", { name: /DeepSeek Flash · 关闭/ })
  ).toBeVisible();
  expect(screen.queryByText("核对完毕")).toBeNull();
});

it("整词工作台识别提炼和试生成意图，避免同时付费生成正式候选", async () => {
  const chat = vi
    .fn<typeof lexiconStudio.chat>()
    .mockResolvedValueOnce("简短的规则")
    .mockResolvedValueOnce("预览的读音");
  const { send, generate } = openEntryChat(chat);
  send("请提炼发音规则");
  await screen.findByText("简短的规则");
  send("请试生成当前词形");
  await screen.findByText("预览的读音");
  expect(chat.mock.calls.map(([input]) => input.mode)).toEqual([
    "template",
    "preview"
  ]);
  expect(generate).not.toHaveBeenCalled();
});

it("整词工作台带图禁用 Pro 和预估，恢复 Flash 后图片只随对话发送", async () => {
  const chat = vi
    .fn<typeof lexiconStudio.chat>()
    .mockResolvedValue("看到了图片");
  const { input, generate, changeEntry } = openEntryChat(chat);
  const file = new File(
    [Uint8Array.from(atob("iVBORw0KGgo="), (c) => c.charCodeAt(0))],
    "ipa.png",
    { type: "image/png" }
  );
  fireEvent.paste(input(), { clipboardData: { files: [file] } });
  await screen.findByRole("button", { name: "预览图片 ipa.png" });
  fireEvent.change(input(), { target: { value: "核对截图" } });
  fireEvent.click(
    screen.getByRole("button", { name: /DeepSeek Flash · 关闭/ })
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "DeepSeek V4 Pro" })
  );
  fireEvent.keyDown(screen.getByRole("slider"), { key: "Escape" });
  expect(screen.getByRole("button", { name: "当前上下文" })).toBeDisabled();
  fireEvent.keyDown(input(), { key: "Enter" });
  expect(input()).toHaveValue("核对截图");
  expect(chat).not.toHaveBeenCalled();
  expect(generate).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: /DeepSeek V4 Pro · 关闭/ })
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "DeepSeek Flash" })
  );
  fireEvent.keyDown(screen.getByRole("slider"), { key: "Escape" });
  fireEvent.keyDown(input(), { key: "Enter" });
  await screen.findByText("看到了图片");
  expect(chat.mock.calls[0]![0].images).toEqual([
    { name: "ipa.png", data_url: "data:image/png;base64,iVBORw0KGgo=" }
  ]);
  expect(generate).not.toHaveBeenCalled();
  changeEntry();
  expect(screen.queryByRole("button", { name: "预览图片 ipa.png" })).toBeNull();
});

it("整词对话停止和失败不采纳半截回答，切换词条丢弃迟到结果", async () => {
  const first = deferred<string>();
  const last = deferred<string>();
  const chat = vi
    .fn<typeof import("@/lib/auth").lexiconStudio.chat>()
    .mockImplementationOnce(async (_input, delta) => {
      delta("半截回复");
      return first.promise;
    })
    .mockRejectedValueOnce(new Error("offline"))
    .mockReturnValueOnce(last.promise)
    .mockResolvedValueOnce("新的回复");
  const { send, changeEntry, generate } = openEntryChat(chat);
  send("这是什么词形？");
  await screen.findByText("半截回复");
  expect(
    screen.queryByRole("checkbox", { name: "参考最近一轮问答" })
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "停止生成" }));
  expect(chat.mock.calls[0]?.[2]?.aborted).toBe(true);
  await act(async () => first.resolve("旧答案"));
  expect(
    screen.queryByRole("checkbox", { name: "参考最近一轮问答" })
  ).toBeNull();
  send("复数呢？");
  await waitFor(() =>
    expect(screen.getAllByRole("button", { name: "重试" })).toHaveLength(2)
  );
  const failed = within(screen.getAllByRole("article").at(-1)!);
  fireEvent.click(failed.getByRole("button", { name: "重试" }));
  expect(chat.mock.calls[1]?.[0].history).toEqual([]);
  await waitFor(() => expect(chat).toHaveBeenCalledTimes(3));
  expect(chat.mock.calls[2]?.[0].question).toBe("复数呢？");
  changeEntry();
  expect(chat.mock.calls[2]?.[2]?.aborted).toBe(true);
  await act(async () => last.resolve("迟到的答案"));
  expect(screen.queryByText("迟到的答案")).toBeNull();
  send("过去式呢？");
  await screen.findByText("新的回复");
  expect(chat.mock.calls[3]?.[0].history).toEqual([]);
  expect(JSON.stringify(chat.mock.calls[3]?.[0])).not.toContain("tomorrow");
  expect(generate).not.toHaveBeenCalled();
});

it("整词预览区分同句型的不同子词性，标注本轮没有候选的板块", async () => {
  const { generate } = setupStudio({
    sections: ["grammar", "relations"],
    catalog: partOfSpeechCatalogFixture
  });
  generate.mockImplementationOnce(async (_id, input) => {
    const data = result(input);
    data.steps = [
      { section: "grammar", state: "completed", error: "" },
      { section: "relations", state: "completed", error: "" }
    ];
    data.proposals.grammar = ["V-I", "V-T"].map((sub_pos) => ({
      pos: "verb",
      pattern: "run fast",
      sub_pos
    }));
    return data;
  });
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  await screen.findByRole("button", { name: "采纳并写入草稿" });
  expect(screen.getAllByText("run fast")).toHaveLength(2);
  expect(screen.getByText("拓展词 · 无候选")).toBeVisible();
});

it("目录失败后返回对话，原预览可继续重试回填，无需重复生成", async () => {
  const catalog = vi
    .fn()
    .mockRejectedValueOnce(new Error("目录失败"))
    .mockResolvedValue({ registers: [], domains: [] });
  const { generate, onFill } = setupStudio({
    sections: ["equivalents"],
    loadEquivalentCatalog: catalog
  });
  generate.mockImplementationOnce(async (_id, input) => {
    const data = result(input);
    data.steps = [{ section: "equivalents", state: "completed", error: "" }];
    data.proposals.equivalents = [
      {
        sense: 0,
        word: "明天",
        suggestion: { registers: [], domains: [{ id: "old", name: "旧目录" }] }
      }
    ];
    return data;
  });
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "采纳并写入草稿" })
  );
  await screen.findByText("目录失败");
  fireEvent.click(screen.getByRole("button", { name: "返回对话" }));
  fireEvent.click(screen.getByRole("button", { name: "查看整词预览" }));
  fireEvent.click(screen.getByRole("button", { name: "重试回填" }));
  await waitFor(() => expect(onFill).toHaveBeenCalledOnce());
  expect(generate).toHaveBeenCalledOnce();
});
it("整词预览同名词义分别编号，与回填数量一致", async () => {
  const { generate } = setupStudio({ sections: ["senses"] });
  generate.mockImplementationOnce(async (_id, input) => {
    const data = result(input);
    data.steps = [{ section: "senses", state: "completed", error: "" }];
    data.proposals.senses = Array.from({ length: 2 }, () => ({
      pos: "noun",
      gloss: "明天",
      level: "A1"
    }));
    return data;
  });
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  await screen.findByRole("button", { name: "采纳并写入草稿" });
  expect(screen.getAllByText("明天")).toHaveLength(2);
  expect(screen.getByText(/词义 2 ·/)).toBeVisible();
});

function openYuque(
  available = true,
  resumable = false,
  save?: () => Promise<boolean>
) {
  const apply = vi.fn();
  const panel = setupStudio({
    draft: { ...draft, headword: "we" },
    catalog: partOfSpeechCatalogFixture,
    available,
    sections: [
      "forms",
      "senses",
      "groups",
      "grammar",
      "definitions",
      "equivalents",
      "examples",
      "translations"
    ],
    importer: {
      actor: "editor",
      undo: resumable ? vi.fn() : undefined,
      save,
      dirty: !!save,
      kind: "word",
      metadata: true,
      subtitles: true,
      details: true,
      scores: true,
      formQuestions: true,
      resources: {},
      apply
    }
  });
  const input = () => screen.getByRole("textbox", { name: "询问当前词条" });
  const paste = (text: string) =>
    fireEvent.paste(input(), {
      clipboardData: { files: [], getData: () => text }
    });
  return { ...panel, apply, paste, input };
}
it("粘贴语雀链接直接显示锚点原文和整词预览，生成不可用时仍能按预览采纳一次", async () => {
  const read = vi
    .spyOn(lexiconStudio, "yuque")
    .mockResolvedValue({ title: yuqueTitle, body_html: yuqueBody });
  const { apply, chat, generate, paste } = openYuque(false);
  paste(yuqueUrl);
  const preview = await screen.findByRole("region", { name: "语雀整词预览" });
  expect(read).toHaveBeenCalledExactlyOnceWith(
    { url: yuqueUrl.split("?")[0] },
    expect.any(AbortSignal)
  );
  expect(
    within(preview)
      .getAllByText(/We – Group/)
      .some((node) => node.closest("details") === null)
  ).toBe(true);
  expect(chat).not.toHaveBeenCalled();
  expect(generate).not.toHaveBeenCalled();
  expect(apply).not.toHaveBeenCalled();
  const accept = screen.getByRole("button", { name: "采纳并写入草稿" });
  fireEvent.click(accept);
  fireEvent.click(await screen.findByRole("button", { name: "确认应用" }));
  fireEvent.click(accept);
  expect(apply).toHaveBeenCalledOnce();
  expect(
    apply.mock.calls[0]![0].draft.senses[0].equivalents[0].metadata.commonness
  ).toEqual([{ score: "100.0" }]);
});
it("发送链接和问题自动解析，继续追问只使用文档和草稿，不查词典也不再读取", async () => {
  const read = vi
    .spyOn(lexiconStudio, "yuque")
    .mockResolvedValue({ title: yuqueTitle, body_html: yuqueBody });
  const { chat, generate, apply } = openYuque();
  await askQuestion(yuqueUrl + "\n\n帮我看看这块有啥内容");
  await screen.findByRole("region", { name: "语雀整词预览" });
  expect(chat).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "返回对话" }));
  await askQuestion("第 02 义的释义是什么？");
  await waitFor(() => expect(chat).toHaveBeenCalledOnce());
  const refs = chat.mock.calls[0]![0].references;
  expect(refs[1]?.name).toMatch(/^语雀 · /);
  expect(refs[1]?.text).toContain("带领听者继续。");
  expect(read).toHaveBeenCalledOnce();
  expect(apply).not.toHaveBeenCalled();
  expect(generate).not.toHaveBeenCalled();
});
it("读取语雀失败不发送模型，重试后切词取消并忽略迟到正文", async () => {
  const pending = deferred<{ title: string; body_html: string }>();
  const read = vi
    .spyOn(lexiconStudio, "yuque")
    .mockRejectedValueOnce(new Error("network"))
    .mockReturnValueOnce(pending.promise);
  const { update, chat } = openYuque();
  await askQuestion(yuqueUrl + "\n这块有什么？");
  fireEvent.click(await screen.findByRole("button", { name: "重试读取" }));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  update({ entryId: "two", draft: { ...draft, headword: "two" } });
  expect(read.mock.calls[1]?.[1]?.aborted).toBe(true);
  await act(async () =>
    pending.resolve({ title: yuqueTitle, body_html: yuqueBody })
  );
  expect(screen.queryByText(yuqueTitle)).toBeNull();
  expect(chat).not.toHaveBeenCalled();
});
it("发送具体问题等待语雀时替换问题会取消原请求，不能发送旧问题或清空新输入", async () => {
  const pending = deferred<{ title: string; body_html: string }>();
  const read = vi
    .spyOn(lexiconStudio, "yuque")
    .mockReturnValueOnce(pending.promise);
  const { input, chat } = openYuque();
  await askQuestion(yuqueUrl + "\n对比两个词义");
  await waitFor(() => expect(read).toHaveBeenCalledOnce());
  fireEvent.change(input(), { target: { value: "我改主意了" } });
  await act(async () =>
    pending.resolve({ title: yuqueTitle, body_html: yuqueBody })
  );
  expect(read.mock.calls[0]![1]?.aborted).toBe(true);
  expect(input()).toHaveValue("我改主意了");
  expect(chat).not.toHaveBeenCalled();
});
it("粘贴后输入问题，等读取完再发送应保留提问，文档不会挡住输入框", async () => {
  const pending = deferred<{ title: string; body_html: string }>();
  vi.spyOn(lexiconStudio, "yuque").mockReturnValueOnce(pending.promise);
  const { input, paste, chat } = openYuque();
  paste(yuqueUrl);
  fireEvent.change(input(), { target: { value: "帮我看看这块有啥内容" } });
  await act(async () =>
    pending.resolve({ title: yuqueTitle, body_html: yuqueBody })
  );
  await screen.findByRole("button", { name: "查看导入预览" });
  expect(input()).toBeVisible();
  fireEvent.keyDown(input(), { key: "Enter" });
  await screen.findByRole("region", { name: "语雀整词预览" });
  expect(chat).not.toHaveBeenCalled();
});
it("已解析后本地草稿变化须重新核对，旧预览不直接写回", async () => {
  vi.spyOn(lexiconStudio, "yuque").mockResolvedValue({
    title: yuqueTitle,
    body_html: yuqueBody
  });
  const { apply, update, paste } = openYuque();
  paste(yuqueUrl);
  const accept = await screen.findByRole("button", { name: "采纳并写入草稿" });
  update({ contextVersion: "changed" });
  expect(accept).toBeDisabled();
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "重新比对" }));
  expect(accept).toBeEnabled();
});
it("模型探测的迟到成功不取消语雀读取，创建例句权限撤销会取消", async () => {
  const pending = deferred<{ title: string; body_html: string }>();
  const read = vi
    .spyOn(lexiconStudio, "yuque")
    .mockReturnValue(pending.promise);
  const { paste, update } = openYuque(false);
  paste(yuqueUrl);
  update({ available: true });
  expect(read.mock.calls[0]![1]?.aborted).toBe(false);
  update({ available: true, sections: ["definitions", "senses"] });
  expect(read.mock.calls[0]![1]?.aborted).toBe(true);
  await act(async () =>
    pending.resolve({ title: yuqueTitle, body_html: yuqueBody })
  );
  expect(screen.queryByText(yuqueTitle)).toBeNull();
});
it("附带具体问题时文档先读取再发送，读取期间锁住模型与附件，发送后保留出处", async () => {
  const pending = deferred<{ title: string; body_html: string }>();
  vi.spyOn(lexiconStudio, "yuque").mockReturnValueOnce(pending.promise);
  const { chat } = openYuque();
  await askQuestion(yuqueUrl + "\n这篇文档里的词义 01 怎么用？");
  expect(screen.getByRole("button", { name: /当前模型/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: "添加截图或文档" })).toBeDisabled();
  await act(async () =>
    pending.resolve({ title: yuqueTitle, body_html: yuqueBody })
  );
  await screen.findByText("建议用校园场景。");
  expect(chat.mock.calls[0]?.[0].question).toBe("这篇文档里的词义 01 怎么用？");
  expect(chat.mock.calls[0]?.[0].references[1]?.text).toContain(
    "my friends and I"
  );
  const log = screen.getByRole("log");
  expect(within(log).getByText(/语雀 · 智能词条 we 信息汇总/)).toBeVisible();
});

it("语雀逐块应用后保留词义映射，按所选板块继续写入，不重复建义", async () => {
  vi.spyOn(lexiconStudio, "yuque").mockResolvedValue({
    title: yuqueTitle,
    body_html: yuqueBody
  });
  const { apply, paste, update } = openYuque();
  paste(yuqueUrl);
  fireEvent.click(await screen.findByRole("button", { name: "词义目录" }));
  const single = screen.getByRole("button", { name: "应用当前板块" });
  fireEvent.click(single);
  fireEvent.click(await screen.findByRole("button", { name: "确认应用" }));
  const first = apply.mock.calls[0]![0].draft;
  expect(first.senses).toHaveLength(2);
  expect(first.senses[0].definitions).toHaveLength(0);
  expect(first.senses[0].equivalents).toHaveLength(0);
  expect(first.form_editor).toBeUndefined();
  update({ draft: first });
  fireEvent.click(screen.getByRole("button", { name: "释义与解释" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "选择常见译词" }));
  fireEvent.click(screen.getByRole("button", { name: "应用已选板块" }));
  fireEvent.click(await screen.findByRole("button", { name: "确认应用" }));
  const second = apply.mock.calls[1]![0].draft;
  expect(second.senses.map((s: { id: string }) => s.id)).toEqual(
    first.senses.map((s: { id: string }) => s.id)
  );
  expect(second.senses[0].definitions).toHaveLength(2);
  expect(second.senses[0].equivalents).toHaveLength(0);
  expect(second.form_editor).toBeDefined();
});

it("@yuque 粘贴后等发送再解析，模型关闭时也能打开板块并核对双语标题", async () => {
  const read = vi
    .spyOn(lexiconStudio, "yuque")
    .mockResolvedValue({ title: yuqueTitle, body_html: yuqueBody });
  const { input, chat, paste, apply } = openYuque(false);
  const composer = input();
  fireEvent.change(composer, { target: { value: "@yuque " } });
  paste(yuqueUrl);
  expect(read).not.toHaveBeenCalled();
  expect(composer).toHaveValue("@yuque " + yuqueUrl);
  fireEvent.keyDown(composer, { key: "Enter" });
  const view = within(
    await screen.findByRole("region", { name: "语雀整词预览" })
  );
  expect(read).toHaveBeenCalledOnce();
  expect(chat).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "语义区间" }));
  expect(view.getByText("我们")).toBeVisible();
  expect(view.getByText("We")).toBeVisible();
  expect(apply).not.toHaveBeenCalled();
});

it("编辑译文后关闭再续审，原文版本相同时恢复编辑，版本变化时不套用旧译文", async () => {
  const read = vi
    .spyOn(lexiconStudio, "yuque")
    .mockResolvedValue({ title: yuqueTitle, body_html: yuqueBody });
  const { paste, apply } = openYuque(false, true);
  paste(yuqueUrl);
  fireEvent.click(
    await screen.findByRole("button", { name: /编辑内容 · We can sing/ })
  );
  fireEvent.change(screen.getByRole("textbox", { name: "中文译文" }), {
    target: { value: "我们能唱歌。" }
  });
  fireEvent.click(screen.getByRole("button", { name: "更新预览" }));
  await screen.findByText("我们能唱歌。");
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  fireEvent.click(screen.getByRole("button", { name: "AI 工作台" }));
  fireEvent.click(await screen.findByRole("button", { name: "继续审核 · we" }));
  await screen.findByText("我们能唱歌。");
  read.mockResolvedValueOnce({
    title: yuqueTitle,
    body_html: yuqueBody.replace("我们会唱歌。", "我们都会唱歌。")
  });
  fireEvent.click(screen.getByRole("button", { name: "重新读取" }));
  await screen.findByText("我们都会唱歌。");
  expect(screen.queryByText("我们能唱歌。")).toBeNull();
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "返回对话" }));
  fireEvent.click(screen.getByRole("button", { name: "移除文档" }));
});

it("AI 审核可单条与批量采纳，撤销批量不影响单条采纳，只有确认后才写入", async () => {
  vi.spyOn(lexiconStudio, "yuque").mockResolvedValue({
    title: yuqueTitle,
    body_html: yuqueBody
  });
  const { paste, chat, apply } = openYuque();
  chat.mockResolvedValueOnce(
    JSON.stringify({
      suggestions: [
        { id: "e01_0", value: "A1", reason: "日常基础表达" },
        { id: "e01_1", value: "A2", reason: "建议句式" }
      ]
    })
  );
  paste(yuqueUrl);
  fireEvent.click(await screen.findByRole("button", { name: "AI 辅助审核" }));
  fireEvent.click(
    await screen.findByRole("button", { name: /采纳 · We can sing/ })
  );
  expect(chat).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "一键采纳 1 项" }));
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "撤销批量采纳" }));
  fireEvent.click(screen.getByRole("button", { name: "应用当前板块" }));
  fireEvent.click(await screen.findByRole("button", { name: "确认应用" }));
  expect(
    apply.mock.calls[0]![0].sentences.map(
      (s: { draft: { variants: { level: string }[] } }) =>
        s.draft.variants[0]!.level
    )
  ).toEqual(["A1"]);
});
it("取消辅助审核后忽略迟到建议，允许继续手动审核", async () => {
  vi.spyOn(lexiconStudio, "yuque").mockResolvedValue({
    title: yuqueTitle,
    body_html: yuqueBody
  });
  const { paste, chat, apply } = openYuque();
  const pending = deferred<string>();
  chat.mockReturnValueOnce(pending.promise);
  paste(yuqueUrl);
  fireEvent.click(await screen.findByRole("button", { name: "AI 辅助审核" }));
  fireEvent.click(await screen.findByRole("button", { name: "取消" }));
  await act(async () =>
    pending.resolve(
      JSON.stringify({
        suggestions: [{ id: "e01_0", value: "A1", reason: "简单" }]
      })
    )
  );
  expect(screen.queryByText("AI 建议 · A1")).toBeNull();
  expect(screen.getByRole("button", { name: "AI 辅助审核" })).toBeEnabled();
  expect(apply).not.toHaveBeenCalled();
});

it("Word 文件经词条预览采纳，保存文件定位且不调用语雀读取或模型", async () => {
  const { zipSync, strToU8 } = await import("fflate");
  const read = vi.spyOn(lexiconStudio, "yuque");
  const { apply, chat } = openYuque(false);
  const line = (text: string) =>
    "<w:p><w:r><w:t>" + text + "</w:t></w:r></w:p>";
  const table = (rows: string[][]) =>
    "<w:tbl>" +
    rows
      .map(
        (cells) =>
          "<w:tr>" +
          cells.map((text) => "<w:tc>" + line(text) + "</w:tc>").join("") +
          "</w:tr>"
      )
      .join("") +
    "</w:tbl>";
  const bytes = zipSync({
    "word/document.xml": strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        line("智能词条 we 信息汇总") +
        table([
          ["编号", "具体词义", "词义等级", "语义区间", "细分词性", "依赖语境"],
          ["01", "我们", "A1", "", "代词", "否"]
        ]) +
        line("[01] pron. 我们") +
        table([
          ["英文例句", "中文译文", "例句等级"],
          ["We can sing.", "我们会唱歌。", "A1"]
        ]) +
        "</w:body></w:document>"
    )
  });
  const file = new File([Uint8Array.from(bytes)], "we.docx");
  fireEvent.change(screen.getByLabelText("选择词条文档"), {
    target: { files: [file] }
  });
  const preview = await screen.findByRole("region", { name: "文档导入预览" });
  expect(within(preview).getByText("we.docx")).toBeVisible();
  expect(within(preview).queryByRole("link", { name: "查看原文" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "采纳并写入草稿" }));
  fireEvent.click(await screen.findByRole("button", { name: "确认应用" }));
  expect(
    apply.mock.calls[0]![0].sentences[0]?.draft.variants[0].metadata.sources[0]
  ).toMatchObject({
    source_type: "adapted",
    title: "we.docx",
    url: "",
    locator: expect.stringContaining("我们")
  });
  expect(read).not.toHaveBeenCalled();
  expect(chat).not.toHaveBeenCalled();
});

it.each(["invalid", "wrong", "failed"])(
  "换资料异常 %s 后可重开原来的审核进度",
  async (scenario) => {
    const read = vi
      .spyOn(lexiconStudio, "yuque")
      .mockResolvedValue({ title: yuqueTitle, body_html: yuqueBody });
    const { paste } = openYuque(false, true);
    paste(yuqueUrl);
    fireEvent.click(
      await screen.findByRole("button", { name: /编辑内容 · We can sing/ })
    );
    fireEvent.change(screen.getByRole("textbox", { name: "中文译文" }), {
      target: { value: "保留这次译文修改。" }
    });
    fireEvent.click(screen.getByRole("button", { name: "更新预览" }));
    await screen.findByText("保留这次译文修改。");
    fireEvent.click(screen.getByRole("button", { name: "返回对话" }));
    if (scenario === "invalid") {
      paste("http://www.yuque.com/editor/words/another");
      await screen.findByText(/请粘贴公开语雀/);
    } else {
      if (scenario === "wrong")
        read.mockResolvedValueOnce({
          title: "智能词条 they 信息汇总",
          body_html: yuqueBody
        });
      else read.mockRejectedValueOnce(new Error("offline"));
      paste("https://www.yuque.com/editor/words/another");
      await screen.findByText(
        scenario === "wrong" ? /未能确认文档词头/ : /未能读取语雀文档/
      );
      if (scenario === "failed")
        fireEvent.click(screen.getByRole("button", { name: "移除文档" }));
    }
    fireEvent.click(screen.getByRole("button", { name: "关闭" }));
    fireEvent.click(screen.getByRole("button", { name: "AI 工作台" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "继续审核 · we" })
    );
    expect(await screen.findByText("保留这次译文修改。")).toBeVisible();
  }
);
it("词义目录的可应用筛选保留待匹配细分词性的基础词义", async () => {
  vi.spyOn(lexiconStudio, "yuque").mockResolvedValue({
    title: yuqueTitle,
    body_html: yuqueBody.replaceAll(">代词</td>", ">复数人称代词</td>")
  });
  const { paste } = openYuque();
  paste(yuqueUrl);
  fireEvent.click(await screen.findByRole("button", { name: "词义目录" }));
  expect(
    screen.getAllByRole("combobox", { name: /细分词性 · 复数人称代词/ })
  ).toHaveLength(2);
  fireEvent.click(screen.getByRole("radio", { name: "可应用" }));
  expect(screen.getByText("我们 (集体自指)")).toBeVisible();
});
it("常见度和合并逻辑使用相同的校验规则", async () => {
  vi.spyOn(lexiconStudio, "yuque").mockResolvedValue({
    title: yuqueTitle,
    body_html: yuqueBody
  });
  const { paste } = openYuque();
  paste(yuqueUrl);
  fireEvent.click(await screen.findByRole("button", { name: "常见译词" }));
  fireEvent.click(
    screen.getByRole("button", { name: /编辑内容 · 我们 · 100/ })
  );
  const field = screen.getByDisplayValue("100");
  for (const value of ["0", "89.99"]) {
    fireEvent.change(field, { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "更新预览" }));
    expect(field).toBeVisible();
  }
  fireEvent.change(field, { target: { value: "89.9" } });
  fireEvent.click(screen.getByRole("button", { name: "更新预览" }));
  expect(await screen.findByText("89.9")).toBeVisible();
});

it("保存请求未结束时不能关闭审核区，保存失败后可继续并重试", async () => {
  vi.spyOn(lexiconStudio, "yuque").mockResolvedValue({
    title: yuqueTitle,
    body_html: yuqueBody
  });
  const saving = deferred<boolean>();
  const save = vi
    .fn()
    .mockReturnValueOnce(saving.promise)
    .mockResolvedValueOnce(true);
  const { paste } = openYuque(false, true, save);
  paste(yuqueUrl);
  const preview = await screen.findByRole("region", { name: "语雀整词预览" });
  const submit = screen.getByRole("button", { name: "保存草稿" });
  fireEvent.click(submit);
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  expect(preview).toBeVisible();
  await act(async () => saving.resolve(false));
  expect(await screen.findByText("保存未完成，请检查编辑器提示")).toBeVisible();
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(screen.queryByText("保存未完成，请检查编辑器提示")).toBeNull();
});

it("候选分值改成与草稿相同后仍可编辑并还原原文", async () => {
  vi.spyOn(lexiconStudio, "yuque").mockResolvedValue({
    title: yuqueTitle,
    body_html: yuqueBody
  });
  const { paste, update, apply } = openYuque();
  paste(yuqueUrl);
  fireEvent.click(await screen.findByRole("button", { name: "常见译词" }));
  fireEvent.click(screen.getByRole("button", { name: "应用当前板块" }));
  fireEvent.click(await screen.findByRole("button", { name: "确认应用" }));
  const existing = structuredClone(apply.mock.calls[0]![0].draft);
  existing.senses[0].equivalents[0].metadata.commonness[0].score = "90.0";
  update({ draft: existing });
  fireEvent.click(screen.getByRole("button", { name: "重新比对" }));
  fireEvent.click(
    await screen.findByRole("button", { name: /编辑内容 · 我们 · 100/ })
  );
  fireEvent.change(screen.getByDisplayValue("100"), {
    target: { value: "90" }
  });
  fireEvent.click(screen.getByRole("button", { name: "更新预览" }));
  fireEvent.click(
    await screen.findByRole("button", { name: /编辑内容 · 我们 · 90/ })
  );
  fireEvent.click(screen.getByRole("button", { name: "还原原文" }));
  expect(
    await screen.findByRole("button", { name: /编辑内容 · 我们 · 100/ })
  ).toBeVisible();
});

it("有道原文按词头校验，AI 教学稿仅在确认后回填并保留来源", async () => {
  const { apply, chat } = openYuque();
  const input = document.querySelector<HTMLInputElement>(
    '[data-youdao-entry="we"]'
  )!;
  const url = "https://dict.youdao.com/result?word=we&lang=en";
  const send = (headword: string) =>
    fireEvent.input(input, {
      target: {
        value: JSON.stringify({
          url,
          headword,
          blocks: ["代词 我们", "We sing. 我们唱歌。"]
        })
      }
    });
  send("us");
  expect(chat).not.toHaveBeenCalled();
  chat.mockResolvedValue(
    JSON.stringify({
      headword: "we",
      senses: [
        {
          pos: "代词",
          label: "我们",
          level: "A1",
          zh: "说话者和其他人",
          en: "the speaker and others",
          examples: [
            { text: "We sing.", translation: "我们唱歌。", level: "A1" }
          ]
        }
      ]
    })
  );
  send("we");
  await screen.findByRole("region", { name: "有道教学稿预览" });
  expect(screen.queryByRole("button", { name: "重新读取" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "返回对话" }));
  expect(
    screen.queryByRole("button", { name: /重新生成|重新读取/ })
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "查看导入预览" }));
  expect(chat).toHaveBeenCalledTimes(1);
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "采纳并写入草稿" }));
  fireEvent.click(await screen.findByRole("button", { name: "确认应用" }));
  expect(
    apply.mock.calls[0]![0].sentences[0].draft.variants[0].metadata.sources[0]
      .url
  ).toBe(url);
});
