import { useState } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  within,
  waitFor
} from "@testing-library/react";
import { expect, it, onTestFinished, vi } from "vitest";
import type {
  NextDefinition,
  NextDraft,
  NextEntry,
  NextGrammarStructure,
  NextPhraseComponentUsage
} from "@tsz/types";
import { App } from "@nyaapet/ui/admin/overlays";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { adminVoicePreviewAdapter } from "@/features/dictionary/voice-editor/dataSource";
import { partOfSpeechDataSource } from "@/features/dictionary/dataSource";
import { partOfSpeechCatalogFixture } from "@/features/dictionary/word-creation/partOfSpeech.test.helper";
import { isSharedForms } from "@tsz/shared";
import {
  commonFormFixture,
  formsFixture
} from "@/features/dictionary/word-creation-v3/fixtures";
import { applyFormsStructure } from "@/features/dictionary/word-creation-v3/sharedFormsModel";
import { previewDraft } from "./model";
import { DraftSummary, Preview } from "./Preview";
import { MeaningsStep } from "./MeaningsStep";
import { readFileSync } from "node:fs";
import { api } from "@/lib/auth";

vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  usePermission: () => true
}));

function nounGrammar(
  id: string,
  text: string,
  sub_pos?: string,
  locale = "en"
): NextGrammarStructure {
  return {
    id,
    part_of_speech: "noun",
    sub_pos,
    variants: [
      {
        id: `${id}-variant`,
        locale,
        content: { version: 2, text, annotations: [] }
      }
    ]
  };
}

function renderGrammarDraft(
  grammar_structures: NextGrammarStructure[],
  definitions: NextDefinition[] = [],
  sub_pos?: string,
  {
    catalogResponse = Promise.resolve(partOfSpeechCatalogFixture),
    definitionDetailsAvailable = true,
    pos = "noun",
    grammarMultiSubPos = false
  } = {}
) {
  const catalog = vi
    .spyOn(partOfSpeechDataSource, "catalog")
    .mockReturnValue(catalogResponse);
  onTestFinished(() => catalog.mockRestore());
  const initial: NextDraft = {
    schema_version: 1,
    headword: pos === "pronoun" ? "we" : "job",
    forms: [],
    grammar_structures,
    meanings: [
      {
        id: pos,
        part_of_speech: pos,
        sub_pos,
        definitions,
        equivalents: []
      }
    ]
  };
  function Harness() {
    const [draft, setDraft] = useState(initial);
    const [target, setTarget] = useState("en-GB");
    return (
      <>
        <button onClick={() => setTarget("en-US")}>切换美式</button>
        <MeaningsStep
          value={draft}
          kind="word"
          formEditorAvailable={false}
          target={target}
          medium="zh-Hans"
          partOfSpeechCodes={[pos]}
          disabled={false}
          grammarAvailable
          grammarMultiSubPos={grammarMultiSubPos}
          definitionDetailsAvailable={definitionDetailsAvailable}
          onChange={setDraft}
        />
        <output aria-label="释义草稿">{JSON.stringify(draft)}</output>
      </>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App>
        <Harness />
      </App>
    </QueryClientProvider>
  );
  return (): NextDefinition[] =>
    (JSON.parse(screen.getByLabelText("释义草稿").textContent!) as NextDraft)
      .meanings[0]!.definitions;
}

async function chooseGrammarOption(label: string, option: string) {
  const select = screen.getByRole("combobox", { name: label });
  await waitFor(() => expect(select).toBeEnabled());
  fireEvent.mouseDown(select);
  fireEvent.click(
    await screen.findByText(option, {
      selector:
        ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
    })
  );
}

function showEditor(name: "语义区间" | "语法结构" | "更多属性" | "完成") {
  fireEvent.click(screen.getByRole("button", { name }));
}
it("在抽屉新增语法结构后聚焦新行的细分词性", async () => {
  renderGrammarDraft([nounGrammar("first", "a job", "N-COUNT")]);
  showEditor("语法结构");
  const add = screen.getByRole("button", { name: "添加语法结构" });
  await waitFor(() => expect(add).toBeEnabled());
  fireEvent.click(add);
  expect(
    screen.getByRole("combobox", { name: "语法结构 2 细分词性" })
  ).toHaveFocus();
});

it("新增语法结构时没有可选细分词性，焦点直接进入新行的正文编辑按钮", async () => {
  const catalog = structuredClone(partOfSpeechCatalogFixture);
  catalog.items.find((item) => item.code === "noun")!.sub_parts = [];
  renderGrammarDraft([nounGrammar("first", "a job", "")], [], undefined, {
    catalogResponse: Promise.resolve(catalog),
    grammarMultiSubPos: true
  });
  showEditor("语法结构");
  const add = screen.getByRole("button", { name: "添加语法结构" });
  await waitFor(() => expect(add).toBeEnabled());
  add.focus();
  fireEvent.click(add);
  expect(
    screen.getByRole("combobox", { name: "语法结构 2 细分词性" })
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "编辑语法结构 2 英式英语内容" })
  ).toHaveFocus();
});

it("词性目录加载期间新增释义也能使用草稿里已配置的结构", async () => {
  let resolveCatalog!: (value: typeof partOfSpeechCatalogFixture) => void;
  const catalogResponse = new Promise<typeof partOfSpeechCatalogFixture>(
    (resolve) => {
      resolveCatalog = resolve;
    }
  );
  const definitions = renderGrammarDraft(
    [nounGrammar("first", "a job", "N-COUNT")],
    [{ id: "old", locale: "zh-Hans", text: "职业", style: "definition" }],
    "N-COUNT",
    { catalogResponse }
  );
  showEditor("语法结构");
  expect(
    screen.getByRole("combobox", { name: "语法结构 1 细分词性" })
  ).toBeDisabled();
  showEditor("完成");
  fireEvent.click(screen.getByRole("button", { name: "添加英文释义" }));
  fireEvent.click(screen.getByRole("button", { name: "添加中文释义" }));
  resolveCatalog(partOfSpeechCatalogFixture);
  showEditor("语法结构");
  await waitFor(() =>
    expect(
      screen.getByRole("combobox", { name: "语法结构 1 细分词性" })
    ).toBeEnabled()
  );
  expect(definitions()[0]).not.toHaveProperty("grammar_structure_id");
  expect(definitions().slice(1)).toMatchObject([
    { locale: "en", grammar_structure_id: "first" },
    { locale: "zh-Hans", grammar_structure_id: "first" }
  ]);
});

