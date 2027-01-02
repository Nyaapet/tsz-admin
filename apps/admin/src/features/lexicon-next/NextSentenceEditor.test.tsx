import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { NextSentence } from "@tsz/types";
import { HttpError } from "@tsz/api-client";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import { App } from "@nyaapet/ui/admin/overlays";
import { isSharedForms } from "@tsz/shared";
import {
  commonFormFixture,
  formsFixture
} from "@/features/dictionary/word-creation-v3/fixtures";
import { applyFormsStructure } from "@/features/dictionary/word-creation-v3/sharedFormsModel";
import { emptyFormEditor } from "./FormsStep";
import { NextSentenceEditor } from "./NextSentenceEditor";
import type { LexiconNextRequests } from "@/pages/LexiconNext";

const speech = vi.hoisted(() => ({ generate: vi.fn(), preview: vi.fn() }));
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  usePermission: () => true
}));
vi.mock("@/features/dictionary/voice-editor/dataSource", () => ({
  adminVoicePreviewAdapter: {
    listVoices: async () => [
      {
        id: "sonia",
        label: "Sonia",
        locale: "en-GB",
        gender: "female",
        styles: [],
        supportsRate: true,
        supportsPitch: true,
        isDefault: true
      }
    ],
    generateAudio: speech.generate,
    synthesize: speech.preview
  },
  adminAudioUploadAdapter: {},
  loadAdminVoiceRecommendations: async () => [],
  voicePreviewIsMock: false
}));

