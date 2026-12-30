import { VoiceVersions } from "./VoiceVersions";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { InterfaceLocale } from "@tsz/shared/i18n";
import stylesSource from "../../styles.css?raw";
import interactionSource from "./interaction.css?raw";
import pronunciationSource from "./dialogText.css?raw";
import { VoiceDialog } from "../dialog";
import { VoicePanel } from "./ToolPanels";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RichTextV2 } from "@tsz/types";
import { prepareBowl } from "@nyaapet/tsz-frontend-core/voice/marks/liaisonBowl";
import * as liaisonArcMeasurement from "@nyaapet/tsz-frontend-core/voice/marks/useLiaisonArcs";
import {
  AudioUploadError,
  type AudioAsset,
  type AudioUploadAdapter,
  type VoiceOption,
  type VoicePreviewAdapter,
  type VoicePreviewResult,
  type VoiceSetting
} from "@nyaapet/tsz-frontend-core/voice/types";
import { VoiceEditor } from "./VoiceEditor";

const TEXT = "a centre of the city";

const VOICES: VoiceOption[] = [
  {
    id: "sonia",
    label: "Sonia · 英式女声",
    locale: "en-GB",
    gender: "female",
    styles: [],
    supportsRate: true,
    supportsPitch: true,
    isDefault: true,
    rateRange: { min: -10, max: 10 }
  },
  {
    id: "guy",
    label: "Guy · 美式男声",
    locale: "en-US",
    gender: "male",
    styles: [],
    supportsRate: true,
    supportsPitch: false,
    isDefault: false
  }
];

class AudioMock extends EventTarget {
  static instances: AudioMock[] = [];
  paused = true;
  currentTime = 0;
  playbackRate = 1;
  readonly play = vi.fn(() => {
    this.paused = false;
    this.dispatchEvent(new Event("play"));
    return Promise.resolve();
  });
  readonly pause = vi.fn(() => {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  });
  constructor(public readonly src: string) {
    super();
    AudioMock.instances.push(this);
  }
  end() {
    this.paused = true;
    this.dispatchEvent(new Event("ended"));
  }
}

function previewResult(): VoicePreviewResult {
  return {
    audioUrl: "blob:preview",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    cached: false
  };
}

function adapter(
  synthesize: VoicePreviewAdapter["synthesize"] = vi
    .fn()
    .mockResolvedValue(previewResult())
): VoicePreviewAdapter {
  return { listVoices: vi.fn().mockResolvedValue(VOICES), synthesize };
}

let assetSeq = 0;
function asset(overrides: Partial<AudioAsset> = {}): AudioAsset {
  assetSeq += 1;
  return {
    id: `asset-${assetSeq}`,
    locale: "en-GB",
    gender: "female",
    content_type: "audio/mpeg",
    size_bytes: 3,
    original_name: "a.mp3",
    created_at: "2026-09-06T00:00:00Z",
    ...overrides
  };
}

const mp3 = (name: string, size = 3) =>
  new File([new Uint8Array(size)], name, { type: "audio/mpeg" });

/** 上传适配器桩：默认直传一半时报一次进度，然后按传入的归属与文件名落成资产。 */
function audioAdapter(overrides: Partial<AudioUploadAdapter> = {}) {
  const upload = vi.fn(
    async ({
      file,
      locale,
      gender,
      onProgress
    }: Parameters<AudioUploadAdapter["upload"]>[0]) => {
      onProgress?.(0.5);
      return asset({ original_name: file.name, locale, gender });
    }
  );
  const resolveUrl = vi.fn(async (id: string) => ({
    url: `https://signed.example/${id}`,
    expiresAt: new Date(Date.now() + 300_000).toISOString()
  }));
  return { upload, resolveUrl, ...overrides } as AudioUploadAdapter & {
    upload: ReturnType<typeof vi.fn>;
    resolveUrl: ReturnType<typeof vi.fn>;
  };
}

function chooseFiles(files: File[]) {
  fireEvent.change(screen.getByLabelText("上传音频"), { target: { files } });
}

function props(overrides: Record<string, unknown> = {}) {
  return {
    mode: "grammar" as const,
    value: { version: 2, text: TEXT, annotations: [] } as RichTextV2,
    onChange: vi.fn(),
    ...overrides
  };
}

it("稳定编辑身份下显示标签变化保留音频，实际换字段仍使音频失效", async () => {
  const setting = {
    version_id: "11111111-1111-4111-8111-111111111111",
    version_name: "正式",
    locale: "en-GB",
    voice_id: "sonia",
    enabled: true,
    rate_percent: 0,
    audio_asset_id: "saved-audio"
  };
  const onVoiceProfileChange = vi.fn();
  const onChange = vi.fn();
  const base = props({
    previewAdapter: adapter(),
    onVoiceProfileChange,
    onChange,
    voiceProfile: { voices: [setting] }
  });
  const view = render(
    <VoiceEditor {...base} contextKey="field-1" contextLabel="词形拼写" />
  );
  openVoices();
  await screen.findByLabelText("启用 Sonia · 英式女声");
  onVoiceProfileChange.mockClear();
  view.rerender(
    <VoiceEditor {...base} contextKey="field-1" contextLabel="Form spelling" />
  );
  expect(
    screen.getByRole("textbox", { name: "Form spelling" })
  ).toHaveTextContent(TEXT);
  expect(onVoiceProfileChange).not.toHaveBeenCalled();
  expect(onChange).not.toHaveBeenCalled();
  view.rerender(
    <VoiceEditor {...base} contextKey="field-2" contextLabel="Form spelling" />
  );
  await waitFor(() => expect(onVoiceProfileChange).toHaveBeenCalledOnce());
  const saved = onVoiceProfileChange.mock.calls[0]![0];
  expect(saved.voices[0]).not.toHaveProperty("audio_asset_id");
  expect(saved.voices[0]).toMatchObject({
    version_id: setting.version_id,
    locale: "en-GB",
    voice_id: "sonia"
  });
});

it.each(["grammar", "actual-pron"] as const)(
  "%s 的确认操作位于对应编辑区域",
  (mode) => {
    const onComplete = vi.fn();
    render(
      <VoiceEditor
        {...props()}
        mode={mode}
        renderActions={(canComplete) => (
          <button
            aria-label="完成确认"
            disabled={!canComplete}
            onClick={onComplete}
          >
            完成
          </button>
        )}
      />
    );
    const complete = screen.getByLabelText("完成确认");
    const footer = document.querySelector(".tsz-ve-footer");
    const tools = document.querySelector(".tsz-ve-bottom-tools");
    if (mode === "grammar") {
      const upload = screen.getByRole("button", { name: "音频" });
      expect(upload).toHaveTextContent("上传音频");
      expect(document.querySelector('[data-tool="voices"]')).toContainElement(
        upload
      );
      expect(footer).toBeNull();
      expect(document.querySelector(".tsz-ve-top-tools")).toContainElement(
        screen.getByLabelText("编辑文本")
      );
      expect(document.querySelector(".tsz-ve-editing-area")).toContainElement(
        complete
      );
      expect(complete.compareDocumentPosition(tools!)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING
      );
    } else {
      expect(footer).toBeNull();
      expect(screen.getByLabelText("上一步")).toBeDisabled();
      expect(document.querySelector(".tsz-ve-editing-area")).toContainElement(
        complete
      );
    }
    fireEvent.click(complete);
    expect(onComplete).toHaveBeenCalledOnce();
  }
);

function button(label: string): HTMLButtonElement {
  const found = [
    ...document.querySelectorAll<HTMLButtonElement>("button")
  ].find(
    (candidate) =>
      candidate.getAttribute("aria-label") === label ||
      candidate.textContent?.replaceAll(/\s/g, "") ===
        label.replaceAll(/\s/g, "")
  );
  if (!found) throw new Error(`button not found: ${label}`);
  return found;
}

/** 标注带里的词按钮。 */
/** 标注带里的词；连读画笔下它是容器 span，其余画笔下是按钮。 */
function word(text: string): HTMLElement {
  const found = [
    ...document.querySelectorAll<HTMLElement>(".tsz-ve-token")
  ].find((candidate) => candidate.textContent === text);
  if (!found) throw new Error(`word not found: ${text}`);
  return found;
}

/** 一个词里的全部字母元素。 */
function wordLetters(text: string): HTMLElement[] {
  return [...word(text).querySelectorAll<HTMLElement>(".tsz-ve-letter")];
}

/** 一个词里字母们的语法结构分类（去重）；[] 表示没上色，多于一项表示词内混色。 */
function wordLevels(text: string): string[] {
  return [
    ...new Set(
      wordLetters(text).flatMap((letter) =>
        letter.dataset.level ? [letter.dataset.level] : []
      )
    )
  ];
}

/** 按字母对应的正文范围选中，再设置分类。 */
function dragLetters(from: HTMLElement, to: HTMLElement) {
  if (!roleForSelection) {
    fireEvent.mouseDown(from);
    if (to !== from) fireEvent.mouseEnter(to, { buttons: 1 });
    fireEvent.mouseUp(to);
    return;
  }
  const input = document.querySelector<HTMLTextAreaElement>(
    ".tsz-ve-canvas-input"
  )!;
  const points = Array.from(input.value);
  const start = Math.min(
    Number(from.dataset.codepoint),
    Number(to.dataset.codepoint)
  );
  const end =
    Math.max(Number(from.dataset.codepoint), Number(to.dataset.codepoint)) + 1;
  selectText(
    points.slice(0, start).join("").length,
    points.slice(0, end).join("").length
  );
  fireEvent.click(button(`标记为${roleForSelection}`));
  selectText(0, 0);
}

/** 语法结构画笔下给整个词上色：从首字母拖到末字母。 */
function tapWord(text: string) {
  const letters = wordLetters(text);
  dragLetters(letters[0]!, letters[letters.length - 1]!);
}

/** 语法结构画笔下从一个词的首字母拖到另一个词的末字母，中间的词与空格一并上色。 */
function dragWords(...texts: string[]) {
  const last = wordLetters(texts[texts.length - 1]!);
  dragLetters(wordLetters(texts[0]!)[0]!, last[last.length - 1]!);
}

function gap(index: number): HTMLElement {
  const found = document.querySelectorAll<HTMLElement>(".tsz-ve-gap")[index];
  if (!found) throw new Error(`gap not found: ${index}`);
  return found;
}

/** 第 token 个词里的第 offset 个字母按钮（仅连读画笔下存在）。 */
function letter(token: number, offset: number): HTMLElement {
  const words = document.querySelectorAll(".tsz-ve-token");
  const found =
    words[token]?.querySelectorAll<HTMLElement>(".tsz-ve-letter")[offset];
  if (!found) throw new Error(`letter not found: ${token}:${offset}`);
  return found;
}

/** 记录下一次选区的类别；已有选区时直接应用。 */
let roleForSelection: string | undefined;
function openRoles() {
  const target = document.querySelector(".tsz-ve-role-button")!;
  if (target.getAttribute("aria-expanded") !== "true") fireEvent.click(target);
}
function pickRole(label: string) {
  roleForSelection = label;
  openRoles();
  const action = screen.getByLabelText(`标记为${label}`);
  if (!(action as HTMLButtonElement).disabled) {
    fireEvent.click(action);
    selectText(0, 0);
  }
}

function useLiaisonBrush() {
  fireEvent.click(document.querySelector(".tsz-ve-liaison-button")!);
}

function selectText(start: number, end: number) {
  const input = document.querySelector<HTMLTextAreaElement>(
    ".tsz-ve-canvas-input"
  )!;
  input.focus();
  input.setSelectionRange(start, end);
  fireEvent.mouseUp(input);
  fireEvent.select(input);
}

function connect(start: number, end: number, startLength = 1, endLength = 1) {
  selectText(start, start + startLength);
  fireEvent.click(button("连读起点"));
  selectText(end, end + endLength);
  fireEvent.click(button("连读终点"));
}

/**
 * 音色收在工具栏「音色」工具的浮层里，取用前先点开。
 * 浮层渲染在 portal 且带入场动画，jsdom 算不出可见性，断言一律用
 * toBeInTheDocument 而不是 toBeVisible。
 */
function openTool(label: string) {
  const target = button(label);
  if (target.getAttribute("aria-expanded") !== "true") fireEvent.click(target);
}

function openVoices() {
  openTool("发音");
}

function usePauseBrush() {
  const trigger = document.querySelector(".tsz-ve-pause-button")!;
  if (trigger.getAttribute("aria-pressed") !== "true") fireEvent.click(trigger);
  if (
    document.querySelector(".tsz-ve-canvas")?.getAttribute("data-brush") !==
    "pause"
  ) {
    fireEvent.click(button("停顿 0.5 秒"));
  }
}

function pickPause(label: string) {
  usePauseBrush();
  const seconds = label.endsWith("ms")
    ? Number(label.slice(0, -2)) / 1000
    : Number(label.slice(0, -1));
  fireEvent.click(button(`停顿 ${seconds} 秒`));
}

function applied(view: ReturnType<typeof props>): RichTextV2 {
  const calls = vi.mocked(view.onChange).mock.calls;
  return calls[calls.length - 1]![0] as RichTextV2;
}

beforeEach(() => {
  roleForSelection = undefined;
  AudioMock.instances = [];
  vi.stubGlobal("Audio", AudioMock);
});