it("新增各语种释义默认选择第一条完整匹配的结构，手选和不绑定可以独立修改", async () => {
  const definitions = renderGrammarDraft(
    [
      nounGrammar("wrong", "work", "N-UNCOUNT"),
      nounGrammar("incomplete", "the job", "N-COUNT", "en-GB"),
      nounGrammar("first", "a job", "N-COUNT"),
      nounGrammar("second", "another job", "N-COUNT")
    ],
    [],
    "N-COUNT"
  );
  showEditor("语法结构");
  await waitFor(() =>
    expect(
      screen.getByRole("combobox", {
        name: "语法结构 1 细分词性"
      })
    ).toBeEnabled()
  );
  showEditor("完成");
  fireEvent.click(screen.getByRole("button", { name: "添加英文释义" }));
  fireEvent.click(screen.getByRole("button", { name: "添加中文释义" }));
  expect(definitions()).toMatchObject([
    { locale: "en", grammar_structure_id: "first" },
    { locale: "zh-Hans", grammar_structure_id: "first" }
  ]);

  await chooseGrammarOption("英文释义 1 语法结构", "4. another job");
  await chooseGrammarOption("中文释义 1 语法结构", "不绑定");
  fireEvent.click(screen.getByRole("button", { name: "切换美式" }));
  fireEvent.click(screen.getByRole("button", { name: "添加英文释义" }));
  expect(definitions()).toMatchObject([
    { locale: "en", grammar_structure_id: "second" },
    { locale: "zh-Hans", grammar_unbound: true },
    { locale: "en", grammar_structure_id: "first" }
  ]);
  expect(definitions()[1]).not.toHaveProperty("grammar_structure_id");

  await chooseGrammarOption("英文释义 2 语法结构", "未选择");
  expect(definitions()[2]).not.toHaveProperty("grammar_structure_id");

  showEditor("语法结构");
  fireEvent.keyDown(screen.getByRole("button", { name: "拖动语法结构 4" }), {
    key: "ArrowUp"
  });
  showEditor("完成");
  fireEvent.click(screen.getByRole("button", { name: "添加英文释义" }));
  expect(definitions()[2]).not.toHaveProperty("grammar_structure_id");
  expect(definitions()[3]).toMatchObject({
    locale: "en",
    grammar_structure_id: "second"
  });
});

it.each([
  ["词义 1 细分词性", undefined, "N-COUNT"],
  ["语法结构 1 细分词性", "N-COUNT", undefined]
] as const)(
  "设置%s后只补尚未选择的释义",
  async (label, meaningSubPos, grammarSubPos) => {
    const definitions = renderGrammarDraft(
      [
        nounGrammar("first", "a job", grammarSubPos),
        nounGrammar("selected", "work", "N-UNCOUNT")
      ],
      [
        { id: "english", locale: "en", text: "paid work", style: "definition" },
        {
          id: "chinese",
          locale: "zh-Hans",
          text: "工作",
          style: "definition",
          grammar_unbound: true
        },
        {
          id: "selected",
          locale: "zh-Hans",
          text: "职业",
          style: "definition",
          grammar_structure_id: "selected"
        }
      ],
      meaningSubPos
    );
    expect(definitions()[0]).not.toHaveProperty("grammar_structure_id");
    if (label.startsWith("语法结构")) showEditor("语法结构");
    await chooseGrammarOption(label, "可数名词");
    expect(definitions()).toMatchObject([
      { id: "english", grammar_structure_id: "first" },
      { id: "chinese", grammar_unbound: true },
      { id: "selected", grammar_structure_id: "selected" }
    ]);
    expect(definitions()[1]).not.toHaveProperty("grammar_structure_id");
  }
);

it("打开旧草稿时保留未选状态，新增时跳过其他词性及未填完整的结构", async () => {
  const definitions = renderGrammarDraft(
    [
      nounGrammar("wrong", "work", "N-UNCOUNT"),
      nounGrammar("empty", "", "N-COUNT")
    ],
    [{ id: "existing", locale: "en", text: "paid work", style: "definition" }],
    "N-COUNT"
  );
  showEditor("语法结构");
  await waitFor(() =>
    expect(
      screen.getByRole("combobox", {
        name: "语法结构 1 细分词性"
      })
    ).toBeEnabled()
  );
  showEditor("完成");
  fireEvent.click(screen.getByRole("button", { name: "添加中文释义" }));
  expect(definitions()).toHaveLength(2);
  expect(definitions()[0]).not.toHaveProperty("grammar_structure_id");
  expect(definitions()[1]).not.toHaveProperty("grammar_structure_id");
});

it("确认删除词义只移除目标，保留弹窗打开期间回写的草稿和音频", async () => {
  const initial: NextDraft = {
    schema_version: 1,
    headword: "centre",
    forms: [],
    meanings: [
      {
        id: "remove",
        part_of_speech: "noun",
        definitions: [],
        equivalents: []
      },
      {
        id: "keep",
        part_of_speech: "noun",
        definitions: [],
        equivalents: []
      }
    ],
    form_editor: { forms_format: "shared_v1", contents: [], pos: [] }
  };
  const updated = structuredClone(initial);
  updated.headword = "center";
  updated.form_editor!.contents = [
    {
      id: "content",
      dialect_rules: { spelling_mode: "unified", phonetic_mode: "unified" },
      regional_variants: {
        mode: "common",
        common: {
          id: "variant",
          spelling: "center",
          origin: "manual",
          pronunciations: [
            {
              id: "pronunciation",
              style: "normal",
              dict_phonetic: "",
              actual_pron: "",
              voice_profile: {
                voices: [
                  {
                    voice_id: "voice",
                    enabled: true,
                    rate_percent: 0,
                    audio_asset_id: "audio"
                  }
                ]
              }
            }
          ]
        }
      }
    }
  ];
  let completeBackgroundUpdate!: () => void;
  function Harness() {
    const [draft, setDraft] = useState(initial);
    completeBackgroundUpdate = () => setDraft(updated);
    return (
      <>
        <MeaningsStep
          value={draft}
          kind="word"
          formEditorAvailable={false}
          target="en-GB"
          medium="zh-Hans"
          partOfSpeechCodes={["noun"]}
          disabled={false}
          onChange={setDraft}
        />
        <output aria-label="当前草稿">{JSON.stringify(draft)}</output>
      </>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App>
        <Harness />
      </App>
    </QueryClientProvider>
  );
  fireEvent.click(screen.getAllByRole("button", { name: "删除词义 1" })[0]!);
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("确定删除该词义吗？")).toBeVisible();
  act(() => completeBackgroundUpdate());
  expect(JSON.parse(screen.getByLabelText("当前草稿").textContent!)).toEqual(
    updated
  );
  fireEvent.click(dialog.getByRole("button", { name: "确认删除" }));
  expect(JSON.parse(screen.getByLabelText("当前草稿").textContent!)).toEqual({
    ...updated,
    meanings: [updated.meanings[1]]
  });
});

