import { useState } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { NextDefinition } from "@tsz/types";
import { App } from "@nyaapet/ui/admin/overlays";
import { PronunciationPreviewProvider } from "@/features/dictionary/word-creation/PronunciationPreview";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isSharedForms } from "@tsz/shared";
import { api } from "@/lib/auth";
import {
  commonFormFixture,
  ukUsFormFixture,
  formsFixture
} from "@/features/dictionary/word-creation-v3/fixtures";
import { applyFormsStructure } from "@/features/dictionary/word-creation-v3/sharedFormsModel";
import { emptyFormEditor } from "./FormsStep";
import { DefinitionRows } from "./DefinitionRows";
import { DefinitionText } from "./DefinitionText";

const speech = vi.hoisted(() => ({
  generate: vi.fn(),
  resolve: undefined as ReturnType<typeof vi.fn> | undefined,
  preview: vi.fn(),
  canGenerate: true
}));
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  usePermission: (permission: string) =>
    permission !== "speech.generate" || speech.canGenerate
}));
vi.mock("@/features/dictionary/voice-editor/dataSource", () => ({
  adminVoicePreviewAdapter: {
    get resolveVoices() {
      return speech.resolve;
    },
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

const initial: NextDefinition = {
  id: "uk",
  locale: "en-GB",
  text: "",
  style: "definition",
  level: "B1",
  grammar_unbound: true,
  content: { version: 2, text: "", annotations: [] },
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
};
const asset = {
  id: "final-hha",
  locale: "en-GB",
  gender: "female",
  content_type: "audio/mpeg",
  size_bytes: 128,
  original_name: "generated.mp3",
  created_at: "2026-11-15T00:00:00Z"
};
beforeEach(() => {
  speech.canGenerate = true;
  speech.resolve = undefined;
  speech.generate.mockReset();
  speech.preview.mockReset();
});
function setup(disabled = false, initialDraft = initial) {
  const changed = vi.fn();
  let leaveGuard: (() => Promise<boolean>) | undefined;
  const registerLeaveGuard = (guard?: () => Promise<boolean>) => {
    leaveGuard = guard;
  };
  function Draft() {
    const [row, setRow] = useState(initialDraft);
    return (
      <>
        <DefinitionText
          definition={row}
          label="英文释义 1"
          disabled={disabled}
          registerLeaveGuard={registerLeaveGuard}
          onChange={(next) => {
            setRow(next);
            changed(next);
          }}
        />
        <output aria-label="父草稿">{JSON.stringify(row)}</output>
      </>
    );
  }
  render(
    <App>
      <PronunciationPreviewProvider>
        <Draft />
      </PronunciationPreviewProvider>
    </App>
  );
  return { changed, leave: () => leaveGuard?.() };
}
async function openEditor(action = "应用并生成配音", label = "英文释义 1") {
  fireEvent.click(screen.getByRole("button", { name: "编辑" + label }));
  const editor = await screen.findByRole("textbox", {
    name: label
  });
  await waitFor(() =>
    expect(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: action
      })
    ).toBeEnabled()
  );
  return editor;
}

it("共用正文仅有英音时不显示待配音提示，播放仍跟随所选口音", () => {
  const definition = {
    ...initial,
    locale: "en",
    text: "we",
    content: { version: 2 as const, text: "we", annotations: [] },
    voice_profile: {
      voices: [
        { ...initial.voice_profile!.voices[0]!, audio_asset_id: "uk-only" }
      ]
    }
  };
  const side = (locale: "en-GB" | "en-US") => (
    <App>
      <PronunciationPreviewProvider>
        <DefinitionText
          definition={definition}
          label="释义"
          initialVoiceLocale={locale}
          disabled={false}
          onChange={vi.fn()}
        />
      </PronunciationPreviewProvider>
    </App>
  );
  const view = render(side("en-US"));
  expect(screen.queryByText(/待配音/)).toBeNull();
  expect(screen.getByRole("button", { name: /播放语音/ })).toHaveAttribute(
    "data-playback-dialect",
    "us"
  );
  view.rerender(side("en-GB"));
  expect(screen.getByRole("button", { name: /播放语音/ })).toHaveAttribute(
    "data-playback-dialect",
    "uk"
  );
  expect(screen.queryByText(/待配音/)).toBeNull();
  expect(speech.generate).not.toHaveBeenCalled();
});

it.each([false, true])(
  "单侧音色用于共用正文时保持原侧，空侧不合成（生成配音 %s）",
  async (generate) => {
    speech.resolve = vi.fn(async ({ accent }) => {
      if (accent !== "gb") throw new Error("美式未选音色");
      return { voices: initial.voice_profile!.voices };
    });
    speech.generate.mockResolvedValue(asset);
    const { changed } = setup(false, {
      ...initial,
      locale: "en",
      voice_profile: {
        ...initial.voice_profile!,
        dubbing: {
          area: "meaning",
          uk: { mode: "local" },
          us: { mode: "local" }
        }
      }
    });
    const action = generate ? "应用并生成配音" : "应用正文";
    const editor = await openEditor(action);
    fireEvent.change(editor, { target: { value: "the speaker and others" } });
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: action })
    );
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(changed.mock.calls[0]![0].voice_profile).toMatchObject({
      voices: [{ voice_id: "sonia", locale: "en-GB" }],
      dubbing: { uk: { mode: "local" }, us: { mode: "inherit" } }
    });
    expect(speech.generate).toHaveBeenCalledTimes(generate ? 1 : 0);
    if (generate)
      expect(
        changed.mock.calls[0]![0].voice_profile.voices[0].audio_asset_id
      ).toBe(asset.id);
  }
);