const source: NextSentence = {
  id: "sentence",
  target_language: "en",
  owner_id: "owner",
  revision: 3,
  updated_at: "2026-11-15T00:00:00Z",
  reference_count: 0,
  draft: {
    schema_version: 1,
    variants: [
      {
        id: "variant-uk",
        locale: "en-GB",
        level: "A2",
        content: { version: 2, text: "", annotations: [] },
        translations: [
          {
            id: "traditional",
            locale: "zh-Hant",
            style: "balanced_fluency",
            content: { version: 2, text: "保留繁體", annotations: [] }
          }
        ],
        voice_profile: {
          voices: [
            {
              voice_id: "sonia",
              version_id: "sonia-version",
              version_name: "Sonia",
              locale: "en-GB",
              enabled: true,
              rate_percent: 0
            }
          ]
        }
      },
      {
        id: "variant-us",
        locale: "en-US",
        level: "B1",
        content: { version: 2, text: "Keep American", annotations: [] },
        translations: []
      }
    ]
  }
};
const asset = {
  id: "generated-uk",
  locale: "en-GB",
  gender: "female",
  content_type: "audio/mpeg",
  size_bytes: 128,
  original_name: "generated.mp3",
  created_at: "2026-11-15T00:00:00Z"
};
beforeEach(() => {
  speech.generate.mockReset();
  speech.preview.mockReset();
});
function setup(
  detailsAvailable = false,
  input = source,
  locale: "zh-Hans" | "en-US" = "zh-Hans",
  targets?: Pick<LexiconNextRequests, "matchEntries" | "get">
) {
  const saveSentence = vi.fn().mockResolvedValue(source);
  const sentence = vi.fn();
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const view = render(
    <InterfaceI18nProvider locale={locale}>
      <QueryClientProvider client={new QueryClient()}>
        <App>
          <NextSentenceEditor
            source={input}
            associationsAvailable={!!targets}
            detailsAvailable={detailsAvailable}
            target="en-GB"
            medium="zh-Hans"
            requests={
              {
                ...targets,
                saveSentence,
                sentence,
                equivalentCatalog: async () => ({
                  registers: [],
                  domains: [],
                  tags: [{ id: "exam", name_zh: "考试重点", name_en: "Exam" }]
                })
              } as unknown as LexiconNextRequests
            }
            onSaved={onSaved}
            onClose={onClose}
          />
        </App>
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  return { saveSentence, sentence, onSaved, onClose, unmount: view.unmount };
}
it("英文独立例句的译文校验和保存操作随界面语言切换", async () => {
  const { saveSentence } = setup(true, source, "en-US");
  const original = await screen.findByRole("textbox", {
    name: "British English example"
  });
  expect(screen.getByRole("button", { name: "Cancel" })).toBeVisible();
  fireEvent.change(original, { target: { value: "The rain has stopped." } });
  fireEvent.click(screen.getByRole("button", { name: "Add translation" }));
  fireEvent.click(screen.getByRole("button", { name: "Save example" }));
  expect(
    await screen.findByText(
      "A translation cannot be blank. Remove translations you do not need."
    )
  ).toBeVisible();
  expect(saveSentence).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Remove translation" }));
  fireEvent.click(screen.getByRole("button", { name: "Save example" }));
  await waitFor(() => expect(saveSentence).toHaveBeenCalledOnce());
  expect(saveSentence.mock.calls[0]![1]).toMatchObject({
    expected_revision: 3,
    variant: { content: { text: "The rain has stopped." } }
  });
});
it("独立例句保存粘贴的字形范围，无需生成配音", async () => {
  const { saveSentence } = setup();
  const editor = await screen.findByRole("textbox", { name: "英式英语例句" });
  const translations = screen.getByRole("button", { name: "添加译文" });
  const picker = screen.getByRole("radiogroup", { name: "选择音色来源" });
  expect(
    editor.compareDocumentPosition(translations) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  expect(
    translations.compareDocumentPosition(picker) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  const content = new Map([
    ["text/plain", "The rain has stopped."],
    ["text/html", "The <strong><em>rain</em></strong> has <u>stopped</u>."]
  ]);
  fireEvent.paste(editor, {
    clipboardData: { getData: (type: string) => content.get(type) ?? "" }
  });
  expect(editor).toHaveValue("The rain has stopped.");
  fireEvent.click(screen.getByRole("button", { name: "保存例句" }));
  await waitFor(() => expect(saveSentence).toHaveBeenCalledOnce());
  expect(saveSentence.mock.calls[0]![1]).toMatchObject({
    expected_revision: 3,
    variant: {
      content: {
        text: "The rain has stopped.",
        annotations: [
          { type: "italic", start: 4, end: 8 },
          { type: "bold", start: 4, end: 8 },
          { type: "underline", start: 13, end: 20 }
        ]
      }
    }
  });
  expect(speech.generate).not.toHaveBeenCalled();
  expect(speech.preview).not.toHaveBeenCalled();
});

it("英文界面的音色能力错误也可延后配音并按原版本保存文字", async () => {
  const input = structuredClone(source);
  input.draft.variants[0]!.voice_profile!.dubbing = {
    area: "example",
    uk: { mode: "local" },
    us: { mode: "inherit" }
  };
  const { saveSentence } = setup(true, input);
  saveSentence.mockRejectedValueOnce(
    new HttpError(
      400,
      "No selected recommendation for this accent supports the voice, settings and pronunciation. Choose one or fix the configuration.",
      [],
      "invalid_speech_preview"
    )
  );
  const editor = await screen.findByRole("textbox", { name: "英式英语例句" });
  fireEvent.change(editor, { target: { value: "The rain stopped." } });
  fireEvent.click(screen.getByRole("button", { name: "保存例句" }));
  await waitFor(() => expect(saveSentence).toHaveBeenCalledTimes(2));
  expect(saveSentence.mock.calls[1]![1]).toMatchObject({
    expected_revision: 3,
    variant: { content: { text: "The rain stopped." } }
  });
  expect(saveSentence.mock.calls[1]![1].variant.voice_profile).toBeUndefined();
  expect(speech.generate).not.toHaveBeenCalled();
});

it("主动生成当前目标语言并保存当前媒介范围，双击只请求一次", async () => {
  let finish!: (value: typeof asset) => void;
  speech.generate.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  const { saveSentence, onSaved } = setup();
  const editor = await screen.findByRole("textbox", { name: "英式英语例句" });
  for (const text of ["h", "hh", "hha"]) {
    fireEvent.change(editor, { target: { value: text } });
    await act(async () => {});
  }
  expect(speech.generate).not.toHaveBeenCalled();
  expect(speech.preview).not.toHaveBeenCalled();
  const complete = screen.getByRole("button", { name: "生成配音并保存" });
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  fireEvent.click(complete);
  await waitFor(() => expect(speech.generate).toHaveBeenCalledOnce());
  expect(speech.generate.mock.calls[0]![0].content.text).toBe("hha");
  expect(speech.generate.mock.calls[0]![0].setting.locale).toBe("en-GB");
  expect(complete).toBeDisabled();
  expect(saveSentence).not.toHaveBeenCalled();
  await act(async () => finish(asset));
  await waitFor(() => expect(saveSentence).toHaveBeenCalledOnce());
  expect(saveSentence.mock.calls[0]).toEqual([
    "sentence",
    expect.objectContaining({
      expected_revision: 3,
      target_locale: "en-GB",
      medium_locale: "zh-Hans",
      variant: expect.objectContaining({
        id: "variant-uk",
        locale: "en-GB",
        translations: [],
        content: expect.objectContaining({ text: "hha" })
      })
    })
  ]);
  expect(onSaved).toHaveBeenCalledWith(source);
});
it("取消不生成或保存；失败保留输入供重试", async () => {
  speech.generate.mockRejectedValue(new Error("Azure failed"));
  const { saveSentence, onClose } = setup();
  const editor = await screen.findByRole("textbox", { name: "英式英语例句" });
  fireEvent.change(editor, { target: { value: "Keep my input" } });
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  expect(onClose).toHaveBeenCalledOnce();
  expect(speech.generate).not.toHaveBeenCalled();
  expect(saveSentence).not.toHaveBeenCalled();
  const complete = screen.getByRole("button", { name: "生成配音并保存" });
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await screen.findByText("配音生成未完成，请重试或取消对应音色后完成。");
  expect(editor).toHaveValue("Keep my input");
  expect(saveSentence).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "保存例句" }));
  await waitFor(() => expect(saveSentence).toHaveBeenCalledOnce());
  expect(speech.generate).toHaveBeenCalledOnce();
});