it("新词库语法富文本与细分词性绑定，改绑保留引用并筛选候选", async () => {
  const catalog = vi
    .spyOn(partOfSpeechDataSource, "catalog")
    .mockResolvedValue(partOfSpeechCatalogFixture);
  const initial: NextDraft = {
    schema_version: 1,
    headword: "job",
    forms: [],
    grammar_structures: [
      {
        id: "grammar",
        part_of_speech: "noun",
        sub_pos: "N-COUNT",
        variants: [
          {
            id: "gb",
            locale: "en-GB",
            content: {
              version: 2,
              text: "a job",
              annotations: [
                { type: "emphasis", start: 2, end: 5, level: "core" }
              ]
            }
          },
          {
            id: "us",
            locale: "en-US",
            content: { version: 2, text: "a role", annotations: [] }
          }
        ]
      }
    ],
    meanings: [
      {
        id: "meaning",
        part_of_speech: "noun",
        sub_pos: "N-COUNT",
        definitions: [
          {
            id: "def",
            locale: "zh-Hans",
            style: "definition",
            text: "工作",
            grammar_structure_id: "grammar"
          }
        ],
        equivalents: []
      }
    ]
  };
  function Harness() {
    const [value, setValue] = useState(initial);
    const [target, setTarget] = useState("en-GB");
    return (
      <>
        <button onClick={() => setTarget("en-US")}>切换美式</button>
        <MeaningsStep
          value={value}
          kind="word"
          formEditorAvailable={false}
          grammarAvailable
          target={target}
          medium="zh-Hans"
          partOfSpeechCodes={["noun"]}
          disabled={false}
          onChange={setValue}
        />
        <output aria-label="语法草稿">{JSON.stringify(value)}</output>
      </>
    );
  }
  try {
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <App>
          <Harness />
        </App>
      </QueryClientProvider>
    );
    showEditor("语法结构");
    const binding = await screen.findByRole("combobox", {
      name: "语法结构 1 细分词性"
    });
    expect(screen.getByText("job", { selector: "strong" })).toBeVisible();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "编辑语法结构 1 英式英语内容" })
      ).toBeEnabled()
    );
    fireEvent.click(
      screen.getByRole("button", { name: "编辑语法结构 1 英式英语内容" })
    );
    const toolbar = await screen.findByRole(
      "toolbar",
      { name: "标注工具栏" },
      { timeout: 10_000 }
    );
    const dialog = toolbar.closest('[role="dialog"]') as HTMLElement;
    const editor = within(dialog).getByRole("textbox", {
      name: "语法结构 1 英式英语内容"
    });
    fireEvent.input(editor, {
      target: { value: "a new job" },
      inputType: "insertText"
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
    expect(
      JSON.parse(screen.getByLabelText("语法草稿").textContent!)
        .grammar_structures
    ).toEqual(initial.grammar_structures);
    fireEvent.click(screen.getByRole("button", { name: "切换美式" }));
    expect(screen.getByText("a role")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "编辑语法结构 1 美式英语内容" })
    ).toBeVisible();
    fireEvent.mouseDown(binding);
    const option = await screen.findByText("不可数名词", {
      selector: ".ui-select-item-option-content"
    });
    fireEvent.click(option);
    const saved = JSON.parse(screen.getByLabelText("语法草稿").textContent!);
    expect(saved.grammar_structures[0].sub_pos).toBe("N-UNCOUNT");
    expect(saved.grammar_structures[0].variants).toEqual(
      initial.grammar_structures![0]!.variants
    );
    expect(saved.meanings[0].definitions[0].grammar_structure_id).toBe(
      "grammar"
    );
    showEditor("完成");
    expect(
      screen
        .getByRole("combobox", { name: "中文释义 1 语法结构" })
        .closest(".ui-select")
    ).toHaveTextContent("细分词性不匹配");
  } finally {
    catalog.mockRestore();
  }
}, 15_000);

it("只读词义总体数据禁用输入、排序和键盘语境切换", async () => {
  const catalog = vi
    .spyOn(partOfSpeechDataSource, "catalog")
    .mockResolvedValue(partOfSpeechCatalogFixture);
  const onChange = vi.fn();
  const value: NextDraft = {
    schema_version: 1,
    headword: "job",
    forms: [],
    meanings: [
      {
        id: "first",
        part_of_speech: "noun",
        level: "B2",
        frequency: "95.5",
        depends_on_context: false,
        definitions: [],
        equivalents: []
      },
      { id: "second", part_of_speech: "noun", definitions: [], equivalents: [] }
    ]
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App>
        <MeaningsStep
          value={value}
          kind="word"
          formEditorAvailable={false}
          meaningMetadataAvailable
          target="en-GB"
          medium="zh-Hans"
          partOfSpeechCodes={["noun"]}
          disabled
          onChange={onChange}
        />
      </App>
    </QueryClientProvider>
  );
  showEditor("更多属性");
  expect(
    await screen.findByRole("spinbutton", { name: "释义 1 频率" })
  ).toBeDisabled();
  const toggle = screen.getByRole("switch", { name: "释义 1 是否依赖语境" });
  expect(toggle).toBeDisabled();
  fireEvent.keyDown(toggle.parentElement!, { key: "Enter" });
  expect(screen.queryByRole("button", { name: "拖动词义 1" })).toBeNull();

  expect(screen.getByRole("button", { name: "删除词义 1" })).toBeDisabled();
  expect(onChange).not.toHaveBeenCalled();
  catalog.mockRestore();
});

it("新版词义元数据不再使用旧版五列网格", () => {
  const css = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "src/pages/lexicon-next.css"
      : "apps/admin/src/pages/lexicon-next.css",
    "utf8"
  );
  expect(css).not.toMatch(
    /\.lexicon-next-meanings\s+\.word-meaning-meta-grid:has\(\.word-meaning-field-group\):has\(\s*\.word-meaning-field-pos\s*\)\s*\{[^}]*grid-template-columns:\s*64px/
  );
});