it("没有可用音色仍可应用正文，且不请求合成或试读", async () => {
  const { changed } = setup(false, {
    ...initial,
    voice_profile: {
      voices: [],
      dubbing: { area: "meaning", uk: { mode: "local" }, us: { mode: "local" } }
    }
  });
  const editor = await openEditor("应用正文");
  fireEvent.change(editor, { target: { value: "A small pool of water." } });
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "应用正文" })
  );
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(changed.mock.calls[0]![0]).toMatchObject({
    text: "A small pool of water.",
    content: { text: "A small pool of water." }
  });
  expect(changed.mock.calls[0]![0].voice_profile?.dubbing).toBeUndefined();
  expect(speech.generate).not.toHaveBeenCalled();
  expect(speech.preview).not.toHaveBeenCalled();
});

it("编辑和取消不生成语音，点击完成才生成最新正文并应用到父草稿", async () => {
  let finish!: (value: typeof asset) => void;
  speech.generate.mockImplementation(
    () => new Promise((resolve) => (finish = resolve))
  );
  const { changed, leave } = setup();
  let editor = await openEditor();
  for (const text of ["h", "hh", "hha"]) {
    fireEvent.change(editor, { target: { value: text } });
    await act(async () => {});
  }
  expect(speech.generate).not.toHaveBeenCalled();
  expect(speech.preview).not.toHaveBeenCalled();
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "取消" })
  );
  expect(changed).not.toHaveBeenCalled();
  editor = await openEditor();
  expect(editor).toHaveValue("");
  fireEvent.change(editor, { target: { value: "hha" } });
  const complete = within(screen.getByRole("dialog")).getByRole("button", {
    name: "应用并生成配音"
  });
  fireEvent.click(complete);
  fireEvent.click(complete);
  await waitFor(() => expect(speech.generate).toHaveBeenCalledOnce());
  expect(speech.generate.mock.calls[0]![0].content.text).toBe("hha");
  expect(complete).toBeDisabled();
  expect(
    within(screen.getByRole("dialog")).getByRole("button", { name: "取消" })
  ).toBeDisabled();
  expect(changed).not.toHaveBeenCalled();
  expect(await leave()).toBe(false);
  await act(async () => finish(asset));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  );
  const applied = JSON.parse(screen.getByLabelText("父草稿").textContent!);
  expect(applied.content.text).toBe("hha");
  expect(applied.voice_profile.voices[0].audio_asset_id).toBe("final-hha");
  expect(changed).toHaveBeenCalledOnce();
  await openEditor();
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "应用并生成配音"
    })
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  );
  expect(speech.generate).toHaveBeenCalledOnce();
});

