import { useState } from "react";
import { PronunciationPreviewProvider } from "../dictionary/word-creation/PronunciationPreview";
import { sentenceWord, sentenceTarget, sentenceCandidate } from "./fixtures";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "@nyaapet/ui/admin/overlays";
import type { SharedSentence, SharedSentenceContent } from "@tsz/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WordSentences } from "./WordSentences";
import { api } from "@/lib/auth";
import { newSentence } from "./model";
import { SentenceEditor } from "./SentenceEditor";
import { SharedSentenceAssociationPicker } from "./SharedSentenceAssociationPicker";

vi.mock("@/lib/env", () => ({
  env: { VOICE_EDITOR: true, VOICE_PREVIEW: false, VOICE_AUDIO_UPLOAD: false }
}));
vi.mock("@/lib/auth", () => ({
  usePermission: () => true,
  useAuthStore: (
    select: (state: {
      profile: { id: string; role: string; permissions: string[] };
      setProfile: () => void;
    }) => unknown
  ) =>
    select({
      profile: { id: "test-super", role: "super_admin", permissions: [] },
      setProfile: vi.fn()
    }),
  api: {
    sentences: {
      list: vi.fn(),
      get: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      targets: vi.fn(),
      setVisibility: vi.fn()
    }
  }
}));
vi.mock("../dictionary/voice-editor/dataSource", () => ({
  loadAdminVoiceRecommendations: async () => [
    {
      id: "33333333-3333-4333-8333-333333333331",
      name: "英式",
      groupName: "例句",
      locale: "en-GB",
      setting: { voice_id: "sonia", enabled: true, rate_percent: -25 }
    },
    {
      id: "33333333-3333-4333-8333-333333333332",
      name: "美式",
      groupName: "例句",
      locale: "en-US",
      setting: { voice_id: "jenny", enabled: true, rate_percent: -20 }
    }
  ],
  adminVoicePreviewAdapter: {
    listVoices: async () => [
      {
        id: "sonia",
        label: "Sonia",
        locale: "en-GB",
        gender: "female",
        styles: []
      },
      {
        id: "jenny",
        label: "Jenny",
        locale: "en-US",
        gender: "female",
        styles: []
      }
    ],
    synthesize: vi.fn()
  },
  adminAudioUploadAdapter: undefined,
  voicePreviewIsMock: false
}));

vi.mock("../dictionary/word-creation-v3/api", () => ({
  createV3WordRequests: () => ({
    searchComponentTargets: async ({ q }: { q: string }) => ({
      matches: q === "make up" ? [sentenceCandidate()] : [],
      truncated: false
    })
  })
}));
function MeaningSentences({ readOnly }: { readOnly?: boolean }) {
  const [editor, setEditor] = useState<SharedSentence | "new">();
  return (
    <WordSentences
      sourceWord={sentenceWord()}
      meaningId="meaning"
      readOnly={readOnly}
      editor={editor}
      onOpen={setEditor}
      onClose={() => setEditor(undefined)}
    />
  );
}
function shared(content: SharedSentenceContent): SharedSentence {
  return {
    id: content.sentence.id,
    revision: 1,
    lifecycle_revision: 1,
    view: "draft",
    content,
    entries: [],
    created_by: "测试",
    created_by_admin_id: "11111111-1111-4111-8111-111111111111",
    created_at: "2026-09-12T00:00:00Z",
    updated_at: "2026-09-12T00:00:00Z"
  };
}
function show(ui: React.ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <App>
        <PronunciationPreviewProvider>{ui}</PronunciationPreviewProvider>
      </App>
    </QueryClientProvider>
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.sentences.list).mockResolvedValue({ items: [], total: 0 });
  vi.mocked(api.sentences.targets).mockImplementation(async (query) => ({
    items:
      query.entry_id || query.q === "make up"
        ? [
            {
              id: "entry",
              headword: "make up",
              kind: "phrase",
              surfaces: [
                { surface: "make up", dialect: "uk" },
                { surface: "make up", dialect: "us" }
              ]
            }
          ]
        : [],
    total: query.entry_id || query.q === "make up" ? 1 : 0
  }));
});