afterEach(() => {
  // vi.spyOn 对已监听的方法会复用同一个 spy，不还原的话调用记录会跨用例累积。
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("读法关联与语义关联独立，编辑读法可以撤销且不改语义目标", async () => {
  const semantic = {
    id: "semantic",
    source_segments: [{ start: 2, end: 8, surface: "centre" }]
  };
  const reading = {
    id: "reading",
    source_segments: semantic.source_segments,
    target_word_id: "word",
    target_pos_id: "pos",
    target_form_id: "form",
    target_variant_id: "variant",
    target_dialect: "common" as const
  };
  const onChange = vi.fn();
  render(
    <VoiceEditor
      {...props()}
      mode="association"
      textLinks={[semantic]}
      readingLinks={[]}
      onChange={onChange}
      renderReadingPicker={({ onSelect }) => (
        <button onClick={() => onSelect(reading)}>选用第二读法</button>
      )}
    />
  );
  selectText(2, 8);
  fireEvent.click(screen.getByLabelText("关联单词读法"));
  fireEvent.click(await screen.findByText("选用第二读法"));
  await waitFor(() =>
    expect(onChange).toHaveBeenLastCalledWith(
      expect.anything(),
      [semantic],
      [reading]
    )
  );
  fireEvent.click(screen.getByLabelText("上一步"));
  await waitFor(() =>
    expect(onChange).toHaveBeenLastCalledWith(expect.anything(), [semantic], [])
  );
});

it("打开语法分类不拿起画笔，空选区先引导选择文字", () => {
  const view = props();
  render(<VoiceEditor {...view} />);
  openRoles();
  expect(document.querySelector(".tsz-ve-canvas")).toHaveAttribute(
    "data-brush",
    "none"
  );
  expect(screen.getByLabelText("标记为固定核心词")).toBeDisabled();
  expect(screen.getByText(/拖选文字或双击选词/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "移除选区标注" })).toBeNull();
  expect(screen.queryByRole("button", { name: "连续标注" })).toBeNull();
  expect(view.onChange).not.toHaveBeenCalled();
});

it("同一按钮可局部取消固定核心词，保留其他标注并支持撤销", () => {
  const view = props({
    value: {
      version: 2,
      text: "a centre of the city",
      annotations: [
        { type: "emphasis", start: 2, end: 8, level: "core" },
        { type: "liaison", start: 0, end: 8 },
        { type: "pause", at: 8, duration_ms: 500 }
      ]
    }
  });
  render(<VoiceEditor {...view} />);
  const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
  input.setSelectionRange(4, 6);
  fireEvent.select(input);
  const core = screen.getByLabelText("标记为固定核心词");
  expect(core).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(core);
  expect(core).toHaveAttribute("aria-pressed", "false");
  expect(applied(view).annotations).toEqual(
    expect.arrayContaining([
      { type: "emphasis", start: 2, end: 4, level: "core" },
      { type: "emphasis", start: 6, end: 8, level: "core" },
      expect.objectContaining({ type: "liaison", start: 0, end: 8 }),
      { type: "pause", at: 8, duration_ms: 500 }
    ])
  );
  fireEvent.click(button("上一步"));
  expect(applied(view).annotations).toContainEqual({
    type: "emphasis",
    start: 2,
    end: 8,
    level: "core"
  });
  input.setSelectionRange(0, 0);
  fireEvent.select(input);
  input.setSelectionRange(4, 6);
  fireEvent.select(input);
  fireEvent.click(button("标记为词性提示符"));
  expect(applied(view).annotations).toEqual(
    expect.arrayContaining([
      { type: "emphasis", start: 2, end: 4, level: "core" },
      { type: "emphasis", start: 4, end: 6, level: "grammar" },
      { type: "emphasis", start: 6, end: 8, level: "core" },
      expect.objectContaining({ type: "liaison", start: 0, end: 8 }),
      { type: "pause", at: 8, duration_ms: 500 }
    ])
  );
  fireEvent.click(button("上一步"));
  expect(applied(view).annotations).toEqual(
    expect.arrayContaining([
      { type: "emphasis", start: 2, end: 8, level: "core" }
    ])
  );
});

it("选区标注按码点跨段落应用，可撤销重做；只读不能修改", () => {
  const view = props({
    value: { version: 2, text: "😀 a\njob", annotations: [] }
  });
  const { rerender } = render(<VoiceEditor {...view} />);
  const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
  input.setSelectionRange(3, 4);
  fireEvent.select(input);
  const core = screen.getByLabelText("标记为固定核心词");
  fireEvent.click(core);
  input.setSelectionRange(2, 8);
  fireEvent.select(input);
  expect(core).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(core);
  const marked = [
    { type: "emphasis", start: 2, end: 3, level: "core" },
    { type: "emphasis", start: 4, end: 7, level: "core" }
  ];
  expect(applied(view).annotations).toEqual(marked);
  expect(core).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(core);
  expect(applied(view).annotations).toEqual([]);
  fireEvent.click(button("上一步"));
  expect(applied(view).annotations).toEqual(marked);
  fireEvent.click(button("下一步"));
  expect(applied(view).annotations).toEqual([]);
  input.setSelectionRange(0, 0);
  fireEvent.select(input);
  input.setSelectionRange(3, 8);
  fireEvent.select(input);
  rerender(<VoiceEditor {...view} readOnly />);
  const calls = view.onChange.mock.calls.length;
  expect(screen.getByLabelText("标记为固定核心词")).toBeDisabled();
  expect(screen.queryByRole("button", { name: "移除选区标注" })).toBeNull();
  expect(screen.queryByRole("button", { name: "连续标注" })).toBeNull();
  fireEvent.click(screen.getByLabelText("标记为固定核心词"));
  expect(view.onChange).toHaveBeenCalledTimes(calls);
});

it("从连续停顿切到语法结构时保留键盘选中的文本", () => {
  const view = props();
  render(<VoiceEditor {...view} />);
  usePauseBrush();
  selectText(2, 8);
  fireEvent.click(document.querySelector(".tsz-ve-role-button")!);
  expect(button("标记为固定核心词")).toBeEnabled();
  fireEvent.click(button("标记为固定核心词"));
  expect(applied(view).annotations).toEqual([
    { type: "emphasis", start: 2, end: 8, level: "core" }
  ]);
});

it("语法结构先选文本再选择分类，保持旧 wire 格式并支持撤销", () => {
  const view = props({ value: { version: 2, text: "a job", annotations: [] } });
  render(<VoiceEditor {...view} />);
  const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
  input.setSelectionRange(2, 5);
  fireEvent.select(input);
  pickRole("固定核心词");
  expect(view.onChange).toHaveBeenLastCalledWith(
    expect.objectContaining({
      annotations: [{ type: "emphasis", start: 2, end: 5, level: "core" }]
    })
  );
  expect(document.querySelector(".tsz-ve-canvas")).toHaveAttribute(
    "data-brush",
    "none"
  );
  input.setSelectionRange(2, 5);
  fireEvent.select(input);
  pickRole("词性提示符");
  expect(view.onChange).toHaveBeenLastCalledWith(
    expect.objectContaining({
      annotations: [{ type: "emphasis", start: 2, end: 5, level: "grammar" }]
    })
  );
  fireEvent.click(screen.getByLabelText("上一步"));
  expect(view.onChange).toHaveBeenLastCalledWith(
    expect.objectContaining({
      annotations: [{ type: "emphasis", start: 2, end: 5, level: "core" }]
    })
  );
});

it("选区按码点标注，修改正文后不会沿用旧选区", () => {
  const view = props({
    value: { version: 2, text: "😀 a job", annotations: [] }
  });
  render(<VoiceEditor {...view} />);
  const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
  input.setSelectionRange(5, 8);
  fireEvent.select(input);
  pickRole("可替换搭配");
  expect(view.onChange).toHaveBeenLastCalledWith(
    expect.objectContaining({
      annotations: [{ type: "emphasis", start: 4, end: 7, level: "function" }]
    })
  );
  fireEvent.change(input, { target: { value: "new text" } });
  const calls = view.onChange.mock.calls.length;
  pickRole("固定核心词");
  expect(view.onChange).toHaveBeenCalledTimes(calls);
});

it("先选两个词再打开连读，选区生成端点并在确认后保存", () => {
  const view = props({ value: { version: 2, text: "a job", annotations: [] } });
  render(<VoiceEditor {...view} />);
  const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
  input.setSelectionRange(0, 5);
  fireEvent.select(input);
  useLiaisonBrush();
  expect(view.onChange).not.toHaveBeenCalled();
  fireEvent.click(button("一次性添加"));
  expect(view.onChange).toHaveBeenLastCalledWith(
    expect.objectContaining({
      annotations: [
        expect.objectContaining({ type: "liaison", start: 0, end: 5 })
      ]
    })
  );
});

describe("VoiceEditor 标注带", () => {
  it("例句选区浮层随深色外观改用浮层底色，单字选区的禁用连读仍可读", () => {
    const style = document.createElement("style");
    style.textContent = pronunciationSource;
    document.head.append(style);
    try {
      const view = props();
      render(
        <div role="dialog" data-admin-skin="apple" data-dashboard-theme="light">
          <VoiceDialog.Provider value={{ history: null, actions: null }}>
            <VoiceEditor {...view} textRole="example" />
          </VoiceDialog.Provider>
        </div>
      );
      selectText(0, 1);
      const dialog = screen.getByRole("dialog");
      const add = within(dialog).getByRole("button", { name: "添加连读" });
      const popover = add.closest(".tsz-ve-selection-popover")!;
      const background = () =>
        getComputedStyle(popover).getPropertyValue("--selection-background");
      const light = background();
      dialog.dataset.dashboardTheme = "dark";
      expect(background()).toContain("var(--ui-color-bg-raised");
      expect(add).toBeDisabled();
      expect(getComputedStyle(add).color).toBe("var(--ui-color-text-disabled)");
      expect(getComputedStyle(add).opacity).toBe("1");
      selectText(2, 8);
      expect(add).toBeEnabled();
      expect(getComputedStyle(add).color).toBe(
        "var(--ui-color-text-light-solid)"
      );
      dialog.dataset.dashboardTheme = "light";
      expect(background()).toBe(light);
      expect(view.onChange).not.toHaveBeenCalled();
    } finally {
      style.remove();
    }
  });

  it("选区浮层中的连读按钮使用浮层前景色，避免 Apple 皮肤出现白底白字", () => {
    const style = document.createElement("style");
    style.textContent = `${stylesSource}\n${interactionSource}\n${pronunciationSource}\n[data-admin-skin="apple"] .ui-btn-default { background: rgb(255 255 255); border-color: rgb(255 255 255); }`;
    document.head.append(style);
    document.body.dataset.adminSkin = "apple";
    const popover = document.createElement("div");
    popover.className = "tsz-ve-selection-popover";
    popover.innerHTML =
      '<div class="tsz-ve-ipa-selection"><div class="tsz-ve-selection-liaison"><button class="ui-btn ui-btn-default ui-btn-sm">连读起点</button></div></div>';
    document.body.append(popover);
    try {
      const button = popover.querySelector<HTMLButtonElement>(".ui-btn")!;
      const computed = getComputedStyle(button);
      expect(computed.backgroundColor).not.toBe("rgb(255, 255, 255)");
      expect(computed.borderColor).not.toBe("rgb(255, 255, 255)");
    } finally {
      style.remove();
      delete document.body.dataset.adminSkin;
      popover.remove();
    }
  });

  it("选区浮层最大宽度遵守 Radix 提供的弹窗可用宽度", () => {
    expect(pronunciationSource).toMatch(
      /\.tsz-ve-selection-popover\s*\{[^}]*max-width:\s*min\(\s*var\(--radix-popover-content-available-width/u
    );
  });

  it("选中带格式的连读文字时，弧线显示在选区背景上方且不改动内容", () => {
    const style = document.createElement("style");
    style.textContent = `${stylesSource}\n${interactionSource}`;
    document.head.append(style);
    try {
      const view = props({
        mode: "association",
        value: {
          version: 2,
          text: "for doing this",
          annotations: [
            { type: "bold", start: 4, end: 9 },
            { type: "liaison", start: 2, end: 5 }
          ]
        }
      });
      const { container } = render(<VoiceEditor {...view} />);
      selectText(0, 14);
      const selected = container.querySelector(".is-text-selected")!;
      expect(selected).not.toBeNull();
      const arcLayer = container.querySelector(".tsz-ve-arc-layer")!;
      const stackLevel = (element: Element) =>
        Number.parseInt(getComputedStyle(element).zIndex, 10) || 0;
      expect(stackLevel(arcLayer)).toBeGreaterThan(stackLevel(selected));
      expect(getComputedStyle(arcLayer).pointerEvents).toBe("none");
      expect(view.onChange).not.toHaveBeenCalled();
    } finally {
      style.remove();
    }
  });

  it.each([
    ["grammar", "body", "var(--tsz-font-words)", "18.6667px"],
    ["grammar", "definition", "var(--tsz-font-fallback)", "18.6667px"],
    ["grammar", "example", "var(--tsz-font-fallback)", "18.6667px"],
    ["spelling", "body", "var(--tsz-font-words)", "18.6667px"],
    [
      "actual-pron",
      "body",
      "var(--tsz-font-phonetics)",
      "calc(var(--ui-font-size-display) * 1.8)",
      "sɡaɪ"
    ],
    [
      "actual-pron",
      "body",
      "var(--tsz-font-phonetics)",
      "var(--ui-font-size-reading)"
    ],
    ["dict-phonetic", "body", "var(--tsz-font-phonetics)", "26px"],
    ["association", "body", "var(--tsz-font-text)", "26px"],
    ["pronunciation", "body", "var(--tsz-font-text)", "26px"]
  ] as const)(
    "%s / %s 输入层与标注层使用一致的字体和字号",
    (mode, textRole, family, size, shortText?: string) => {
      const style = document.createElement("style");
      style.textContent = stylesSource + pronunciationSource;
      document.head.append(style);
      try {
        const { container } = render(
          <VoiceEditor
            {...props({
              mode,
              textRole,
              ...(shortText && {
                value: { version: 2, text: shortText, annotations: [] }
              })
            })}
          />
        );
        for (const selector of [".tsz-ve-strip", ".tsz-ve-canvas-input"]) {
          const computed = getComputedStyle(container.querySelector(selector)!);
          expect(computed.fontFamily).toBe(family);
          expect(computed.fontSize).toBe(size);
        }
      } finally {
        style.remove();
      }
    }
  );

  it("未标注文本默认常规字重，设置分类后才加粗，清除后恢复", () => {
    const style = document.createElement("style");
    style.textContent = stylesSource;
    document.head.append(style);
    try {
      const view = props({
        value: { version: 2, text: "jobs", annotations: [] }
      });
      const mounted = render(<VoiceEditor {...view} />);
      const firstLetter = () =>
        mounted.container.querySelector<HTMLElement>(".tsz-ve-letter")!;
      expect(getComputedStyle(firstLetter()).fontWeight).toBe("400");
      expect(
        getComputedStyle(firstLetter().firstElementChild!).position
      ).not.toBe("absolute");
      for (const [level, weight] of [
        ["core", "700"],
        ["function", "700"],
        ["grammar", "400"]
      ] as const) {
        mounted.rerender(
          <VoiceEditor
            {...view}
            value={{
              version: 2,
              text: "jobs",
              annotations: [{ type: "emphasis", start: 0, end: 4, level }]
            }}
          />
        );
        expect(firstLetter()).toHaveAttribute("data-level", level);
        expect(getComputedStyle(firstLetter()).fontWeight).toBe(weight);
      }
      mounted.rerender(<VoiceEditor {...view} />);
      expect(firstLetter()).not.toHaveAttribute("data-level");
      expect(getComputedStyle(firstLetter()).fontWeight).toBe("400");
      // 未标注时输入层使用正文的常规字重，不为粗体预留宽度。
      expect(
        getComputedStyle(
          mounted.container.querySelector(".tsz-ve-canvas-input")!
        ).fontWeight
      ).toBe("400");
      for (const selector of [".tsz-ve-strip", ".tsz-ve-canvas-input"]) {
        const computed = getComputedStyle(
          mounted.container.querySelector(selector)!
        );
        expect(computed.fontKerning).toBe("none");
        expect(computed.fontVariantLigatures).toBe("none");
      }
    } finally {
      style.remove();
    }
  });
  it("把文本摊成可点的词，词缝比词少一个", () => {
    render(<VoiceEditor {...props()} />);
    expect(
      [...document.querySelectorAll(".tsz-ve-token")].map((n) => n.textContent)
    ).toEqual(["a", "centre", "of", "the", "city"]);
    expect(document.querySelectorAll(".tsz-ve-gap")).toHaveLength(4);
  });

  it("重复标记同一个词可取消固定核心词，换分类时替换原标注", () => {
    const view = props();
    render(<VoiceEditor {...view} />);

    pickRole("固定核心词");
    tapWord("centre");
    expect(wordLevels("centre")).toEqual(["core"]);

    tapWord("centre");
    expect(wordLevels("centre")).toEqual([]);

    tapWord("centre");
    expect(wordLevels("centre")).toEqual(["core"]);

    pickRole("词性提示符");
    tapWord("centre");
    // 替换而非叠加：只剩后一个分类。
    expect(wordLevels("centre")).toEqual(["grammar"]);
    expect(wordLevels("centre")).not.toContain("core");
  });

  it("每支画笔只让自己的靶子可点", () => {
    render(<VoiceEditor {...props()} />);

    // 语法结构使用正文选区，不接管鼠标为字母画笔。
    pickRole("固定核心词");
    expect(letter(0, 0)).toHaveAttribute("aria-disabled", "true");
    expect(gap(0)).toHaveAttribute("aria-disabled", "true");

    // 连读保持文本可选，不接管鼠标为字母画笔。
    fireEvent.keyDown(document.querySelector(".tsz-ve-canvas-input")!, {
      key: "Escape"
    });
    useLiaisonBrush();
    expect(word("a").tagName).toBe("SPAN");
    expect(letter(0, 0)).toHaveAttribute("aria-disabled", "true");
    expect(gap(0)).toHaveAttribute("aria-disabled", "true");

    // 停顿：认词缝，字母不可点
    usePauseBrush();
    expect(gap(0)).toHaveAttribute("aria-disabled", "false");
    expect(letter(0, 0)).toHaveAttribute("aria-disabled", "true");
  });

  it("打开微调不改旧弧，主动转换才保存碗形，撤销恢复旧偏移", () => {
    const legacy = {
      type: "liaison",
      start: 2,
      end: 7,
      start_len: 1,
      end_len: 1,
      left_offset_pct: 30
    } as const;
    const view = props({
      value: { version: 2, text: TEXT, annotations: [legacy] }
    });
    render(<VoiceEditor {...view} />);
    view.onChange.mockClear();
    fireEvent.click(button("微调连读弧"));
    expect(view.onChange).not.toHaveBeenCalled();
    fireEvent.click(button("使用推荐碗形"));
    expect(applied(view).annotations).toEqual([
      { type: "liaison", start: 2, end: 7, start_len: 1, end_len: 1, bowl: {} }
    ]);
    fireEvent.click(button("上一步"));
    expect(applied(view).annotations).toEqual([legacy]);
    expect(button("使用推荐碗形")).toBeEnabled();
  });

  it("连读默认可用：选中整段文本直接添加首尾连读", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    expect(button("一次性添加")).toBeDisabled();
    selectText(7, 10);
    fireEvent.click(button("一次性添加"));
    expect(applied(view).annotations).toEqual([
      { type: "liaison", bowl: {}, start: 7, end: 10, start_len: 1, end_len: 1 }
    ]);
  });

  it("先选起点再选终点，点终点立即成线并保留多字母宽度", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    selectText(6, 8);
    fireEvent.click(button("连读起点"));
    expect(view.onChange).not.toHaveBeenCalled();
    expect(screen.getByText("起点「re」，请选中终点文字")).toBeInTheDocument();
    selectText(9, 11);
    fireEvent.click(button("连读终点"));
    expect(applied(view).annotations).toEqual([
      { type: "liaison", bowl: {}, start: 6, end: 11, start_len: 2, end_len: 2 }
    ]);
  });

  it("选择另一个起点会替换未完成的起点", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    selectText(2, 6);
    fireEvent.click(button("连读起点"));
    selectText(4, 5);
    fireEvent.click(button("连读起点"));
    selectText(9, 10);
    fireEvent.click(button("连读终点"));
    expect(applied(view).annotations).toEqual([
      { type: "liaison", bowl: {}, start: 4, end: 10, start_len: 1, end_len: 1 }
    ]);
  });

  it("一端可以横跨空格盖住相邻两个词", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    connect(6, 12, 4);
    expect(applied(view).annotations).toEqual([
      { type: "liaison", bowl: {}, start: 6, end: 13, start_len: 4, end_len: 1 }
    ]);
  });

  it("选起点不会保存半条连读", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    selectText(2, 4);
    fireEvent.click(button("连读起点"));
    expect(view.onChange).not.toHaveBeenCalled();
    selectText(0, 0);
    expect(button("连读终点")).toBeDisabled();
  });

  it.each([false, true])(
    "同词 part-time 的两个 t 可以连接并保存回显，反向选择=%s",
    (reverse) => {
      const view = props({
        value: { version: 2, text: "part-time", annotations: [] }
      });
      const mounted = render(<VoiceEditor {...view} />);
      connect(reverse ? 5 : 3, reverse ? 3 : 5);
      const saved = applied(view);
      expect(saved.annotations).toEqual([
        {
          type: "liaison",
          bowl: {},
          start: 3,
          end: 6,
          start_len: 1,
          end_len: 1
        }
      ]);
      mounted.unmount();
      const reopened = props({ value: saved });
      render(<VoiceEditor {...reopened} />);
      connect(3, 5);
      expect(applied(reopened).annotations).toEqual([]);
    }
  );

  it("语法结构与连读共用选区，不需要切换画笔", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    selectText(2, 8);
    expect(
      document.querySelector(".tsz-ve-selection-status")
    ).toHaveTextContent("centre");
    fireEvent.click(button("标记为固定核心词"));
    fireEvent.click(button("一次性添加"));
    expect(applied(view).annotations).toEqual(
      expect.arrayContaining([
        { type: "emphasis", start: 2, end: 8, level: "core" },
        {
          type: "liaison",
          bowl: {},
          start: 2,
          end: 8,
          start_len: 1,
          end_len: 1
        }
      ])
    );
    fireEvent.click(button("标记为词性提示符"));
    expect(applied(view).annotations).toEqual(
      expect.arrayContaining([
        { type: "emphasis", start: 2, end: 8, level: "grammar" },
        {
          type: "liaison",
          bowl: {},
          start: 2,
          end: 8,
          start_len: 1,
          end_len: 1
        }
      ])
    );
  });

  it("连读可跨越任意距离，不限相邻词", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    useLiaisonBrush();

    connect(0, 19);

    expect(applied(view).annotations).toEqual([
      {
        type: "liaison",
        bowl: {},
        start: 0,
        end: 20,
        start_len: 1,
        end_len: 1
      }
    ]);
  });

  it("取消起点或改文本会清空连读草稿", () => {
    render(<VoiceEditor {...props()} />);
    selectText(0, 1);
    fireEvent.click(button("连读起点"));
    fireEvent.click(button("取消起点"));
    expect(button("连读终点")).toBeDisabled();
    selectText(0, 1);
    fireEvent.click(button("连读起点"));
    fireEvent.change(screen.getByLabelText("语音编辑器"), {
      target: { value: "a centre of the town" }
    });
    selectText(2, 3);
    expect(button("连读终点")).toBeDisabled();
  });

  it("停顿画笔按所选时长落到词缝上", () => {
    const view = props();
    render(<VoiceEditor {...view} />);

    usePauseBrush();
    fireEvent.mouseDown(gap(1));
    // 记号绘在词缝下方且 aria-hidden，可及信息走 aria-label
    expect(gap(1).querySelector(".tsz-ve-gap-pause")).not.toBeNull();
    expect(gap(1)).toHaveAttribute(
      "aria-label",
      expect.stringContaining("停顿 500ms")
    );

    expect(applied(view).annotations).toEqual([
      { type: "pause", at: 8, duration_ms: 500 }
    ]);
  });

  it("选中停顿并选择时长后，工具栏回显当前画笔", () => {
    const view = props();
    render(<VoiceEditor {...view} />);

    // 从停顿开关选时长，再点词缝添加。
    pickPause("2s");
    // 选完就收起面板，当前时长直接写在工具栏按钮上
    expect(
      document.querySelector(".tsz-ve-pause-button")!.textContent
    ).toContain("2s");
    usePauseBrush();
    expect(button("停顿 2 秒")).toHaveAttribute("aria-pressed", "true");

    fireEvent.mouseDown(gap(1));
    expect(applied(view).annotations).toEqual([
      { type: "pause", at: 8, duration_ms: 2000 }
    ]);
  });

  it("自定义时长在工具栏和输入框提示中回显", () => {
    render(<VoiceEditor {...props()} />);
    usePauseBrush();
    const input = screen.getByLabelText("自定义停顿秒");
    fireEvent.change(input, { target: { value: "0.75" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(
      document.querySelector(".tsz-ve-pause-button")!.textContent
    ).toContain("750ms");
    usePauseBrush();
    expect(screen.getByLabelText("自定义停顿秒")).toHaveAttribute(
      "placeholder",
      "0.75"
    );
  });

  it("自定义停顿以秒输入，以整数毫秒保存到词缝上", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    usePauseBrush();
    const input = screen.getByLabelText("自定义停顿秒");
    fireEvent.change(input, { target: { value: "0.75" } });
    fireEvent.keyDown(input, { key: "Enter" });

    fireEvent.mouseDown(gap(1));
    expect(applied(view).annotations).toEqual([
      { type: "pause", at: 8, duration_ms: 750 }
    ]);
  });

  it("拒绝越界、非整数与空的自定义停顿", () => {
    render(<VoiceEditor {...props()} />);
    usePauseBrush();
    const input = screen.getByLabelText("自定义停顿秒");

    for (const value of ["", "0", "6", "0.0005", "abc"]) {
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key: "Enter" });
      expect(screen.getByText(/停顿时长必须是/)).toBeVisible();
    }

    // 被拒绝后画笔仍停在原来的预设上
    fireEvent.mouseDown(gap(1));
    expect(gap(1)).toHaveAttribute(
      "aria-label",
      expect.stringContaining("停顿 500ms")
    );
  });

  it("拖过一段字母松手整段上色，落盘是一条 emphasis；拖过几个词则连空格一起", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    pickRole("固定核心词");

    dragWords("centre", "the");
    // centre(2-8) of(9-11) the(12-15)：一条区间，含中间的空格
    expect(applied(view).annotations).toEqual([
      { type: "emphasis", start: 2, end: 15, level: "core" }
    ]);
    // 区间内每个字母都上色，区间外的不动；标记只改字色，词缝不带任何类
    expect(letter(1, 0)).toHaveClass("is-core");
    expect(letter(2, 0)).toHaveClass("is-core");
    expect(letter(3, 2)).toHaveClass("is-core");
    expect(letter(4, 0)).not.toHaveClass("is-core");
    expect(gap(1).className).toBe("tsz-ve-gap");
  });

  it("粒度到字母：只给 centre 的 re 标词性提示符，其余字母不受影响", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    pickRole("词性提示符");
    dragLetters(letter(1, 4), letter(1, 5));
    expect(applied(view).annotations).toEqual([
      { type: "emphasis", start: 6, end: 8, level: "grammar" }
    ]);
    expect(letter(1, 3)).not.toHaveAttribute("data-level");
    expect(letter(1, 4)).toHaveAttribute("data-level", "grammar");

    // 同一个词里再给 cent 标固定核心词：词内两种颜色并存
    pickRole("固定核心词");
    dragLetters(letter(1, 0), letter(1, 3));
    expect(applied(view).annotations).toEqual([
      { type: "emphasis", start: 2, end: 6, level: "core" },
      { type: "emphasis", start: 6, end: 8, level: "grammar" }
    ]);
    expect(wordLevels("centre")).toEqual(["core", "grammar"]);
  });

  it("拖过换行的区间按行各自上色，不会让编辑器进入「不保存」", () => {
    const view = props({
      value: { version: 2, text: "a centre\nof the city", annotations: [] }
    });
    render(<VoiceEditor {...view} />);
    pickRole("固定核心词");
    dragLetters(letter(1, 0), letter(2, 1)); // centre → of，中间隔着换行
    expect(applied(view).annotations).toEqual([
      { type: "emphasis", start: 2, end: 8, level: "core" },
      { type: "emphasis", start: 9, end: 11, level: "core" }
    ]);
    expect(screen.queryByText(/不会被保存/)).toBeNull();
  });

  it("与音标区间交叉的语法结构落笔被当场拒掉并说明，而不是让编辑器停止回写", () => {
    const view = props({
      value: {
        version: 2,
        text: TEXT,
        annotations: [
          {
            type: "phoneme",
            start: 2,
            end: 8,
            alphabet: "ipa",
            phoneme: "ˈsentə"
          }
        ]
      }
    });
    render(<VoiceEditor {...view} />);
    pickRole("词性提示符");
    dragLetters(letter(1, 4), letter(1, 5)); // 只标 centre 的 re，与音标交叉
    expect(view.onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/IPA/)).toBeInTheDocument();
    expect(screen.queryByText(/不会被保存/)).toBeNull();

    // 完整覆盖音标区间则允许
    dragLetters(letter(1, 0), letter(1, 5));
    expect(applied(view).annotations).toEqual(
      expect.arrayContaining([
        { type: "emphasis", start: 2, end: 8, level: "grammar" }
      ])
    );
  });

  it("拖选压到已有颜色时按当前笔统一改色，一个字母只属于一种分类", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    pickRole("固定核心词");
    tapWord("the");
    pickRole("可替换搭配");
    dragWords("centre", "the");
    expect(applied(view).annotations).toEqual([
      { type: "emphasis", start: 2, end: 15, level: "function" }
    ]);
  });

  it("清空标注后所有标记归零", () => {
    const view = props();
    render(<VoiceEditor {...view} />);

    pickRole("固定核心词");
    tapWord("a");
    tapWord("the");
    expect(wordLevels("a")).toEqual(["core"]);

    fireEvent.click(button("清空标注"));
    expect(wordLevels("a")).not.toContain("core");
    expect(wordLevels("the")).not.toContain("core");

    expect(applied(view).annotations).toEqual([]);
  });

  it("空的语法结构显示句型示例并禁用标注", () => {
    render(
      <VoiceEditor
        {...props({ value: { version: 2, text: "", annotations: [] } })}
      />
    );
    expect(screen.getByLabelText("语音编辑器")).toHaveAttribute(
      "placeholder",
      expect.stringMatching(/\([a-z]+\)/u)
    );
    openRoles();
    expect(button("标记为固定核心词")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "连续标注" })).toBeNull();
  });
});