it("完成时生成失败保留弹窗与正文，再次完成重试并复用请求身份", async () => {
  speech.generate
    .mockRejectedValueOnce(new Error("Azure unavailable"))
    .mockResolvedValueOnce(asset);
  const { changed } = setup();
  const editor = await openEditor();
  fireEvent.change(editor, { target: { value: "hha" } });
  expect(speech.generate).not.toHaveBeenCalled();
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "应用并生成配音"
    })
  );
  await screen.findByText("Azure unavailable");
  expect(editor).toHaveValue("hha");
  expect(changed).not.toHaveBeenCalled();
  const request = speech.generate.mock.calls[0]![0].requestId;
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "应用并生成配音"
    })
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  );
  expect(speech.generate.mock.calls[1]![0].requestId).toBe(request);
  expect(changed).toHaveBeenCalledOnce();
});

it("只读不能打开释义编辑或修改宿主草稿", async () => {
  const readonly = setup(true);
  expect(screen.getByRole("button", { name: "编辑英文释义 1" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "编辑英文释义 1" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(readonly.changed).not.toHaveBeenCalled();
});
it("未应用的局部草稿阻止离开，继续编辑保留输入，明确放弃才关闭", async () => {
  const { changed, leave } = setup();
  const editor = await openEditor();
  expect(
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
  ).toBe(true);
  fireEvent.change(editor, { target: { value: "new body" } });
  expect(
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
  ).toBe(false);
  let decision!: Promise<boolean>;
  act(() => {
    decision = leave()!;
  });
  const confirm = await screen.findByText("放弃释义修改？");
  const dialog = within(confirm.closest('[role="dialog"]') as HTMLElement);
  fireEvent.click(dialog.getByRole("button", { name: "继续编辑" }));
  expect(await decision).toBe(false);
  expect(editor).toHaveValue("new body");
  act(() => {
    decision = leave()!;
  });
  fireEvent.click(
    within(
      (await screen.findByText("放弃释义修改？")).closest(
        '[role="dialog"]'
      ) as HTMLElement
    ).getByRole("button", { name: "放弃修改" })
  );
  expect(await decision).toBe(true);
  expect(
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
  ).toBe(true);
  expect(changed).not.toHaveBeenCalled();
  expect(speech.generate).not.toHaveBeenCalled();
});
it("没有合成权限时保留正文和配音设置，不生成正式音频", async () => {
  speech.canGenerate = false;
  const { changed } = setup();
  const editor = await openEditor("应用正文");
  fireEvent.change(editor, { target: { value: "text only" } });
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "应用正文"
    })
  );
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(changed.mock.calls[0]![0]).toMatchObject({
    text: "text only",
    content: { text: "text only" },
    level: "B1",
    grammar_unbound: true
  });
  expect(speech.generate).not.toHaveBeenCalled();
});

it.each([
  ["definition", "a small pool of water"],
  ["sentence", "A puddle is a small pool of water on the ground."]
] as const)(
  "英文释义 %s 切换配音来源后仍可单独应用正文",
  async (style, text) => {
    const { changed } = setup(false, { ...initial, style });
    const editor = await openEditor("应用正文");
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(editor, { target: { value: text } });
    fireEvent.click(dialog.getByRole("radio", { name: "完整音色目录" }));
    expect(
      dialog.getByRole("group", { name: "英式 完整音色目录" })
    ).toBeVisible();
    fireEvent.click(dialog.getByRole("radio", { name: "推荐配音" }));
    expect(editor).toHaveValue(text);
    fireEvent.click(dialog.getByRole("button", { name: "应用正文" }));
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(changed.mock.calls[0]![0]).toMatchObject({
      style,
      text,
      content: { text }
    });
    expect(speech.generate).not.toHaveBeenCalled();
  }
);