it("保存冲突保留输入，显式重新加载后按最新 revision 保存", async () => {
  speech.generate.mockResolvedValue(asset);
  const { saveSentence, sentence } = setup();
  saveSentence.mockRejectedValueOnce(new Error("例句已更新"));
  const editor = await screen.findByRole("textbox", { name: "英式英语例句" });
  fireEvent.change(editor, { target: { value: "Local edit" } });
  const complete = screen.getByRole("button", { name: "保存例句" });
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await screen.findByText("例句已更新");
  expect(editor).toHaveValue("Local edit");
  const fresh = structuredClone(source);
  fresh.revision = 4;
  fresh.draft.variants[0]!.content.text = "Server latest";
  fresh.draft.variants[0]!.voice_profile = { voices: [] };
  sentence.mockResolvedValue(fresh);
  fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
  const confirm = screen.getAllByRole("dialog").at(-1)!;
  fireEvent.click(within(confirm).getByRole("button", { name: "重新加载" }));
  await waitFor(() => expect(editor).toHaveValue("Server latest"));
  fireEvent.click(complete);
  await waitFor(() => expect(saveSentence).toHaveBeenCalledTimes(2));
  expect(saveSentence.mock.calls[1]![1].expected_revision).toBe(4);
});

it("人工自由度保存保留历史元数据，非法精度阻止生成和写入", async () => {
  const input = structuredClone(source);
  input.draft.variants[0]!.content.text = "A useful example.";
  input.draft.variants[0]!.metadata = {
    register_ids: [],
    domain_ids: [],
    sources: [
      {
        id: "legacy-original",
        source_type: "human_composed",
        title: "历史原文",
        url: "",
        locator: ""
      }
    ]
  };
  input.draft.variants[0]!.translations.push({
    id: "simplified",
    locale: "zh-Hans",
    style: "balanced_fluency",
    content: { version: 2, text: "一个例句。", annotations: [] },
    metadata: {
      freedom: null,
      sources: [
        {
          id: "legacy-translation",
          source_type: "human_composed",
          title: "历史译文",
          url: "",
          locator: ""
        }
      ]
    }
  });
  speech.generate.mockResolvedValue(asset);
  const { saveSentence } = setup(true, input);
  const freedom = await screen.findByRole("spinbutton", {
    name: "译文 1 自由度"
  });
  const tags = await screen.findByRole("combobox", { name: "标签" });
  await waitFor(() => expect(tags).toBeEnabled());
  fireEvent.mouseDown(tags);
  fireEvent.click((await screen.findAllByText("考试重点")).at(-1)!);
  fireEvent.change(freedom, { target: { value: "33.33" } });
  const complete = screen.getByRole("button", { name: "保存例句" });
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await screen.findByText("翻译自由度须为 0–100%，最多一位小数");
  expect(speech.generate).not.toHaveBeenCalled();
  expect(saveSentence).not.toHaveBeenCalled();
  expect(screen.getByText("一个例句。")).toBeVisible();
  fireEvent.change(freedom, { target: { value: "66.7" } });
  expect(screen.queryByRole("group", { name: /来源/ })).toBeNull();
  expect(screen.queryByText("历史原文")).toBeNull();
  expect(screen.queryByText("历史译文")).toBeNull();
  fireEvent.click(complete);
  await waitFor(() => expect(saveSentence).toHaveBeenCalledOnce());
  const variant = saveSentence.mock.calls[0]![1].variant;
  expect(variant.metadata.tag_ids).toEqual(["exam"]);
  expect(variant.metadata.sources).toEqual(
    input.draft.variants[0]!.metadata!.sources
  );
  expect(variant.translations).toEqual([
    expect.objectContaining({
      id: "simplified",
      style: "adapted_creation",
      metadata: {
        freedom: 66.7,
        sources: input.draft.variants[0]!.translations.find(
          (v) => v.id === "simplified"
        )!.metadata!.sources
      }
    })
  ]);
});