describe("VoiceEditor 文本与落盘", () => {
  it("改写某个词会连同它的标注一起丢弃，未动的词保留", () => {
    const view = props();
    render(<VoiceEditor {...view} />);

    pickRole("固定核心词");
    tapWord("a");
    tapWord("centre");

    fireEvent.change(screen.getByLabelText("语音编辑器"), {
      target: { value: "a middle of the city" }
    });

    expect(wordLevels("a")).toEqual(["core"]);
    expect(wordLevels("middle")).not.toContain("core");
  });

  it("落盘时把词标注折算成该词的码点区间", () => {
    const view = props();
    render(<VoiceEditor {...view} />);

    pickRole("固定核心词");
    tapWord("centre");

    expect(applied(view).annotations).toEqual([
      { type: "emphasis", start: 2, end: 8, level: "core" }
    ]);
  });

  it("载入既有标注并还原到对应的词上", () => {
    const value: RichTextV2 = {
      version: 2,
      text: TEXT,
      annotations: [{ type: "emphasis", start: 2, end: 8, level: "core" }]
    };
    render(<VoiceEditor {...props({ value })} />);
    expect(wordLevels("centre")).toEqual(["core"]);
  });

  it("上一步 / 下一步能回退和重放标注", () => {
    const view = props();
    render(<VoiceEditor {...view} />);

    pickRole("固定核心词");
    // 初始无历史，两个按钮都不可用
    expect(button("上一步")).toBeDisabled();
    expect(button("下一步")).toBeDisabled();

    tapWord("centre");
    expect(wordLevels("centre")).toEqual(["core"]);
    expect(button("上一步")).toBeEnabled();

    fireEvent.click(button("上一步"));
    expect(wordLevels("centre")).not.toContain("core");
    expect(button("下一步")).toBeEnabled();

    fireEvent.click(button("下一步"));
    expect(wordLevels("centre")).toEqual(["core"]);
  });

  it("撤销把文本和标注一起回退，两者不会各退各的", () => {
    render(<VoiceEditor {...props()} />);

    pickRole("固定核心词");
    tapWord("centre");

    // 改写 centre：它的标注应随之消失
    fireEvent.change(screen.getByLabelText("语音编辑器"), {
      target: { value: "a middle of the city" }
    });
    expect(wordLevels("middle")).not.toContain("core");

    fireEvent.click(button("上一步"));
    expect(screen.getByLabelText("语音编辑器")).toHaveValue(TEXT);
    expect(wordLevels("centre")).toEqual(["core"]);
  });

  it("新的改动会清掉重做栈", () => {
    render(<VoiceEditor {...props()} />);

    pickRole("固定核心词");
    tapWord("centre");
    fireEvent.click(button("上一步"));
    expect(button("下一步")).toBeEnabled();

    tapWord("the");
    expect(button("下一步")).toBeDisabled();
  });

  it("标注一落就实时抛给宿主，不必再点应用", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    expect(view.onChange).not.toHaveBeenCalled();

    pickRole("固定核心词");
    tapWord("centre");
    expect(view.onChange).toHaveBeenCalled();
    expect(applied(view).annotations).toEqual([
      { type: "emphasis", start: 2, end: 8, level: "core" }
    ]);
  });

  it("父组件把抛上去的值回灌下来时，不重置画笔与撤销栈", () => {
    // 受控内联最容易出错的地方：自己 → 父 → 自己的回路会被当成外部改动。
    const view = props();
    const { rerender } = render(<VoiceEditor {...view} />);

    pickRole("词性提示符");
    tapWord("centre");
    const emitted = applied(view);
    expect(button("上一步")).toBeEnabled();

    // 父组件把刚收到的值原样灌回来
    rerender(<VoiceEditor {...view} value={emitted} />);

    expect(button("上一步")).toBeEnabled();
    expect(
      document.querySelector(".tsz-ve-role-button")!.getAttribute("aria-label")
    ).toBe("语法结构 词性提示符");
    expect(wordLevels("centre")).toEqual(["grammar"]);
  });

  it("外部换了一份新值时，才重新灌入并清掉历史", () => {
    const view = props();
    const { rerender } = render(<VoiceEditor {...view} />);
    pickRole("固定核心词");
    tapWord("centre");
    expect(button("上一步")).toBeEnabled();

    rerender(
      <VoiceEditor
        {...view}
        value={{ version: 2, text: "a different line", annotations: [] }}
      />
    );

    expect(button("上一步")).toBeDisabled();
    expect(word("different")).toBeInTheDocument();
  });

  /*
   * 两层对齐的根不变量：下层渲染出来的字符必须和 textarea 里的文本**逐字相同**。
   * 少一个空格、吞掉一段空白，光标就会和字错开——而这类错位在 jsdom 里看不出
   * 排版，只能靠比对文本本身来守。
   */
  it.each([
    ["普通句子", "a centre of the city"],
    ["前导与尾随空白", "  a centre  "],
    ["词间多个空格", "a   centre    of the  city"],
    ["换行", "first line\nsecond line"],
    ["超长单词", "pneumonoultramicroscopicsilicovolcanoconiosis is long"],
    ["代理对与重音符", "café 🎧 naïve résumé"],
    ["纯空白", "   "],
    ["空文本", ""]
  ])("标注层渲染的字符与文本框完全一致：%s", (_name, text) => {
    render(
      <VoiceEditor
        {...props({ value: { version: 2, text, annotations: [] } })}
      />
    );
    const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
    expect(input.value).toBe(text);
    expect(document.querySelector(".tsz-ve-strip")!.textContent).toBe(text);
  });

  /*
   * 内联受控最危险的一条：人还没动手，编辑器就把宿主的数据改了。
   * annotationsToMarks → marksToAnnotations 的往返不是恒等（跨词 emphasis 会被
   * 拆成逐词、认不出的 liaison 会被丢），一旦把这份「整理」当成用户改动抛出去，
   * 打开页面即改写历史标注、表单立刻变脏。
   */
  it.each([
    [
      "跨词 emphasis 不被拆开抛回",
      {
        version: 2,
        text: "the cat sat",
        annotations: [{ type: "emphasis", start: 0, end: 7, level: "core" }]
      }
    ],
    [
      "v1 连读不被丢掉抛回",
      { version: 1, text: "hello world", spans: [], liaisons: [4] }
    ],
    ["干净 v2", { version: 2, text: "the cat", annotations: [] }]
  ])("挂载不改写宿主数据：%s", (_name, value) => {
    const view = props({ value });
    render(<VoiceEditor {...view} />);
    expect(view.onChange).not.toHaveBeenCalled();
  });

  it("读不出的历史标注只降级保留正文，不把整页炸掉", () => {
    // 越界的 liaison：migrate 后区间落在正文外，normalize 会 throw。
    // 内联后每条例句都挂一份编辑器，一条坏数据不能白屏整个第 3 步。
    const view = props({
      value: { version: 1, text: "hello", spans: [], liaisons: [4] }
    });
    expect(() => render(<VoiceEditor {...view} />)).not.toThrow();

    expect(screen.getByLabelText("语音编辑器")).toHaveValue("hello");
    expect(screen.getByText(/原有标注读不出来/)).toBeInTheDocument();
    // 降级不等于替宿主做主：没得到用户指令前不回写
    expect(view.onChange).not.toHaveBeenCalled();
  });

  it("在已连读的两词之间敲回车，连读被撤掉而不是卡住回写", () => {
    // wire 不接受跨换行的标注。若把这条连读留着，本地就折算不出合法 wire，
    // 之后**所有**文本改动都会静默停止回写：用户看着新文本，表单存的是旧的。
    const view = props();
    render(<VoiceEditor {...view} />);
    useLiaisonBrush();
    connect(7, 9);
    expect(applied(view).annotations).toHaveLength(1);

    fireEvent.change(screen.getByLabelText("语音编辑器"), {
      target: { value: "a centre\nof the city" }
    });

    expect(applied(view).text).toBe(TEXT);
    expect(applied(view).annotations).toHaveLength(1);
    fireEvent.click(button("确认修改"));
    expect(applied(view).text).toBe("a centre\nof the city");
    expect(applied(view).annotations).toEqual([]);

    // 回写没被卡住：继续改还能继续抛出去
    fireEvent.change(screen.getByLabelText("语音编辑器"), {
      target: { value: "a centre\nof the town" }
    });
    expect(applied(view).text).toBe("a centre\nof the town");
  });

  it("跨换行的连读在添加时就被挡掉，并说明原因", () => {
    const view = props({
      value: { version: 2, text: "a centre\nof the city", annotations: [] }
    });
    render(<VoiceEditor {...view} />);
    useLiaisonBrush();
    connect(7, 9);

    expect(screen.getByText(/连读不能跨越换行/)).toBeInTheDocument();
    expect(view.onChange).not.toHaveBeenCalled();
  });

  it("连读链 pick‿it‿up 落盘是两条弧，不会被并成一条长弧", () => {
    // 两条首尾相接的连读曾被 normalize 合并成 [3,9)，屏幕上两道弧、数据里一条，
    // 重新载入就变成 pick→up 一道错弧。连读链正是最常见的用法。
    const view = props({
      value: { version: 2, text: "pick it up", annotations: [] }
    });
    render(<VoiceEditor {...view} />);
    useLiaisonBrush();

    connect(3, 5);
    connect(6, 8);

    expect(applied(view).annotations).toEqual([
      {
        type: "liaison",
        bowl: {},
        start: 3,
        end: 6,
        start_len: 1,
        end_len: 1
      },
      {
        type: "liaison",
        bowl: {},
        start: 6,
        end: 9,
        start_len: 1,
        end_len: 1
      }
    ]);
  });

  function renderPronunciationArc(travelX = 0) {
    const pose = prepareBowl(
      { x: 5, tipY: 16, travelX },
      { x: 60, tipY: 16, travelX },
      18,
      15,
      [],
      3,
      1
    );
    const initial = { curve_pct: 20, right_tip_pct: 30 };
    const { d, view: tips } = pose(initial);
    vi.spyOn(liaisonArcMeasurement, "useLiaisonArcs").mockReturnValue({
      arcs: [{ index: 0, key: "0", d, pose, tips }],
      strokeWidth: 1
    });
    const mark = {
      type: "liaison" as const,
      start: 0,
      end: 4,
      start_len: 1,
      end_len: 1,
      bowl: initial
    };
    const view = props({
      mode: "actual-pron",
      value: { version: 2, text: "sɡaɪ", annotations: [mark] }
    });
    const { container } = render(<VoiceEditor {...view} />);
    fireEvent.mouseDown(container.querySelector(".tsz-ve-arc-hit")!);
    return { container, view, mark, initial };
  }

  it("左端横拖、步进和数值输入独立于右端，取消与撤销恢复前一次位置", () => {
    const { container, view, mark, initial } = renderPronunciationArc(10);
    fireEvent.click(screen.getByRole("radio", { name: "左右调整" }));
    fireEvent.click(screen.getByRole("radio", { name: "右端水平" }));
    fireEvent.click(button("右端点右移"));
    const grip = container.querySelector<SVGCircleElement>(
      '.tsz-ve-ipa-grip[data-target="left_tip_pct"]'
    )!;
    grip.setPointerCapture = vi.fn();
    const drag = () => {
      fireEvent.pointerDown(grip, {
        button: 0,
        pointerId: 3,
        clientX: 5,
        clientY: 16
      });
      fireEvent.pointerMove(grip, { pointerId: 3, clientX: 2, clientY: 17 });
    };
    drag();
    fireEvent.pointerCancel(grip, { pointerId: 3 });
    expect(view.onChange).toHaveBeenCalledOnce();
    drag();
    fireEvent.pointerUp(grip, { pointerId: 3 });
    const at = (left_tip_x_pct: number) => [
      { ...mark, bowl: { ...initial, left_tip_x_pct, right_tip_x_pct: 5 } }
    ];
    expect(applied(view).annotations).toEqual(at(-30));
    fireEvent.click(screen.getByRole("radio", { name: "左右调整" }));
    fireEvent.click(screen.getByRole("radio", { name: "左端水平" }));
    fireEvent.click(button("左端点右移"));
    expect(applied(view).annotations).toEqual(at(-25));
    const offset = screen.getByLabelText("左端点水平偏移百分比");
    fireEvent.change(offset, { target: { value: "75" } });
    fireEvent.keyDown(offset, { key: "Enter" });
    expect(applied(view).annotations).toEqual(at(75));
    fireEvent.click(button("上一步"));
    expect(applied(view).annotations).toEqual(at(-25));
    fireEvent.click(button("恢复推荐"));
    expect(applied(view).annotations).toEqual([
      { ...mark, bowl: { left_tip_pct: -100, right_tip_pct: -100 } }
    ]);
  });

  it("横拖右端点锁定水平方向，支持撤销、方向键和恢复推荐", () => {
    const { container, view, mark, initial } = renderPronunciationArc(10);
    fireEvent.click(screen.getByRole("radio", { name: "左右调整" }));
    fireEvent.click(screen.getByRole("radio", { name: "右端水平" }));
    const grip = container.querySelector<SVGCircleElement>(
      '.tsz-ve-ipa-grip[data-target="right_tip_pct"]'
    )!;
    grip.setPointerCapture = vi.fn();
    fireEvent.pointerDown(grip, {
      button: 0,
      pointerId: 2,
      clientX: 60,
      clientY: 16
    });
    fireEvent.pointerMove(grip, { pointerId: 2, clientX: 64, clientY: 15 });
    expect(view.onChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(grip, { pointerId: 2 });
    expect(applied(view).annotations).toEqual([
      { ...mark, bowl: { ...initial, right_tip_x_pct: 40 } }
    ]);
    fireEvent.click(button("上一步"));
    expect(applied(view).annotations).toEqual([mark]);
    fireEvent.click(screen.getByRole("radio", { name: "左右调整" }));
    fireEvent.click(screen.getByRole("radio", { name: "右端水平" }));
    fireEvent.keyDown(screen.getByRole("slider", { name: "右端水平" }), {
      key: "Home"
    });
    expect(applied(view).annotations).toEqual([
      { ...mark, bowl: { ...initial, right_tip_x_pct: -100 } }
    ]);
    fireEvent.click(button("恢复推荐"));
    expect(applied(view).annotations).toEqual([
      { ...mark, bowl: { left_tip_pct: -100, right_tip_pct: -100 } }
    ]);
  });

  it("弧顶横拖只调整水平偏移，支持一步撤销和方向键微调", () => {
    const { container, view, mark, initial } = renderPronunciationArc();
    fireEvent.click(screen.getByRole("radio", { name: "左右调整" }));
    fireEvent.click(screen.getByRole("radio", { name: "弧顶" }));
    const handle = container.querySelector<SVGCircleElement>(
      '.tsz-ve-ipa-grip[data-target="curve_pct"]'
    )!;
    handle.setPointerCapture = vi.fn();
    fireEvent.pointerDown(handle, {
      button: 0,
      pointerId: 1,
      clientX: 40,
      clientY: 20
    });
    fireEvent.pointerMove(handle, {
      pointerId: 1,
      clientX: 31.75,
      clientY: 21
    });
    expect(view.onChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(applied(view).annotations).toEqual([
      { ...mark, bowl: { ...initial, apex_pct: -50 } }
    ]);
    fireEvent.click(button("上一步"));
    expect(applied(view).annotations).toEqual([mark]);
    fireEvent.click(button("弧顶右移"));
    expect(applied(view).annotations).toEqual([
      { ...mark, bowl: { ...initial, apex_pct: 5 } }
    ]);
    fireEvent.keyDown(screen.getByRole("slider", { name: "弧顶" }), {
      key: "Home"
    });
    expect(applied(view).annotations).toEqual([
      { ...mark, bowl: { ...initial, apex_pct: -100 } }
    ]);
    fireEvent.click(button("恢复推荐"));
    expect(applied(view).annotations).toEqual([
      { ...mark, bowl: { left_tip_pct: -100, right_tip_pct: -100 } }
    ]);
  });

  it("实际发音连读调节按钮打开 Popover 并保持编辑器可用", async () => {
    const { container } = renderPronunciationArc();
    const trigger = button("微调连读弧");

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await waitFor(() =>
      expect(
        document.querySelector(".tsz-ve-pop-overlay .tsz-ve-precision")
      ).toBeInTheDocument()
    );
    expect(document.querySelector(".tsz-ve-precision-popover")).toHaveAttribute(
      "data-side",
      "bottom"
    );
    expect(
      document.querySelectorAll(".tsz-ve-precision-popover [role=slider]")
    ).toHaveLength(1);
    expect(
      document.querySelector(
        ".tsz-ve-precision-popover [role=slider][aria-label='整弧']"
      )
    ).toBeInTheDocument();
    expect(container.querySelector(".tsz-ve-editor")).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("slider", { name: "整弧" }), {
      key: "Escape"
    });
    await waitFor(() =>
      expect(
        document.querySelector(".tsz-ve-pop-overlay .tsz-ve-precision")
      ).not.toBeInTheDocument()
    );
    expect(screen.getByRole("button", { name: "微调连读弧" })).toHaveFocus();

    const closedTrigger = screen.getByRole("button", { name: "微调连读弧" });
    fireEvent.click(closedTrigger);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "微调连读弧" })
      ).toHaveAttribute("aria-expanded", "true")
    );
  });

  it("实际发音连读调节 Popover Esc 关闭后焦点回到调整按钮", async () => {
    renderPronunciationArc();

    fireEvent.keyDown(screen.getByRole("slider", { name: "整弧" }), {
      key: "Escape"
    });

    await waitFor(() =>
      expect(
        document.querySelector(".tsz-ve-pop-overlay .tsz-ve-precision")
      ).not.toBeInTheDocument()
    );
    expect(screen.getByRole("button", { name: "微调连读弧" })).toHaveFocus();
  });

  it("实际发音连读调节完成后关闭 Popover 并回到调整按钮", async () => {
    renderPronunciationArc();
    fireEvent.click(button("完成"));

    await waitFor(() =>
      expect(
        document.querySelector(".tsz-ve-pop-overlay .tsz-ve-precision")
      ).not.toBeInTheDocument()
    );
    expect(screen.getByRole("button", { name: "微调连读弧" })).toHaveFocus();
  });

  it("实际发音连读调节打开后把焦点送入浮层并支持键盘操作", async () => {
    renderPronunciationArc();
    fireEvent.keyDown(screen.getByRole("slider", { name: "整弧" }), {
      key: "Escape"
    });
    const trigger = await screen.findByRole("button", { name: "微调连读弧" });
    trigger.focus();
    fireEvent.click(trigger);

    await waitFor(() => {
      expect(document.activeElement).toBeInstanceOf(HTMLInputElement);
      expect(
        document.activeElement?.closest(".tsz-ve-precision-popover")
      ).not.toBeNull();
    });
  });

  it("实际发音连读调节输入草稿按 Esc 取消而不提交", async () => {
    const { view } = renderPronunciationArc();
    const input = screen.getByRole("textbox", { name: "整弧调整百分比" });
    fireEvent.change(input, { target: { value: "10" } });
    expect(input).toHaveValue("10");
    fireEvent.keyDown(input, { key: "Escape" });

    await waitFor(() =>
      expect(
        document.querySelector(".tsz-ve-pop-overlay .tsz-ve-precision")
      ).toBeInTheDocument()
    );
    expect(view.onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "整弧调整百分比" })).toHaveValue(
      "20"
    );
    fireEvent.blur(input);
    expect(view.onChange).not.toHaveBeenCalled();
  });

  it("实际发音连读调节拖动端点时保持 Popover 打开", async () => {
    const { container, view } = renderPronunciationArc();
    const grip = container.querySelector<SVGCircleElement>(
      '.tsz-ve-ipa-grip[data-target="left_tip_pct"]'
    )!;
    grip.setPointerCapture = vi.fn();

    fireEvent.pointerDown(grip, {
      button: 0,
      pointerId: 7,
      clientX: 5,
      clientY: 20
    });
    fireEvent.pointerMove(grip, {
      pointerId: 7,
      clientX: 5,
      clientY: 18
    });
    fireEvent.pointerUp(grip, { pointerId: 7 });

    expect(
      document.querySelector(".tsz-ve-pop-overlay .tsz-ve-precision")
    ).toBeInTheDocument();
    expect(view.onChange).toHaveBeenCalledOnce();
  });

  it("实际发音恢复推荐后保持 Popover 打开", async () => {
    renderPronunciationArc();
    fireEvent.click(screen.getByRole("button", { name: "恢复推荐" }));

    await waitFor(() =>
      expect(
        document.querySelector(".tsz-ve-pop-overlay .tsz-ve-precision")
      ).toBeInTheDocument()
    );
  });

  it("实际发音连读调节 Esc 不会继续关闭外层编辑器", async () => {
    const outerKeyDown = vi.fn();
    document.addEventListener("keydown", outerKeyDown);
    try {
      renderPronunciationArc();
      fireEvent.keyDown(screen.getByRole("slider", { name: "整弧" }), {
        key: "Escape"
      });

      await waitFor(() =>
        expect(
          document.querySelector(".tsz-ve-pop-overlay .tsz-ve-precision")
        ).not.toBeInTheDocument()
      );
      expect(outerKeyDown).not.toHaveBeenCalled();
      expect(document.querySelector(".tsz-ve-editor")).toBeInTheDocument();
    } finally {
      document.removeEventListener("keydown", outerKeyDown);
    }
  });
  it("实际发音连读调节外部点击关闭后焦点回到触发按钮", async () => {
    renderPronunciationArc();
    const trigger = screen.getByRole("button", { name: "微调连读弧" });
    fireEvent.pointerDown(screen.getByLabelText("语音编辑器"), {
      button: 0,
      pointerType: "mouse"
    });

    await waitFor(() =>
      expect(
        document.querySelector(".tsz-ve-pop-overlay .tsz-ve-precision")
      ).not.toBeInTheDocument()
    );
    expect(screen.getByRole("button", { name: "微调连读弧" })).toHaveFocus();
    expect(trigger).toBeInTheDocument();
  });
  it("实际发音拖动端点只在松手时提交，取消和撤销保留其余调整", () => {
    const { container, view, mark, initial } = renderPronunciationArc();
    const left = container.querySelector<SVGCircleElement>(
      '.tsz-ve-ipa-grip[data-target="left_tip_pct"]'
    )!;
    left.setPointerCapture = vi.fn();
    const drag = () => {
      fireEvent.pointerDown(left, { button: 0, pointerId: 1, clientY: 20 });
      fireEvent.pointerMove(left, { pointerId: 1, clientY: 19 });
      fireEvent.pointerMove(left, { pointerId: 1, clientY: 16.4 });
    };
    drag();
    expect(screen.getByLabelText("左端点位移（像素）")).toHaveValue("3.6");
    fireEvent.pointerCancel(left, { pointerId: 1 });
    expect(screen.getByLabelText("左端点位移（像素）")).toHaveValue("0");
    drag();
    expect(view.onChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(left, { pointerId: 1 });
    expect(view.onChange).toHaveBeenCalledOnce();
    expect(applied(view).annotations).toEqual([
      { ...mark, bowl: { ...initial, left_tip_pct: 50 } }
    ]);
    fireEvent.click(button("上一步"));
    expect(applied(view).annotations).toEqual([mark]);
  });

  it("画布切换连读弧或端点前提交输入，且能够撤销单个端点的调整", () => {
    const pose = prepareBowl(
      { x: 5, tipY: 16 },
      { x: 60, tipY: 16 },
      18,
      15,
      [],
      3,
      1
    );
    const tips = pose({}).view;
    vi.spyOn(liaisonArcMeasurement, "useLiaisonArcs").mockReturnValue({
      arcs: [0, 1].map((index) => ({
        index,
        key: String(index),
        d: "M0 0 Q20 20 40 0",
        pose,
        tips
      })),
      strokeWidth: 1
    });
    const first = {
      type: "liaison",
      start: 3,
      end: 6,
      start_len: 1,
      end_len: 1,
      bowl: {}
    };
    const second = {
      type: "liaison",
      start: 6,
      end: 9,
      start_len: 1,
      end_len: 1,
      bowl: { curve_pct: 16 }
    };
    const view = props({
      mode: "actual-pron",
      value: { version: 2, text: "pick it up", annotations: [first, second] }
    });
    const { container } = render(<VoiceEditor {...view} />);
    const input = () => screen.getByRole("textbox", { name: "整弧调整百分比" });

    fireEvent.click(button("微调连读弧"));
    act(() => input().focus());
    fireEvent.change(input(), { target: { value: "-68" } });
    const secondArc = container.querySelectorAll(".tsz-ve-arc-hit")[1]!;
    expect(fireEvent.mouseDown(secondArc)).toBe(false);
    expect(input()).toHaveValue("16");
    expect(view.onChange).toHaveBeenCalledOnce();
    expect(applied(view).annotations).toMatchObject([
      { ...first, bowl: { curve_pct: -68 } },
      second
    ]);

    act(() => input().focus());
    fireEvent.change(input(), { target: { value: "24" } });
    fireEvent.mouseDown(container.querySelector('[data-arc-end="left"]')!);
    expect(screen.getByRole("slider", { name: "左端点" })).toBeInTheDocument();
    expect(view.onChange).toHaveBeenCalledTimes(2);
    expect(applied(view).annotations).toMatchObject([
      { ...first, bowl: { curve_pct: -68 } },
      { ...second, bowl: { curve_pct: 24 } }
    ]);

    const left = screen.getByRole("textbox", { name: "左端点位移（像素）" });
    act(() => left.focus());
    fireEvent.change(left, { target: { value: "-1.5" } });
    fireEvent.mouseDown(container.querySelector('[data-arc-end="right"]')!);
    const right = screen.getByRole("textbox", { name: "右端点位移（像素）" });
    expect(right).toHaveValue("0");
    expect(applied(view).annotations).toEqual([
      { ...first, bowl: { curve_pct: -68 } },
      { ...second, bowl: { curve_pct: 24, left_tip_pct: -60 } }
    ]);

    act(() => right.focus());
    fireEvent.change(right, { target: { value: "3.6" } });
    fireEvent.mouseDown(container.querySelectorAll(".tsz-ve-arc-hit")[0]!);
    expect(input()).toHaveValue("-68");
    expect(view.onChange).toHaveBeenCalledTimes(4);
    expect(applied(view).annotations).toEqual([
      { ...first, bowl: { curve_pct: -68 } },
      {
        ...second,
        bowl: { curve_pct: 24, left_tip_pct: -60, right_tip_pct: 50 }
      }
    ]);

    fireEvent.click(button("上一步"));
    expect(applied(view).annotations).toEqual([
      { ...first, bowl: { curve_pct: -68 } },
      { ...second, bowl: { curve_pct: 24, left_tip_pct: -60 } }
    ]);

    act(() => input().focus());
    fireEvent.change(input(), { target: { value: "35" } });
    expect(input()).toHaveFocus();
    fireEvent.click(button("完成"));
    expect(
      screen.queryByRole("textbox", { name: "整弧调整百分比" })
    ).not.toBeInTheDocument();
    expect(view.onChange).toHaveBeenCalledTimes(6);
    expect(applied(view).annotations).toEqual([
      { ...first, bowl: { curve_pct: 35 } },
      { ...second, bowl: { curve_pct: 24, left_tip_pct: -60 } }
    ]);
  });

  it("交叠的两条连读落盘仍是两条，不会被并成一条", () => {
    // hello 里 h‿l 与 e‿o 交叠，曾被 normalize 并成 [0,5) 一道弧，点完成后屏幕与数据分叉。
    const view = props({
      value: { version: 2, text: "hello", annotations: [] }
    });
    render(<VoiceEditor {...view} />);
    useLiaisonBrush();

    connect(0, 2);
    connect(1, 4);

    expect(applied(view).annotations).toEqual([
      { type: "liaison", bowl: {}, start: 0, end: 3, start_len: 1, end_len: 1 },
      { type: "liaison", bowl: {}, start: 1, end: 5, start_len: 1, end_len: 1 }
    ]);
  });

  it("拿不同时长的笔点已有停顿的缝是改时长，不是删掉", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    pickPause("500ms");
    fireEvent.mouseDown(gap(1));
    expect(applied(view).annotations).toEqual([
      { type: "pause", at: 8, duration_ms: 500 }
    ]);

    pickPause("2s");
    fireEvent.mouseDown(gap(1));
    expect(applied(view).annotations).toEqual([
      { type: "pause", at: 8, duration_ms: 2000 }
    ]);

    // 重复落同一时长是幂等操作，删除必须显式完成。
    const calls = view.onChange.mock.calls.length;
    fireEvent.mouseDown(gap(1));
    expect(view.onChange).toHaveBeenCalledTimes(calls);
    fireEvent.click(screen.getByLabelText("编辑第 2 处停顿 2 秒"));
    fireEvent.click(button("移除停顿"));
    expect(applied(view).annotations).toEqual([]);
  });

  it("再次选择相同的多字母端点取消连读，反向选择也可取消并撤销", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    connect(6, 9, 2, 2);
    const linked = applied(view);
    expect(linked.annotations).toEqual([
      { type: "liaison", bowl: {}, start: 6, end: 11, start_len: 2, end_len: 2 }
    ]);
    connect(9, 6, 2, 2);
    expect(applied(view).annotations).toEqual([]);
    fireEvent.click(button("上一步"));
    expect(applied(view)).toEqual(linked);
    fireEvent.click(button("下一步"));
    expect(applied(view).annotations).toEqual([]);
  });

  it("连着敲的一串字只占一步撤销", () => {
    // 每个按键推一个快照的话，MAX_HISTORY 一百来个字符就被填满，
    // 早先的标注操作会被挤出栈、再也撤不回来。
    render(<VoiceEditor {...props()} />);
    const input = () => screen.getByLabelText("语音编辑器");
    for (const value of ["a c", "a ce", "a cen", "a cent"]) {
      fireEvent.change(input(), { target: { value } });
    }
    expect(input()).toHaveValue("a cent");

    fireEvent.click(button("上一步"));
    expect(input()).toHaveValue(TEXT);
    expect(button("上一步")).toBeDisabled();
  });

  it("中间做了标注就断开连击，两段输入各占一步", () => {
    render(<VoiceEditor {...props()} />);
    const input = () => screen.getByLabelText("语音编辑器");

    fireEvent.change(input(), { target: { value: "a centre of the town" } });
    pickRole("固定核心词");
    tapWord("centre");
    fireEvent.change(input(), { target: { value: "a centre of the city" } });

    fireEvent.click(button("上一步")); // 撤第二段输入
    expect(input()).toHaveValue("a centre of the town");
    expect(wordLevels("centre")).toEqual(["core"]);

    fireEvent.click(button("上一步")); // 撤标注
    expect(wordLevels("centre")).not.toContain("core");

    fireEvent.click(button("上一步")); // 撤第一段输入
    expect(input()).toHaveValue(TEXT);
  });

  it("停手超过合并窗口后再敲，另起一步撤销", () => {
    const now = vi.spyOn(Date, "now");
    now.mockReturnValue(1_000);
    render(<VoiceEditor {...props()} />);
    const input = () => screen.getByLabelText("语音编辑器");

    fireEvent.change(input(), { target: { value: "a centre of the town" } });
    // 隔了 2 秒才继续敲：算两段
    now.mockReturnValue(3_000);
    fireEvent.change(input(), { target: { value: "a centre of the city" } });

    fireEvent.click(button("上一步"));
    expect(input()).toHaveValue("a centre of the town");
  });

  it("连读操作始终可见且不阻挡文本输入", () => {
    render(<VoiceEditor {...props()} />);
    const canvas = document.querySelector(".tsz-ve-canvas")!;
    useLiaisonBrush();
    expect(canvas).toHaveAttribute("data-target", "none");
    expect(button("连读起点")).toBeInTheDocument();
    useLiaisonBrush();
    expect(canvas).toHaveAttribute("data-target", "none");
    expect(button("一次性添加")).toBeInTheDocument();
  });

  it("焦点在工具栏上时 Esc 也能收笔", () => {
    // Esc 处理挂在编辑器根节点而非画布：落笔时 preventDefault 会把焦点留在按钮上，
    // 挂画布上就收不到这个键。
    render(<VoiceEditor {...props()} />);
    const canvas = document.querySelector(".tsz-ve-canvas")!;
    usePauseBrush();
    expect(canvas).toHaveAttribute("data-target", "gap");

    fireEvent.keyDown(document.querySelector(".tsz-ve-role-button")!, {
      key: "Escape"
    });
    expect(canvas).toHaveAttribute("data-target", "none");
  });

  it.each([
    ["可替换搭配", "function"],
    ["固定核心词", "core"],
    ["词性提示符", "grammar"]
  ])("三分类各自落盘并读得回来：%s", (label, level) => {
    // 后端枚举放开前，三类一律写成 strong、读回来全变固定核心词——分类等于白做。
    const view = props();
    const { rerender } = render(<VoiceEditor {...view} />);
    pickRole(label);
    tapWord("centre");

    const saved = applied(view);
    expect(saved.annotations).toEqual([
      { type: "emphasis", start: 2, end: 8, level }
    ]);

    // 存回去再读出来，分类不能变
    rerender(<VoiceEditor {...view} value={saved} />);
    expect(wordLevels("centre")).toEqual([level]);
  });

  it("存量 strong 读回来按固定核心词理解", () => {
    render(
      <VoiceEditor
        {...props({
          value: {
            version: 2,
            text: TEXT,
            annotations: [
              { type: "emphasis", start: 2, end: 8, level: "strong" }
            ]
          }
        })}
      />
    );
    expect(wordLevels("centre")).toEqual(["core"]);
  });

  it("默认空手：不取笔时点词不落标，鼠标归文本", () => {
    const view = props();
    render(<VoiceEditor {...view} />);

    // 文字和标注共用一块画布，没拿起笔时点击必须归文本，否则光标放不下去
    expect(document.querySelector(".tsz-ve-canvas")).toHaveAttribute(
      "data-target",
      "none"
    );
    tapWord("centre");
    expect(wordLevels("centre")).not.toContain("core");
    expect(view.onChange).not.toHaveBeenCalled();
  });

  it("「文本」工具与 Esc 都能收笔", () => {
    render(<VoiceEditor {...props()} />);
    const canvas = document.querySelector(".tsz-ve-canvas")!;

    usePauseBrush();
    expect(canvas).toHaveAttribute("data-target", "gap");

    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(canvas).toHaveAttribute("data-target", "none");

    usePauseBrush();
    expect(canvas).toHaveAttribute("data-target", "gap");
    fireEvent.click(button("编辑文本"));
    expect(canvas).toHaveAttribute("data-target", "none");
  });

  it("直接在画布上打字，标注按词跟着重挂", () => {
    const view = props();
    render(<VoiceEditor {...view} />);
    pickRole("固定核心词");
    tapWord("centre");

    // 改的是最后一个词，前面的标注要留住
    fireEvent.change(screen.getByLabelText("语音编辑器"), {
      target: { value: "a centre of the town" }
    });

    expect(wordLevels("centre")).toEqual(["core"]);
    expect(applied(view).text).toBe("a centre of the town");
    expect(applied(view).annotations).toEqual([
      { type: "emphasis", start: 2, end: 8, level: "core" }
    ]);
  });

  it("只读时不给画笔，也不往上抛改动", () => {
    const view = props({ readOnly: true });
    render(<VoiceEditor {...view} />);
    expect(letter(0, 0)).toHaveAttribute("aria-disabled", "true");
    // 六个工具的触发按钮一律禁用，浮层根本打不开
    expect(document.querySelector(".tsz-ve-role-button")).toBeDisabled();
    expect(document.querySelector(".tsz-ve-liaison-button")).toBeDisabled();
    expect(view.onChange).not.toHaveBeenCalled();
  });
});