it.each(["definition", "sentence"] as const)(
  "英文释义 %s 选区可叠加字形和撤销，保留连读和特殊读法，不提供语法角色和无效关联",
  async (style) => {
    const text = "a small pool of water";
    const { changed } = setup(false, {
      ...initial,
      style,
      text,
      content: { version: 2, text, annotations: [] }
    });
    const editor = (await openEditor("应用正文")) as HTMLTextAreaElement;
    editor.focus();
    editor.setSelectionRange(2, 7);
    fireEvent.select(editor);
    const dialog = within(screen.getByRole("dialog"));
    expect(
      dialog.queryAllByRole("button", {
        name: /可替换搭配|固定核心词|词性提示符|关联单词|关联短语/
      })
    ).toHaveLength(0);
    for (const name of ["添加连读", "特殊读法"])
      expect(dialog.getByRole("button", { name })).toBeEnabled();
    for (const name of ["加粗", "下划线", "斜体"])
      fireEvent.click(dialog.getByRole("button", { name }));
    fireEvent.click(dialog.getByRole("button", { name: "上一步" }));
    expect(changed).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "应用正文" }));
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(changed.mock.calls[0]![0]).toMatchObject({
      style,
      text,
      grammar_unbound: true,
      content: {
        text,
        annotations: [
          { type: "bold", start: 2, end: 7 },
          { type: "underline", start: 2, end: 7 }
        ]
      }
    });
    const summary = screen.getByRole("button", { name: "编辑英文释义 1" });
    expect(summary.querySelector(".tsz-ve-bold")).toHaveTextContent("small");
    expect(summary.querySelector(".tsz-ve-underline")).toHaveTextContent(
      "small"
    );
  }
);

it("旧语法标注需显式清除，保留字形、停顿和行级绑定，撤销和取消都不改原稿", async () => {
  const text = "a small pool of water";
  const retained = [
    { type: "italic" as const, start: 2, end: 7 },
    { type: "pause" as const, at: 12, duration_ms: 500 }
  ];
  const legacy: NextDefinition = {
    ...initial,
    grammar_unbound: undefined,
    grammar_structure_id: "grammar-1",
    text,
    content: {
      version: 2,
      text,
      annotations: [
        { type: "emphasis", start: 0, end: 1, level: "function" },
        { type: "emphasis", start: 2, end: 7, level: "grammar" },
        { type: "emphasis", start: 8, end: 12, level: "core" },
        ...retained
      ]
    }
  };
  const { changed } = setup(false, legacy);
  expect(
    screen.getByRole("button", { name: "英文释义 1 播放语音" })
  ).toBeDisabled();
  const openLegacy = async () => {
    fireEvent.click(screen.getByRole("button", { name: "编辑英文释义 1" }));
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByRole("textbox", { name: "英文释义 1" });
    expect(dialog.getByRole("alert")).toHaveTextContent(/漏读/);
    return dialog;
  };
  let dialog = await openLegacy();
  for (const name of ["应用正文", "应用并生成配音"])
    expect(dialog.getByRole("button", { name })).toBeDisabled();
  const clear = () =>
    fireEvent.click(dialog.getByRole("button", { name: "清除语法标注" }));
  clear();
  expect(dialog.getByRole("button", { name: "应用正文" })).toBeEnabled();
  fireEvent.click(dialog.getByRole("button", { name: "上一步" }));
  expect(dialog.getByRole("button", { name: "应用正文" })).toBeDisabled();
  clear();
  fireEvent.click(dialog.getByRole("button", { name: "取消" }));
  expect(changed).not.toHaveBeenCalled();
  expect(JSON.parse(screen.getByLabelText("父草稿").textContent!)).toEqual(
    legacy
  );
  dialog = await openLegacy();
  clear();
  speech.generate.mockResolvedValueOnce(asset);
  fireEvent.click(dialog.getByRole("button", { name: "应用并生成配音" }));
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(changed.mock.calls[0]![0]).toMatchObject({
    grammar_structure_id: "grammar-1",
    content: { text, annotations: retained }
  });
  expect(speech.generate.mock.calls[0]![0].content).toMatchObject({
    text,
    annotations: retained
  });
});