it("已配置词性默认显示展开的词义与语法模板，切换英美保留同一草稿", async () => {
  const style = document.createElement("style");
  style.textContent = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "src/features/lexicon-next/sentences.css"
      : "apps/admin/src/features/lexicon-next/sentences.css",
    "utf8"
  );
  document.head.append(style);
  onTestFinished(() => style.remove());
  const catalog = vi
    .spyOn(partOfSpeechDataSource, "catalog")
    .mockResolvedValue(partOfSpeechCatalogFixture);
  const initial: NextDraft = {
    schema_version: 1,
    headword: "centre",
    forms: [],
    meanings: [],
    form_editor: {
      forms_format: "shared_v1",
      contents: [],
      pos: [{ pos_id: "noun", pos: "noun", forms: [], form_groups: [] }]
    }
  };
  function Harness() {
    const [draft, setDraft] = useState(initial);
    const [target, setTarget] = useState("en-GB");
    const [disabled, setDisabled] = useState(true);
    return (
      <>
        <button onClick={() => setTarget("en-US")}>切换美式</button>
        <button onClick={() => setDisabled(false)}>开启编辑</button>
        <MeaningsStep
          value={draft}
          kind="word"
          formEditorAvailable={false}
          grammarAvailable
          meaningGroupsAvailable
          meaningMetadataAvailable
          target={target}
          medium="zh-Hans"
          partOfSpeechCodes={["noun"]}
          disabled={disabled}
          onChange={setDraft}
        />
        <output aria-label="模板草稿">{JSON.stringify(draft)}</output>
      </>
    );
  }
  try {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <App>
          <Harness />
        </App>
      </QueryClientProvider>
    );
    expect(JSON.parse(screen.getByLabelText("模板草稿").textContent!)).toEqual(
      initial
    );
    fireEvent.click(screen.getByRole("button", { name: "开启编辑" }));
    showEditor("语法结构");
    await screen.findByRole("combobox", { name: "语法结构 1 细分词性" });
    showEditor("完成");
    expect(screen.getByRole("button", { name: "添加英文释义" })).toBeVisible();
    const definition = screen.getByRole("textbox", { name: "英文释义 1" });
    expect(definition).toHaveValue("");
    expect(getComputedStyle(definition).fontFamily).toBe(
      "var(--tsz-font-fallback)"
    );
    expect(screen.getByRole("textbox", { name: "英文释义 2" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "中文释义 1" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "中文释义 2" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "删除词义 1" })).toBeDisabled();
    showEditor("语法结构");
    expect(
      screen.getByRole("button", { name: "删除语法结构 1" })
    ).toBeDisabled();
    showEditor("完成");
    const first: NextDraft = JSON.parse(
      screen.getByLabelText("模板草稿").textContent!
    );
    expect(first.meanings).toHaveLength(1);
    expect(first.meanings[0]).toMatchObject({
      part_of_speech: "noun",
      level: "A1",
      meaning_group_id: first.meaning_groups![0]!.id
    });
    expect(first.grammar_structures).toHaveLength(1);
    expect(
      first.grammar_structures![0]!.variants.map((row) => row.locale)
    ).toEqual(["en-GB", "en-US"]);
    fireEvent.click(screen.getByRole("button", { name: "切换美式" }));
    expect(
      await screen.findByRole("button", { name: "添加英文释义" })
    ).toBeVisible();
    expect(screen.getByRole("textbox", { name: "英文释义 1" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "英文释义 2" })).toHaveValue("");
    expect(JSON.parse(screen.getByLabelText("模板草稿").textContent!)).toEqual(
      first
    );
  } finally {
    catalog.mockRestore();
  }
});

it.each([false, true])(
  "未指定词性的空草稿不能新增语法结构或词义（词性编辑器：%s）",
  async (formEditorAvailable) => {
    const catalog = vi
      .spyOn(partOfSpeechDataSource, "catalog")
      .mockResolvedValue(partOfSpeechCatalogFixture);
    const changed = vi.fn();
    try {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <App>
            <MeaningsStep
              value={{
                schema_version: 1,
                headword: "word",
                forms: [],
                meanings: []
              }}
              kind="word"
              formEditorAvailable={formEditorAvailable}
              grammarAvailable
              target="en-GB"
              medium="zh-Hans"
              partOfSpeechCodes={["noun"]}
              disabled={false}
              onChange={changed}
            />
          </App>
        </QueryClientProvider>
      );
      await waitFor(() =>
        expect(partOfSpeechDataSource.catalog).toHaveBeenCalled()
      );
      if (formEditorAvailable) {
        await waitFor(() =>
          expect(screen.getByRole("button", { name: "添加词性" })).toBeEnabled()
        );
        expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
        expect(
          screen.queryByRole("button", { name: "添加语法结构" })
        ).toBeNull();
        expect(screen.queryByRole("button", { name: "添加词义" })).toBeNull();
        return;
      } else {
        expect(
          screen.getByRole("combobox", { name: "选择基本词性" })
        ).toBeEnabled();
      }
      showEditor("语法结构");
      expect(
        screen.getByRole("button", { name: "添加语法结构" })
      ).toBeDisabled();
      showEditor("完成");
      expect(screen.getByRole("button", { name: "添加词义" })).toBeDisabled();
      const beforeClick = changed.mock.calls.length;
      fireEvent.click(screen.getByRole("button", { name: "添加词义" }));
      expect(changed).toHaveBeenCalledTimes(beforeClick);
    } finally {
      catalog.mockRestore();
    }
  }
);