// 编辑器里每个字母都是 role="button"：打开编辑器后整页按 button 角色查询，jsdom 要对每个
// 候选逐层算样式和可及名，覆盖率下单次上百毫秒（CI 再慢数倍），曾把用例拖过 5s 超时。
// 耗时贴近超时的用例里，这类定位已改用 ByLabelText（有 aria-label）或 ByText（纯文案）；
// 「改错再改回」余量充足，暂保留原查询，CI 再抖时优先改它。
describe("按词条关联反查共享多维例句", () => {
  it("词条 Step 4 例句保留连读，隐藏英美通用标签", async () => {
    const content = newSentence();
    if (content.sentence.en_text.mode === "unified") {
      content.sentence.en_text.common.value = {
        version: 2,
        text: "He is looking for a job.",
        annotations: [{ type: "liaison", start: 12, end: 15 }]
      };
    }
    vi.mocked(api.sentences.list).mockResolvedValue({
      items: [shared(content)],
      total: 1
    });
    show(<MeaningSentences />);
    await waitFor(() => {
      const reader = document.querySelector(".tsz-ve-readonly");
      expect(reader).toHaveClass("tsz-entry-en", "has-liaison");
      expect(
        reader?.querySelectorAll(".tsz-ve-liaison-anchor").length
      ).toBeGreaterThanOrEqual(2);
    });
    expect(screen.queryByText("英美通用")).toBeNull();
    expect(screen.getByRole("button", { name: "整句 播放语音" })).toBeVisible();
  });

  it("未保存的新词义禁用添加，保存后按具体词义查询", async () => {
    const word = sentenceWord();
    const original = structuredClone(word.meanings.pos[0]!.meanings[0]!);
    word.meanings.pos[0]!.meanings = [];
    const open = vi.fn();
    const view = show(
      <WordSentences
        sourceWord={word}
        meaningId="meaning"
        onOpen={open}
        onClose={vi.fn()}
      />
    );
    expect(screen.queryByText("先保存词义，再添加例句。")).toBeNull();
    const add = screen.getByRole("button", { name: "添加例句" });
    expect(add).toBeDisabled();
    fireEvent.click(add);
    expect(open).not.toHaveBeenCalled();
    const hintTarget = add.parentElement!;
    expect(hintTarget).toHaveAttribute("tabindex", "0");
    expect(hintTarget).toHaveStyle({ cursor: "not-allowed" });
    fireEvent.mouseEnter(hintTarget);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "先保存词义，再添加例句。"
    );
    fireEvent.mouseLeave(hintTarget);
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    fireEvent.focus(hintTarget);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "先保存词义，再添加例句。"
    );
    expect(api.sentences.list).not.toHaveBeenCalled();
    view.unmount();
    word.meanings.pos[0]!.meanings = [original];
    word.revision = 2;
    show(
      <WordSentences
        sourceWord={word}
        meaningId="meaning"
        onOpen={open}
        onClose={vi.fn()}
      />
    );
    await waitFor(() =>
      expect(api.sentences.list).toHaveBeenCalledWith({
        view: "draft",
        entry_id: "entry",
        meaning_id: "meaning",
        page: 1,
        page_size: 5
      })
    );
    const enabledAdd = screen.getByRole("button", { name: "添加例句" });
    expect(enabledAdd).toBeEnabled();
    expect(enabledAdd.parentElement).not.toHaveAttribute("tabindex");
    fireEvent.mouseEnter(enabledAdd.parentElement!);
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.click(enabledAdd);
    expect(open).toHaveBeenCalledWith("new");
  });
  it("待关联词面锁定选中的 make，提交不接受自由输入的其他词面", async () => {
    const select = vi.fn();
    show(
      <SharedSentenceAssociationPicker
        kind="word"
        segments={[{ start: 3, end: 7, surface: "make" }]}
        dialect="common"
        labels={{}}
        onTargetLabel={vi.fn()}
        onSelect={select}
      />
    );
    fireEvent.click(
      screen.getByRole("radio", { name: "词条未创建，记为待关联" })
    );
    const headword = screen.getByRole("textbox", { name: "待关联词面" });
    expect(headword).toHaveValue("make");
    expect(headword).toHaveAttribute("readonly");
    fireEvent.change(headword, { target: { value: "make1" } });
    fireEvent.change(screen.getByRole("textbox", { name: "待关联释义" }), {
      target: { value: "制造" }
    });
    expect(headword).toHaveValue("make");
    fireEvent.click(screen.getByRole("button", { name: "确认关联" }));
    expect(select).toHaveBeenCalledWith(
      expect.objectContaining({
        source_segments: [{ start: 3, end: 7, surface: "make" }],
        target: {
          state: "pending",
          kind: "word",
          headword: "make",
          gloss: "制造"
        }
      })
    );
  });
  it("每条例句展示全部非空译文并按初中高排列，保留两条高阶译文", async () => {
    const content = newSentence();
    if (content.sentence.en_text.mode === "unified")
      content.sentence.en_text.common.value.text = "A translated example.";
    const translations = content.sentence.zh_translations;
    ["初阶译文内容", "中阶译文内容", "高阶译文一", "高阶译文二"].forEach(
      (text, index) => {
        translations[index]!.content.text = text;
      }
    );
    content.sentence.zh_translations = [
      translations[2]!,
      translations[0]!,
      translations[3]!,
      translations[1]!,
      {
        ...translations[1]!,
        id: crypto.randomUUID(),
        content: { version: 2, text: " \n\t ", annotations: [] }
      }
    ];
    vi.mocked(api.sentences.list).mockResolvedValue({
      items: [shared(content)],
      total: 1
    });
    show(<MeaningSentences readOnly />);
    await screen.findByText("初阶译文内容");
    const row = screen
      .getByText("A translated example.")
      .closest(".shared-sentence-row") as HTMLElement;
    const rows = within(row).getAllByRole("group");
    expect(rows.map((item) => item.getAttribute("aria-label"))).toEqual([
      "初阶译文",
      "中阶译文",
      "高阶译文",
      "高阶译文"
    ]);
    ["初阶译文内容", "中阶译文内容", "高阶译文一", "高阶译文二"].forEach(
      (text, index) => {
        expect(rows[index]).toHaveTextContent(text);
      }
    );
    expect(within(row).getAllByText("中阶译文内容")).toHaveLength(1);
  });
  it("重新编辑不补模板，手动添加后保存去掉空行，再次打开只保留有效译文", async () => {
    const content = newSentence();
    if (content.sentence.en_text.mode === "unified")
      content.sentence.en_text.common.value.text = "A translated example.";
    const original = content.sentence.zh_translations[0]!;
    original.content.text = "保留原来的译文。";
    content.sentence.zh_translations = [original];
    content.sentence.zh_text_id = original.id;
    content.sentence.zh_text = original.content;
    const item = shared(content);
    const onSaved = vi.fn();
    vi.mocked(api.sentences.update).mockImplementation(async (_id, input) =>
      shared(input.content)
    );
    const view = show(
      <SentenceEditor sentence={item} onClose={vi.fn()} onSaved={onSaved} />
    );
    await screen.findByRole("toolbar", { name: "标注工具栏" });
    expect(screen.queryByLabelText("打开例句正文编辑器")).toBeNull();
    expect(screen.getAllByPlaceholderText("请输入对应的中文译文")).toHaveLength(
      1
    );
    const english = screen.getByRole("textbox", { name: "例句正文" });
    expect(english).not.toHaveAttribute("readonly");
    fireEvent.change(english, { target: { value: "An updated example." } });
    for (const tier of ["中阶", "高阶"]) {
      fireEvent.click(screen.getByLabelText("添加例句 1 译文"));
      fireEvent.click(
        await screen.findByRole("menuitem", { name: new RegExp(`^${tier}`) })
      );
    }
    const inputs = screen.getAllByPlaceholderText("请输入对应的中文译文");
    expect(inputs).toHaveLength(3);
    fireEvent.change(inputs[1]!, { target: { value: " \n\t " } });
    fireEvent.change(inputs[2]!, { target: { value: "新增高阶译文。" } });
    fireEvent.click(screen.getByLabelText("保存例句正文修改"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    const saved = vi.mocked(api.sentences.update).mock.calls[0]![1].content
      .sentence;
    expect(
      saved.en_text.mode === "unified" && saved.en_text.common.value.text
    ).toBe("An updated example.");
    expect(saved.zh_translations).toEqual([
      original,
      expect.objectContaining({
        band: "adapted_creation",
        content: { version: 2, text: "新增高阶译文。", annotations: [] }
      })
    ]);
    expect(saved.zh_text_id).toBe(original.id);
    expect(saved.zh_text).toEqual(original.content);
    expect(item.content.sentence.zh_translations).toEqual([original]);
    view.unmount();
    show(
      <SentenceEditor
        sentence={onSaved.mock.calls[0]![0]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    );
    expect(screen.getAllByPlaceholderText("请输入对应的中文译文")).toHaveLength(
      2
    );
    expect(screen.getByDisplayValue("保留原来的译文。")).toBeInTheDocument();
    expect(screen.getByDisplayValue("新增高阶译文。")).toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: "例句 1 中阶译文组" })
    ).toBeNull();
  });
  it.each([
    {
      text: "We make up a story.",
      typo: "We makke up a story.",
      segments: [{ start: 3, end: 10, surface: "make up" }]
    },
    {
      text: "We make the story up.",
      typo: "We makke the story up.",
      segments: [
        { start: 3, end: 7, surface: "make" },
        { start: 18, end: 20, surface: "up" }
      ]
    }
  ])(
    "改错再改回原句自动恢复之前确认的关联：$text",
    async ({ text, typo, segments }) => {
      const content = newSentence();
      if (content.sentence.en_text.mode === "unified")
        content.sentence.en_text.common.value.text = text;
      content.sentence.zh_translations[0]!.content.text = "我们编造这个故事。";
      content.annotations = [
        {
          id: "confirmed-link",
          source_dialect: "common",
          source_segments: segments,
          target: sentenceTarget()
        }
      ];
      vi.mocked(api.sentences.update).mockImplementation(async (_id, input) =>
        shared(input.content)
      );
      show(
        <SentenceEditor
          sentence={shared(content)}
          sourceWord={sentenceWord()}
          sourceMeaningId="meaning"
          onSaved={vi.fn()}
          onClose={vi.fn()}
        />
      );
      await screen.findByLabelText("标注工具栏");
      await screen.findByText("已关联当前词义：make up · 编造（故事、借口等）");
      const input = screen.getByLabelText("例句正文");
      const save = screen.getByLabelText("保存例句正文修改");
      fireEvent.change(input, { target: { value: typo } });
      expect(input).toHaveValue(text);
      fireEvent.click(
        screen.getByText("确认修改", { selector: "button span" })
      );
      expect(save).toBeDisabled();
      fireEvent.change(input, { target: { value: text } });
      await waitFor(() => expect(save).toBeEnabled());
      expect(screen.queryByText(/正文变化使部分原标注位置失效/)).toBeNull();
      fireEvent.click(save);
      await waitFor(() => expect(api.sentences.update).toHaveBeenCalledOnce());
      expect(
        vi.mocked(api.sentences.update).mock.calls[0]![1].content.annotations
      ).toEqual(content.annotations);
    }
  );

  it("查看已有词义关联后可关闭浮层，保留关联并正常保存", async () => {
    const content = newSentence();
    if (content.sentence.en_text.mode === "unified")
      content.sentence.en_text.common.value.text = "We make stories.";
    content.sentence.zh_translations[0]!.content.text = "我们编故事。";
    content.annotations = [
      {
        id: "existing-link",
        source_dialect: "common",
        source_segments: [{ start: 3, end: 7, surface: "make" }],
        target: sentenceTarget()
      }
    ];
    vi.mocked(api.sentences.update).mockImplementation(async (_id, input) =>
      shared(input.content)
    );
    show(
      <SentenceEditor
        sentence={shared(content)}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    );
    await screen.findByLabelText("标注工具栏");
    fireEvent.click(screen.getByLabelText("关联单词"));
    fireEvent.mouseDown(screen.getByLabelText("关联 make（2）"), { button: 0 });
    await screen.findByText("已关联：具体词义");
    expect(screen.getByLabelText("保存例句正文修改")).toBeDisabled();
    fireEvent.click(
      within(screen.getByText("已关联：具体词义").parentElement!).getByRole(
        "button",
        { name: "关闭关联详情" }
      )
    );
    expect(screen.queryByText("已关联：具体词义")).toBeNull();
    expect(screen.getByLabelText("保存例句正文修改")).toBeEnabled();
    fireEvent.click(screen.getByLabelText("保存例句正文修改"));
    await waitFor(() => expect(api.sentences.update).toHaveBeenCalledOnce());
    expect(
      vi.mocked(api.sentences.update).mock.calls[0]![1].content.annotations
    ).toEqual(content.annotations);
  });
  it("独立创建无需来源词义或关联，保存失败保留输入并以相同 ID 重试", async () => {
    const onSaved = vi.fn();
    vi.mocked(api.sentences.create)
      .mockRejectedValueOnce(new Error("网络暂时不可用"))
      .mockImplementationOnce(async (input) => shared(input.content));
    show(<SentenceEditor onClose={vi.fn()} onSaved={onSaved} />);
    await screen.findByLabelText("标注工具栏");
    const save = screen.getByLabelText("保存例句正文修改");
    expect(save).toBeDisabled();
    await act(async () => {
      fireEvent.change(screen.getByLabelText("例句正文"), {
        target: { value: "We make up stories." }
      });
    });
    expect(save).toBeDisabled();
    await act(async () => {
      fireEvent.change(
        screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!,
        { target: { value: "我们编故事。" } }
      );
    });
    await waitFor(() =>
      expect(
        within(screen.getByRole("group", { name: "英式 局部推荐" })).getByRole(
          "checkbox",
          { name: "英式" }
        )
      ).toBeChecked()
    );
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await screen.findByText("网络暂时不可用");
    expect(screen.getByLabelText("例句正文")).toHaveValue(
      "We make up stories."
    );
    // 宿主错误可先显示，外层保存仍未结束；等待编辑器恢复可重试状态。
    await waitFor(() =>
      expect(screen.queryByText("正在保存修改…")).not.toBeInTheDocument()
    );
    fireEvent.click(save);
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(api.sentences.create).toHaveBeenCalledTimes(2);
    const [first, retry] = vi.mocked(api.sentences.create).mock.calls;
    expect(first![0]).toEqual(retry![0]);
    expect(first![0]).not.toHaveProperty("source_entry_id");
    expect(first![0]).not.toHaveProperty("source_meaning_id");
    expect(first![0].content.annotations).toEqual([]);
  });
  it("必须确认当前词义关联，独立保存失败保留输入，重试不重复创建", async () => {
    vi.mocked(api.sentences.create)
      .mockRejectedValueOnce(new Error("网络暂时不可用"))
      .mockImplementationOnce(async (input) => {
        const item = shared(input.content);
        vi.mocked(api.sentences.list).mockResolvedValue({
          items: [item],
          total: 1
        });
        return item;
      });
    show(<MeaningSentences />);
    fireEvent.click(screen.getByRole("button", { name: "添加例句" }));
    await screen.findByRole("toolbar", { name: "标注工具栏" });
    expect(screen.queryByLabelText("打开例句正文编辑器")).toBeNull();
    const templateInputs =
      screen.getAllByPlaceholderText("请输入对应的中文译文");
    expect(templateInputs).toHaveLength(4);
    expect(
      screen
        .getAllByRole("group", { name: /译文组$/ })
        .map((group) => within(group).getAllByRole("textbox").length)
    ).toEqual([1, 1, 2]);
    const text = screen.getByRole("textbox", { name: "例句正文" });
    expect(text).not.toHaveAttribute("readonly");
    fireEvent.change(text, { target: { value: "We make up stories." } });
    fireEvent.change(
      screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!,
      { target: { value: "我们编故事。" } }
    );
    expect(screen.getByLabelText("保存例句正文修改")).toBeDisabled();
    fireEvent.click(await screen.findByText(/确认关联 make up/));
    await screen.findByText("已关联当前词义：make up · 编造（故事、借口等）");
    fireEvent.click(screen.getByLabelText("保存例句正文修改"));
    await screen.findByText("网络暂时不可用");
    expect(text).toHaveValue("We make up stories.");
    // 与独立创建入口一样，宿主错误可早于外层保存结束；恢复后再重试。
    await waitFor(() =>
      expect(screen.queryByText("正在保存修改…")).not.toBeInTheDocument()
    );
    fireEvent.click(screen.getByLabelText("保存例句正文修改"));
    await waitFor(() =>
      expect(
        screen.queryByLabelText("保存例句正文修改")
      ).not.toBeInTheDocument()
    );
    await screen.findByText("We make up stories.");
    expect(api.sentences.create).toHaveBeenCalledTimes(2);
    const [first, retry] = vi.mocked(api.sentences.create).mock.calls;
    expect(first![0]).toEqual(retry![0]);
    expect(retry![0]).toHaveProperty("source_meaning_id", "meaning");
    expect(retry![0].content.annotations[0]!.target).toEqual(sentenceTarget());
    expect(api.sentences.list).toHaveBeenLastCalledWith({
      view: "draft",
      entry_id: "entry",
      meaning_id: "meaning",
      page: 1,
      page_size: 5
    });
    expect(screen.queryByText(/保存当前词义后/)).toBeNull();
  });
  it("复用正文关联单词和短语工具，保存非连续片段及待关联信息", async () => {
    // 大编辑器按公开 role/aria-label 精确定位；区域仍要求唯一、可见。
    const labelled = (label: string, role?: string) => {
      const matches = document.querySelectorAll<HTMLElement>(
        `${role ? `[role="${role}"]` : ""}[aria-label=${JSON.stringify(label)}]`
      );
      expect(matches).toHaveLength(1);
      if (role) expect(matches[0]).toBeVisible();
      return matches[0]!;
    };
    const region = (role: string, label: string) =>
      waitFor(() => labelled(label, role));
    vi.mocked(api.sentences.create).mockImplementation(async (input) =>
      shared(input.content)
    );
    show(<MeaningSentences />);
    fireEvent.click(screen.getByRole("button", { name: "添加例句" }));
    const toolbar = await region("toolbar", "标注工具栏");
    const text = labelled("例句正文");
    expect(text).toBeVisible();
    await act(async () => {
      fireEvent.change(text, {
        target: { value: "We make the story up." }
      });
      fireEvent.change(
        screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!,
        { target: { value: "我们编造这个故事。" } }
      );
    });
    await waitFor(() => expect(toolbar).toBeVisible());
    expect(screen.queryByText("句内关联")).toBeNull();
    fireEvent.click(labelled("关联单词"));
    await act(async () => {
      fireEvent.mouseDown(labelled("关联 story（4）"), {
        button: 0
      });
    });
    const wordPicker = await region("group", "关联单词：story");
    fireEvent.click(
      within(wordPicker).getByLabelText("词条未创建，记为待关联")
    );
    fireEvent.change(within(wordPicker).getByLabelText("待关联释义"), {
      target: { value: "故事" }
    });
    const confirmWord = within(wordPicker)
      .getByText("确认关联", { selector: "button span" })
      .closest("button")!;
    expect(confirmWord).toHaveAccessibleName("确认关联");
    expect(confirmWord).toBeEnabled();
    fireEvent.click(confirmWord);
    fireEvent.click(labelled("关联短语"));
    fireEvent.mouseDown(labelled("关联 make（2）"), { button: 0 });
    fireEvent.mouseDown(labelled("关联 up.（5）"), { button: 0 });
    const choosePhrase = await screen.findByText("选择关联短语");
    await act(async () => {
      fireEvent.click(choosePhrase);
    });
    const phrasePicker = await region("group", "关联短语：make up");
    fireEvent.click(
      await within(phrasePicker).findByText("make up", { selector: "strong" })
    );
    fireEvent.click(await within(phrasePicker).findByText(/原形 make up/));
    fireEvent.click(
      await within(phrasePicker).findByText("编造（故事、借口等）")
    );
    const confirmPhrase = within(phrasePicker)
      .getByText("确认关联", { selector: "button span" })
      .closest("button")!;
    expect(confirmPhrase).toHaveAccessibleName("确认关联");
    await waitFor(() => expect(confirmPhrase).toBeEnabled());
    await act(async () => {
      fireEvent.click(confirmPhrase);
    });
    fireEvent.click(labelled("保存例句正文修改"));
    await waitFor(() => expect(api.sentences.create).toHaveBeenCalledOnce());
    const saved = vi.mocked(api.sentences.create).mock.calls[0]![0].content;
    expect(saved.sentence.en_text).toMatchObject({
      mode: "unified",
      common: { value: { text: "We make the story up." } }
    });
    expect(saved.sentence.zh_translations[0]!.content.text).toBe(
      "我们编造这个故事。"
    );
    const annotations = saved.annotations;
    expect(annotations).toEqual([
      expect.objectContaining({
        source_dialect: "common",
        source_segments: [{ start: 12, end: 17, surface: "story" }],
        target: {
          state: "pending",
          kind: "word",
          headword: "story",
          gloss: "故事"
        }
      }),
      expect.objectContaining({
        source_dialect: "common",
        source_segments: [
          { start: 3, end: 7, surface: "make" },
          { start: 18, end: 20, surface: "up" }
        ],
        target: sentenceTarget()
      })
    ]);
  });

  it("移除当前词义时发送宿主版本，刷新反查列表而不删除全局例句", async () => {
    const content = newSentence();
    if (content.sentence.en_text.mode === "unified")
      content.sentence.en_text.common.value.text = "We make the story up.";
    const item = shared(content);
    vi.mocked(api.sentences.list).mockResolvedValue({
      items: [item],
      total: 1
    });
    vi.mocked(api.sentences.setVisibility).mockImplementation(async () => {
      vi.mocked(api.sentences.list).mockResolvedValue({ items: [], total: 0 });
      return {
        entry_id: "entry",
        sentence_id: item.id,
        meaning_id: "meaning",
        hidden: true,
        revision: 2
      };
    });
    show(<MeaningSentences />);
    await screen.findByText("We make the story up.");
    fireEvent.click(screen.getByRole("button", { name: /移\s*除/ }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: /确\s*定/
      })
    );
    await screen.findByText("暂无关联例句");
    expect(api.sentences.setVisibility).toHaveBeenCalledWith("entry", item.id, {
      base_revision: sentenceWord().revision,
      hidden: true,
      meaning_id: "meaning"
    });
  });
});