it("停顿入口与时长常驻正文下方，可先选时长再插入，也可按词缝修改、移除和撤销", async () => {
  const text = "a small pool";
  const { changed } = setup(false, {
    ...initial,
    text,
    content: { version: 2, text, annotations: [] }
  });
  const editor = await openEditor("应用正文");
  const dialog = within(screen.getByRole("dialog"));
  const settings = dialog.getByRole("group", { name: "配音设置" });
  const controls = within(settings);
  const toggle = controls.getByRole("button", { name: "停顿" });
  expect(
    editor.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  const pool = dialog.getByRole("region", { name: "局部配音音色池" });
  expect(
    settings.compareDocumentPosition(pool) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  expect(toggle).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(controls.getByRole("button", { name: "停顿 0.5 秒" }));
  expect(toggle).toHaveAttribute("aria-pressed", "true");
  fireEvent.mouseDown(document.querySelectorAll(".tsz-ve-gap")[1]!, {
    button: 0
  });
  fireEvent.click(dialog.getByLabelText("编辑第 2 处停顿 0.5 秒"));
  const custom = controls.getByLabelText("自定义停顿秒");
  fireEvent.change(custom, { target: { value: "0.35" } });
  fireEvent.keyDown(custom, { key: "Enter" });
  fireEvent.keyDown(custom, { key: "Escape" });
  expect(toggle).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(dialog.getByLabelText("编辑第 2 处停顿 0.35 秒"));
  fireEvent.click(controls.getByRole("button", { name: "移除停顿" }));
  expect(dialog.queryByLabelText("编辑第 2 处停顿 0.35 秒")).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: "上一步" }));
  fireEvent.click(dialog.getByRole("button", { name: "应用正文" }));
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(changed.mock.calls[0]![0].content).toEqual({
    version: 2,
    text,
    annotations: [{ type: "pause", at: 7, duration_ms: 350 }]
  });
});