it("未指定词性的旧词义保留内容并锁定下方录入，指定词性后开放", async () => {
  const catalog = vi
    .spyOn(partOfSpeechDataSource, "catalog")
    .mockResolvedValue(partOfSpeechCatalogFixture);
  const initial: NextDraft = {
    schema_version: 1,
    headword: "word",
    forms: [],
    meanings: [
      {
        id: "unassigned",
        part_of_speech: null,
        definitions: [
          {
            id: "definition",
            locale: "en-GB",
            style: "definition",
            text: "existing definition"
          }
        ],
        equivalents: [{ id: "equivalent", locale: "zh-Hans", text: "原有译词" }]
      }
    ]
  };
  const requests = {
    ...api.lexiconNext,
    equivalentCatalog: vi.fn().mockResolvedValue({ registers: [], domains: [] })
  };
  function Harness() {
    const [draft, setDraft] = useState(initial);
    return (
      <>
        <MeaningsStep
          value={draft}
          kind="word"
          formEditorAvailable={false}
          grammarAvailable
          definitionDetailsAvailable
          meaningMetadataAvailable
          equivalentMetadataAvailable
          entryId="entry"
          relationsAvailable
          sentencesAvailable
          requests={requests}
          target="en-GB"
          medium="zh-Hans"
          partOfSpeechCodes={["noun"]}
          disabled={false}
          onChange={setDraft}
        />
        <output aria-label="词性前置草稿">{JSON.stringify(draft)}</output>
      </>
    );
  }
  try {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <App>
          <Harness />
        </App>
      </QueryClientProvider>
    );
    await waitFor(() => expect(requests.equivalentCatalog).toHaveBeenCalled());
    for (const name of [
      "添加词义",
      "添加英文释义",
      "添加中文释义",
      "添加例句",
      "引用已有例句"
    ]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(
      screen.getByRole("button", { name: "收起中文常见译词" })
    ).toBeVisible();
    expect(
      screen.getByRole("textbox", { name: "批量录入常见译词" })
    ).toBeDisabled();
    expect(
      JSON.parse(screen.getByLabelText("词性前置草稿").textContent!)
    ).toEqual(initial);
    const pos = screen.getByRole("combobox", { name: "词义 1 词性" });
    expect(pos).toBeEnabled();
    fireEvent.mouseDown(pos);
    fireEvent.click(
      await screen.findByText("名词", {
        selector: ".ui-select-item-option-content"
      })
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "添加词义" })).toBeEnabled()
    );
    showEditor("语法结构");
    for (const name of [
      "添加语法结构",
      "添加英文释义",
      "添加中文释义",
      "添加例句",
      "引用已有例句"
    ]) {
      expect(screen.getByRole("button", { name })).toBeEnabled();
    }
    showEditor("完成");
    expect(
      screen.getByRole("button", { name: "收起中文常见译词" })
    ).toBeVisible();
    expect(
      screen.getByRole("textbox", { name: "批量录入常见译词" })
    ).toBeEnabled();
    const equivalents = screen.getByRole("region", {
      name: "中文常见译词"
    });
    const relations = screen.getByRole("region", { name: "拓展词" });
    expect(screen.getByRole("region", { name: "中文释义" })).toAppearBefore(
      equivalents
    );
    const examples = screen.getByRole("button", { name: "切换多维例句" });
    expect(equivalents).toAppearBefore(examples);
    expect(examples).toAppearBefore(relations);
    const saved = JSON.parse(screen.getByLabelText("词性前置草稿").textContent!)
      .meanings[0];
    expect(saved.part_of_speech).toBe("noun");
    expect(saved.definitions).toEqual(initial.meanings[0]!.definitions);
    expect(saved.equivalents).toEqual(initial.meanings[0]!.equivalents);
  } finally {
    catalog.mockRestore();
  }
});

it("短语成分按组内原形顺序取词", () => {
  const forms = formsFixture({
    pos: "verb",
    forms: [
      commonFormFixture({ spelling: "give up" }),
      commonFormFixture({ id: "second", spelling: "give in" })
    ]
  });
  forms.pos[0]!.form_groups[0]!.members.reverse();
  const editor = applyFormsStructure(
    { forms_format: "shared_v1", contents: [], pos: [] },
    forms
  );
  if (!isSharedForms(editor)) throw new Error("expected shared fixture");
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MeaningsStep
        value={{
          schema_version: 1,
          headword: "give up",
          forms: [],
          form_editor: editor,
          meanings: [
            {
              id: "s",
              part_of_speech: "verb",
              definitions: [],
              equivalents: []
            }
          ]
        }}
        kind="phrase"
        componentUsagesAvailable
        formEditorAvailable={false}
        target="en-GB"
        medium="zh-Hans"
        partOfSpeechCodes={["verb"]}
        disabled={false}
        onChange={vi.fn()}
      />
    </QueryClientProvider>
  );
  expect(
    screen.getByRole("button", { name: "关联第 2 个词 in" })
  ).toBeVisible();
});

it.each(["草稿", "词义"])("%s满额可改选和清除", async (limit) => {
  const previous: NextPhraseComponentUsage = {
    target_source: "v3",
    usage: {
      id: "usage",
      literal: "give",
      state: "resolved",
      target_word_id: "v1-word",
      target_pos_id: "v1-pos",
      target_base_form_id: "v1-form",
      target_form_id: "v1-form",
      target_variant_id: "v1-variant",
      target_meaning_id: "v1-meaning",
      target_dialect: "common",
      target_form_type: "base",
      target_headword: "give",
      target_gloss: "给予"
    }
  };
  const draft: NextDraft = {
    schema_version: 1,
    headword: "give up",
    forms: [],
    meanings: [
      {
        id: "phrase-meaning",
        part_of_speech: "verb",
        definitions: [],
        equivalents: [],
        component_usages: [previous]
      }
    ]
  };
  if (limit === "草稿") {
    draft.forms = Array.from({ length: 498 }, (_, i) => ({
      id: String(i),
      locale: "en",
      text: "give up"
    }));
  } else {
    for (let i = 1; i < 100; i++) {
      draft.meanings[0]!.component_usages!.push({
        ...previous,
        usage: { ...previous.usage, id: String(i), literal: "old" + i }
      });
    }
  }
  const entry: NextEntry = {
    id: "next-word",
    kind: "word",
    target_language: "en",
    owner_id: "owner",
    revision: 1,
    updated_at: "2026-11-28T00:00:00Z",
    draft: {
      schema_version: 1,
      headword: "give",
      forms: [],
      meanings: [
        {
          id: "next-meaning",
          part_of_speech: "verb",
          definitions: [
            {
              id: "gloss",
              locale: "zh-Hans",
              style: "definition",
              text: "给出"
            }
          ],
          equivalents: []
        }
      ],
      form_editor: {
        forms_format: "shared_v1",
        contents: [
          {
            id: "content",
            dialect_rules: {
              spelling_mode: "unified",
              phonetic_mode: "unified"
            },
            regional_variants: {
              mode: "common",
              common: {
                id: "slot",
                spelling: "give",
                origin: "manual",
                pronunciations: []
              }
            }
          }
        ],
        pos: [
          {
            pos_id: "next-pos",
            pos: "verb",
            form_groups: [],
            forms: [
              {
                id: "next-form",
                form_type: "base",
                content_id: "content",
                regional_bindings: {
                  mode: "common",
                  common: {
                    id: "next-variant",
                    content_slot_id: "slot",
                    is_regular: true,
                    pronunciations: []
                  }
                }
              }
            ]
          }
        ]
      }
    }
  };
  const requests = {
    ...api.lexiconNext,
    matchEntries: vi.fn().mockResolvedValue({
      items: [{ id: entry.id }],
      pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
    }),
    get: vi.fn().mockResolvedValue(entry)
  };
  function Harness() {
    const [value, onChange] = useState(draft);
    return (
      <>
        <MeaningsStep
          value={value}
          kind="phrase"
          requests={requests}
          componentUsagesAvailable
          formEditorAvailable={false}
          target="en-GB"
          medium="zh-Hans"
          partOfSpeechCodes={["verb"]}
          disabled={false}
          onChange={onChange}
        />
        <output aria-label="当前草稿">{JSON.stringify(value)}</output>
      </>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Harness />
    </QueryClientProvider>
  );
  const token = () =>
    within(screen.getByRole("region", { name: "成分用词" })).getByRole(
      "button",
      { name: "关联第 1 个词 give" }
    );
  const usages = () =>
    (JSON.parse(screen.getByLabelText("当前草稿").textContent!) as NextDraft)
      .meanings[0]!.component_usages;
  const unlinked = screen.getByRole("button", { name: "关联第 2 个词 up" });
  expect(unlinked).toBeDisabled();
  fireEvent.click(token());
  expect(screen.getByText(/发布前请清除 V1 关联/)).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: /给出/ }));
  expect(usages()?.slice(0, 1)).toEqual([
    {
      target_source: "lexicon_next",
      usage: expect.objectContaining({
        id: "usage",
        literal: "give",
        target_word_id: "next-word",
        target_meaning_id: "next-meaning"
      })
    }
  ]);
  fireEvent.click(token());
  fireEvent.click(screen.getByRole("button", { name: "清除关联" }));
  expect(usages()).toEqual(draft.meanings[0]!.component_usages!.slice(1));
  expect(unlinked).toBeEnabled();
});