describe("VoiceEditor 发音区", () => {
  it("音色默认展开，收起后保留配置和上传入口，展开不打断停顿模式", async () => {
    const onVoiceProfileChange = vi.fn();
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(),
          onVoiceProfileChange,
          voiceProfile: {
            voices: [{ voice_id: "guy", enabled: true, rate_percent: -25 }]
          }
        })}
      />
    );
    const trigger = button("发音");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveTextContent("1 个音色");
    const panel = document.getElementById(
      trigger.getAttribute("aria-controls")!
    )!;
    expect(panel).not.toHaveAttribute("hidden");
    await screen.findByLabelText("启用 Guy · 美式男声");
    usePauseBrush();
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveAttribute("hidden");
    expect(button("音频")).toBeVisible();
    expect(trigger).toHaveTextContent("1 个音色");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(panel).not.toHaveAttribute("hidden");
    expect(screen.getByLabelText("启用 Guy · 美式男声")).toBeChecked();
    expect(
      screen.getByLabelText("设置 Guy · 美式男声 的语速")
    ).toHaveTextContent("0.75×");
    expect(button("停顿")).toHaveAttribute("aria-pressed", "true");
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
  });

  it("新英语地区按分类展示，其他音色是独立分区且正式生成保留原生地区", async () => {
    const catalog = [
      ...VOICES,
      { ...VOICES[0]!, id: "natasha", label: "Natasha", locale: "en-AU" },
      { ...VOICES[0]!, id: "neerja", label: "Neerja", locale: "en-IN" },
      { ...VOICES[0]!, id: "clara", label: "Clara", locale: "en-CA" }
    ];
    const generateAudio = vi.fn().mockResolvedValue(asset({ locale: "en-IN" }));
    const onVoiceProfileChange = vi.fn();
    render(
      <VoiceEditor
        {...props({
          locale: "en-GB",
          previewAdapter: {
            ...adapter(),
            listVoices: vi.fn().mockResolvedValue(catalog),
            generateAudio
          },
          voiceProfile: {
            voices: [
              {
                version_id: "india",
                version_name: "印度补充",
                voice_id: "neerja",
                locale: "en-IN",
                enabled: true,
                rate_percent: 0
              }
            ]
          },
          onVoiceProfileChange
        })}
      />
    );
    openVoices();
    await screen.findByLabelText("配音版本 印度补充");
    expect(screen.getByText("Other · 其他音色")).toBeInTheDocument();
    expect(screen.getByText("Natasha")).toBeInTheDocument();
    expect(screen.queryByLabelText("启用 Clara")).toBeNull();
    expect(screen.getByText("· 澳大利亚")).toBeInTheDocument();
    await waitFor(() =>
      expect(generateAudio).toHaveBeenCalledWith(
        expect.objectContaining({
          setting: expect.objectContaining({
            locale: "en-IN",
            voice_id: "neerja"
          })
        }),
        expect.anything()
      )
    );
  });

  it("Flash保留已保存的非默认参数，试听仅发送有效能力投影", async () => {
    const flash = {
      ...VOICES[0]!,
      id: "flash",
      label: "Flash",
      locale: "en-US",
      supportsRate: false,
      supportsPitch: false,
      supportsVolume: false,
      supportsPause: false,
      supportsPhoneme: false,
      rateRange: { min: 0, max: 0 },
      pitchRange: { min: 0, max: 0 }
    };
    const synthesize = vi.fn().mockResolvedValue(previewResult());
    const onVoiceProfileChange = vi.fn();
    render(
      <VoiceEditor
        {...props({
          previewAdapter: {
            listVoices: vi.fn().mockResolvedValue([flash]),
            synthesize
          },
          voiceProfile: {
            voices: [
              {
                voice_id: "flash",
                enabled: true,
                rate_percent: 10,
                volume_percent: 65
              }
            ]
          },
          onVoiceProfileChange
        })}
      />
    );
    openVoices();
    fireEvent.click(await screen.findByLabelText("试听 Flash"));
    await waitFor(() =>
      expect(synthesize).toHaveBeenCalledWith(
        expect.objectContaining({ voiceId: "flash", ratePercent: 0 }),
        expect.anything()
      )
    );
    expect(synthesize.mock.calls[0]![0]).not.toHaveProperty("volumePercent");
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
  });

  it.each(["en-AU", "en-US"] as const)(
    "首次勾选新地区或Flash音色保留完整版本身份与原生locale %s",
    async (nativeLocale) => {
      const voice = {
        ...VOICES[0]!,
        id: nativeLocale === "en-US" ? "azure-hd-flash-tiana" : "natasha",
        supportsVolume: nativeLocale === "en-US" ? false : true,
        label: "New voice",
        locale: nativeLocale
      };
      const onVoiceProfileChange = vi.fn();
      render(
        <VoiceEditor
          {...props({
            previewAdapter: {
              ...adapter(),
              listVoices: vi.fn().mockResolvedValue([voice])
            },
            onVoiceProfileChange
          })}
        />
      );
      openVoices();
      fireEvent.click(await screen.findByLabelText("启用 New voice"));
      expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
        voices: [
          expect.objectContaining({
            voice_id: voice.id,
            locale: nativeLocale,
            version_id: expect.any(String),
            version_name: "New voice",
            enabled: true
          })
        ]
      });
    }
  );

  it("音色按语种分组，再按男女声分列", async () => {
    render(<VoiceEditor {...props({ previewAdapter: adapter() })} />);
    openVoices();

    await waitFor(() => expect(screen.getByText("Sonia")).toBeInTheDocument());
    // 语种是分组小标题，不再是浮在卡角外的徽标（那种在浮层里必被切边）
    expect(
      [...document.querySelectorAll(".tsz-ve-pop-section-head")].map(
        (head) => head.textContent
      )
    ).toEqual(["BrE · 英式发音", "AmE · 美式发音"]);
    expect(screen.getByLabelText("BrE 女声 ♀")).toContainElement(
      screen.getByText("Sonia")
    );
    expect(screen.getByLabelText("AmE 男声 ♂")).toContainElement(
      screen.getByText("Guy")
    );
    expect(screen.getByText("Guy")).toBeInTheDocument();
  });

  it("正文分英美时只留本侧语种，通用正文照旧两侧都给", async () => {
    const { unmount } = render(
      <VoiceEditor {...props({ previewAdapter: adapter(), locale: "en-GB" })} />
    );
    openVoices();

    await waitFor(() => expect(screen.getByText("Sonia")).toBeInTheDocument());
    expect(
      [...document.querySelectorAll(".tsz-ve-pop-section-head")].map(
        (head) => head.textContent
      )
    ).toEqual(["BrE · 英式发音"]);
    expect(screen.queryByText("Guy")).toBeNull();
    unmount();

    render(<VoiceEditor {...props({ previewAdapter: adapter() })} />);
    openVoices();
    await waitFor(() => expect(screen.getByText("Guy")).toBeInTheDocument());
  });

  it("对侧音色已经勾上时仍然露出来，否则没法取消", async () => {
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(),
          locale: "en-GB",
          voiceProfile: {
            voices: [{ voice_id: "guy", enabled: true, rate_percent: 0 }]
          }
        })}
      />
    );
    openVoices();

    await waitFor(() => expect(screen.getByText("Guy")).toBeInTheDocument());
    expect(
      [...document.querySelectorAll(".tsz-ve-pop-section-head")].map(
        (head) => head.textContent
      )
    ).toEqual(["BrE · 英式发音", "AmE · 美式发音"]);
  });

  it("修改停顿使在飞试听失效，新请求携带最新时长而不播放旧回包", async () => {
    let resolveFirst!: (value: VoicePreviewResult) => void;
    const synthesize = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<VoicePreviewResult>((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValue(previewResult());
    render(
      <VoiceEditor
        {...props({
          value: {
            version: 2,
            text: TEXT,
            annotations: [{ type: "pause", at: 8, duration_ms: 500 }]
          },
          previewAdapter: adapter(synthesize)
        })}
      />
    );
    openVoices();
    fireEvent.click(await screen.findByLabelText("试听 Sonia · 英式女声"));
    const signal = synthesize.mock.calls[0]![1].signal as AbortSignal;
    fireEvent.click(screen.getByLabelText("编辑第 2 处停顿 0.5 秒"));
    fireEvent.click(button("停顿 1 秒"));
    expect(signal.aborted).toBe(true);
    const dispose = vi.fn();
    await act(async () => resolveFirst({ ...previewResult(), dispose }));
    expect(dispose).toHaveBeenCalledOnce();
    expect(AudioMock.instances).toHaveLength(0);
    openVoices();
    fireEvent.click(button("试听 Sonia · 英式女声"));
    await waitFor(() => expect(AudioMock.instances).toHaveLength(1));
    expect(synthesize.mock.lastCall![0].content.annotations).toEqual([
      { type: "pause", at: 8, duration_ms: 1000 }
    ]);
  });

  it("试听加载时只显示一个转圈图标，不与喇叭叠加", async () => {
    const synthesize = vi.fn(() => new Promise<VoicePreviewResult>(() => {}));
    render(<VoiceEditor {...props({ previewAdapter: adapter(synthesize) })} />);
    openVoices();
    const play = await screen.findByLabelText("试听 Sonia · 英式女声");
    expect(play.querySelector(".lucide-volume-2")).not.toBeNull();
    fireEvent.click(play);
    expect(play).toHaveAttribute("aria-busy", "true");
    expect(play.querySelectorAll(".lucide-loader-circle")).toHaveLength(1);
    expect(play.querySelector(".lucide-volume-2")).toBeNull();
  });

  it("Flash自动首位推荐创建完整身份，未勾选先调参也保留地区", async () => {
    const flash = {
      ...VOICES[0]!,
      id: "azure-hd-flash-tiana",
      locale: "en-US",
      label: "Tiana Flash",
      supportsVolume: false,
      supportsRate: false,
      supportsPitch: false,
      rateRange: { min: 0, max: 0 }
    };
    const onVoiceProfileChange = vi.fn();
    const previewAdapter = {
      ...adapter(),
      listVoices: vi.fn().mockResolvedValue([flash])
    };
    const loadRecommendations = vi.fn().mockResolvedValue([
      {
        id: "flash-rec",
        name: "Flash首推",
        locale: "en-US",
        groupName: "释义",
        setting: { voice_id: flash.id, enabled: true, rate_percent: 0 }
      }
    ]);
    const view = render(
      <VoiceEditor
        {...props({
          previewAdapter,
          loadRecommendations,
          recommendationArea: "meaning",
          autoRecommend: true,
          onVoiceProfileChange
        })}
      />
    );
    await waitFor(() =>
      expect(onVoiceProfileChange).toHaveBeenCalledWith({
        dubbing: {
          area: "meaning",
          uk: { mode: "inherit" },
          us: { mode: "inherit" }
        },
        voices: [
          expect.objectContaining({
            version_id: expect.any(String),
            version_name: "Flash首推",
            locale: "en-US",
            voice_id: flash.id
          })
        ]
      })
    );
    view.unmount();
    onVoiceProfileChange.mockClear();
    const australianAdapter = {
      ...adapter(),
      listVoices: vi
        .fn()
        .mockResolvedValue([
          { ...VOICES[0]!, id: "natasha", label: "Natasha", locale: "en-AU" }
        ])
    };
    render(
      <VoiceEditor
        {...props({ previewAdapter: australianAdapter, onVoiceProfileChange })}
      />
    );
    openVoices();
    const rateButton = await screen.findByLabelText("设置 Natasha 的语速");
    fireEvent.click(rateButton);
    const rate = await screen.findByRole("textbox", { name: "自定义语速倍数" });
    fireEvent.change(rate, { target: { value: "1.00" } });
    fireEvent.keyDown(rate, { key: "Enter" });
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      voices: [
        expect.objectContaining({
          version_id: expect.any(String),
          locale: "en-AU",
          voice_id: "natasha",
          enabled: false
        })
      ]
    });
  });

  it("仅空白新文本首次输入时采用首位推荐，已有文本与显式空配置不自动改写", async () => {
    const recommendation = {
      id: "r",
      name: "默认慢读",
      locale: "en-GB",
      groupName: "语法",
      setting: {
        voice_id: "sonia",
        enabled: true,
        rate_percent: -5,
        pitch_semitones: 2
      }
    };
    const loadRecommendations = vi.fn().mockResolvedValue([recommendation]);
    const onVoiceProfileChange = vi.fn();
    const base = {
      previewAdapter: adapter(),
      loadRecommendations,
      recommendationArea: "grammar",
      onVoiceProfileChange,
      locale: "en-GB"
    };
    const view = render(
      <VoiceEditor
        {...props({
          ...base,
          mode: "pronunciation",
          value: { version: 2, text: "", annotations: [] }
        })}
      />
    );
    await waitFor(() => expect(loadRecommendations).toHaveBeenCalled());
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: "语音编辑器" }), {
      target: { value: "hello" }
    });
    await waitFor(() =>
      expect(onVoiceProfileChange).toHaveBeenCalledWith({
        dubbing: {
          area: "grammar",
          uk: { mode: "inherit" },
          us: { mode: "inherit" }
        },
        voices: [
          {
            ...recommendation.setting,
            version_id: "r",
            version_name: "默认慢读",
            locale: "en-GB"
          }
        ]
      })
    );
    view.unmount();
    onVoiceProfileChange.mockClear();
    const existing = render(<VoiceEditor {...props(base)} />);
    await screen.findByRole("group", { name: "英式 局部推荐" });
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
    existing.unmount();
    render(
      <VoiceEditor
        {...props({
          ...base,
          mode: "pronunciation",
          value: { version: 2, text: "", annotations: [] },
          voiceProfile: { voices: [] }
        })}
      />
    );
    fireEvent.change(screen.getByRole("textbox", { name: "语音编辑器" }), {
      target: { value: "hello" }
    });
    await waitFor(() => expect(loadRecommendations).toHaveBeenCalledTimes(3));
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
  });

  it("一侧推荐失效不阻止另一侧初始化，失效音色可以取消启用", async () => {
    const onVoiceProfileChange = vi.fn();
    const loadRecommendations = vi.fn().mockResolvedValue([
      {
        id: "gone",
        name: "失效英式",
        groupName: "语法",
        locale: "en-GB",
        setting: { voice_id: "gone", enabled: true, rate_percent: 0 }
      },
      {
        id: "ok",
        name: "有效美式",
        groupName: "语法",
        locale: "en-US",
        setting: { voice_id: "guy", enabled: true, rate_percent: -25 }
      }
    ]);
    const view = render(
      <VoiceEditor
        {...props({
          mode: "pronunciation",
          value: { version: 2, text: "", annotations: [] },
          previewAdapter: adapter(),
          loadRecommendations,
          recommendationArea: "grammar",
          onVoiceProfileChange
        })}
      />
    );
    fireEvent.change(screen.getByRole("textbox", { name: "语音编辑器" }), {
      target: { value: "hello" }
    });
    await waitFor(() =>
      expect(onVoiceProfileChange).toHaveBeenCalledWith({
        dubbing: {
          area: "grammar",
          uk: { mode: "inherit" },
          us: { mode: "inherit" }
        },
        voices: [
          {
            voice_id: "guy",
            enabled: true,
            rate_percent: -25,
            version_id: "ok",
            version_name: "有效美式",
            locale: "en-US"
          }
        ]
      })
    );
    view.unmount();
    onVoiceProfileChange.mockClear();
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(),
          onVoiceProfileChange,
          loadRecommendations,
          recommendationArea: "grammar",
          voiceProfile: {
            voices: [{ voice_id: "gone", enabled: true, rate_percent: 0 }]
          }
        })}
      />
    );
    const removeUnavailable = await screen.findByRole("button", {
      name: "取消启用失效音色 gone"
    });
    fireEvent.click(removeUnavailable);
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      voices: [{ voice_id: "gone", enabled: false, rate_percent: 0 }]
    });
    expect(screen.getByRole("checkbox", { name: "有效美式" })).toBeVisible();
  });

  it("音色风格失效后仍可恢复自然", async () => {
    const onVoiceProfileChange = vi.fn();
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(),
          onVoiceProfileChange,
          voiceProfile: {
            voices: [
              {
                voice_id: "sonia",
                enabled: true,
                rate_percent: 0,
                style: "cheerful"
              }
            ]
          }
        })}
      />
    );
    openVoices();
    await screen.findByLabelText("启用 Sonia · 英式女声");
    fireEvent.click(screen.getAllByText("更多参数")[0]!);
    const style = screen.getByRole("combobox", {
      name: "Sonia · 英式女声 风格"
    });
    expect(style).not.toBeDisabled();
    fireEvent.mouseDown(style);
    fireEvent.click(
      await screen.findByText("自然", {
        selector: ".ui-select-item-option-content"
      })
    );
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      voices: [
        { voice_id: "sonia", enabled: true, rate_percent: 0, style: undefined }
      ]
    });
  });

  it("应用单侧推荐保存完整参数、另一口音原样保留，试听使用推荐参数", async () => {
    const onVoiceProfileChange = vi.fn();
    const synthesize = vi.fn().mockResolvedValue(previewResult());
    const uk = {
      id: "r",
      groupId: "g",

      name: "清晰慢读",
      locale: "en-GB",
      groupName: "语法",
      setting: {
        voice_id: "sonia",
        enabled: true,
        rate_percent: -5,
        pitch_semitones: 2,
        style: "cheerful"
      }
    };
    const us = {
      ...uk,
      id: "us-rec",
      locale: "en-US",
      setting: { voice_id: "guy", enabled: true, rate_percent: 0 }
    };
    render(
      <VoiceEditor
        {...props({
          previewAdapter: {
            ...adapter(synthesize),
            listVoices: vi
              .fn()
              .mockResolvedValue(
                VOICES.map((voice) =>
                  voice.id === "sonia"
                    ? { ...voice, styles: ["cheerful"] }
                    : voice
                )
              )
          },
          loadRecommendations: vi.fn().mockResolvedValue([uk, us]),
          recommendationArea: "grammar",
          onVoiceProfileChange,
          voiceProfile: {
            voices: [{ voice_id: "guy", enabled: true, rate_percent: -25 }]
          }
        })}
      />
    );
    const radio = await within(
      await screen.findByRole("group", { name: "英式 局部推荐" })
    ).findByRole("checkbox", { name: /清晰慢读/ });
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
    await waitFor(() => expect(radio).toBeEnabled());
    fireEvent.click(radio);
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      dubbing: {
        area: "grammar",
        uk: {
          mode: "local",
          recommendations: [
            {
              group_id: "g",
              recommendation_id: "r",
              voice_id: "sonia",
              contribution_id: expect.any(String)
            }
          ]
        },
        us: { mode: "local" }
      },
      voices: [
        expect.objectContaining({
          voice_id: "guy",
          enabled: true,
          rate_percent: -25
        }),
        expect.objectContaining({
          ...uk.setting,
          version_id: expect.any(String),
          version_name: "清晰慢读",
          locale: "en-GB"
        })
      ]
    });
    const recommended = screen.getByRole("group", {
      name: "英式 局部推荐"
    });
    fireEvent.click(
      within(recommended).getAllByRole("button", {
        name: "试听 Sonia · 英式女声"
      })[0]!
    );
    await waitFor(() =>
      expect(synthesize).toHaveBeenCalledWith(
        expect.objectContaining({
          voiceId: "sonia",
          ratePercent: -5,
          pitchSemitones: 2,
          style: "cheerful"
        }),
        expect.anything()
      )
    );
    expect(screen.queryByText(/已保留现有局部参数/)).not.toBeInTheDocument();
  });

  it("同音色多个版本分别试听和选用，另一口音与未选版本保持不变", async () => {
    const onVoiceProfileChange = vi.fn();
    const synthesize = vi.fn().mockResolvedValue(previewResult());
    const slow = {
      version_id: "11111111-1111-4111-8111-111111111111",
      version_name: "慢读",
      locale: "en-GB",
      voice_id: "sonia",
      enabled: false,
      rate_percent: -5
    };
    const normal = {
      ...slow,
      version_id: "22222222-2222-4222-8222-222222222222",
      version_name: "自然",
      enabled: true,
      rate_percent: 0
    };
    const us = { voice_id: "guy", enabled: true, rate_percent: 10 };
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(synthesize),
          onVoiceProfileChange,
          voiceProfile: { voices: [slow, normal, us] }
        })}
      />
    );
    openVoices();
    const row = await screen.findByLabelText("配音版本 慢读");
    await screen.findByLabelText("启用 Sonia · 英式女声");
    fireEvent.click(within(row).getByRole("button", { name: "试听此版本" }));
    await waitFor(() =>
      expect(synthesize).toHaveBeenCalledWith(
        expect.objectContaining({ voiceId: "sonia", ratePercent: -5 }),
        expect.anything()
      )
    );
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
    fireEvent.click(within(row).getByRole("button", { name: "调整参数" }));
    expect(
      screen.getByRole("checkbox", { name: "启用 Sonia · 英式女声" })
    ).not.toBeChecked();
    fireEvent.click(within(row).getByRole("button", { name: "正式选用" }));
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      voices: [{ ...slow, enabled: true }, { ...normal, enabled: false }, us]
    });
    expect(
      within(row).getByRole("button", { name: "删除版本" })
    ).toBeDisabled();
  });

  it("拼写正式生成只提交正文与停顿，装饰变化不清除生成音频", async () => {
    const onVoiceProfileChange = vi.fn();
    const generateAudio = vi.fn().mockResolvedValue(asset());
    const base = props({
      mode: "spelling",
      previewAdapter: { ...adapter(), generateAudio },
      onVoiceProfileChange,
      voiceProfile: {
        voices: [
          {
            version_id: "11111111-1111-4111-8111-111111111111",
            version_name: "自然",
            locale: "en-GB",
            voice_id: "sonia",
            enabled: true,
            rate_percent: 0
          }
        ]
      }
    });
    const value: RichTextV2 = {
      version: 2,
      text: "hello there",
      annotations: [
        { type: "italic", start: 0, end: 5 },
        { type: "liaison", start: 4, end: 6 },
        { type: "pause", at: 5, duration_ms: 500 }
      ]
    };
    // 连读与停顿分开验证，避免已有冲突规则阻止生成。
    const view = render(
      <VoiceEditor
        {...base}
        value={{
          ...value,
          annotations: value.annotations.filter(
            (mark) => mark.type !== "liaison"
          )
        }}
      />
    );
    openVoices();
    await screen.findByLabelText("启用 Sonia · 英式女声");
    await waitFor(() => expect(generateAudio).toHaveBeenCalled());
    expect(generateAudio.mock.calls[0]![0].content).toEqual({
      version: 2,
      text: "hello there",
      annotations: [{ type: "pause", at: 5, duration_ms: 500 }]
    });
    await screen.findByRole("button", { name: "播放正式音频" });
    onVoiceProfileChange.mockClear();
    view.rerender(
      <VoiceEditor
        {...base}
        value={{
          ...value,
          annotations: [{ type: "pause", at: 5, duration_ms: 500 }]
        }}
      />
    );
    expect(
      screen.getByRole("button", { name: "播放正式音频" })
    ).toBeInTheDocument();
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
  });

  it("正式生成绑定当前版本，播放使用资产，改参数立即失效且不影响另一版本", async () => {
    const onVoiceProfileChange = vi.fn();
    const setting = {
      version_id: "11111111-1111-4111-8111-111111111111",
      version_name: "正式",
      locale: "en-GB",
      voice_id: "sonia",
      enabled: true,
      rate_percent: 0
    };
    const generateAudio = vi.fn().mockResolvedValue(asset());
    const resolveAudio = vi.fn().mockResolvedValue(previewResult());
    const synthesize = vi.fn();
    render(
      <VoiceEditor
        {...props({
          previewAdapter: {
            ...adapter(synthesize),
            generateAudio,
            resolveAudio
          },
          onVoiceProfileChange,
          voiceProfile: { voices: [setting] }
        })}
      />
    );
    openVoices();
    await screen.findByLabelText("启用 Sonia · 英式女声");
    await waitFor(() =>
      expect(onVoiceProfileChange).toHaveBeenCalledWith({
        voices: [{ ...setting, audio_asset_id: expect.any(String) }]
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "播放正式音频" }));
    await waitFor(() => expect(resolveAudio).toHaveBeenCalled());
    expect(synthesize).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByText("更多参数")[0]!);
    fireEvent.change(
      screen.getByRole("spinbutton", { name: "Sonia · 英式女声 音量" }),
      { target: { value: "65" } }
    );
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      voices: [{ ...setting, volume_percent: 65, audio_asset_id: undefined }]
    });
    expect(screen.queryByRole("button", { name: "播放正式音频" })).toBeNull();
  });

  it("历史正文仅生成音频时也保存与生成一致的 V2 正文", async () => {
    const onChange = vi.fn();
    const onVoiceProfileChange = vi.fn();
    const generateAudio = vi.fn().mockResolvedValue(asset());
    render(
      <VoiceEditor
        {...props({
          value: { version: 1, text: "hello", spans: [], liaisons: [] },
          onChange,
          previewAdapter: { ...adapter(), generateAudio },
          onVoiceProfileChange,
          voiceProfile: {
            voices: [
              {
                version_id: "11111111-1111-4111-8111-111111111111",
                version_name: "自然",
                locale: "en-GB",
                voice_id: "sonia",
                enabled: true,
                rate_percent: 0
              }
            ]
          }
        })}
      />
    );
    openVoices();
    await screen.findByLabelText("启用 Sonia · 英式女声");
    await waitFor(() => expect(onVoiceProfileChange).toHaveBeenCalled());
    expect(onChange).toHaveBeenCalledWith(
      generateAudio.mock.calls[0]![0].content,
      []
    );
    expect(onChange.mock.calls[0]![0].version).toBe(2);
  });

  it("音色下线后已有正式音频仍能重新选用", async () => {
    const stored = {
      version_id: "11111111-1111-4111-8111-111111111111",
      version_name: "历史",
      locale: "en-GB",
      voice_id: "retired",
      enabled: false,
      rate_percent: 0,
      audio_asset_id: "existing-audio"
    };
    const onVoiceProfileChange = vi.fn();
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(),
          onVoiceProfileChange,
          voiceProfile: {
            voices: [
              stored,
              { voice_id: "sonia", enabled: true, rate_percent: 0 }
            ]
          }
        })}
      />
    );
    openVoices();
    await screen.findByLabelText("启用 Sonia · 英式女声");
    fireEvent.click(
      within(screen.getByLabelText("配音版本 历史")).getByRole("button", {
        name: "正式选用"
      })
    );
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      voices: [
        { ...stored, enabled: true },
        { voice_id: "sonia", enabled: false, rate_percent: 0 }
      ]
    });
  });

  it.each(["grammar", "synthesis"] as const)(
    "%s 在有效配音校验完成前禁用保存",
    async (mode) => {
      const setting: VoiceSetting = {
        version_id: "11111111-1111-4111-8111-111111111111",
        locale: "en-GB",
        voice_id: "sonia",
        enabled: true,
        rate_percent: 0
      };
      let finish!: (voices: VoiceSetting[]) => void;
      const resolveVoices = vi.fn(
        () =>
          new Promise<import("@tsz/types").AdminResolveDubbingResponse>(
            (resolve) => {
              finish = (voices) =>
                resolve({ voices, source: { kind: "local" } });
            }
          )
      );
      render(
        <VoiceEditor
          {...props({
            mode,
            locale: "en-GB",
            autoRecommend: false,
            voiceProfile: {
              voices: [setting],
              dubbing: {
                area: "grammar",
                uk: { mode: "local" },
                us: { mode: "local" }
              }
            },
            previewAdapter: { ...adapter(), resolveVoices },
            renderActions: (canComplete: boolean) => (
              <button disabled={!canComplete}>保存配音编辑</button>
            )
          })}
        />
      );
      await waitFor(() => expect(resolveVoices).toHaveBeenCalled());
      expect(
        screen.getByRole("button", { name: "保存配音编辑" })
      ).toBeDisabled();
      await act(async () => finish([setting]));
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "保存配音编辑" })
        ).toBeEnabled()
      );
    }
  );

  it("正式生成期间不能完成编辑，改字后迟到音频不能绑定到新正文", async () => {
    const onVoiceProfileChange = vi.fn();
    let resolve!: (value: AudioAsset) => void;
    const generateAudio = vi.fn().mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    render(
      <VoiceEditor
        {...props({
          previewAdapter: { ...adapter(), generateAudio },
          onVoiceProfileChange,
          voiceProfile: {
            voices: [
              {
                version_id: "11111111-1111-4111-8111-111111111111",
                version_name: "自然",
                locale: "en-GB",
                voice_id: "sonia",
                enabled: true,
                rate_percent: 0
              }
            ]
          },
          renderActions: (canComplete: boolean) => (
            <button disabled={!canComplete}>保存编辑</button>
          )
        })}
      />
    );
    openVoices();
    await screen.findByLabelText("启用 Sonia · 英式女声");
    await waitFor(() => expect(generateAudio).toHaveBeenCalledTimes(1));
    const finishOld = resolve;
    expect(screen.getByRole("button", { name: "保存编辑" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "语音编辑器" }), {
      target: { value: "changed text" }
    });
    await waitFor(() => expect(generateAudio).toHaveBeenCalledTimes(2));
    await act(async () => finishOld(asset()));
    expect(
      onVoiceProfileChange.mock.calls.some(([profile]) =>
        profile.voices.some(
          (voice: { audio_asset_id?: string }) => voice.audio_asset_id
        )
      )
    ).toBe(false);
  });

  it("历史兼容入口：继承版本生成后回灌和重新解析仍保留正式音频", async () => {
    const setting: VoiceSetting = {
      version_id: "11111111-1111-4111-8111-111111111111",
      version_name: "推荐",
      locale: "en-GB",
      voice_id: "sonia",
      enabled: true,
      rate_percent: 0
    };
    const profile = {
      voices: [],
      dubbing: {
        area: "word" as const,
        uk: { mode: "inherit" as const },
        us: { mode: "inherit" as const }
      }
    };
    const onVoiceProfileChange = vi.fn();
    const resolveVoices = vi
      .fn()
      .mockResolvedValue({ voices: [setting], source: { kind: "local" } });
    const generateAudio = vi.fn().mockResolvedValue(asset());
    const base = props({
      locale: "en-GB",

      voiceProfile: profile,
      previewAdapter: { ...adapter(), resolveVoices, generateAudio },
      onVoiceProfileChange
    });
    const view = render(<VoiceEditor {...base} />);
    openVoices();
    await screen.findByLabelText("配音版本 推荐");
    await waitFor(() => expect(onVoiceProfileChange).toHaveBeenCalled());
    const saved = onVoiceProfileChange.mock.calls.at(-1)![0];
    expect(saved).toMatchObject({
      dubbing: profile.dubbing,
      voices: [{ ...setting, audio_asset_id: expect.any(String) }]
    });
    expect(generateAudio.mock.calls[0]![0].profile).toEqual(profile);
    view.rerender(<VoiceEditor {...base} voiceProfile={saved} />);
    await waitFor(() => expect(resolveVoices).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByRole("button", { name: "播放正式音频" })
    ).toBeInTheDocument();
  });

  it("历史兼容入口：英美独立解析，推荐参数更新后可生成且旧资产仍可审听", async () => {
    const stored: VoiceSetting = {
      version_id: "11111111-1111-4111-8111-111111111111",
      version_name: "推荐",
      locale: "en-GB",
      voice_id: "sonia",
      enabled: true,
      rate_percent: 0,
      audio_asset_id: "old-audio"
    };
    const resolveVoices = vi
      .fn()
      .mockImplementation(async ({ accent }: { accent: string }) => {
        if (accent === "us") throw new Error("美式未确认读法");
        return {
          voices: [{ ...stored, rate_percent: -5, audio_asset_id: undefined }],
          source: { kind: "catalog" }
        };
      });
    let finish!: (asset: AudioAsset) => void;
    const generateAudio = vi.fn(
      () =>
        new Promise<AudioAsset>((resolve) => {
          finish = resolve;
        })
    );
    const resolveAudio = vi.fn().mockResolvedValue({
      audioUrl: "blob:old-audio",
      expiresAt: "2099-01-01",
      cached: true
    });
    render(
      <VoiceEditor
        {...props({
          voiceProfile: {
            voices: [stored],
            dubbing: {
              area: "word" as const,
              uk: { mode: "inherit" },
              us: { mode: "inherit" }
            }
          },
          onVoiceProfileChange: vi.fn(),
          previewAdapter: {
            ...adapter(),
            resolveVoices,
            generateAudio,
            resolveAudio
          }
        })}
      />
    );
    openVoices();
    await screen.findByLabelText("配音版本 推荐");
    await waitFor(() => expect(generateAudio).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "播放旧音频 · 推荐" }));
    await waitFor(() =>
      expect(resolveAudio).toHaveBeenCalledWith("old-audio", expect.anything())
    );
    await act(async () => finish(asset()));
    await waitFor(() =>
      expect(generateAudio).toHaveBeenCalledWith(
        expect.objectContaining({
          setting: expect.objectContaining({ rate_percent: -5 })
        }),
        expect.anything()
      )
    );
  });

  it("历史兼容入口：人工归为英式的美国音色在英式版本列表可见并可生成", async () => {
    const setting: VoiceSetting = {
      voice_id: "guy",
      locale: "en-US",
      version_id: "22222222-2222-4222-8222-222222222222",
      version_name: "人工英式",
      enabled: true,
      rate_percent: 0
    };
    render(
      <VoiceEditor
        {...props({
          locale: "en-GB",
          voiceProfile: {
            voices: [setting],
            dubbing: {
              area: "word" as const,
              uk: { mode: "local" },
              us: { mode: "local" }
            }
          },

          onVoiceProfileChange: vi.fn(),
          previewAdapter: {
            ...adapter(),
            listVoices: vi
              .fn()
              .mockResolvedValue(
                VOICES.map((voice) =>
                  voice.id === "guy" ? { ...voice, accent: "gb" } : voice
                )
              ),
            resolveVoices: vi.fn().mockResolvedValue({
              voices: [setting],
              source: { kind: "local" }
            }),
            generateAudio: vi.fn()
          }
        })}
      />
    );
    openVoices();
    const row = await screen.findByLabelText("配音版本 人工英式");
    await waitFor(() =>
      expect(
        within(row).getByRole("button", { name: "生成正式音频" })
      ).toBeEnabled()
    );
  });

  it("历史兼容入口：继承快照失效后保留已选和旧音频，但阻止重新生成并可取消选用", async () => {
    const stored: VoiceSetting = {
      version_id: "11111111-1111-4111-8111-111111111111",
      version_name: "旧推荐",
      locale: "en-GB",
      voice_id: "sonia",
      enabled: true,
      rate_percent: 0,
      audio_asset_id: "old-audio"
    };
    const generateAudio = vi.fn();
    const onVoiceProfileChange = vi.fn();
    render(
      <VoiceEditor
        {...props({
          locale: "en-GB",

          voiceProfile: {
            voices: [stored],
            dubbing: {
              area: "word" as const,
              uk: { mode: "inherit" },
              us: { mode: "inherit" }
            }
          },
          onVoiceProfileChange,
          previewAdapter: {
            ...adapter(),
            resolveVoices: vi.fn().mockRejectedValue(new Error("读法已变化")),
            generateAudio
          }
        })}
      />
    );
    openVoices();
    const row = await screen.findByLabelText("配音版本 旧推荐");
    expect(
      within(row).getByRole("button", { name: "重新生成音频" })
    ).toBeDisabled();
    expect(
      within(row).getByRole("button", { name: "播放正式音频" })
    ).toBeEnabled();
    fireEvent.click(within(row).getByRole("button", { name: "取消选用" }));
    expect(onVoiceProfileChange).toHaveBeenCalledWith(
      expect.objectContaining({ voices: [{ ...stored, enabled: false }] })
    );
    expect(generateAudio).not.toHaveBeenCalled();
  });

  it("历史兼容入口：继承生成期间切换模式后不绑定迟到音频", async () => {
    const setting: VoiceSetting = {
      version_id: "11111111-1111-4111-8111-111111111111",
      version_name: "推荐",
      locale: "en-GB",
      voice_id: "sonia",
      enabled: true,
      rate_percent: 0
    };
    let finish!: (value: AudioAsset) => void;
    const generateAudio = vi.fn().mockImplementation(
      () =>
        new Promise((done) => {
          finish = done;
        })
    );
    const onVoiceProfileChange = vi.fn();
    const profile = {
      voices: [setting],
      dubbing: {
        area: "word" as const,
        uk: { mode: "inherit" as const },
        us: { mode: "inherit" as const }
      }
    };
    const base = props({
      locale: "en-GB",

      voiceProfile: profile,
      previewAdapter: {
        ...adapter(),
        resolveVoices: vi
          .fn()
          .mockResolvedValue({ voices: [setting], source: { kind: "local" } }),
        generateAudio
      },
      onVoiceProfileChange
    });
    const view = render(<VoiceEditor {...base} />);
    openVoices();
    const row = await screen.findByLabelText("配音版本 推荐");
    fireEvent.click(within(row).getByRole("button", { name: "生成正式音频" }));
    view.rerender(
      <VoiceEditor
        {...base}
        voiceProfile={{
          ...profile,
          dubbing: {
            area: "word" as const,
            uk: { mode: "local" },
            us: { mode: "local" }
          }
        }}
      />
    );
    await act(async () => finish(asset()));
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
  });

  it("采用单侧推荐时同声保留原局部参数和另一口音", async () => {
    const onVoiceProfileChange = vi.fn();
    const loadRecommendations = vi.fn().mockResolvedValue([
      {
        id: "r",
        groupId: "g",

        name: "新推荐",
        locale: "en-GB",
        groupName: "语法",
        setting: { voice_id: "sonia", enabled: true, rate_percent: -5 }
      },
      {
        id: "s",
        groupId: "g",

        name: "新推荐",
        locale: "en-US",
        groupName: "语法",
        setting: { voice_id: "guy", enabled: true, rate_percent: 0 }
      }
    ]);
    const old = { voice_id: "sonia", enabled: true, rate_percent: 0 };
    const us = { voice_id: "guy", enabled: true, rate_percent: 10 };
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(),
          loadRecommendations,
          recommendationArea: "grammar",
          onVoiceProfileChange,
          voiceProfile: { voices: [old, us] }
        })}
      />
    );
    const radio = await within(
      await screen.findByRole("group", { name: "英式 局部推荐" })
    ).findByRole("checkbox", { name: /新推荐/ });
    await waitFor(() => expect(radio).toBeEnabled());
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
    fireEvent.click(radio);
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dubbing: expect.objectContaining({
          uk: expect.objectContaining({ mode: "local" }),
          us: expect.objectContaining({ mode: "local" })
        }),
        voices: [
          expect.objectContaining({ ...old, version_id: expect.any(String) }),
          us
        ]
      })
    );
    expect(screen.getByText(/已保留现有局部参数/)).toBeVisible();
  });

  it("推荐列表迟到时不会覆盖加载期间手动调整的参数", async () => {
    const onVoiceProfileChange = vi.fn();
    let finish!: (items: unknown[]) => void;
    const loadRecommendations = vi.fn(
      () =>
        new Promise<never>((resolve) => {
          finish = resolve as never;
        })
    );
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(),
          loadRecommendations,
          recommendationArea: "grammar",
          onVoiceProfileChange,
          voiceProfile: {
            voices: [{ voice_id: "sonia", enabled: true, rate_percent: 0 }]
          }
        })}
      />
    );
    fireEvent.click(await screen.findByRole("button", { name: "修改 sonia" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(
      within(dialog).getByRole("spinbutton", { name: "当前音色音量" }),
      { target: { value: "65" } }
    );
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: "保存配音设置" })
      ).toBeEnabled()
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "保存配音设置" })
    );
    await act(async () =>
      finish([
        {
          id: "r",
          groupId: "g",

          name: "新推荐",
          locale: "en-GB",
          groupName: "语法",
          setting: { voice_id: "sonia", enabled: true, rate_percent: -5 }
        }
      ])
    );
    expect(onVoiceProfileChange).toHaveBeenCalledTimes(1);
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dubbing: expect.objectContaining({
          uk: expect.objectContaining({ mode: "local" }),
          us: expect.objectContaining({ mode: "local" })
        }),
        voices: [
          expect.objectContaining({
            voice_id: "sonia",
            rate_percent: 0,
            volume_percent: 65,
            version_id: expect.any(String),
            locale: "en-GB"
          })
        ]
      })
    );
  });

  it.each([65, 0])(
    "未配置音色首次试听与选用均继承适配器默认音量 %s，旧文本仍用自己的默认值",
    async (volume) => {
      const synthesize = vi.fn().mockResolvedValue(previewResult());
      const onVoiceProfileChange = vi.fn();
      const personalAdapter = {
        ...adapter(synthesize),
        listVoices: vi.fn().mockResolvedValue(
          VOICES.map((voice) => ({
            ...voice,
            defaultSettings: {
              rate_percent: -5,
              pitch_semitones: 2,
              volume_percent: volume
            }
          }))
        )
      };
      const view = render(
        <VoiceEditor
          {...props({ previewAdapter: personalAdapter, onVoiceProfileChange })}
        />
      );
      openVoices();
      await screen.findByLabelText("启用 Sonia · 英式女声");
      expect(
        screen.getByRole("spinbutton", {
          name: "Sonia · 英式女声 音量",
          hidden: true
        })
      ).toHaveValue(String(volume));
      fireEvent.click(button("试听 Sonia · 英式女声"));
      await waitFor(() =>
        expect(synthesize).toHaveBeenLastCalledWith(
          expect.objectContaining({
            voiceId: "sonia",
            ratePercent: -5,
            pitchSemitones: 2,
            volumePercent: volume
          }),
          expect.anything()
        )
      );
      expect(onVoiceProfileChange).not.toHaveBeenCalled();
      fireEvent.click(screen.getByLabelText("启用 Sonia · 英式女声"));
      expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
        voices: [
          {
            voice_id: "sonia",
            enabled: true,
            rate_percent: -5,
            pitch_semitones: 2,
            volume_percent: volume
          }
        ]
      });
      view.unmount();
      render(
        <VoiceEditor
          {...props({
            previewAdapter: personalAdapter,
            voiceProfile: {
              voices: [{ voice_id: "sonia", enabled: false, rate_percent: 5 }]
            }
          })}
        />
      );
      openVoices();
      await screen.findByLabelText("启用 Sonia · 英式女声");
      expect(
        screen.getByRole("spinbutton", {
          name: "Sonia · 英式女声 音量",
          hidden: true
        })
      ).toHaveValue("100");
      fireEvent.click(button("试听 Sonia · 英式女声"));
      await waitFor(() =>
        expect(synthesize).toHaveBeenLastCalledWith(
          expect.objectContaining({ voiceId: "sonia", ratePercent: 5 }),
          expect.anything()
        )
      );
      expect(synthesize.mock.lastCall?.[0]).not.toHaveProperty("volumePercent");
    }
  );

  it("首次勾选读取个人参数，已有文本参数优先于个人默认值", async () => {
    const onVoiceProfileChange = vi.fn();
    const personalAdapter = {
      ...adapter(),
      listVoices: vi.fn().mockResolvedValue(
        VOICES.map((voice) => ({
          ...voice,
          defaultSettings: {
            rate_percent: -5,
            pitch_semitones: 2,
            style: "cheerful"
          }
        }))
      )
    };
    const view = render(
      <VoiceEditor
        {...props({ previewAdapter: personalAdapter, onVoiceProfileChange })}
      />
    );
    openVoices();
    fireEvent.click(await screen.findByLabelText("启用 Sonia · 英式女声"));
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      voices: [
        {
          voice_id: "sonia",
          enabled: true,
          rate_percent: -5,
          pitch_semitones: 2,
          style: "cheerful"
        }
      ]
    });
    view.unmount();
    render(
      <VoiceEditor
        {...props({
          previewAdapter: personalAdapter,
          onVoiceProfileChange,
          voiceProfile: {
            voices: [{ voice_id: "sonia", enabled: false, rate_percent: 5 }]
          }
        })}
      />
    );
    openVoices();
    fireEvent.click(await screen.findByLabelText("启用 Sonia · 英式女声"));
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      voices: [{ voice_id: "sonia", enabled: true, rate_percent: 5 }]
    });
  });

  it("未配置时默认不勾选，试听不改变C端音色选择", async () => {
    const onVoiceProfileChange = vi.fn();
    const synthesize = vi.fn().mockResolvedValue(previewResult());
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(synthesize),
          onVoiceProfileChange
        })}
      />
    );
    openVoices();
    const sonia = await screen.findByLabelText("启用 Sonia · 英式女声");
    expect(sonia).not.toBeChecked();
    expect(screen.getByLabelText("启用 Guy · 美式男声")).not.toBeChecked();
    fireEvent.click(button("试听 Sonia · 英式女声"));
    await waitFor(() => expect(synthesize).toHaveBeenCalledOnce());
    expect(sonia).not.toBeChecked();
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
    fireEvent.click(sonia);
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      voices: [{ voice_id: "sonia", enabled: true, rate_percent: 0 }]
    });
  });

  it("更多音色的英美分组放在独立的分栏容器内", () => {
    const { container } = render(
      <VoicePanel
        voices={VOICES.map((voice) => ({ ...voice, isCommon: false }))}
        voicesLoading={false}
        enabledVoiceIds={[]}
        onToggleVoice={vi.fn()}
        canAudition={true}
        onAudition={vi.fn()}
        auditionStatus=""
      />
    );
    fireEvent.click(screen.getByText("更多音色（2）"));
    const groups = container.querySelector(
      ".tsz-ve-more-voices > .tsz-ve-more-voice-groups"
    );
    expect(groups).not.toBeNull();
    expect(
      [...groups!.children].map((group) => group.getAttribute("data-locale"))
    ).toEqual(["en-GB", "en-US"]);
  });

  it("更多音色默认折叠，展开可选择且收起不丢失选择", () => {
    const onToggleVoice = vi.fn();
    const view = {
      voices: [
        { ...VOICES[0]!, isCommon: true },
        { ...VOICES[1]!, isCommon: false }
      ],
      voicesLoading: false,
      enabledVoiceIds: [] as string[],
      onToggleVoice,
      canAudition: true,
      onAudition: vi.fn(),
      auditionStatus: ""
    };
    const { rerender } = render(<VoicePanel {...view} />);
    const guy = screen.getByLabelText("启用 Guy · 美式男声");
    expect(guy).not.toBeVisible();
    fireEvent.click(screen.getByText("更多音色（1）"));
    expect(guy).toBeVisible();
    expect(guy).not.toBeChecked();
    fireEvent.click(guy);
    expect(onToggleVoice).toHaveBeenLastCalledWith("guy");
    rerender(<VoicePanel {...view} enabledVoiceIds={["guy"]} />);
    fireEvent.click(screen.getByText("更多音色（1） · 已选 1"));
    expect(guy).not.toBeVisible();
    fireEvent.click(screen.getByText("更多音色（1） · 已选 1"));
    expect(guy).toBeVisible();
    expect(guy).toBeChecked();
  });

  it("可以取消勾选某个音色", async () => {
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(),
          voiceProfile: {
            voices: [{ voice_id: "sonia", enabled: true, rate_percent: 0 }]
          }
        })}
      />
    );
    openVoices();

    // 整行就是勾选靶子（role=checkbox），点名字也能勾，不必瞄准小方框
    const sonia = await screen.findByRole("checkbox", {
      name: "启用 Sonia · 英式女声"
    });
    expect(sonia).toBeChecked();
    fireEvent.click(sonia);
    expect(sonia).not.toBeChecked();
  });

  it("各音色独立调速，取消勾选保留速度，改其他音色不中断当前试听", async () => {
    const synthesize = vi.fn().mockResolvedValue(previewResult());
    const onVoiceProfileChange = vi.fn();
    const source = adapter(synthesize);
    vi.mocked(source.listVoices).mockResolvedValue(
      VOICES.map((voice) => ({ ...voice, rateRange: { min: -50, max: 100 } }))
    );
    const view = props({ previewAdapter: source, onVoiceProfileChange });
    const { rerender } = render(<VoiceEditor {...view} />);
    openVoices();
    const setRate = async (label: string, multiplier: string) => {
      fireEvent.click(await screen.findByLabelText(`设置 ${label} 的语速`));
      const panel = await screen.findByRole("group", {
        name: `${label} 语速设置`
      });
      fireEvent.click(within(panel).getByLabelText(`语速 ${multiplier} 倍`));
    };
    await setRate("Sonia · 英式女声", "0.75");
    expect(screen.getByLabelText("启用 Sonia · 英式女声")).not.toBeChecked();
    fireEvent.click(button("试听 Sonia · 英式女声"));
    await waitFor(() => expect(AudioMock.instances).toHaveLength(1));
    await setRate("Guy · 美式男声", "1.20");
    expect(AudioMock.instances[0]!.pause).not.toHaveBeenCalled();
    fireEvent.click(button("试听 Guy · 美式男声"));
    await waitFor(() => expect(synthesize).toHaveBeenCalledTimes(2));
    expect(
      synthesize.mock.calls.map(([request]) => [
        request.voiceId,
        request.ratePercent
      ])
    ).toEqual([
      ["sonia", -25],
      ["guy", 20]
    ]);
    fireEvent.click(screen.getByLabelText("启用 Guy · 美式男声"));
    fireEvent.click(screen.getByLabelText("启用 Guy · 美式男声"));
    const saved = onVoiceProfileChange.mock.calls.at(-1)![0];
    expect(saved).toEqual({
      voices: [
        { voice_id: "sonia", enabled: false, rate_percent: -25 },
        { voice_id: "guy", enabled: false, rate_percent: 20 }
      ]
    });
    rerender(<VoiceEditor {...view} voiceProfile={saved} />);
    expect(
      screen.getByLabelText("设置 Sonia · 英式女声 的语速")
    ).toHaveTextContent("0.75×");
    expect(
      screen.getByLabelText("设置 Guy · 美式男声 的语速")
    ).toHaveTextContent("1.20×");
  });

  it("逐音色试听使用自己的语速，并按目标音色范围夹取", async () => {
    const synthesize = vi.fn().mockResolvedValue(previewResult());
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(synthesize),
          voiceProfile: {
            voices: [
              { voice_id: "sonia", enabled: false, rate_percent: -50 },
              { voice_id: "guy", enabled: true, rate_percent: -25 }
            ]
          }
        })}
      />
    );
    openVoices();
    fireEvent.click(
      await screen.findByRole("button", { name: "试听 Sonia · 英式女声" })
    );
    await waitFor(() => expect(synthesize).toHaveBeenCalledOnce());
    expect(synthesize.mock.calls[0]![0]).toMatchObject({
      voiceId: "sonia",
      ratePercent: -10
    });
    fireEvent.click(button("试听 Guy · 美式男声"));
    await waitFor(() => expect(synthesize).toHaveBeenCalledTimes(2));
    expect(synthesize.mock.calls[1]![0]).toMatchObject({
      voiceId: "guy",
      ratePercent: -25,
      content: { text: TEXT, annotations: [] }
    });
  });

  it("没有上传适配器时「音频」面板置灰并说明原因，不再假装能本地上传", () => {
    render(<VoiceEditor {...props()} />);
    openTool("音频");
    expect(button("选择音频文件")).toBeDisabled();
    expect(screen.getByLabelText("上传音频")).toBeDisabled();
    expect(screen.getByText("音频上传未启用")).toBeInTheDocument();
  });

  it("上传权限独立于试听；上传中撤权会中止请求并忽略迟到结果", async () => {
    let finish!: (value: AudioAsset) => void;
    const adapter = audioAdapter({
      upload: vi.fn(
        () =>
          new Promise<AudioAsset>((resolve) => {
            finish = resolve;
          })
      )
    });
    const onAudioAssetsChange = vi.fn();
    const view = props({
      audioUploadAdapter: adapter,
      audioAssets: [asset({ original_name: "existing.mp3" })],
      onAudioAssetsChange
    });
    const { rerender } = render(
      <VoiceEditor {...view} audioUploadAllowed={false} />
    );
    openTool("音频");
    expect(screen.getByLabelText("上传音频")).toBeDisabled();
    expect(screen.getByLabelText("试听 existing.mp3")).toBeEnabled();
    expect(screen.getByText("没有上传音频的权限")).toBeInTheDocument();
    chooseFiles([mp3("denied.mp3")]);
    expect(adapter.upload).not.toHaveBeenCalled();
    rerender(<VoiceEditor {...view} audioUploadAllowed />);
    chooseFiles([mp3("slow.mp3")]);
    await waitFor(() => expect(adapter.upload).toHaveBeenCalledOnce());
    const signal = adapter.upload.mock.calls[0]![0].signal!;
    rerender(<VoiceEditor {...view} audioUploadAllowed={false} />);
    expect(signal.aborted).toBe(true);
    expect(screen.getByLabelText("重试 slow.mp3")).toBeDisabled();
    const finishAborted = finish;
    rerender(<VoiceEditor {...view} audioUploadAllowed />);
    fireEvent.click(screen.getByLabelText("重试 slow.mp3"));
    await waitFor(() => expect(adapter.upload).toHaveBeenCalledTimes(2));
    const retrySignal = adapter.upload.mock.calls[1]![0].signal!;
    await act(async () => {
      finishAborted(asset({ original_name: "slow.mp3" }));
    });
    // 旧请求迟到时不能清除新请求的 controller，否则再次撤权无法中止重试。
    rerender(<VoiceEditor {...view} audioUploadAllowed={false} />);
    expect(retrySignal.aborted).toBe(true);
    await act(async () => {
      finish(asset({ original_name: "slow.mp3" }));
    });
    expect(onAudioAssetsChange).not.toHaveBeenCalled();
  });

  it("上传：预检不过的不发请求，合格的走适配器，成功后按当次归属落成资产并抛出", async () => {
    const adapter = audioAdapter();
    const onAudioAssetsChange = vi.fn();
    render(
      <VoiceEditor
        {...props({ audioUploadAdapter: adapter, onAudioAssetsChange })}
      />
    );
    openTool("音频");
    fireEvent.click(screen.getByRole("radio", { name: "AmE" }));
    chooseFiles([
      mp3("a.mp3"),
      new File([new Uint8Array(3)], "b.txt", { type: "text/plain" }),
      new File([new Uint8Array(3)], "c.wav", { type: "audio/wav" })
    ]);

    // 只有 a.mp3 与 c.wav 走到适配器，b.txt 在预检就被挡下
    await waitFor(() => expect(adapter.upload).toHaveBeenCalledTimes(2));
    expect(adapter.upload.mock.calls[0]![0]).toMatchObject({
      locale: "en-US",
      gender: "female"
    });
    expect(
      screen.getByText("仅支持 mp3 / m4a / wav / ogg")
    ).toBeInTheDocument();

    await waitFor(() => expect(onAudioAssetsChange).toHaveBeenCalledTimes(2));
    const emitted = onAudioAssetsChange.mock.calls.at(-1)![0] as AudioAsset[];
    expect(emitted.map((item) => item.original_name)).toEqual(["c.wav"]);
    expect(emitted[0]).toMatchObject({ locale: "en-US", gender: "female" });
    // 同一口音的新资产替换旧资产；失败项仍保留在队列。
    expect(screen.queryByLabelText("试听 a.mp3")).not.toBeInTheDocument();
    expect(screen.getByLabelText("移除 b.txt")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining("AmE")])
    );
    // 工具栏计数只算当前保留的资产
    expect(
      document.querySelector('[aria-label="音频"]')!.textContent
    ).toContain("1");
  });

  it("每个口音只保留一条录音，替换一个口音不会影响另一个口音", async () => {
    const adapter = audioAdapter();
    const onAudioAssetsChange = vi.fn();
    render(
      <VoiceEditor
        {...props({
          audioUploadAdapter: adapter,
          audioAssets: [
            asset({ original_name: "uk.mp3" }),
            asset({ original_name: "old-us.mp3", locale: "en-US" })
          ],
          onAudioAssetsChange
        })}
      />
    );
    openTool("音频");
    fireEvent.click(screen.getByRole("radio", { name: "AmE" }));
    chooseFiles([mp3("new-us.mp3")]);
    await waitFor(() => expect(onAudioAssetsChange).toHaveBeenCalled());
    expect(onAudioAssetsChange.mock.calls.at(-1)![0]).toEqual([
      expect.objectContaining({ original_name: "uk.mp3", locale: "en-GB" }),
      expect.objectContaining({ original_name: "new-us.mp3", locale: "en-US" })
    ]);
  });

  it("上传后切换男女声会更新同一口音的资产元数据", async () => {
    const existing = asset({ original_name: "voice.mp3", gender: "female" });
    const updateGender = vi.fn(
      async (id: string, gender: AudioAsset["gender"]) => ({
        ...existing,
        id,
        gender
      })
    );
    const onAudioAssetsChange = vi.fn();
    render(
      <VoiceEditor
        {...props({
          audioUploadAdapter: audioAdapter({ updateGender }),
          audioAssets: [existing],
          onAudioAssetsChange
        })}
      />
    );
    openTool("音频");
    fireEvent.click(screen.getByRole("radio", { name: "男声" }));
    await waitFor(() =>
      expect(updateGender).toHaveBeenCalledWith(
        existing.id,
        "male",
        expect.any(Object)
      )
    );
    expect(onAudioAssetsChange.mock.calls.at(-1)![0]).toEqual([
      expect.objectContaining({ id: existing.id, gender: "male" })
    ]);
  });

  it("声音更新请求未完成时，替换录音使用刚选的声音", async () => {
    const existing = asset({ locale: "en-US", gender: "female" });
    let finishUpdate!: (updated: AudioAsset) => void;
    const updateGender = vi.fn(
      () =>
        new Promise<AudioAsset>((resolve) => {
          finishUpdate = resolve;
        })
    );
    const adapter = audioAdapter({ updateGender });
    const onAudioAssetsChange = vi.fn();
    render(
      <VoiceEditor
        {...props({
          mode: "audio-upload",
          locale: "en-US",
          defaultAudioUploadGender: "male",
          audioUploadAdapter: adapter,
          audioAssets: [existing],
          onAudioAssetsChange
        })}
      />
    );
    const male = screen.getByRole("radio", { name: "男声" });
    fireEvent.click(male);
    expect(updateGender).toHaveBeenCalledWith(
      existing.id,
      "male",
      expect.any(Object)
    );
    const file = mp3("replacement.mp3");
    chooseFiles([file]);
    expect(adapter.upload).toHaveBeenCalledWith(
      expect.objectContaining({ file, locale: "en-US", gender: "male" })
    );
    expect(male).toBeChecked();
    await waitFor(() => {
      expect(onAudioAssetsChange).toHaveBeenLastCalledWith([
        expect.objectContaining({ original_name: file.name, gender: "male" })
      ]);
    });
    await act(async () => finishUpdate({ ...existing, gender: "male" }));
    expect(onAudioAssetsChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ original_name: file.name, gender: "male" })
    ]);
  });

  it("已上传录音可设为默认播放，同口音互斥并随草稿重新打开保留", async () => {
    const uk = asset({ original_name: "uk.mp3" });
    const another = asset({ original_name: "another.mp3" });
    const us = asset({ original_name: "us.mp3", locale: "en-US" });
    const onAudioAssetsChange = vi.fn();
    const view = props({
      audioUploadAdapter: audioAdapter(),
      audioAssets: [uk, another, us],
      onAudioAssetsChange
    });
    const { unmount } = render(<VoiceEditor {...view} />);
    openTool("音频");
    fireEvent.click(
      screen.getByRole("button", { name: "设为默认播放 uk.mp3" })
    );
    let saved = onAudioAssetsChange.mock.calls.at(-1)![0];
    expect(saved).toEqual([{ ...uk, is_default: true }, another, us]);
    fireEvent.click(
      screen.getByRole("button", { name: "设为默认播放 us.mp3" })
    );
    fireEvent.click(
      screen.getByRole("button", { name: "设为默认播放 another.mp3" })
    );
    saved = onAudioAssetsChange.mock.calls.at(-1)![0];
    expect(saved).toEqual([
      uk,
      { ...another, is_default: true },
      { ...us, is_default: true }
    ]);
    unmount();
    const reopened = render(<VoiceEditor {...view} audioAssets={saved} />);
    openTool("音频");
    expect(
      screen.getByRole("button", { name: "取消默认播放 another.mp3" })
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(
      screen.getByRole("button", { name: "取消默认播放 another.mp3" })
    );
    expect(onAudioAssetsChange.mock.calls.at(-1)![0]).toEqual([
      uk,
      another,
      { ...us, is_default: true }
    ]);
    const cleared = onAudioAssetsChange.mock.calls.at(-1)![0];
    reopened.rerender(<VoiceEditor {...view} audioAssets={cleared} readOnly />);
    expect(
      screen.getByRole("button", { name: "取消默认播放 us.mp3" })
    ).toBeDisabled();
    reopened.rerender(<VoiceEditor {...view} audioAssets={cleared} />);
    fireEvent.click(screen.getByLabelText("移除 us.mp3"));
    fireEvent.click(await screen.findByRole("button", { name: "移除" }));
    expect(onAudioAssetsChange.mock.calls.at(-1)![0]).toEqual([uk, another]);
  });

  it("超过大小或条数上限的直接进失败列表，不占名额", async () => {
    const adapter = audioAdapter();
    render(
      <VoiceEditor
        {...props({ audioUploadAdapter: adapter, audioAssetLimit: 2 })}
      />
    );
    openTool("音频");
    chooseFiles([
      mp3("big.mp3", 10 * 1024 * 1024 + 1),
      mp3("1.mp3"),
      mp3("2.mp3"),
      mp3("3.mp3")
    ]);
    await waitFor(() => expect(adapter.upload).toHaveBeenCalledTimes(2));
    expect(screen.getByText(/不能超过 10 MiB/)).toBeInTheDocument();
    expect(screen.getByText("最多只能挂 2 条音频")).toBeInTheDocument();
    // 不可重试的失败没有「重试」，只能移除
    expect(screen.queryByLabelText("重试 big.mp3")).toBeNull();
    fireEvent.click(screen.getByLabelText("移除 big.mp3"));
    expect(screen.queryByText(/不能超过 10 MiB/)).toBeNull();
  });

  it("上传失败留在队列可重试；适配器报存储未开通则整块置灰", async () => {
    const adapter = audioAdapter();
    adapter.upload.mockRejectedValueOnce(
      new AudioUploadError("upload_failed", "直传失败，请重试", true)
    );
    const onAudioAssetsChange = vi.fn();
    render(
      <VoiceEditor
        {...props({ audioUploadAdapter: adapter, onAudioAssetsChange })}
      />
    );
    openTool("音频");
    chooseFiles([mp3("a.mp3")]);
    await waitFor(() =>
      expect(screen.getByText("直传失败，请重试")).toBeInTheDocument()
    );
    expect(onAudioAssetsChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("重试 a.mp3"));
    await waitFor(() => expect(onAudioAssetsChange).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("直传失败，请重试")).toBeNull();
    expect(screen.getByLabelText("试听 a.mp3")).toBeInTheDocument();

    // 存储未开通由适配器记一次，编辑器每次渲染直接问它
    adapter.upload.mockRejectedValueOnce(
      new AudioUploadError("storage_unavailable", "音频存储未开通")
    );
    adapter.isStorageUnavailable = () => true;
    chooseFiles([mp3("b.mp3")]);
    await waitFor(() =>
      expect(
        screen.getByText("音频存储尚未开通，暂时不能上传")
      ).toBeInTheDocument()
    );
    expect(button("选择音频文件")).toBeDisabled();
  });

  it("上传完成时用最新的 onAudioAssetsChange，不用发起那一帧捕获的旧回调", async () => {
    let finish!: (value: AudioAsset) => void;
    const adapter = audioAdapter({
      upload: vi.fn(
        () => new Promise<AudioAsset>((resolve) => (finish = resolve))
      )
    });
    const stale = vi.fn();
    const fresh = vi.fn();
    const view = props({ audioUploadAdapter: adapter });
    const { rerender } = render(
      <VoiceEditor {...view} onAudioAssetsChange={stale} />
    );
    openTool("音频");
    chooseFiles([mp3("slow.mp3")]);
    await waitFor(() => expect(adapter.upload).toHaveBeenCalledTimes(1));

    // 上传期间宿主重渲染换了回调（内联箭头函数每次都是新的）
    rerender(<VoiceEditor {...view} onAudioAssetsChange={fresh} />);
    finish(asset({ original_name: "slow.mp3" }));
    await waitFor(() => expect(fresh).toHaveBeenCalledTimes(1));
    expect(stale).not.toHaveBeenCalled();
  });

  it("只读态下队列行的「移除」也不可用", async () => {
    const adapter = audioAdapter({
      upload: vi.fn(() => new Promise<AudioAsset>(() => {}))
    });
    const view = props({ audioUploadAdapter: adapter });
    const { rerender } = render(<VoiceEditor {...view} />);
    openTool("音频");
    chooseFiles([mp3("a.mp3")]);
    await waitFor(() => expect(adapter.upload).toHaveBeenCalledTimes(1));
    rerender(<VoiceEditor {...view} readOnly />);
    expect(screen.getByLabelText("移除 a.mp3")).toBeDisabled();
  });

  it("外部给的 audioAssets 列出来；自己抛出去再灌回来不重置、不重复抛", async () => {
    const adapter = audioAdapter();
    const onAudioAssetsChange = vi.fn();
    const existing = asset({ original_name: "old.mp3", locale: "en-US" });
    const view = props({
      audioUploadAdapter: adapter,
      audioAssets: [existing],
      onAudioAssetsChange
    });
    const { rerender } = render(<VoiceEditor {...view} />);
    openTool("音频");
    expect(screen.getByLabelText("试听 old.mp3")).toBeInTheDocument();

    chooseFiles([mp3("new.mp3")]);
    await waitFor(() => expect(onAudioAssetsChange).toHaveBeenCalledTimes(1));
    const emitted = onAudioAssetsChange.mock.calls[0]![0] as AudioAsset[];
    expect(emitted.map((item) => item.original_name)).toEqual([
      "old.mp3",
      "new.mp3"
    ]);

    rerender(<VoiceEditor {...view} audioAssets={emitted} />);
    expect(screen.getAllByLabelText(/^试听 /)).toHaveLength(2);
    expect(onAudioAssetsChange).toHaveBeenCalledTimes(1);

    // 外部真换了一份值才重灌
    rerender(<VoiceEditor {...view} audioAssets={[]} />);
    expect(screen.queryByLabelText(/^试听 /)).toBeNull();
  });

  it("已上传录音可直接下载原文件", async () => {
    const existing = asset({ original_name: "old.mp3" });
    const blob = new Blob([new Uint8Array([1, 2, 3])], {
      type: "audio/mpeg"
    });
    const loadAudio = vi.fn().mockResolvedValue(blob);
    const adapter = audioAdapter({ loadAudio });
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:download");
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    render(
      <VoiceEditor
        {...props({ audioUploadAdapter: adapter, audioAssets: [existing] })}
      />
    );
    openTool("音频");

    fireEvent.click(screen.getByLabelText("下载原音频 old.mp3"));

    await waitFor(() => expect(loadAudio).toHaveBeenCalledWith(existing.id));
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalledOnce();
  });

  it("移除资产要确认：取消则保留，确认后从草稿去掉引用并抛出", async () => {
    const onAudioAssetsChange = vi.fn();
    const existing = asset({ original_name: "old.mp3" });
    render(
      <VoiceEditor
        {...props({
          audioUploadAdapter: audioAdapter(),
          audioAssets: [existing],
          onAudioAssetsChange
        })}
      />
    );
    openTool("音频");
    fireEvent.click(screen.getByLabelText("移除 old.mp3"));
    fireEvent.click(await screen.findByRole("button", { name: /^取\s*消$/ }));
    expect(screen.getByLabelText("试听 old.mp3")).toBeInTheDocument();
    expect(onAudioAssetsChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("移除 old.mp3"));
    // 行按钮的可及名是「移除 old.mp3」，只有确认框的按钮叫「移 除」
    fireEvent.click(await screen.findByRole("button", { name: /^移\s*除$/ }));
    expect(screen.queryByLabelText("试听 old.mp3")).toBeNull();
    expect(onAudioAssetsChange).toHaveBeenLastCalledWith([]);
  });

  it("试听资产：取签名 URL 后播放，未过期复用，再点一次停止", async () => {
    const adapter = audioAdapter();
    const existing = asset({ original_name: "old.mp3" });
    render(
      <VoiceEditor
        {...props({ audioUploadAdapter: adapter, audioAssets: [existing] })}
      />
    );
    openTool("音频");

    fireEvent.click(screen.getByLabelText("试听 old.mp3"));
    await waitFor(() => expect(AudioMock.instances).toHaveLength(1));
    expect(adapter.resolveUrl).toHaveBeenCalledWith(existing.id, {
      signal: expect.any(AbortSignal)
    });
    expect(AudioMock.instances[0]!.src).toBe(
      `https://signed.example/${existing.id}`
    );
    await waitFor(() =>
      expect(screen.getByLabelText("试听 old.mp3")).toHaveAttribute(
        "data-playing",
        "true"
      )
    );

    // 再点一次是停止，不该又起一路播放
    fireEvent.click(screen.getByLabelText("试听 old.mp3"));
    expect(AudioMock.instances[0]!.pause).toHaveBeenCalledOnce();

    // 第三次点：URL 没过期，直接复用，不再向适配器要
    fireEvent.click(screen.getByLabelText("试听 old.mp3"));
    await waitFor(() => expect(AudioMock.instances).toHaveLength(2));
    expect(adapter.resolveUrl).toHaveBeenCalledTimes(1);
  });

  it("签名 URL 过期后再试听会重新取一张", async () => {
    const adapter = audioAdapter();
    adapter.resolveUrl.mockResolvedValueOnce({
      url: "https://signed.example/expired",
      expiresAt: new Date(Date.now() - 1_000).toISOString()
    });
    const existing = asset({ original_name: "old.mp3" });
    render(
      <VoiceEditor
        {...props({ audioUploadAdapter: adapter, audioAssets: [existing] })}
      />
    );
    openTool("音频");
    fireEvent.click(screen.getByLabelText("试听 old.mp3"));
    await waitFor(() => expect(AudioMock.instances).toHaveLength(1));
    fireEvent.click(screen.getByLabelText("试听 old.mp3")); // 停
    fireEvent.click(screen.getByLabelText("试听 old.mp3")); // 已过期 → 重取
    await waitFor(() => expect(adapter.resolveUrl).toHaveBeenCalledTimes(2));
  });

  it("取签名 URL 期间再点是停止：URL 回来后不开播，也不起第二路", async () => {
    let release!: (value: { url: string; expiresAt: string }) => void;
    const adapter = audioAdapter({
      resolveUrl: vi.fn(
        () =>
          new Promise<{ url: string; expiresAt: string }>((resolve) => {
            release = resolve;
          })
      )
    });
    const existing = asset({ original_name: "old.mp3" });
    render(
      <VoiceEditor
        {...props({ audioUploadAdapter: adapter, audioAssets: [existing] })}
      />
    );
    openTool("音频");
    fireEvent.click(screen.getByLabelText("试听 old.mp3"));
    expect(screen.getByLabelText("试听 old.mp3")).toHaveAttribute(
      "data-playing",
      "true"
    );
    fireEvent.click(screen.getByLabelText("试听 old.mp3"));
    expect(screen.getByLabelText("试听 old.mp3")).toHaveAttribute(
      "data-playing",
      "false"
    );
    release({
      url: "https://signed.example/late",
      expiresAt: new Date(Date.now() + 300_000).toISOString()
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(AudioMock.instances).toHaveLength(0);
    expect(adapter.resolveUrl).toHaveBeenCalledTimes(1);
  });

  it("外部回灌把正在播的那条拿掉时停播；试听失败只在面板里说明，不当阻断性错误", async () => {
    const adapter = audioAdapter();
    const existing = asset({ original_name: "old.mp3" });
    const view = props({
      audioUploadAdapter: adapter,
      audioAssets: [existing]
    });
    const { rerender } = render(<VoiceEditor {...view} />);
    openTool("音频");
    fireEvent.click(screen.getByLabelText("试听 old.mp3"));
    await waitFor(() => expect(AudioMock.instances).toHaveLength(1));
    rerender(<VoiceEditor {...view} audioAssets={[]} />);
    expect(AudioMock.instances[0]!.pause).toHaveBeenCalledOnce();

    const other = asset({ original_name: "other.mp3" });
    adapter.resolveUrl.mockRejectedValueOnce(new Error("boom"));
    rerender(<VoiceEditor {...view} audioAssets={[other]} />);
    fireEvent.click(screen.getByLabelText("试听 other.mp3"));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("音频暂时无法试听")
    );
    expect(document.querySelector(".ui-alert-error")).toBeNull();
    expect(screen.getByLabelText("试听 other.mp3")).toHaveAttribute(
      "data-playing",
      "false"
    );
    // 下一次试听成功即清掉说明
    fireEvent.click(screen.getByLabelText("试听 other.mp3"));
    await waitFor(() => expect(AudioMock.instances).toHaveLength(2));
    expect(screen.queryByText("音频暂时无法试听，请稍后重试")).toBeNull();
  });

  it("播放已有录音遇到测试批次不匹配时保留明确提示", async () => {
    const hint =
      "音频不属于当前测试批次。请切换到匹配的批次，或退出测试模式后访问普通音频。";
    const adapter = audioAdapter({
      resolveUrl: vi
        .fn()
        .mockRejectedValue(new AudioUploadError("unknown", hint))
    });
    const existing = asset({ original_name: "scope-fixture.wav" });
    render(
      <VoiceEditor
        {...props({ audioUploadAdapter: adapter, audioAssets: [existing] })}
      />
    );
    openTool("音频");
    fireEvent.click(screen.getByLabelText("试听 scope-fixture.wav"));

    expect(await screen.findByRole("alert")).toHaveTextContent(hint);
    expect(AudioMock.instances).toHaveLength(0);
  });

  it("单个音色拒绝越界自定义语速，合法值不改勾选", async () => {
    const onVoiceProfileChange = vi.fn();
    render(
      <VoiceEditor
        {...props({ previewAdapter: adapter(), onVoiceProfileChange })}
      />
    );
    openVoices();
    fireEvent.click(await screen.findByLabelText("设置 Guy · 美式男声 的语速"));
    const input = await screen.findByLabelText("自定义语速倍数");
    for (const value of ["", "0.2", "1.71", "abc"]) {
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key: "Enter" });
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(onVoiceProfileChange).not.toHaveBeenCalled();
    }
    fireEvent.change(input, { target: { value: "1.5" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      voices: [{ voice_id: "guy", enabled: false, rate_percent: 50 }]
    });
    expect(
      screen.getByLabelText("设置 Guy · 美式男声 的语速")
    ).toHaveTextContent("1.50×");
    expect(screen.getByLabelText("启用 Guy · 美式男声")).not.toBeChecked();
  });

  it("勾选音色与调语速都抛出 voice_profile", async () => {
    const onVoiceProfileChange = vi.fn();
    render(
      <VoiceEditor
        {...props({ previewAdapter: adapter(), onVoiceProfileChange })}
      />
    );
    openVoices();
    const guy = await screen.findByRole("checkbox", {
      name: "启用 Guy · 美式男声"
    });

    // 没动过不抛配置；用户点击后只保存明确选中的音色。
    expect(onVoiceProfileChange).not.toHaveBeenCalled();

    fireEvent.click(guy);
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      voices: [{ voice_id: "guy", enabled: true, rate_percent: 0 }]
    });

    fireEvent.click(screen.getByLabelText("设置 Guy · 美式男声 的语速"));
    fireEvent.click(await screen.findByLabelText("语速 1.20 倍"));
    expect(onVoiceProfileChange).toHaveBeenLastCalledWith({
      voices: [{ voice_id: "guy", enabled: true, rate_percent: 20 }]
    });
  });

  it("传入的 voice_profile 回填到面板上", async () => {
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(),
          voiceProfile: {
            voices: [{ voice_id: "guy", enabled: true, rate_percent: -25 }]
          }
        })}
      />
    );
    // 已配过就不必等清单拉回来才报数
    expect(
      document.querySelector('[aria-label="发音"]')!.textContent
    ).toContain("1 个音色");

    openVoices();
    await waitFor(() => expect(screen.getByText("Sonia")).toBeInTheDocument());
    expect(screen.getByLabelText("启用 Sonia · 英式女声")).not.toBeChecked();
    expect(screen.getByLabelText("启用 Guy · 美式男声")).toBeChecked();
    expect(
      screen.getByLabelText("设置 Guy · 美式男声 的语速")
    ).toHaveTextContent("0.75×");
  });

  it("父组件把 voice_profile 回灌下来时不重置面板", async () => {
    const onVoiceProfileChange = vi.fn();
    const view = props({ previewAdapter: adapter(), onVoiceProfileChange });
    const { rerender } = render(<VoiceEditor {...view} />);
    openVoices();
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "启用 Sonia · 英式女声" })
    );

    const emitted = onVoiceProfileChange.mock.calls.at(-1)![0];
    rerender(<VoiceEditor {...view} voiceProfile={emitted} />);

    expect(screen.getByLabelText("启用 Sonia · 英式女声")).toBeChecked();
    expect(onVoiceProfileChange).toHaveBeenCalledTimes(1);
  });

  it("只读时不抛 voice_profile", async () => {
    const onVoiceProfileChange = vi.fn();
    render(
      <VoiceEditor
        {...props({
          previewAdapter: adapter(),
          readOnly: true,
          onVoiceProfileChange
        })}
      />
    );
    expect(document.querySelector('[aria-label="发音"]')).toBeDisabled();
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
  });

  it("没有 TTS 适配器时在音色面板里给出说明而不是空白", () => {
    render(<VoiceEditor {...props()} />);
    openVoices();
    expect(screen.getByText("TTS 后端未启用，仍可编辑")).toBeInTheDocument();
  });
});