it.each([
  ["en-GB", "common", "word", "friends", "朋友"],
  ["en", "common", "phrase", "dress up", "装扮"],
  ["en-US", "common", "phrase", "dress up", "装扮"]
] as const)(
  "释义 %s 可关联 %s 词段，应用后重开可取消或确认清除",
  async (locale, dialect, kind, literal, gloss) => {
    const form_editor = applyFormsStructure(
      emptyFormEditor(),
      formsFixture({
        forms: [
          locale === "en"
            ? ukUsFormFixture({
                uk: { spelling: literal },
                us: { spelling: literal }
              })
            : commonFormFixture({ spelling: literal })
        ]
      })
    );
    if (!isSharedForms(form_editor)) throw new Error("Expected shared forms");
    const target = {
      id: "target",
      kind,
      draft: {
        headword: literal,
        form_editor,
        meanings: [
          {
            id: "meaning",
            part_of_speech: form_editor.pos[0]!.pos,
            definitions: [{ locale: "zh-Hant", text: gloss }]
          }
        ]
      }
    };
    const requests = {
      ...api.lexiconNext,
      matchEntries: vi.fn().mockResolvedValue({
        items: [{ id: target.id, kind }],
        pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
      }),
      get: vi.fn().mockResolvedValue(target)
    };
    const adjacent = locale === "en-US";
    const text = adjacent ? "My friends dress up." : "My friends dress me up.";
    const other = {
      ...initial,
      id: "other",
      locale: adjacent ? "en-GB" : "en-US"
    };
    const changed = vi.fn();
    function Host() {
      const [rows, setRows] = useState<NextDefinition[]>([
        {
          ...initial,
          locale,
          text,
          content: { version: 2, text, annotations: [] }
        },
        other,
        ...(locale === "en" ? [{ ...initial, id: "gb", locale: "en-GB" }] : [])
      ]);
      return (
        <DefinitionRows
          rows={rows}
          locale={adjacent ? "en-US" : "en-GB"}
          label="英文释义"
          scopeId="d"
          disabled={false}
          grammarDisabled={false}
          remaining={10}
          associationContext={{ requests, mediumLocale: "zh-Hant" }}
          onChange={(update) => {
            const next = update(rows);
            changed(next);
            setRows(next);
          }}
        />
      );
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <App>
          <Host />
        </App>
      </QueryClientProvider>
    );
    const open = () => openEditor("应用正文", "英文释义 1");

    const openPicker = async (existing = false) => {
      fireEvent.click(
        screen.getByRole("button", {
          name: kind === "word" ? "关联单词" : "关联短语"
        })
      );
      const pick = (name: string) =>
        fireEvent.mouseDown(screen.getByLabelText(name), { button: 0 });
      pick(kind === "word" ? "关联 friends（2）" : "关联 dress（3）");
      if (kind === "phrase" && !existing) {
        pick(adjacent ? "关联 up.（4）" : "关联 up.（5）");
        fireEvent.click(
          await screen.findByRole("button", { name: "选择关联短语" })
        );
      }
    };
    const input = await open();
    if (adjacent) {
      fireEvent.input(input, {
        inputType: "insertFromPaste",
        target: {
          value: "My friends dress\tup.",
          selectionStart: 17,
          selectionEnd: 17
        }
      });
      expect(input).toHaveValue(text);
      expect(input).toHaveProperty("selectionStart", 17);
      expect(input).toHaveProperty("selectionEnd", 17);
    }
    await openPicker();
    const choice = await screen.findByRole("button", {
      name: locale === "en" ? /美式.*装扮/ : new RegExp(gloss)
    });
    if (locale === "en")
      expect(screen.getByRole("button", { name: /英式.*装扮/ })).toBeVisible();
    expect(requests.matchEntries).toHaveBeenCalledWith(
      expect.objectContaining({ surface: literal, medium_locale: "zh-Hant" }),
      undefined,
      { associationKind: kind }
    );
    expect(screen.getByRole("button", { name: "应用正文" })).toBeDisabled();
    fireEvent.click(choice);
    const apply = () =>
      fireEvent.click(screen.getByRole("button", { name: "应用正文" }));
    apply();
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
    const [saved, untouched] = changed.mock.calls[0]![0] as NextDefinition[];
    expect(untouched).toEqual({ ...other, locale: "en" });
    expect(saved?.text).toBe(text);
    expect(saved?.content?.text).toBe(text);
    expect(saved?.associations).toEqual([
      expect.objectContaining({
        source_dialect: dialect,
        source_segments:
          kind === "word"
            ? [{ start: 3, end: 10, surface: "friends" }]
            : adjacent
              ? [{ start: 11, end: 19, surface: "dress up" }]
              : [
                  { start: 11, end: 16, surface: "dress" },
                  { start: 20, end: 22, surface: "up" }
                ],
        target: expect.objectContaining({
          state: "linked",
          target_source: "lexicon_next",
          target_entry_id: "target",
          target_meaning_id: "meaning"
        })
      })
    ]);
    await open();
    await openPicker(true);
    expect(
      await screen.findByRole("button", {
        name: new RegExp(gloss),
        pressed: true
      })
    ).toBeVisible();
    expect(screen.getByText("已关联")).toBeVisible();
    expect(requests.matchEntries.mock.lastCall?.[2]).toEqual({
      associationKind: kind
    });
    fireEvent.click(await screen.findByRole("button", { name: "清除关联" }));
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(changed).toHaveBeenCalledOnce();
    await open();
    await openPicker(true);
    fireEvent.click(await screen.findByRole("button", { name: "清除关联" }));
    apply();
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
    expect(changed.mock.lastCall![0][0].associations).toEqual([]);
    expect(speech.generate).not.toHaveBeenCalled();
  }
);

it("没有关联授权时可编辑其他文字，但不能删除关联或令其漂移", async () => {
  const link = {
    id: "abc",
    source_dialect: "uk",
    source_segments: [{ start: 0, end: 3, surface: "job" }],
    target: { state: "pending" as const, kind: "word", headword: "job" }
  };
  const text = "job here";
  const { changed } = setup(false, {
    ...initial,
    text,
    content: { version: 2, text, annotations: [] },
    associations: [link]
  });
  const input = await openEditor("应用正文");
  fireEvent.change(input, { target: { value: "a job here" } });
  expect(input).toHaveValue(text);
  expect(screen.queryByRole("button", { name: "关联单词" })).toBeNull();
  fireEvent.change(input, { target: { value: "job here!" } });
  fireEvent.click(screen.getByRole("button", { name: "应用正文" }));
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(changed.mock.calls[0]![0]).toMatchObject({
    text: "job here!",
    associations: [link]
  });
});