function renderNarrowMeaningGroup(
  group: NonNullable<NextDraft["meaning_groups"]>[number]
) {
  const matchMedia = window.matchMedia;
  const media = vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const result = matchMedia(query);
    return query === "(max-width: 900px)"
      ? { ...result, matches: true }
      : result;
  });
  onTestFinished(() => media.mockRestore());

  function Harness() {
    const [value, setValue] = useState<NextDraft>({
      schema_version: 1,
      headword: "centre",
      forms: [],
      meanings: [],
      meaning_groups: [group]
    });
    return (
      <MeaningsStep
        value={value}
        kind="word"
        formEditorAvailable={false}
        meaningGroupsAvailable
        meaningGroupSubtitlesAvailable
        target="en-GB"
        medium="zh-Hans"
        partOfSpeechCodes={[]}
        disabled={false}
        onChange={setValue}
      />
    );
  }
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <App>
        <Harness />
      </App>
    </QueryClientProvider>
  );
}

it("窄屏的中英文各自分区，已有副标题直接显示", () => {
  renderNarrowMeaningGroup({
    id: "position",
    name_zh: "2",
    subtitle_zh: "3",
    name_en: "4",
    subtitle_en: "5"
  });
  showEditor("语义区间");
  for (const [language, name, subtitle] of [
    ["中文", "2", "3"],
    ["英文", "4", "5"]
  ]) {
    const section = within(screen.getByRole("group", { name: language }));
    expect(section.getByText("名称")).toBeVisible();
    expect(section.getByText("副标题")).toBeVisible();
    expect(
      section.getByRole("textbox", { name: `语义区间 1 ${language}：名称` })
    ).toHaveValue(name);
    expect(
      section.getByRole("textbox", { name: `语义区间 1 ${language}：副标题` })
    ).toHaveValue(subtitle);
    expect(section.queryByRole("button", { name: /添加副标题/u })).toBeNull();
  }
  const remove = screen.getByRole("button", { name: "删除语义区间 1" });
  expect(remove).toBeDisabled();
  expect(
    remove.compareDocumentPosition(screen.getByRole("group", { name: "中文" }))
  ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

it("窄屏只在主动添加时展开空副标题，清空并离开后收起", () => {
  renderNarrowMeaningGroup({ id: "position", name_zh: "", name_en: "" });
  showEditor("语义区间");
  expect(screen.getAllByRole("textbox")).toHaveLength(2);
  const chinese = within(screen.getByRole("group", { name: "中文" }));
  const english = within(screen.getByRole("group", { name: "英文" }));
  const addChinese = () => chinese.getByRole("button", { name: /添加副标题/u });
  const subtitle = () => chinese.getByRole("textbox", { name: /副标题$/u });
  const nextField = english.getByRole("textbox", { name: /名称$/u });

  fireEvent.click(addChinese());
  const input = subtitle();
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: "3" } });
  act(() => nextField.focus());
  expect(subtitle()).toHaveValue("3");
  expect(english.getByRole("button", { name: /添加副标题/u })).toBeVisible();

  act(() => input.focus());
  fireEvent.change(input, { target: { value: "" } });
  expect(subtitle()).toHaveFocus();
  act(() => nextField.focus());
  expect(addChinese()).toBeVisible();
  expect(chinese.queryByRole("textbox", { name: /副标题$/u })).toBeNull();
  expect(nextField).toHaveFocus();
});