it("选区操作浮在编辑区外，取消选区时收起", () => {
  const { container } = render(<VoiceEditor {...props()} mode="actual-pron" />);
  selectText(0, 3);
  const action = button("添加连读");
  expect(action.closest("[data-admin-floating]")).toBeTruthy();
  expect(container).not.toContainElement(action);
  selectText(3, 3);
  expect(action).not.toBeInTheDocument();
});

it("Esc 收起浮层后在原输入框用键盘重新选字仍显示操作", () => {
  render(<VoiceEditor {...props()} mode="actual-pron" />);
  selectText(0, 3);
  const input = screen.getByRole("textbox") as HTMLTextAreaElement;
  const action = button("添加连读");
  fireEvent.keyDown(input, { key: "Escape" });
  expect(action).not.toBeInTheDocument();
  expect(input).toHaveFocus();
  input.setSelectionRange(3, 6);
  fireEvent.select(input);
  expect(button("添加连读")).toBeEnabled();
});

it("切到另一个编辑器时收起原选区浮层", () => {
  render(
    <>
      <VoiceEditor {...props()} mode="actual-pron" />
      <VoiceEditor {...props()} mode="actual-pron" contextLabel="第二个发音" />
    </>
  );
  selectText(0, 3);
  const action = button("添加连读");
  fireEvent.pointerDown(action);
  expect(action).toBeInTheDocument();
  act(() => screen.getByLabelText("第二个发音").focus());
  expect(action).not.toBeInTheDocument();
});