it("详情模式显示五档标签，保存仍写入兼容三档 style", async () => {
  const input = structuredClone(source);
  input.draft.variants[0]!.content.text = "A useful example.";
  input.draft.variants[0]!.translations.push({
    id: "simplified",
    locale: "zh-Hans",
    style: "adapted_creation",
    content: { version: 2, text: "一个例句。", annotations: [] },
    metadata: { freedom: 90, sources: [] }
  });
  const { saveSentence } = setup(true, input);
  expect(await screen.findByText("创译 Pro")).toBeVisible();
  expect(screen.getByRole("button", { name: "编辑创译 Pro" })).toBeVisible();
  const freedom = screen.getByRole("spinbutton", { name: "译文 1 自由度" });
  fireEvent.change(freedom, { target: { value: "99" } });
  expect(await screen.findByText("创译 Max")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "保存例句" }));
  await waitFor(() => expect(saveSentence).toHaveBeenCalledOnce());
  expect(saveSentence.mock.calls[0]![1].variant.translations).toEqual([
    expect.objectContaining({
      style: "adapted_creation",
      metadata: expect.objectContaining({ freedom: 99 })
    })
  ]);
});

it("无详情模式保留旧三档编辑标签", async () => {
  const input = structuredClone(source);
  input.draft.variants[0]!.content.text = "A useful example.";
  input.draft.variants[0]!.translations = [
    {
      id: "simplified",
      locale: "zh-Hans",
      style: "adapted_creation",
      content: { version: 2, text: "一个例句。", annotations: [] },
      metadata: { freedom: 90, sources: [] }
    }
  ];
  setup(false, input);
  expect(screen.getByRole("button", { name: "编辑创译" })).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "编辑创译 Pro" })
  ).not.toBeInTheDocument();
});

it("例句按短语查询并保存具体词义，用单词工具重开仍显示原短语", async () => {
  const input = structuredClone(source);
  const variant = input.draft.variants[0]!;
  variant.content.text = "They dress up daily.";
  const form_editor = applyFormsStructure(
    emptyFormEditor(),
    formsFixture({
      forms: [commonFormFixture({ spelling: "dress up" })]
    })
  );
  if (!isSharedForms(form_editor)) throw new Error("Expected shared forms");
  const targets = {
    matchEntries: vi.fn().mockResolvedValue({
      items: [{ id: "phrase-id", kind: "phrase" }],
      pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
    }),
    get: vi.fn().mockResolvedValue({
      id: "phrase-id",
      kind: "phrase",
      draft: {
        headword: "dress up",
        form_editor,
        meanings: [
          {
            id: "meaning-id",
            part_of_speech: form_editor.pos[0]!.pos,
            definitions: [{ locale: "zh-Hans", text: "装扮" }]
          }
        ]
      }
    })
  };
  const { saveSentence, unmount } = setup(true, input, "zh-Hans", targets);
  const pick = (name: string) =>
    fireEvent.mouseDown(screen.getByLabelText(name), { button: 0 });
  fireEvent.click(await screen.findByRole("button", { name: "关联短语" }));
  pick("关联 dress（2）");
  pick("关联 up（3）");
  fireEvent.click(await screen.findByRole("button", { name: "选择关联短语" }));
  fireEvent.click(await screen.findByRole("button", { name: /装扮/ }));
  expect(targets.matchEntries).toHaveBeenCalledWith(
    expect.objectContaining({ surface: "dress up" }),
    undefined,
    { associationKind: "phrase" }
  );
  fireEvent.click(screen.getByRole("button", { name: "保存例句" }));
  await waitFor(() => expect(saveSentence).toHaveBeenCalledOnce());
  const saved = saveSentence.mock.calls[0]![1].variant;
  expect(saved.associations).toMatchObject([
    {
      source_segments: [{ start: 5, end: 13, surface: "dress up" }],
      target: {
        state: "linked",
        target_source: "lexicon_next",
        target_entry_id: "phrase-id",
        target_meaning_id: "meaning-id"
      }
    }
  ]);
  unmount();
  variant.associations = saved.associations;
  const reopened = setup(true, input, "zh-Hans", targets);
  fireEvent.click(await screen.findByRole("button", { name: "关联单词" }));
  pick("关联 up（3）");
  expect(
    await screen.findByRole("button", { name: /装扮/, pressed: true })
  ).toBeVisible();
  expect(targets.matchEntries.mock.lastCall?.[2]).toEqual({
    associationKind: "phrase"
  });
  fireEvent.click(screen.getByRole("button", { name: "清除关联" }));
  await waitFor(() =>
    expect(
      screen.queryByRole("radio", { name: "词条未创建，记为待关联" })
    ).toBeNull()
  );
  fireEvent.click(screen.getByRole("button", { name: "保存例句" }));
  await waitFor(() => expect(reopened.saveSentence).toHaveBeenCalledOnce());
  expect(reopened.saveSentence.mock.calls[0]![1].variant.associations).toEqual(
    []
  );
});