it("协商能力时可单独改写和清空区间副标题", () => {
  const initial: NextDraft = {
    schema_version: 1,
    headword: "centre",
    forms: [],
    meanings: [],
    meaning_groups: [{ id: "position", name_zh: "位置", name_en: "position" }]
  };
  function Harness() {
    const [draft, setDraft] = useState(initial);
    return (
      <>
        <MeaningsStep
          value={draft}
          kind="word"
          formEditorAvailable={false}
          meaningGroupsAvailable
          meaningGroupSubtitlesAvailable
          target="en-GB"
          medium="zh-Hans"
          partOfSpeechCodes={[]}
          disabled={false}
          onChange={setDraft}
        />
        <output aria-label="区间草稿">
          {JSON.stringify(draft.meaning_groups)}
        </output>
      </>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App>
        <Harness />
      </App>
    </QueryClientProvider>
  );
  showEditor("语义区间");
  const chinese = screen.getByRole("textbox", {
    name: "语义区间 1 中文副标题"
  });
  const english = screen.getByRole("textbox", {
    name: "语义区间 1 英文副标题"
  });
  fireEvent.change(chinese, { target: { value: "空间用法" } });
  fireEvent.change(english, { target: { value: "Spatial use" } });
  fireEvent.change(chinese, { target: { value: "" } });
  expect(JSON.parse(screen.getByLabelText("区间草稿").textContent!)).toEqual([
    {
      id: "position",
      name_zh: "位置",
      name_en: "position",
      subtitle_en: "Spatial use"
    }
  ]);
});

it("美式直接显示英式旧稿，目录与释义表一致", () => {
  function Editor() {
    const [draft, setDraft] = useState<NextDraft>({
      schema_version: 1,
      headword: "we",
      forms: [],
      meanings: [
        {
          id: "we-1",
          part_of_speech: "pronoun",
          equivalents: [],
          definitions: [
            {
              id: "british",
              locale: "en-GB",
              text: "me and other people",
              style: "definition"
            }
          ]
        }
      ]
    });
    return (
      <MeaningsStep
        value={draft}
        kind="word"
        formEditorAvailable={false}
        target="en-US"
        medium="zh-Hans"
        partOfSpeechCodes={["pronoun"]}
        disabled={false}
        onChange={setDraft}
        definitionDetailsAvailable
      />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Editor />
    </QueryClientProvider>
  );
  expect(screen.getByText("1. me and other people")).toBeVisible();
  expect(screen.getByRole("table", { name: "英文释义" })).toHaveTextContent(
    "me and other people"
  );
});

it("切换只替换当前词条的完整拼写，保留标注和原稿", () => {
  const text = "a colour, not discolour or centre";
  const draft: NextDraft = {
    schema_version: 1,
    headword: "colour",
    forms: [
      { id: "uk", locale: "en-GB", text: "colour" },
      { id: "us", locale: "en-US", text: "color" }
    ],
    meanings: [
      {
        id: "s",
        part_of_speech: "noun",
        equivalents: [],
        definitions: [
          {
            id: "d",
            locale: "en",
            style: "definition",
            text,
            content: {
              version: 2,
              text,
              annotations: [
                { type: "emphasis", start: 2, end: 8, level: "core" }
              ]
            }
          }
        ]
      }
    ]
  };
  const onChange = vi.fn();
  const client = new QueryClient();
  const view = (target: string) => (
    <QueryClientProvider client={client}>
      <MeaningsStep
        value={draft}
        kind="word"
        formEditorAvailable={false}
        target={target}
        medium="zh-Hans"
        partOfSpeechCodes={["noun"]}
        disabled={false}
        onChange={onChange}
        definitionDetailsAvailable
      />
    </QueryClientProvider>
  );
  const { rerender } = render(view("en-GB"));
  expect(screen.getByRole("table")).toHaveTextContent(text);
  onChange.mockClear();
  rerender(view("en-US"));
  expect(screen.getByText("1. a color, not discolour or centre")).toBeVisible();
  expect(screen.getByRole("table")).toHaveTextContent(
    "a color, not discolour or centre"
  );
  expect(screen.getByText("color")).toBeVisible();
  rerender(view("en-GB"));
  expect(screen.getByRole("table")).toHaveTextContent(text);
  expect(onChange).not.toHaveBeenCalled();
});

it("混合旧稿按原顺序展示全部英文释义，摘要取第一条", () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MeaningsStep
        value={{
          schema_version: 1,
          headword: "centre",
          forms: [],
          meanings: [
            {
              id: "s1",
              part_of_speech: "noun",
              equivalents: [],
              definitions: [
                {
                  id: "uk",
                  locale: "en-GB",
                  text: "Only in the UK",
                  style: "definition"
                },
                {
                  id: "common",
                  locale: "en",
                  text: "The middle of an area",
                  style: "definition"
                }
              ]
            }
          ]
        }}
        kind="word"
        formEditorAvailable={false}
        target="en-US"
        medium="zh-Hans"
        partOfSpeechCodes={["noun"]}
        disabled={false}
        onChange={vi.fn()}
        definitionDetailsAvailable
      />
    </QueryClientProvider>
  );
  expect(screen.getByText("1. Only in the UK")).toBeVisible();
  expect(screen.getByRole("table", { name: "英文释义" })).toHaveTextContent(
    "The middle of an area"
  );
});

it("空词性目录说明原因，重试成功后可添加首个词性", async () => {
  const catalog = vi
    .spyOn(partOfSpeechDataSource, "catalog")
    .mockResolvedValueOnce({ ...partOfSpeechCatalogFixture, items: [] })
    .mockResolvedValue(partOfSpeechCatalogFixture);
  onTestFinished(() => {
    catalog.mockRestore();
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MeaningsStep
        value={{
          schema_version: 1,
          headword: "centre",
          forms: [],
          meanings: []
        }}
        kind="word"
        formEditorAvailable
        target="en-US"
        medium="zh-Hans"
        partOfSpeechCodes={["noun"]}
        disabled={false}
        onChange={vi.fn()}
      />
    </QueryClientProvider>
  );
  expect(await screen.findByText(/暂无适用的词性/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "添加词性" })).toBeEnabled()
  );
});

it.each([true, false])(
  "同文结构筛选后英中释义保留组内编号和引用 ID（详细释义 %s）",
  async (details) => {
    const catalog = structuredClone(partOfSpeechCatalogFixture);
    const pronoun = catalog.items.find((item) => item.code === "pronoun")!;
    pronoun.sub_parts = ["PL", "SG", "OTHER"].map((code) => ({
      ...pronoun.sub_parts[0]!,
      id: code,
      code,
      name_zh: code
    }));
    const grammar = (id: string, code: string) => ({
      ...nounGrammar(id, "we", code),
      part_of_speech: "pronoun"
    });
    const definitions = renderGrammarDraft(
      [
        grammar("plural", "PL"),
        grammar("singular", "SG"),
        grammar("other", "OTHER"),
        grammar("shared", "SG")
      ],
      ["en-GB", "zh-Hans"].map((locale) => ({
        id: locale,
        locale,
        style: "definition",
        text: "we",
        grammar_structure_id: "singular"
      })),
      "SG",
      {
        definitionDetailsAvailable: details,
        pos: "pronoun",
        catalogResponse: Promise.resolve(catalog)
      }
    );
    const labels = ["英文释义 1 语法结构", "中文释义 1 语法结构"];
    for (const label of labels) {
      const select = screen.getByRole("combobox", { name: label });
      expect(select.closest(".ui-select")).toHaveTextContent("2. we");
      await chooseGrammarOption(label, "4. we");
      expect(select.closest(".ui-select")).toHaveTextContent("4. we");
      await chooseGrammarOption(label, "2. we");
    }
    expect(definitions().map((d) => d.grammar_structure_id)).toEqual([
      "singular",
      "singular"
    ]);
    showEditor("语法结构");
    fireEvent.keyDown(screen.getByRole("button", { name: "拖动语法结构 2" }), {
      key: "ArrowUp"
    });
    showEditor("完成");
    for (const label of labels)
      expect(
        screen.getByRole("combobox", { name: label }).closest(".ui-select")
      ).toHaveTextContent("1. we");
    expect(definitions().map((d) => d.grammar_structure_id)).toEqual([
      "singular",
      "singular"
    ]);
  }
);