it("按字段分工给工具：只有字典音标那一侧收走连读", () => {
  const view = props();
  // 缺省仍是老口径：没有语法结构，但连读还在。V2 向导那些不传 mode 的
  // 调用方靠的就是这个默认值，摘连读不能摘在它身上。
  const { rerender } = render(<VoiceEditor {...view} mode={undefined} />);
  expect(screen.queryByRole("button", { name: /语法结构/ })).toBeNull();
  for (const name of ["连读", "停顿", "发音", "音频"])
    expect(
      screen.getByRole("button", { name: new RegExp(`^${name}$`) })
    ).toBeInTheDocument();

  // 字典音标只负责喂语音合成：语法结构和连读都不给。
  rerender(<VoiceEditor {...view} mode="dict-phonetic" />);
  for (const name of ["语法结构", "连读"])
    expect(screen.queryByRole("button", { name: new RegExp(name) })).toBeNull();
  for (const name of ["停顿", "发音", "音频"])
    expect(
      screen.getByRole("button", { name: new RegExp(`^${name}$`) })
    ).toBeInTheDocument();

  rerender(<VoiceEditor {...view} mode="grammar" />);
  expect(screen.getByRole("button", { name: /语法结构/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "连读" })).toBeInTheDocument();

  // 实际发音只用于展示：留连读，其余冲着合成去的工具都收起来。
  rerender(<VoiceEditor {...view} mode="actual-pron" />);
  selectText(0, 3);
  expect(button("添加连读")).toBeEnabled();
  for (const name of ["语法结构", "停顿", "发音", "音频"])
    expect(screen.queryByRole("button", { name: new RegExp(name) })).toBeNull();
});