it("草稿摘要按基本词性独立编号", () => {
  render(
    <DraftSummary
      draft={{
        schema_version: 1,
        headword: "work",
        forms: [],
        meanings: [],
        grammar_structures: [
          nounGrammar("one", "work"),
          { ...nounGrammar("verb", "work"), part_of_speech: "verb" },
          nounGrammar("two", "work")
        ]
      }}
    />
  );
  expect(
    screen.getByRole("heading", { name: /动词.*第 1 条语法结构/ })
  ).toBeVisible();
  expect(
    screen.getByRole("heading", { name: /名词.*第 2 条语法结构/ })
  ).toBeVisible();
});

it("移除标签不改绑其他候选，恢复后原引用重新生效", async () => {
  const definitions = renderGrammarDraft(
    [
      nounGrammar("fallback", "other", "N-COUNT"),
      {
        ...nounGrammar("shared", "work"),
        sub_pos_codes: ["N-COUNT", "N-UNCOUNT"]
      }
    ],
    [
      {
        id: "def",
        style: "definition",
        locale: "en-GB",
        text: "work",
        grammar_structure_id: "shared"
      }
    ],
    "N-COUNT",
    { grammarMultiSubPos: true }
  );
  const selected = () =>
    screen
      .getByRole("combobox", { name: "英文释义 1 语法结构" })
      .closest(".ui-select");
  showEditor("语法结构");
  const control = screen.getByRole("combobox", { name: "语法结构 2 细分词性" });
  await waitFor(() => expect(control).toBeEnabled());
  expect(selected()).toHaveTextContent("2. work");
  fireEvent.click(
    control
      .closest(".ui-select")!
      .querySelector(".ui-select-selection-item-remove")!
  );
  showEditor("完成");
  expect(selected()).toHaveTextContent("语法引用失效");
  expect(definitions()[0]?.grammar_structure_id).toBe("shared");
  showEditor("语法结构");
  await chooseGrammarOption("语法结构 2 细分词性", "可数名词");
  showEditor("完成");
  expect(selected()).toHaveTextContent("2. work");
  expect(definitions()[0]?.grammar_structure_id).toBe("shared");
});

it("预览保留失效提示，仅在标签仍匹配的词义下展示结构正文", () => {
  const draft: NextDraft = {
    schema_version: 1,
    headword: "work",
    forms: [],
    grammar_structures: [nounGrammar("shared", "a work", "N-COUNT")],
    meanings: ["N-COUNT", "N-UNCOUNT"].map((sub_pos) => ({
      id: sub_pos,
      part_of_speech: "noun",
      sub_pos,
      definitions: [
        {
          id: "d" + sub_pos,
          locale: "en",
          text: "work",
          style: "definition",
          grammar_structure_id: "shared"
        }
      ],
      equivalents: []
    }))
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Preview
        view={previewDraft(
          draft,
          "en-GB",
          "zh-Hans",
          partOfSpeechCatalogFixture
        )}
      />
    </QueryClientProvider>
  );
  expect(screen.getAllByLabelText("语法结构")).toHaveLength(1);
});

it.each([
  ["en-GB", "en-US"],
  ["en-US", "en-GB"]
] as const)(
  "共用草稿预览按目标口音播放，保留 %s 原记录及发布快照的口音（目标 %s）",
  (source, target) => {
    const resolve = vi
      .spyOn(adminVoicePreviewAdapter, "resolveAudio")
      .mockImplementation(() => new Promise(() => {}));
    onTestFinished(() => {
      resolve.mockRestore();
    });
    const draft: NextDraft = {
      schema_version: 1,
      headword: "we",
      forms: [],
      meanings: [
        {
          id: "meaning",
          part_of_speech: "pronoun",
          equivalents: [],
          definitions: [
            {
              id: "old",
              locale: source,
              style: "definition",
              text: "me and other people",
              voice_profile: {
                voices: [source, target].map((locale) => ({
                  voice_id: locale,
                  locale,
                  enabled: true,
                  rate_percent: 0,
                  audio_asset_id: "asset-" + locale
                }))
              }
            }
          ]
        }
      ]
    };
    const view = previewDraft(draft, target, "zh-Hans", undefined, {
      sharedDefinitions: true
    });
    const client = new QueryClient();
    const preview = (published: boolean) => (
      <QueryClientProvider client={client}>
        <Preview view={view} published={published} />
      </QueryClientProvider>
    );
    const { rerender } = render(preview(false));
    const play = () =>
      fireEvent.click(screen.getByRole("button", { name: /播放语音/ }));
    play();
    expect(resolve).toHaveBeenCalledWith("asset-" + target, expect.anything());
    expect(view.meanings[0]!.target_definitions[0]!.locale).toBe(source);
    rerender(preview(true));
    play();
    expect(resolve).toHaveBeenLastCalledWith(
      "asset-" + source,
      expect.anything()
    );
  }
);
it("新增空释义的默认语法可直接移除，改选结构后要确认", async () => {
  const definitions = renderGrammarDraft(
    [
      nounGrammar("first", "a job", "N-COUNT"),
      nounGrammar("second", "two jobs", "N-COUNT")
    ],
    [],
    "N-COUNT"
  );
  const add = screen.getByRole("button", { name: "添加中文释义" });
  const remove = () =>
    fireEvent.click(screen.getByRole("button", { name: "删除中文释义 1" }));
  fireEvent.click(add);
  expect(definitions()[0]?.grammar_structure_id).toBe("first");
  remove();
  expect(definitions()).toEqual([]);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(add);
  await chooseGrammarOption("中文释义 1 语法结构", "2. two jobs");
  remove();
  expect(definitions()[0]?.grammar_structure_id).toBe("second");
  expect(await screen.findByRole("dialog")).toHaveTextContent("语法结构");
});