it("synthesis 面板保留异口音历史配置供取消，但禁止其试听音素", async () => {
  vi.stubGlobal("Audio", AudioMock);
  const synthesize = vi.fn().mockResolvedValue(previewResult());
  const onVoiceProfileChange = vi.fn();
  render(
    <VoiceEditor
      mode="synthesis"
      locale="en-GB"
      value={{
        version: 2,
        text: "cat",
        annotations: [
          { type: "phoneme", start: 0, end: 3, alphabet: "ipa", phoneme: "kæt" }
        ]
      }}
      onChange={vi.fn()}
      previewAdapter={adapter(synthesize)}
      voiceProfile={{
        voices: [{ voice_id: "guy", enabled: true, rate_percent: 0 }]
      }}
      onVoiceProfileChange={onVoiceProfileChange}
    />
  );
  const other = await screen.findByLabelText("试听 Guy · 美式男声");
  expect(screen.getByLabelText("启用 Guy · 美式男声")).toBeChecked();
  expect(other).toBeDisabled();
  fireEvent.click(other);
  expect(synthesize).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("试听 Sonia · 英式女声"));
  await waitFor(() =>
    expect(synthesize).toHaveBeenCalledWith(
      expect.objectContaining({ voiceId: "sonia" }),
      expect.anything()
    )
  );
  fireEvent.click(screen.getByLabelText("启用 Guy · 美式男声"));
  expect(onVoiceProfileChange).toHaveBeenCalledWith({
    voices: [{ voice_id: "guy", enabled: false, rate_percent: 0 }]
  });
});

it("synthesis 面板直接使用 phoneme 内容，隐藏正文工具，换格式丢弃旧回包", async () => {
  vi.stubGlobal("Audio", AudioMock);
  let resolveFirst!: (result: VoicePreviewResult) => void;
  const synthesize = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<VoicePreviewResult>((resolve) => {
          resolveFirst = resolve;
        })
    )
    .mockResolvedValue(previewResult());
  const adapter: VoicePreviewAdapter = {
    listVoices: vi.fn().mockResolvedValue(VOICES),
    synthesize
  };
  const onChange = vi.fn();
  const ipa: RichTextV2 = {
    version: 2,
    text: "cat",
    annotations: [
      { type: "phoneme", start: 0, end: 3, alphabet: "ipa", phoneme: "kæt" }
    ]
  };
  const { rerender } = render(
    <VoiceEditor
      mode="synthesis"
      value={ipa}
      previewAdapter={adapter}
      onChange={onChange}
    />
  );
  fireEvent.click(await screen.findByLabelText("试听 Sonia · 英式女声"));
  expect(synthesize).toHaveBeenLastCalledWith(
    expect.objectContaining({ content: ipa }),
    expect.anything()
  );
  const ups: RichTextV2 = {
    ...ipa,
    annotations: [
      { type: "phoneme", start: 0, end: 3, alphabet: "ups", phoneme: "K AE T" }
    ]
  };
  rerender(
    <VoiceEditor
      mode="synthesis"
      value={ups}
      previewAdapter={adapter}
      onChange={onChange}
    />
  );
  const dispose = vi.fn();
  await act(async () => {
    resolveFirst({ ...previewResult(), dispose });
  });
  expect(dispose).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByLabelText("试听 Sonia · 英式女声"));
  await waitFor(() =>
    expect(synthesize).toHaveBeenLastCalledWith(
      expect.objectContaining({ content: ups }),
      expect.anything()
    )
  );
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("编辑文本")).not.toBeInTheDocument();
});

it("浏览与原样保存保留继承状态和原配置，不物化任何一侧", async () => {
  const saved = vi.fn();
  const recommendation = {
    id: "recommendation-side",
    name: "原始慢读",
    groupName: "组",
    groupId: "group-id",

    locale: "en-GB" as const,
    setting: { voice_id: "sonia", enabled: true, rate_percent: -25 }
  };
  const setting = {
    ...recommendation.setting,
    rate_percent: 0,
    version_id: recommendation.id,
    version_name: recommendation.name,
    locale: "en-GB" as const
  };
  const previewAdapter = {
    ...adapter(),
    listVoices: vi
      .fn()
      .mockResolvedValue([
        { ...VOICES[0]!, supportsRate: false, rateRange: undefined }
      ]),
    resolveVoices: vi
      .fn()
      .mockResolvedValue({ voices: [setting], source: { kind: "local" } })
  };
  const onVoiceProfileChange = vi.fn();
  render(
    <VoiceEditor
      {...props({
        mode: "grammar",
        locale: "en-GB",
        recommendationArea: "grammar",
        previewAdapter,
        loadRecommendations: vi.fn().mockResolvedValue([recommendation]),
        onVoiceProfileChange,
        voiceProfile: {
          dubbing: {
            area: "grammar",
            uk: { mode: "inherit" },
            us: { mode: "inherit" }
          },
          voices: [
            { ...setting, rate_percent: -20 },
            { voice_id: "gone", enabled: true, rate_percent: 10 }
          ]
        }
      })}
      renderActions={(_canComplete, _prepare, capture) => (
        <button onClick={() => saved(capture!(true))}>固定保存</button>
      )}
    />
  );
  await screen.findByLabelText("英式池 原始慢读");
  expect(onVoiceProfileChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("固定保存"));
  expect(saved).toHaveBeenCalledOnce();
  expect(saved.mock.calls[0]![0].voiceProfile).toEqual({
    dubbing: {
      area: "grammar",
      uk: { mode: "inherit" },
      us: { mode: "inherit" }
    },
    voices: [
      { ...setting, rate_percent: -20 },
      { voice_id: "gone", enabled: true, rate_percent: 10 }
    ]
  });
});

it("切换四语保留编辑正文、标注、选区、音频身份与撤销栈，切换本身不提交", async () => {
  const value: RichTextV2 = {
    version: 2,
    text: TEXT,
    annotations: [{ type: "pause", at: 8, duration_ms: 500 }]
  };
  const setting = {
    version_id: "11111111-1111-4111-8111-111111111111",
    version_name: "保留原名",
    locale: "en-GB" as const,
    voice_id: "sonia",
    enabled: true,
    rate_percent: 0,
    audio_asset_id: "saved-audio"
  };
  const onVoiceProfileChange = vi.fn();
  const base = props({
    value,
    contextKey: "stable-example-field",
    voiceProfile: { voices: [setting] },
    onVoiceProfileChange,
    previewEnabled: false
  });
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <VoiceEditor
        {...base}
        contextLabel={locale.startsWith("en") ? "Example text" : "例句正文"}
      />
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  const input = screen.getByLabelText("例句正文") as HTMLTextAreaElement;
  selectText(2, 8);
  fireEvent.click(screen.getByRole("button", { name: "斜体" }));
  const edited = applied(base);
  expect(edited.text).toBe(TEXT);
  expect(edited.annotations).toEqual(
    expect.arrayContaining([
      { type: "pause", at: 8, duration_ms: 500 },
      { type: "italic", start: 2, end: 8 }
    ])
  );
  base.onChange.mockClear();
  onVoiceProfileChange.mockClear();
  for (const locale of ["zh-Hant", "en-GB", "en-US", "zh-Hans"] as const) {
    view.rerender(content(locale));
    const sameInput = screen.getByLabelText(
      locale.startsWith("en") ? "Example text" : "例句正文"
    );
    expect(sameInput).toBe(input);
    expect(input.value).toBe(TEXT);
    expect(input.selectionStart).toBe(2);
    expect(input.selectionEnd).toBe(8);
    expect(
      screen.getByRole("button", {
        name: locale.startsWith("en") ? "Previous step" : "上一步"
      })
    ).toBeEnabled();
    expect(base.onChange).not.toHaveBeenCalled();
    expect(onVoiceProfileChange).not.toHaveBeenCalled();
  }
  fireEvent.click(screen.getByRole("button", { name: "上一步" }));
  expect(applied(base)).toEqual(value);
});

it("校验错误随界面语言更新，保留自定义停顿输入和原有标注", () => {
  const base = props();
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <VoiceEditor {...base} />
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  usePauseBrush();
  const input = screen.getByLabelText("自定义停顿秒");
  fireEvent.change(input, { target: { value: "6" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(screen.getByText(/停顿时长必须是/)).toBeVisible();
  view.rerender(content("en-GB"));
  expect(screen.getByText(/Pause duration must be an integer/)).toBeVisible();
  expect(screen.getByLabelText("Custom pause in seconds")).toBe(input);
  expect(input).toHaveValue("6");
  expect(base.onChange).not.toHaveBeenCalled();
});

it("英文选区提示保留词界与句末标点", () => {
  render(
    <InterfaceI18nProvider locale="en-US">
      <VoiceEditor
        {...props({
          value: { version: 2, text: "a centre, then.", annotations: [] }
        })}
      />
    </InterfaceI18nProvider>
  );
  selectText(2, 15);
  expect(document.querySelector(".tsz-ve-selection-status")).toHaveTextContent(
    "Selected centre, then."
  );
});

it("用键盘聚焦另存版本的候选音色时读出音色名称", async () => {
  render(
    <VoiceVersions
      settings={[]}
      voices={VOICES}
      canAudition={false}
      onEdit={vi.fn()}
      onChange={vi.fn()}
      onSelect={vi.fn()}
      onAudition={vi.fn()}
    />
  );
  const select = screen.getByRole("combobox", { name: "另存版本的音色" });
  fireEvent.keyDown(select, { key: "ArrowDown", keyCode: 40 });
  await waitFor(() => expect(select).toHaveAttribute("aria-expanded", "true"));
  fireEvent.keyDown(select, { key: "ArrowDown", keyCode: 40 });

  const active = document.getElementById(
    select.getAttribute("aria-activedescendant")!
  );
  expect(active).toHaveAccessibleName(VOICES[1]!.label);
});

it("未命名版本显示统一音色名，编辑时保留原来的名称初值", () => {
  const voice = VOICES[0]!;
  render(
    <VoiceVersions
      settings={[
        {
          version_id: "11111111-1111-4111-8111-111111111111",
          voice_id: voice.id,
          rate_percent: 0,
          enabled: true
        }
      ]}
      voices={[voice]}
      canAudition={false}
      onEdit={vi.fn()}
      onChange={vi.fn()}
      onSelect={vi.fn()}
      onAudition={vi.fn()}
    />
  );
  const edit = screen.getByRole("button", { name: "修改版本名称" });
  expect(
    within(edit.parentElement!).getByRole("img", { name: "女声" })
  ).toBeInTheDocument();
  fireEvent.click(edit);
  expect(screen.getByDisplayValue(voice.label)).toBeInTheDocument();
});

it.each([true, false])("英文版本说明的句界完整（multiple=%s）", (multiple) => {
  render(
    <InterfaceI18nProvider locale="en-US">
      <VoiceVersions
        settings={[]}
        voices={[]}
        readOnly
        canAudition={false}
        multiple={multiple}
        onEdit={vi.fn()}
        onChange={vi.fn()}
        onSelect={vi.fn()}
        onAudition={vi.fn()}
      />
    </InterfaceI18nProvider>
  );
  expect(
    screen.getByText(
      multiple ? /Select multiple versions/ : /Select one final version/
    )
  ).toHaveTextContent(
    multiple
      ? "default. Current parameters are retained after saving."
      : "versions. Current parameters are retained after saving."
  );
});

it("英文录音说明保留口音两侧的词界", async () => {
  const setting = {
    version_id: "11111111-1111-4111-8111-111111111111",
    version_name: "saved-version",
    locale: "en-GB",
    voice_id: "sonia",
    enabled: true,
    rate_percent: 0,
    audio_asset_id: "saved-audio"
  };
  render(
    <InterfaceI18nProvider locale="en-US">
      <VoiceEditor
        {...props({
          mode: "association",
          locale: "en-GB",
          recommendationArea: "meaning",
          autoRecommend: false,
          voiceProfile: {
            voices: [setting],
            dubbing: {
              area: "meaning",
              uk: { mode: "local" },
              us: { mode: "local" }
            }
          },
          onVoiceProfileChange: vi.fn(),
          previewAdapter: adapter()
        })}
      />
    </InterfaceI18nProvider>
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Edit saved-version" })
  );
  expect(
    await screen.findByText(
      "Recordings are for this text’s British pronunciation and are saved separately from synthesised voices."
    )
  ).toBeVisible();
});

it("损坏的原始标注诊断随语言切换，保留原正文并且不提交修复", () => {
  const base = props();
  const value = {
    version: 2 as const,
    text: "raw text 保留",
    annotations: [{ type: "pause" as const, at: 999, duration_ms: 10 }]
  };
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <VoiceEditor {...base} value={value} />
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  expect(screen.getByText(/停顿位置必须合法/)).toBeVisible();
  view.rerender(content("en-GB"));
  expect(screen.getByText(/The pause position must be valid/)).toBeVisible();
  expect(
    document.querySelector(".tsz-ve-text")?.textContent ??
      document.body.textContent
  ).toContain("raw text 保留");
  expect(base.onChange).not.toHaveBeenCalled();
});

it("单侧正文变化只使本侧正式音频失效", async () => {
  const uk: VoiceSetting = {
    voice_id: "sonia",
    locale: "en-GB",
    enabled: true,
    rate_percent: 0,
    version_id: "uk-text",
    version_name: "英式",
    audio_asset_id: "uk-audio"
  };
  const us: VoiceSetting = {
    voice_id: "guy",
    locale: "en-US",
    enabled: true,
    rate_percent: 7,
    version_id: "us-text",
    version_name: "美式",
    audio_asset_id: "us-audio"
  };
  const onVoiceProfileChange = vi.fn();
  render(
    <VoiceEditor
      {...props({
        locale: "en-GB",
        previewAdapter: adapter(),
        voiceProfile: { voices: [uk, us] },
        onVoiceProfileChange
      })}
    />
  );
  await screen.findByRole("textbox", { name: "语音编辑器" });
  fireEvent.change(screen.getByRole("textbox", { name: "语音编辑器" }), {
    target: { value: "a safe harbour" }
  });
  await waitFor(() => expect(onVoiceProfileChange).toHaveBeenCalled());
  const profile = onVoiceProfileChange.mock.calls.at(-1)![0];
  expect(profile.voices[0]).not.toHaveProperty("audio_asset_id");
  expect(profile.voices[1]).toEqual(us);
});

it("单侧自动生成不被另一侧待生成缓存阻塞且保留另一侧草稿", async () => {
  const { useState } = await import("react");
  const us: VoiceSetting = {
    voice_id: "guy",
    locale: "en-US",
    enabled: true,
    rate_percent: 7,
    version_id: "us-cache",
    version_name: "美式缓存"
  };
  const uk: VoiceSetting = {
    voice_id: "sonia",
    locale: "en-GB",
    enabled: true,
    rate_percent: 0,
    version_id: "uk-recommendation",
    version_name: "原英式",
    audio_asset_id: "uk-existing"
  };
  const ryan = {
    ...VOICES[0]!,
    id: "ryan",
    label: "Ryan",
    gender: "male" as const
  };
  const generateAudio = vi.fn().mockResolvedValue(asset());
  const saved = vi.fn();
  const previewAdapter: VoicePreviewAdapter = {
    ...adapter(),
    listVoices: vi.fn().mockResolvedValue([...VOICES, ryan]),
    generateAudio,
    resolveVoices: vi.fn(
      async ({
        profile
      }: Parameters<NonNullable<VoicePreviewAdapter["resolveVoices"]>>[0]) => ({
        voices: profile.voices.filter((v) => v.enabled && v.locale === "en-GB"),
        source: { kind: "local" as const }
      })
    )
  };
  const loadRecommendations = vi.fn().mockResolvedValue([
    {
      id: uk.version_id,
      groupId: "group",
      groupName: "组",
      name: "原英式",
      locale: "en-GB",
      setting: uk
    },
    {
      id: "ryan-recommendation",
      groupId: "group",
      groupName: "组",
      name: "新英式",
      locale: "en-GB",
      setting: { voice_id: "ryan", enabled: true, rate_percent: 0 }
    }
  ]);
  function Harness() {
    const [profile, setProfile] = useState<
      import("@nyaapet/tsz-frontend-core/voice/types").VoiceProfile
    >({
      voices: [us, uk],
      dubbing: {
        area: "grammar",
        uk: { mode: "local" },
        us: { mode: "inherit" }
      }
    });
    return (
      <VoiceEditor
        {...props({
          locale: "en-GB",
          recommendationArea: "grammar",
          previewAdapter,
          loadRecommendations,
          voiceProfile: profile,
          onVoiceProfileChange: setProfile
        })}
        renderActions={(canComplete, _prepare, capture) => (
          <button disabled={!canComplete} onClick={() => saved(capture!(true))}>
            保存单侧回归
          </button>
        )}
      />
    );
  }
  render(<Harness />);
  const radio = await screen.findByRole("checkbox", { name: "新英式" });
  await waitFor(() => expect(radio).toBeEnabled());
  fireEvent.click(radio);
  await waitFor(() => expect(generateAudio).toHaveBeenCalledOnce());
  expect(generateAudio.mock.calls[0]![0].setting.voice_id).toBe("ryan");
  await waitFor(() => expect(screen.getByText("保存单侧回归")).toBeEnabled());
  expect(
    screen.queryByRole("button", { name: "取消启用失效音色 guy" })
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("保存单侧回归"));
  expect(
    saved.mock.calls[0]![0].voiceProfile.voices.find(
      (v: VoiceSetting) => v.voice_id === "guy"
    )
  ).toEqual(us);
  expect(saved.mock.calls[0]![0].voiceProfile.dubbing.us).toEqual({
    mode: "inherit"
  });
});
