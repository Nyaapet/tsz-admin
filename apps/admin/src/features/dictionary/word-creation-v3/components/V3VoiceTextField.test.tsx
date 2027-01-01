import type { PronunciationKeyboardMode } from "@tsz/voice-editor/dialog";
import { OnlineVoiceDraftContext } from "@tsz/voice-editor/online-draft";
import { VoiceAudioTasksContext, VoiceSaveContext } from "../voiceSaveContext";
import { PronunciationPreviewProvider } from "../../word-creation/PronunciationPreview";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  act,
  fireEvent,
  render as rtlRender,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EnglishTextV3,
  RichTextV3,
  TextLinkV3,
  VoiceProfileV3
} from "@tsz/types";
import { createRef, useRef, useState } from "react";
import { FormStudioContext } from "./formAccentEditors";

import type { AudioUploadAdapter, VoiceSetting } from "@tsz/voice-editor/types";

const state = vi.hoisted(() => ({
  canUpload: true,
  canGenerate: true,
  flags: {
    VOICE_EDITOR: true,
    VOICE_PREVIEW: false,
    VOICE_AUDIO_UPLOAD: true,
    SENTENCE_FORMATTING: true
  },
  listVoices: vi.fn(),
  synthesize: vi.fn(),
  recommendations: vi.fn(),
  upload: vi.fn(),
  resolveUrl: vi.fn()
}));

vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  usePermission: (permission: string) =>
    permission === "speech.generate" ? state.canGenerate : state.canUpload
}));
vi.mock("@/lib/env", () => ({ env: state.flags }));
vi.mock("@/features/dictionary/voice-editor/dataSource", () => ({
  loadAdminVoiceRecommendations: state.recommendations,
  adminVoicePreviewAdapter: {
    listVoices: state.listVoices,
    synthesize: state.synthesize
  },
  voicePreviewIsMock: false,
  adminAudioUploadAdapter: {
    upload: (...args: Parameters<AudioUploadAdapter["upload"]>) =>
      state.upload(...args),
    resolveUrl: (...args: Parameters<AudioUploadAdapter["resolveUrl"]>) =>
      state.resolveUrl(...args)
  } satisfies AudioUploadAdapter
}));

import { formsFixture, pronunciationFixture, UUIDS } from "../fixtures";
import { spellingAudioScope, spellingEditorValue } from "../spellingSpeech";
import {
  updateVariantSpelling,
  updateSpellingVoiceProfile
} from "../operations";
import {
  V3VoiceTextField,
  type SpellingSettingsOpener
} from "./V3VoiceTextField";
import { V3LinkedEnglishTextField } from "./V3LinkedEnglishTextField";

const render = (
  ui: Parameters<typeof rtlRender>[0],
  options?: Parameters<typeof rtlRender>[1]
) =>
  rtlRender(ui, {
    wrapper: ({ children }) => (
      <PronunciationPreviewProvider loadVoicesOnMount resolveVoicesOnMount>
        {children}
      </PronunciationPreviewProvider>
    ),
    ...options
  });

const VALUE: RichTextV3 = { version: 2, text: "hello there", annotations: [] };

const fieldCss = readFileSync(
  resolve(
    process.cwd(),
    process.cwd().endsWith("/apps/admin")
      ? "src/features/dictionary/word-creation-v3/components/V3VoiceTextField.css"
      : "apps/admin/src/features/dictionary/word-creation-v3/components/V3VoiceTextField.css"
  ),
  "utf8"
);

async function openVoiceAudioDetail(voice = "Sonia") {
  const checkbox = await screen.findByLabelText(`选用 ${voice}`);
  if (!(checkbox as HTMLInputElement).checked) fireEvent.click(checkbox);
  fireEvent.click(await screen.findByLabelText(`修改 ${voice}`));
  return screen.findByLabelText("当前文本口音录音");
}
async function openAudioPanel(voice = "Sonia") {
  fireEvent.click(screen.getByLabelText(/^打开.*编辑器$/));
  await screen.findByLabelText("标注工具栏", {}, { timeout: 10_000 });
  return openVoiceAudioDetail(voice);
}

beforeEach(() => {
  state.synthesize.mockReset();
  state.recommendations.mockReset().mockResolvedValue([]);
  state.canUpload = true;
  state.canGenerate = true;
  state.flags.VOICE_EDITOR = true;
  state.flags.SENTENCE_FORMATTING = true;
  state.flags.VOICE_PREVIEW = false;
  state.listVoices.mockResolvedValue([
    {
      id: "sonia",
      label: "Sonia",
      locale: "en-GB",
      gender: "female",
      styles: [],
      supportsRate: true,
      supportsPitch: false,
      isDefault: true
    }
  ]);
  state.flags.VOICE_AUDIO_UPLOAD = true;
  state.upload.mockReset();
  state.resolveUrl.mockReset();
});

it.each([
  { mode: "pronunciation", embedded: false },
  { mode: "grammar", embedded: false },
  { mode: "association", embedded: false },
  { mode: "association", embedded: true }
] as const)(
  "$mode 弹窗编辑不生成，完成时才生成并一次应用正文和配音（内嵌=$embedded）",
  async ({ mode, embedded }) => {
    state.flags.VOICE_PREVIEW = true;
    let finish!: (asset: import("@tsz/types").AudioAssetV3) => void;
    const generateAudio = vi.fn<
      NonNullable<
        import("@tsz/voice-editor/types").VoicePreviewAdapter["generateAudio"]
      >
    >(() => new Promise((resolve) => (finish = resolve)));
    const commit = vi.fn();
    const persist = vi.fn(async () => true);
    function Draft() {
      const [value, setValue] = useState(VALUE);
      const [profile, setProfile] = useState<VoiceProfileV3>({
        voices: [
          {
            voice_id: "sonia",
            version_id: "11111111-1111-4111-8111-111111111111",
            version_name: "Sonia",
            locale: "en-GB",
            enabled: true,
            rate_percent: 0,
            audio_asset_id: "saved"
          }
        ]
      });
      return (
        <V3VoiceTextField
          mode={mode}
          presentation={embedded ? "editor" : "field"}
          showDone={!embedded}
          onSave={embedded ? persist : undefined}
          ariaLabel="延迟生成正文"
          nodeId="deferred-field"
          field="value"
          dialect="uk"
          value={value}
          voiceProfile={profile}
          previewAdapter={{
            listVoices: state.listVoices,
            synthesize: state.synthesize,
            generateAudio
          }}
          onChange={setValue}
          onVoiceProfileChange={setProfile}
          onCommit={(result) => {
            commit(result);
            setValue(result.value);
            setProfile(result.voiceProfile!);
          }}
        />
      );
    }
    render(<Draft />);
    if (!embedded)
      fireEvent.click(screen.getByLabelText("打开延迟生成正文编辑器"));
    const input = await screen.findByLabelText("延迟生成正文");
    for (const text of ["hello", "hello new", "hello new text"]) {
      fireEvent.change(input, { target: { value: text } });
      await act(async () => {});
    }
    expect(generateAudio).not.toHaveBeenCalled();
    const complete = screen.getByLabelText(
      embedded ? "保存延迟生成正文修改" : "完成延迟生成正文编辑"
    );
    fireEvent.click(complete);
    await waitFor(() => expect(generateAudio).toHaveBeenCalledOnce());
    expect(commit).not.toHaveBeenCalled();
    expect(complete).toBeDisabled();
    await act(async () =>
      finish({
        id: "final",
        locale: "en-GB",
        gender: "female",
        content_type: "audio/mpeg",
        size_bytes: 100,
        original_name: "audio.mp3",
        created_at: "2026-11-15T00:00:00Z"
      })
    );
    await waitFor(() => expect(commit).toHaveBeenCalledOnce());
    if (embedded) {
      await waitFor(() => expect(persist).toHaveBeenCalledOnce());
      expect(persist.mock.invocationCallOrder[0]).toBeGreaterThan(
        commit.mock.invocationCallOrder[0]!
      );
    }
    expect(commit).toHaveBeenCalledWith(
      expect.objectContaining({
        value: expect.objectContaining({ text: "hello new text" }),
        voiceProfile: expect.objectContaining({
          voices: [expect.objectContaining({ audio_asset_id: "final" })]
        })
      })
    );
  }
);

it("语音弹窗取消不生成，完成失败保留输入并复用身份重试", async () => {
  state.flags.VOICE_PREVIEW = true;
  const generateAudio = vi
    .fn()
    .mockRejectedValueOnce(new Error("Azure unavailable"))
    .mockResolvedValueOnce({
      id: "retried",
      locale: "en-GB",
      gender: "female",
      content_type: "audio/mpeg",
      size_bytes: 100,
      original_name: "audio.mp3",
      created_at: "2026-11-15T00:00:00Z"
    });
  const commit = vi.fn();
  render(
    <V3VoiceTextField
      mode="association"
      ariaLabel="失败草稿"
      nodeId="retry-dialog"
      field="value"
      dialect="uk"
      value={VALUE}
      voiceProfile={{
        voices: [
          {
            voice_id: "sonia",
            version_id: "11111111-1111-4111-8111-111111111111",
            version_name: "Sonia",
            locale: "en-GB",
            enabled: true,
            rate_percent: 0,
            audio_asset_id: "saved"
          }
        ]
      }}
      previewAdapter={{
        listVoices: state.listVoices,
        synthesize: state.synthesize,
        generateAudio
      }}
      onChange={vi.fn()}
      onCommit={commit}
    />
  );
  fireEvent.click(screen.getByLabelText("打开失败草稿编辑器"));
  fireEvent.change(await screen.findByLabelText("失败草稿"), {
    target: { value: "cancelled" }
  });
  await act(async () => {});
  fireEvent.click(screen.getByLabelText("取消失败草稿编辑"));
  expect(generateAudio).not.toHaveBeenCalled();
  expect(commit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("打开失败草稿编辑器"));
  const input = await screen.findByLabelText("失败草稿");
  expect(input).toHaveValue(VALUE.text);
  fireEvent.change(input, { target: { value: "latest text" } });
  fireEvent.click(screen.getByLabelText("完成失败草稿编辑"));
  await screen.findByText("Azure unavailable");
  expect(input).toHaveValue("latest text");
  expect(commit).not.toHaveBeenCalled();
  const request = generateAudio.mock.calls[0]![0].requestId;
  fireEvent.click(screen.getByLabelText("完成失败草稿编辑"));
  await waitFor(() => expect(commit).toHaveBeenCalledOnce());
  expect(generateAudio.mock.calls[1]![0].requestId).toBe(request);
  expect(commit.mock.calls[0]![0].voiceProfile.voices[0].audio_asset_id).toBe(
    "retried"
  );
});

it("配音校验只阻止保存，不将例句关联编辑标记为未完成", async () => {
  state.flags.VOICE_PREVIEW = true;
  const setting: VoiceSetting = {
    voice_id: "sonia",
    version_id: "11111111-1111-4111-8111-111111111111",
    locale: "en-GB",
    enabled: true,
    rate_percent: 0
  };
  let finish!: (voices: VoiceSetting[]) => void;
  const resolveVoices = vi.fn(
    () =>
      new Promise<import("@tsz/types").AdminResolveDubbingResponse>(
        (resolve) => {
          finish = (voices) => resolve({ voices, source: { kind: "local" } });
        }
      )
  );
  const pending = vi.fn();
  render(
    <V3VoiceTextField
      mode="association"
      presentation="editor"
      showDone={false}
      value={VALUE}
      nodeId="sentence-pending"
      field="value"
      ariaLabel="关联例句"
      dialect="uk"
      voiceProfile={{
        voices: [setting],
        dubbing: {
          area: "example",
          uk: { mode: "local" },
          us: { mode: "local" }
        }
      }}
      previewAdapter={{
        listVoices: state.listVoices,
        synthesize: state.synthesize,
        resolveVoices
      }}
      onChange={vi.fn()}
      onSave={vi.fn(async () => true)}
      onDraftPendingChange={pending}
    />
  );
  await waitFor(() => expect(resolveVoices).toHaveBeenCalled());
  expect(
    screen.getByRole("button", { name: "保存关联例句修改" })
  ).toBeDisabled();
  expect(pending).toHaveBeenLastCalledWith(false);
  await act(async () => finish([setting]));
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "保存关联例句修改" })
    ).toBeEnabled()
  );
  expect(pending).toHaveBeenLastCalledWith(false);
});

it("没有生成权限时展开编辑器不自动生成，也不阻止保留配音配置的正文保存", async () => {
  state.flags.VOICE_PREVIEW = true;
  state.canGenerate = false;
  const generateAudio = vi.fn();
  render(
    <V3VoiceTextField
      mode="grammar"
      presentation="editor"
      value={VALUE}
      nodeId="no-generate"
      field="value"
      ariaLabel="受限正文"
      voiceProfile={{
        voices: [
          { voice_id: "sonia", locale: "en-GB", enabled: true, rate_percent: 0 }
        ]
      }}
      onVoiceProfileChange={vi.fn()}
      onChange={vi.fn()}
      onSave={vi.fn(async () => true)}
      previewAdapter={{
        listVoices: state.listVoices,
        synthesize: state.synthesize,
        generateAudio
      }}
    />
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "保存受限正文修改" })
    ).toBeEnabled()
  );
  expect(generateAudio).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "生成正式音频" })).toBeNull();
});

it("先在折叠字段输入再打开编辑器，保留已应用的首次推荐", async () => {
  state.flags.VOICE_PREVIEW = true;
  state.recommendations.mockResolvedValue([
    {
      id: "r",
      name: "慢读",
      groupName: "词形",
      locale: "en-GB",
      setting: { voice_id: "sonia", enabled: true, rate_percent: -25 }
    }
  ]);
  const onProfile = vi.fn();
  function Host() {
    const [value, setValue] = useState<RichTextV3>({
      version: 2,
      text: "",
      annotations: []
    });
    const [profile, setProfile] = useState<VoiceProfileV3>();
    return (
      <V3VoiceTextField
        mode="spelling"
        value={value}
        nodeId="new-word"
        field="spelling"
        ariaLabel="新拼写"
        onChange={setValue}
        voiceProfile={profile}
        onVoiceProfileChange={(next) => {
          setProfile(next);
          onProfile(next);
        }}
      />
    );
  }
  render(<Host />);
  await waitFor(() =>
    expect(screen.getByLabelText("新拼写")).not.toHaveAttribute("readonly")
  );
  fireEvent.change(screen.getByLabelText("新拼写"), {
    target: { value: "hello" }
  });
  fireEvent.click(screen.getByLabelText("打开新拼写编辑器"));
  await waitFor(() =>
    expect(
      within(screen.getByRole("group", { name: "英式 局部推荐" })).getByRole(
        "checkbox",
        { name: "慢读" }
      )
    ).toBeChecked()
  );
  fireEvent.click(screen.getByLabelText("完成新拼写编辑"));
  expect(onProfile).toHaveBeenCalledWith({
    dubbing: {
      area: "word" as const,
      uk: { mode: "inherit" },
      us: { mode: "inherit" }
    },
    voices: [
      {
        voice_id: "sonia",
        enabled: true,
        rate_percent: -25,
        version_id: "r",
        version_name: "慢读",
        locale: "en-GB"
      }
    ]
  });
}, 15000);

it("折叠拼写输入直接保存后，正文和默认推荐一起读回", async () => {
  state.flags.VOICE_PREVIEW = true;
  state.recommendations.mockResolvedValue([
    {
      id: "first",
      name: "慢读",
      groupName: "词形",
      locale: "en-GB",
      setting: { voice_id: "sonia", enabled: true, rate_percent: -25 }
    }
  ]);
  const initial = updateVariantSpelling(formsFixture(), UUIDS.common_variant, {
    version: 2,
    text: "",
    annotations: []
  });
  const variantOf = (content: typeof initial) => {
    const regions = content.pos[0]!.forms[0]!.regional_variants;
    if (regions.mode !== "common") throw new Error("expected common");
    return regions.common;
  };
  delete variantOf(initial).spelling_speech;
  const saved = vi.fn();
  function Host() {
    const [content, setContent] = useState(initial);
    const variant = variantOf(content);
    return (
      <>
        <V3VoiceTextField
          mode="spelling"
          ariaLabel="直接录入拼写"
          field="spelling"
          nodeId={variant.id}
          value={spellingEditorValue(variant)}
          voiceProfile={variant.spelling_speech?.voice_profile}
          onChange={(next) =>
            setContent(updateVariantSpelling(content, variant.id, next))
          }
          onVoiceProfileChange={(profile) =>
            setContent(
              updateSpellingVoiceProfile(content, [variant.id], profile)
            )
          }
        />
        <button onClick={() => saved(structuredClone(content))}>
          保存词形
        </button>
      </>
    );
  }
  const view = render(<Host />);
  const input = screen.getByLabelText("直接录入拼写");
  await waitFor(() => expect(input).not.toHaveAttribute("readonly"));
  fireEvent.change(input, { target: { value: "hello" } });
  fireEvent.click(screen.getByText("保存词形"));
  const wire = saved.mock.lastCall![0] as typeof initial;
  expect(variantOf(wire).spelling).toBe("hello");
  expect(variantOf(wire).spelling_speech?.voice_profile).toEqual({
    dubbing: {
      area: "word" as const,
      uk: { mode: "inherit" },
      us: { mode: "inherit" }
    },
    voices: [
      {
        voice_id: "sonia",
        enabled: true,
        rate_percent: -25,
        version_id: "first",
        version_name: "慢读",
        locale: "en-GB"
      }
    ]
  });
  expect(screen.queryByRole("dialog")).toBeNull();
  view.unmount();
  const profileChanged = vi.fn();
  const variant = variantOf(wire);
  render(
    <V3VoiceTextField
      mode="spelling"
      ariaLabel="已保存拼写"
      field="spelling"
      nodeId={variant.id}
      value={spellingEditorValue(variant)}
      voiceProfile={variant.spelling_speech?.voice_profile}
      onChange={vi.fn()}
      onVoiceProfileChange={profileChanged}
    />
  );
  expect(screen.getByLabelText("已保存拼写")).toHaveValue("hello");
  expect(profileChanged).not.toHaveBeenCalled();
});

it("折叠字段的默认勾选不依赖打开编辑器或试听，生成资产随原保存链路提交", async () => {
  state.flags.VOICE_PREVIEW = true;
  const setting: VoiceSetting = {
    voice_id: "sonia",
    version_id: UUIDS.pronunciation,
    locale: "en-GB",
    enabled: true,
    rate_percent: -25
  };
  const generateAudio = vi.fn().mockResolvedValue({ id: "formal-default" });
  const onProfile = vi.fn();
  const audioTasks = new Map<string, () => Promise<boolean>>();
  function Host() {
    const [profile, setProfile] = useState<VoiceProfileV3>({
      voices: [setting]
    });
    return (
      <VoiceSaveContext.Provider value={{ save: async () => true, audioTasks }}>
        <V3VoiceTextField
          mode="grammar"
          value={VALUE}
          nodeId="automatic-default"
          field="value"
          ariaLabel="自动配音正文"
          dialect="uk"
          voiceProfile={profile}
          onVoiceProfileChange={(next) => {
            setProfile(next);
            onProfile(next);
          }}
          onChange={vi.fn()}
          previewAdapter={{
            listVoices: state.listVoices,
            synthesize: state.synthesize,
            generateAudio
          }}
        />
      </VoiceSaveContext.Provider>
    );
  }
  render(<Host />);
  expect(generateAudio).not.toHaveBeenCalled();
  await act(async () => {
    for (const wait of [...audioTasks.values()])
      expect(await wait()).toBe(true);
  });
  await waitFor(() => expect(generateAudio).toHaveBeenCalledTimes(1));
  expect(generateAudio).toHaveBeenCalledWith(
    expect.objectContaining({ content: VALUE, setting }),
    expect.objectContaining({ signal: expect.any(AbortSignal) })
  );
  await waitFor(() =>
    expect(onProfile).toHaveBeenLastCalledWith({
      voices: [{ ...setting, audio_asset_id: "formal-default" }]
    })
  );
  for (const wait of audioTasks.values()) expect(await wait()).toBe(true);
  expect(state.synthesize).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("标注工具栏")).not.toBeInTheDocument();
});

it("默认推荐加载期间不能提交正文，失败后保留手动录入入口", async () => {
  let reject!: (error: Error) => void;
  state.recommendations.mockImplementation(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      })
  );
  const onChange = vi.fn();
  render(
    <V3VoiceTextField
      mode="spelling"
      ariaLabel="等待推荐"
      field="spelling"
      nodeId="pending"
      value={{ version: 2, text: "", annotations: [] }}
      onChange={onChange}
      onVoiceProfileChange={vi.fn()}
    />
  );
  const input = screen.getByLabelText("等待推荐");
  expect(input).toHaveAttribute("readonly");
  const loading = screen.getByRole("status");
  expect(loading).toHaveTextContent("正在加载默认配音");
  expect(input).toHaveAttribute("aria-busy", "true");
  expect(input).toHaveAccessibleDescription(loading.textContent!);
  expect(input.parentElement).toContainElement(loading);
  fireEvent.change(input, { target: { value: "hello" } });
  expect(onChange).not.toHaveBeenCalled();
  reject(new Error("offline"));
  await screen.findByText("默认配音加载失败，可继续输入并打开编辑器选择音色。");
  expect(input).not.toHaveAttribute("readonly");
  expect(input).not.toHaveAttribute("aria-busy");
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: "hello" } });
  expect(onChange).toHaveBeenCalledWith(
    { version: 2, text: "hello", annotations: [] },
    undefined
  );
});

it("默认配音就绪后保留输入框并恢复占位提示和录入", async () => {
  let finish!: () => void;
  state.recommendations.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = () => resolve([]);
      })
  );
  const onChange = vi.fn();
  render(
    <V3VoiceTextField
      mode="spelling"
      ariaLabel="等待推荐"
      placeholder="词形拼写"
      field="spelling"
      nodeId="pending"
      value={{ version: 2, text: "", annotations: [] }}
      onChange={onChange}
      onVoiceProfileChange={vi.fn()}
    />
  );
  const input = screen.getByLabelText("等待推荐");
  expect(input).not.toHaveAttribute("placeholder");
  fireEvent.focus(input);
  await act(async () => finish());
  expect(screen.getByLabelText("等待推荐")).toBe(input);
  expect(input).toHaveAttribute("placeholder", "词形拼写");
  expect(input).not.toHaveAttribute("aria-busy");
  expect(input).not.toHaveAttribute("aria-describedby");
  expect(input).not.toHaveAttribute("readonly");
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: "hello" } });
  expect(onChange).toHaveBeenCalledWith(
    { version: 2, text: "hello", annotations: [] },
    undefined
  );
});

it.each([
  { text: "已有正文", profile: undefined },
  { text: "", profile: { voices: [] } }
])("旧文本或显式空配置不自动采用推荐：$text", ({ text, profile }) => {
  const changed = vi.fn();
  render(
    <V3VoiceTextField
      mode="spelling"
      ariaLabel="保留配置"
      field="spelling"
      nodeId="existing"
      value={{ version: 2, text, annotations: [] }}
      voiceProfile={profile}
      onChange={vi.fn()}
      onVoiceProfileChange={changed}
    />
  );
  expect(state.recommendations).not.toHaveBeenCalled();
  expect(changed).not.toHaveBeenCalled();
});

it("折叠释义只复制有效口音的首位推荐，不回填失效推荐", async () => {
  state.recommendations.mockResolvedValue([
    {
      id: "uk",
      name: "英式",
      groupName: "释义",
      locale: "en-GB",
      setting: { voice_id: "sonia", enabled: true, rate_percent: -25 }
    },
    {
      id: "us",
      name: "已下线",
      groupName: "释义",
      locale: "en-US",
      setting: { voice_id: "missing", enabled: true, rate_percent: 0 }
    }
  ]);
  const changed = vi.fn();
  render(
    <V3VoiceTextField
      mode="association"
      recommendationArea="meaning"
      ariaLabel="新释义"
      field="meaning"
      nodeId="meaning"
      value={{ version: 2, text: "", annotations: [] }}
      onChange={vi.fn()}
      onVoiceProfileChange={changed}
    />
  );
  await screen.findByText("部分首位推荐已失效，请打开编辑器选择其他音色。");
  fireEvent.change(screen.getByLabelText("新释义"), {
    target: { value: "hello" }
  });
  expect(state.recommendations).toHaveBeenCalledWith(
    expect.objectContaining({ area: "meaning" })
  );
  expect(changed).toHaveBeenCalledWith({
    dubbing: {
      area: "meaning",
      uk: { mode: "inherit" },
      us: { mode: "inherit" }
    },
    voices: [
      {
        voice_id: "sonia",
        enabled: true,
        rate_percent: -25,
        version_id: "uk",
        version_name: "英式",
        locale: "en-GB"
      }
    ]
  });
});

it.each(["后续适用组", "全局常用"])(
  "折叠输入跳过失效首组并采用%s的首个合格推荐",
  async (groupName) => {
    state.recommendations.mockResolvedValue([
      {
        id: "invalid-first",
        name: "失效",
        groupName: "首组",
        locale: "en-GB",
        setting: { voice_id: "missing", enabled: true, rate_percent: 0 }
      },
      {
        id: "usable",
        name: "有效推荐",
        groupName,
        locale: "en-GB",
        setting: { voice_id: "sonia", enabled: true, rate_percent: -25 }
      },
      {
        id: "later",
        name: "更后推荐",
        groupName,
        locale: "en-GB",
        setting: { voice_id: "sonia", enabled: true, rate_percent: 0 }
      }
    ]);
    const changed = vi.fn();
    render(
      <V3VoiceTextField
        mode="spelling"
        dialect="uk"
        ariaLabel="优先级拼写"
        field="spelling"
        nodeId="priority-word"
        value={{ version: 2, text: "", annotations: [] }}
        onChange={vi.fn()}
        onVoiceProfileChange={changed}
      />
    );
    await waitFor(() =>
      expect(screen.getByLabelText("优先级拼写")).not.toHaveAttribute(
        "readonly"
      )
    );
    fireEvent.change(screen.getByLabelText("优先级拼写"), {
      target: { value: "hello" }
    });
    expect(changed).toHaveBeenCalledWith({
      dubbing: {
        area: "word" as const,
        uk: { mode: "inherit" },
        us: { mode: "inherit" }
      },
      voices: [
        {
          voice_id: "sonia",
          enabled: true,
          rate_percent: -25,
          version_id: "usable",
          version_name: "有效推荐",
          locale: "en-GB"
        }
      ]
    });
    expect(
      screen.queryByText("部分首位推荐已失效，请打开编辑器选择其他音色。")
    ).not.toBeInTheDocument();
  }
);

it("切换节点后忽略上一节点迟到的默认推荐", async () => {
  let resolve!: (items: unknown[]) => void;
  let signal!: AbortSignal;
  state.recommendations.mockImplementationOnce((input) => {
    signal = input.signal;
    return new Promise((done) => {
      resolve = done;
    });
  });
  const changed = vi.fn();
  const field = (nodeId: string, text: string) => (
    <V3VoiceTextField
      mode="spelling"
      ariaLabel="当前拼写"
      field="spelling"
      nodeId={nodeId}
      value={{ version: 2, text, annotations: [] }}
      onChange={vi.fn()}
      onVoiceProfileChange={changed}
    />
  );
  const view = render(field("new", ""));
  view.rerender(field("saved", "existing"));
  expect(signal.aborted).toBe(true);
  resolve([]);
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  expect(changed).not.toHaveBeenCalled();
  expect(screen.getByLabelText("当前拼写")).toHaveValue("existing");
});

it("未录入词形拼写可直接输入，并提供编辑器入口", () => {
  const onChange = vi.fn();
  render(
    <V3VoiceTextField
      mode="spelling"
      value={{ version: 2, text: "", annotations: [] }}
      onChange={onChange}
      ariaLabel="英式拼写"
      nodeId="spelling-uk"
      field="spelling"
    />
  );
  const input = screen.getByLabelText("英式拼写");
  expect(input).not.toHaveAttribute("readonly");
  expect(input).not.toHaveClass("v3-voice-text-large-preview");
  expect(
    screen.getByRole("button", { name: "打开英式拼写编辑器" })
  ).toBeInTheDocument();
  fireEvent.change(input, { target: { value: "translated" } });
  expect(onChange).toHaveBeenCalledWith(
    { version: 2, text: "translated", annotations: [] },
    undefined
  );
  fireEvent.blur(input);
  expect(input).not.toHaveAttribute("readonly");
});

it("词形拼写收起态只渲染单层输入框", () => {
  render(
    <V3VoiceTextField
      mode="spelling"
      value={{ version: 2, text: "finance", annotations: [] }}
      onChange={vi.fn()}
      ariaLabel="英式拼写"
      nodeId="spelling-focused"
      field="spelling"
    />
  );
  const input = screen.getByLabelText("英式拼写");
  expect(document.querySelector(".v3-grammar-preview-content")).toBeNull();
  expect(input).toHaveValue("finance");
});

it("词形拼写收起态不挂载预览层", () => {
  const { container } = render(
    <V3VoiceTextField
      mode="spelling"
      value={{ version: 2, text: "finance", annotations: [] }}
      onChange={vi.fn()}
      ariaLabel="英式拼写"
      nodeId="spelling-preview"
      field="spelling"
    />
  );
  expect(container.querySelector(".v3-spelling-preview")).toBeNull();
  expect(screen.getByLabelText("英式拼写")).not.toHaveAttribute("tabindex");
});

it("带拼写标注时聚焦输入框会卸载预览层", () => {
  render(
    <V3VoiceTextField
      mode="spelling"
      value={{
        version: 2,
        text: "finance",
        annotations: [{ type: "italic", start: 0, end: 7 }]
      }}
      onChange={vi.fn()}
      ariaLabel="带标注拼写"
      nodeId="spelling-markup-focus"
      field="spelling"
    />
  );
  const input = screen.getByLabelText("带标注拼写");
  expect(document.querySelector(".v3-grammar-preview-content")).toHaveClass(
    "v3-spelling-preview-content"
  );
  fireEvent.focus(input);
  expect(document.querySelector(".v3-grammar-preview-content")).toBeNull();
});

describe("V3VoiceTextField 取消和收起态", () => {
  // rc-util 的 test-id 会让嵌套弹窗清除外层的 Esc 栈；使用开发环境的真实唯一 ID。
  beforeEach(() => vi.stubEnv("NODE_ENV", "development"));
  afterEach(() => vi.unstubAllEnvs());
  function Host() {
    const [value, setValue] = useState<RichTextV3>({
      version: 2,
      text: "hello there",
      annotations: [{ type: "pause", at: 5, duration_ms: 500 }]
    });
    return (
      <>
        <V3VoiceTextField
          mode="grammar"
          value={value}
          onChange={(next) => setValue(next as RichTextV3)}
          ariaLabel="测试语法"
          nodeId="cancel-test"
          field="content"
        />
        <output data-testid="cancel-value">{JSON.stringify(value)}</output>
      </>
    );
  }

  it("收起态隐藏停顿标签但不删除数据，编辑态仍可查看与调整", async () => {
    render(<Host />);
    expect(
      document.querySelector(".v3-grammar-preview-content")?.textContent
    ).not.toContain("500");
    expect(
      JSON.parse(screen.getByTestId("cancel-value").textContent!).annotations
    ).toHaveLength(1);
    fireEvent.click(screen.getByLabelText("打开测试语法编辑器"));
    expect(
      await screen.findByLabelText(
        "编辑第 1 处停顿 0.5 秒",
        {},
        { timeout: 10000 }
      )
    ).toBeInTheDocument();
  });

  it("取消恢复本次展开前的标注，完成保留本次修改，再次取消不回退前一会话", async () => {
    render(<Host />);
    const open = async () => {
      fireEvent.click(screen.getByLabelText("打开测试语法编辑器"));
      await screen.findByRole(
        "toolbar",
        { name: "标注工具栏" },
        { timeout: 10000 }
      );
    };
    await open();
    fireEvent.click(screen.getByLabelText("编辑第 1 处停顿 0.5 秒"));
    fireEvent.click(screen.getByLabelText("停顿 1 秒"));
    expect(
      JSON.parse(screen.getByTestId("cancel-value").textContent!).annotations[0]
        .duration_ms
    ).toBe(500);
    expect(screen.getByLabelText("编辑第 1 处停顿 1 秒")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("取消测试语法编辑"));
    expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
    expect(
      JSON.parse(screen.getByTestId("cancel-value").textContent!).annotations[0]
        .duration_ms
    ).toBe(500);
    await open();
    fireEvent.click(screen.getByLabelText("编辑第 1 处停顿 0.5 秒"));
    fireEvent.click(screen.getByLabelText("停顿 2 秒"));
    fireEvent.click(screen.getByLabelText("完成测试语法编辑"));
    await open();
    fireEvent.click(screen.getByLabelText("编辑第 1 处停顿 2 秒"));
    fireEvent.click(screen.getByRole("button", { name: "移除停顿" }));
    fireEvent.click(screen.getByLabelText("取消测试语法编辑"));
    expect(
      JSON.parse(screen.getByTestId("cancel-value").textContent!).annotations[0]
        .duration_ms
    ).toBe(2000);
  });

  it.each(["正文", "停顿", "音色"])(
    "%s 改动未完成时 Esc 不关闭弹窗或丢失改动",
    async (kind) => {
      state.flags.VOICE_PREVIEW = true;
      render(<Host />);
      fireEvent.click(screen.getByLabelText("打开测试语法编辑器"));
      await screen.findByRole(
        "toolbar",
        { name: "标注工具栏" },
        { timeout: 10000 }
      );
      if (kind === "正文") {
        fireEvent.change(screen.getByLabelText("测试语法"), {
          target: { value: "hello there again" }
        });
      } else if (kind === "停顿") {
        fireEvent.click(screen.getByLabelText("编辑第 1 处停顿 0.5 秒"));
        fireEvent.click(screen.getByRole("button", { name: "移除停顿" }));
      } else {
        fireEvent.click(await screen.findByLabelText("选用 Sonia"));
      }
      const escape = () =>
        fireEvent.keyDown(screen.getByRole("dialog"), {
          key: "Escape",
          keyCode: 27
        });
      escape();
      expect(screen.getByRole("toolbar")).toBeInTheDocument();
      escape();
      expect(screen.getByRole("toolbar")).toBeInTheDocument();
      if (kind === "正文")
        expect(screen.getByLabelText("测试语法")).toHaveValue(
          "hello there again"
        );
      else if (kind === "停顿")
        expect(screen.queryByLabelText("编辑第 1 处停顿 0.5 秒")).toBeNull();
      else expect(screen.getByLabelText("选用 Sonia")).toBeChecked();
      fireEvent.click(screen.getByLabelText("完成测试语法编辑"));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      const saved = JSON.parse(screen.getByTestId("cancel-value").textContent!);
      if (kind === "正文") expect(saved.text).toBe("hello there again");
      else if (kind === "停顿") expect(saved.annotations).toEqual([]);
    }
  );

  it("没有改动或撤销回原内容后 Esc 仍可关闭弹窗", async () => {
    render(<Host />);
    const open = async () => {
      fireEvent.click(screen.getByLabelText("打开测试语法编辑器"));
      await screen.findByRole(
        "toolbar",
        { name: "标注工具栏" },
        { timeout: 10000 }
      );
    };
    const escape = () =>
      fireEvent.keyDown(screen.getByRole("dialog"), {
        key: "Escape",
        keyCode: 27
      });
    await open();
    escape();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await open();
    fireEvent.change(screen.getByLabelText("测试语法"), {
      target: { value: "hello there again" }
    });
    fireEvent.click(screen.getByRole("button", { name: "上一步" }));
    expect(screen.getByLabelText("测试语法")).toHaveValue("hello there");
    escape();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("V3VoiceTextField 语种筛选", () => {
  async function openVoicePanel() {
    fireEvent.click(screen.getByRole("button", { name: /^打开.*编辑器$/ }));
    await screen.findByRole(
      "toolbar",
      { name: "标注工具栏" },
      { timeout: 10_000 }
    );
    const voices = screen.getByRole("button", { name: /发音/ });
    if (voices.getAttribute("aria-expanded") !== "true")
      fireEvent.click(voices);
  }

  // uk 必须落 en-GB、us 必须落 en-US：映射写反了不会报错，只会静默上线。
  it("英式栏只留 BrE 音色，美式栏筛掉它", async () => {
    state.flags.VOICE_PREVIEW = true;
    const { unmount } = render(
      <V3VoiceTextField
        mode="dict-phonetic"
        dialect="uk"
        ariaLabel="字典音标"
        field="dict_phonetic"
        nodeId="pronunciation"
        value={VALUE}
        onChange={vi.fn()}
      />
    );
    await openVoicePanel();
    expect(
      await screen.findByRole("checkbox", { name: "启用 Sonia" })
    ).toBeInTheDocument();
    unmount();

    render(
      <V3VoiceTextField
        mode="dict-phonetic"
        dialect="us"
        ariaLabel="字典音标"
        field="dict_phonetic"
        nodeId="pronunciation"
        value={VALUE}
        onChange={vi.fn()}
      />
    );
    await openVoicePanel();
    await waitFor(() =>
      expect(document.querySelector(".tsz-ve-speech-panel")).not.toBeNull()
    );
    expect(screen.queryByRole("checkbox", { name: "启用 Sonia" })).toBeNull();
  });
});

it("宿主统一保存时音色配置直接回传且不显示内部完成按钮", async () => {
  state.flags.VOICE_PREVIEW = true;
  const onVoiceProfileChange = vi.fn();
  render(
    <V3VoiceTextField
      mode="association"
      presentation="editor"
      showDone={false}
      ariaLabel="例句正文"
      field="value"
      nodeId="sentence-voice"
      value={VALUE}
      onChange={vi.fn()}
      onVoiceProfileChange={onVoiceProfileChange}
    />
  );
  fireEvent.click(await screen.findByLabelText("选用 Sonia"));
  expect(onVoiceProfileChange).toHaveBeenCalledWith({
    dubbing: {
      area: "example",
      uk: { mode: "local" },
      us: { mode: "inherit" }
    },
    voices: [
      {
        voice_id: "sonia",
        enabled: true,
        rate_percent: 0,
        version_id: expect.any(String),
        version_name: "Sonia",
        locale: "en-GB"
      }
    ]
  });
  expect(screen.queryByLabelText("完成例句正文编辑")).toBeNull();
});

describe("V3VoiceTextField 上传音频", () => {
  it("未授予上传权限时宿主传入禁用状态", async () => {
    state.canUpload = false;
    render(
      <V3VoiceTextField
        ariaLabel="测试正文"
        nodeId="task102"
        field="text"
        mode="grammar"
        value={VALUE}
        onChange={vi.fn()}
      />
    );
    const panel = within(await openAudioPanel());
    expect(panel.getByLabelText("上传音频")).toBeDisabled();
    expect(panel.getByText("没有上传音频的权限")).toBeInTheDocument();
    expect(state.upload).not.toHaveBeenCalled();
  });

  it("后端仅支持语法结构音频时，正文关联模式不开放上传", async () => {
    render(
      <V3VoiceTextField
        mode="association"
        ariaLabel="英文例句"
        field="value"
        nodeId="example"
        value={VALUE}
        onChange={vi.fn()}
        onAudioAssetsChange={vi.fn()}
      />
    );
    const panel = within(await openAudioPanel());
    expect(panel.getByRole("button", { name: "选择音频文件" })).toBeDisabled();
    expect(state.upload).not.toHaveBeenCalled();
  });
  it.each([true, false])(
    "内部完成按钮=%s 时上传资产按对应提交方式回传，上传中阻止完成",
    async (showDone) => {
      state.upload.mockImplementation(async ({ file, locale, gender }) => ({
        id: "asset-1",
        locale,
        gender,
        content_type: file.type,
        size_bytes: file.size,
        duration_ms: null,
        original_name: file.name,
        created_at: "2026-09-06T00:00:00Z"
      }));
      const onAudioAssetsChange = vi.fn();
      const onDraftPendingChange = vi.fn();
      render(
        <V3VoiceTextField
          ariaLabel="语法结构 1 通用内容"
          showDone={showDone}
          presentation={showDone ? "field" : "editor"}
          onDraftPendingChange={onDraftPendingChange}
          field="content"
          nodeId="variant-1"
          onChange={vi.fn()}
          onAudioAssetsChange={onAudioAssetsChange}
          value={VALUE}
        />
      );
      const recording = showDone
        ? await openAudioPanel()
        : await openVoiceAudioDetail();
      const panel = within(recording);
      fireEvent.change(panel.getByLabelText("上传音频"), {
        target: {
          files: [
            new File([new Uint8Array(3)], "a.mp3", { type: "audio/mpeg" })
          ]
        }
      });
      await panel.findByLabelText("试听 a.mp3");
      const detail = recording.closest<HTMLElement>('[role="dialog"]')!;
      fireEvent.click(
        within(detail).getByRole("button", { name: "保存配音设置" })
      );
      if (showDone) {
        expect(onAudioAssetsChange).not.toHaveBeenCalled();
        fireEvent.click(screen.getByLabelText("完成语法结构 1 通用内容编辑"));
      } else {
        expect(onDraftPendingChange).toHaveBeenCalledWith(true);
        expect(onDraftPendingChange).toHaveBeenLastCalledWith(false);
      }
      await waitFor(() => expect(onAudioAssetsChange).toHaveBeenCalledTimes(1));
      expect(onAudioAssetsChange).toHaveBeenCalledWith([
        {
          id: "asset-1",
          locale: "en-GB",
          gender: "female",
          content_type: "audio/mpeg",
          size_bytes: 3,
          duration_ms: null,
          original_name: "a.mp3",
          created_at: "2026-09-06T00:00:00Z"
        }
      ]);
    }
  );

  it("已有的 audio_assets 原样列出来；开关关着时面板置灰但列表仍在", async () => {
    state.flags.VOICE_AUDIO_UPLOAD = false;
    state.listVoices.mockResolvedValue([
      {
        id: "aria",
        label: "Aria",
        locale: "en-US",
        gender: "female",
        styles: [],
        supportsRate: true,
        supportsPitch: false,
        isDefault: true
      }
    ]);
    render(
      <V3VoiceTextField
        ariaLabel="语法结构 1 通用内容"
        field="content"
        nodeId="variant-1"
        onChange={vi.fn()}
        audioAssets={[
          {
            id: "asset-9",
            locale: "en-US",
            gender: "male",
            content_type: "audio/mpeg",
            size_bytes: 3,
            original_name: "old.mp3",
            created_at: "2026-09-06T00:00:00Z"
          }
        ]}
        value={VALUE}
      />
    );
    const panel = within(await openAudioPanel("Aria"));
    expect(panel.getByLabelText("试听 old.mp3")).toBeInTheDocument();
    expect(panel.getByRole("button", { name: "选择音频文件" })).toBeDisabled();
    expect(panel.getByText("音频上传未启用")).toBeInTheDocument();
  });
});

it("降级文本框在插入文本后平移原标注和关联", () => {
  state.flags.VOICE_EDITOR = false;
  const onChange = vi.fn();
  render(
    <V3VoiceTextField
      mode="association"
      ariaLabel="例句正文"
      field="value"
      nodeId="v"
      onChange={onChange}
      value={{
        version: 2,
        text: "hello there",
        annotations: [{ type: "emphasis", start: 6, end: 11, level: "core" }]
      }}
      textLinks={[
        {
          id: "link",
          source_segments: [{ start: 6, end: 11, surface: "there" }],
          target_word_id: "w",
          target_publication_id: "p",
          target_pos_id: "pos",
          target_base_form_id: "b",
          target_form_id: "f",
          target_variant_id: "v",
          target_meaning_id: "s"
        }
      ]}
    />
  );
  fireEvent.change(screen.getByLabelText("例句正文"), {
    target: { value: "oh hello there" }
  });
  expect(onChange.mock.lastCall![0].annotations).toEqual([
    { type: "emphasis", start: 9, end: 14, level: "core" }
  ]);
  expect(onChange.mock.lastCall![1][0].source_segments).toEqual([
    { start: 9, end: 14, surface: "there" }
  ]);
});

it("页面只读、弹窗编辑；多行正文、关联和设置往返不丢失", async () => {
  state.flags.VOICE_PREVIEW = true;
  const observe = vi.fn();
  function Host() {
    const [value, setValue] = useState<RichTextV3>({
      version: 2,
      text: "hello\nthere",
      annotations: [{ type: "emphasis", start: 6, end: 11, level: "core" }]
    });
    const [links, setLinks] = useState<TextLinkV3[]>([
      {
        id: "link",
        source_segments: [{ start: 6, end: 11, surface: "there" }],
        target_word_id: "w",
        target_publication_id: "p",
        target_pos_id: "pos",
        target_base_form_id: "b",
        target_form_id: "f",
        target_variant_id: "v",
        target_meaning_id: "s"
      }
    ]);
    return (
      <V3VoiceTextField
        mode="association"
        ariaLabel="英文例句"
        field="value"
        nodeId="example"
        value={value}
        textLinks={links}
        voiceProfile={{
          voices: [{ voice_id: "sonia", enabled: false, rate_percent: 25 }]
        }}
        onChange={(next, nextLinks) => {
          setValue(next);
          setLinks(nextLinks ?? []);
          observe(next, nextLinks);
        }}
      />
    );
  }
  render(<Host />);
  expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
  expect(screen.getByLabelText("英文例句")).toHaveValue("hello\nthere");
  expect(observe).not.toHaveBeenCalled();
  expect(screen.getByLabelText("英文例句")).toHaveAttribute("readonly");
  fireEvent.click(screen.getByLabelText("打开英文例句编辑器"));
  const editor = await screen.findByRole("dialog", { name: "编辑英文例句" });
  await within(editor).findByRole("toolbar", { name: "标注工具栏" });
  expect(
    within(editor).getByRole("button", { name: "编辑文本" })
  ).toBeInTheDocument();
  expect(within(editor).getByLabelText("英文例句")).not.toHaveAttribute(
    "readonly"
  );
  fireEvent.change(within(editor).getByLabelText("英文例句"), {
    target: { value: "oh hello\nthere" }
  });
  fireEvent.click(within(editor).getByLabelText("完成英文例句编辑"));
  expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
  expect(screen.getByLabelText("英文例句")).toHaveValue("oh hello\nthere");
  expect(screen.getByLabelText("英文例句")).toHaveAttribute("readonly");
  expect(screen.getByLabelText("英文例句")).toHaveAttribute(
    "data-v3-node-id",
    "example"
  );
  expect(observe.mock.lastCall?.[0].annotations).toEqual([
    { type: "emphasis", start: 9, end: 14, level: "core" }
  ]);
  expect(observe.mock.lastCall?.[1][0].source_segments).toEqual([
    { start: 9, end: 14, surface: "there" }
  ]);
  fireEvent.click(screen.getByLabelText("打开英文例句编辑器"));
  const reopened = await screen.findByRole("dialog", { name: "编辑英文例句" });
  await within(reopened).findByRole("toolbar", { name: "标注工具栏" });
  expect(within(reopened).getByLabelText("英文例句")).toHaveValue(
    "oh hello\nthere"
  );
  fireEvent.click(await within(reopened).findByLabelText("选用 Sonia"));
  fireEvent.click(await within(reopened).findByLabelText("修改 Sonia"));
  const voiceDetail = (await screen.findByLabelText("当前音色语速")).closest(
    '[role="dialog"]'
  ) as HTMLElement;
  expect(await within(voiceDetail).findByLabelText("当前音色语速")).toHaveValue(
    "1.25"
  );
  expect(document.querySelectorAll(".tsz-ve-letter.is-linked")).toHaveLength(5);
});

it("普通首次输入可保存，关闭能力或只读时不能打开编辑器", () => {
  const onChange = vi.fn();
  const { rerender } = render(
    <V3VoiceTextField
      value={{ version: 2, text: "", annotations: [] }}
      ariaLabel="语法"
      nodeId="v"
      field="content"
      onChange={onChange}
    />
  );
  fireEvent.change(screen.getByLabelText("语法"), {
    target: { value: "changed" }
  });
  expect(onChange.mock.lastCall?.[0].text).toBe("changed");
  rerender(
    <V3VoiceTextField
      value={VALUE}
      ariaLabel="语法"
      nodeId="v"
      field="content"
      onChange={onChange}
      readOnly
    />
  );
  expect(screen.getByLabelText("打开语法编辑器")).toBeDisabled();
  expect(screen.getByLabelText("语法")).toHaveAttribute("readonly");
  state.flags.VOICE_EDITOR = false;
  rerender(
    <V3VoiceTextField
      value={VALUE}
      ariaLabel="语法"
      nodeId="v"
      field="content"
      onChange={onChange}
    />
  );
  expect(screen.queryByLabelText("打开语法编辑器")).not.toBeInTheDocument();
});

it("正文为空或仅空白也能打开编辑器进行首次录入", () => {
  const onChange = vi.fn();
  const blank: RichTextV3 = { version: 2, text: "", annotations: [] };
  const { rerender } = render(
    <V3VoiceTextField
      value={blank}
      ariaLabel="语法"
      nodeId="v"
      field="content"
      onChange={onChange}
    />
  );
  expect(screen.getByLabelText("打开语法编辑器")).toBeEnabled();

  // 只有空白同样可以录入。
  rerender(
    <V3VoiceTextField
      value={{ version: 2, text: "   ", annotations: [] }}
      ariaLabel="语法"
      nodeId="v"
      field="content"
      onChange={onChange}
    />
  );
  expect(screen.getByLabelText("打开语法编辑器")).toBeEnabled();

  rerender(
    <V3VoiceTextField
      value={VALUE}
      ariaLabel="语法"
      nodeId="v"
      field="content"
      onChange={onChange}
    />
  );
  expect(screen.getByLabelText("打开语法编辑器")).toBeEnabled();
});

it("外部改字移除关联后，撤销和重做同时恢复正文、标注与关联", async () => {
  const initial: RichTextV3 = {
    version: 2,
    text: "hello there",
    annotations: [{ type: "emphasis", start: 6, end: 11, level: "core" }]
  };
  const originalLinks: TextLinkV3[] = [
    {
      id: "link",
      source_segments: [{ start: 6, end: 11, surface: "there" }],
      target_word_id: "w",
      target_publication_id: "p",
      target_pos_id: "pos",
      target_base_form_id: "b",
      target_form_id: "f",
      target_variant_id: "v",
      target_meaning_id: "s"
    }
  ];
  const observe = vi.fn();
  function Host() {
    const [value, setValue] = useState(initial);
    const [links, setLinks] = useState(originalLinks);
    return (
      <V3VoiceTextField
        mode="association"
        ariaLabel="正文撤销"
        nodeId="v"
        field="value"
        value={value}
        textLinks={links}
        onChange={(next, nextLinks) => {
          setValue(next);
          setLinks(nextLinks ?? []);
          observe(next, nextLinks);
        }}
      />
    );
  }
  render(<Host />);
  expect(screen.getByLabelText("正文撤销")).toHaveAttribute("readonly");
  fireEvent.click(screen.getByLabelText("打开正文撤销编辑器"));
  await screen.findByRole(
    "toolbar",
    { name: "标注工具栏" },
    { timeout: 10000 }
  );
  fireEvent.change(screen.getByLabelText("正文撤销"), {
    target: { value: "hello friend" }
  });
  expect(observe).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "保留原文" }));
  expect(screen.getByLabelText("正文撤销")).toHaveValue("hello there");
  fireEvent.change(screen.getByLabelText("正文撤销"), {
    target: { value: "hello friend" }
  });
  fireEvent.click(screen.getByRole("button", { name: "确认修改" }));
  expect(observe).not.toHaveBeenCalled();
  expect(screen.getByLabelText("正文撤销")).toHaveValue("hello friend");
  expect(document.querySelectorAll(".tsz-ve-letter.is-linked")).toHaveLength(0);
  fireEvent.click(screen.getByLabelText("上一步"));
  expect(screen.getByLabelText("正文撤销")).toHaveValue("hello there");
  expect(document.querySelectorAll(".tsz-ve-letter.is-linked")).toHaveLength(5);
  fireEvent.click(screen.getByLabelText("下一步"));
  expect(screen.getByLabelText("正文撤销")).toHaveValue("hello friend");
  expect(document.querySelectorAll(".tsz-ve-letter.is-linked")).toHaveLength(0);
  fireEvent.click(screen.getByLabelText("取消正文撤销编辑"));
  expect(observe).not.toHaveBeenCalled();
  expect(screen.getByLabelText("正文撤销")).toHaveValue("hello there");
});

it("关闭编辑器能力时，旧版正文撤销保留标注并可重做", () => {
  state.flags.VOICE_EDITOR = false;
  const observe = vi.fn();
  function Host() {
    const [value, setValue] = useState<RichTextV3>({
      version: 1,
      text: "hello",
      spans: [{ type: "bold", start: 0, end: 5 }],
      liaisons: []
    });
    return (
      <V3VoiceTextField
        ariaLabel="旧版正文"
        nodeId="old"
        field="value"
        value={value}
        onChange={(next) => {
          setValue(next);
          observe(next);
        }}
      />
    );
  }
  render(<Host />);
  fireEvent.change(screen.getByLabelText("旧版正文"), {
    target: { value: "goodbye" }
  });
  fireEvent.keyDown(screen.getByLabelText("旧版正文"), {
    key: "z",
    ctrlKey: true
  });
  expect(observe.mock.lastCall![0]).toMatchObject({
    version: 2,
    text: "hello",
    annotations: [
      expect.objectContaining({ type: "emphasis", start: 0, end: 5 })
    ]
  });
  fireEvent.keyDown(screen.getByLabelText("旧版正文"), {
    key: "y",
    ctrlKey: true
  });
  expect(observe.mock.lastCall![0].text).toBe("goodbye");
});

it.each([false, true])(
  "真实英文宿主无初始关联时可撤销重做，能力开关=%s",
  async (linksEnabled) => {
    const observe = vi.fn();
    function Host() {
      const [value, setValue] = useState<EnglishTextV3>({
        mode: "unified",
        common: {
          id: "v",
          origin: "manual",
          value: { version: 2, text: "hello", annotations: [] }
        }
      });
      return (
        <V3LinkedEnglishTextField
          value={value}
          label="英文"
          suffix=""
          linksEnabled={linksEnabled}
          onChange={(next) => {
            setValue(next);
            observe(next);
          }}
        />
      );
    }
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: /^打开.*编辑器$/ }));
    await screen.findByRole("toolbar", { name: "标注工具栏" });
    const input = document.querySelector<HTMLTextAreaElement>(
      ".tsz-ve-canvas-input"
    )!;
    fireEvent.change(input, { target: { value: "hello there" } });
    fireEvent.click(screen.getByLabelText("上一步"));
    expect(input).toHaveValue("hello");
    expect(observe).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("下一步"));
    expect(input).toHaveValue("hello there");
    fireEvent.click(screen.getByRole("button", { name: /^完成.*编辑$/ }));
    const variant = observe.mock.lastCall![0].common;
    // 关闭能力时省略 wire 字段；支持关联时恢复空关联须明确发送 []。
    if (linksEnabled) expect(variant.text_links).toEqual([]);
    else expect(variant).not.toHaveProperty("text_links");
  }
);

const LIAISON_TEXT: RichTextV3 = {
  version: 2,
  text: "pick it up",
  annotations: [{ type: "liaison", start: 3, end: 6 }]
};

it.each([
  ["association", false],
  ["association", true],
  ["grammar", true]
] as const)(
  "打开 %s 弹窗仍保留页面原有标注，取消或完成不改写正文 formatting=%s",
  async (mode, formatting) => {
    const label = mode === "grammar" ? "语法结构" : "释义语句";
    const onChange = vi.fn();
    const { container } = render(
      <V3VoiceTextField
        mode={mode}
        ariaLabel={label}
        nodeId="definition-preview"
        field="content"
        value={{
          ...LIAISON_TEXT,
          version: 2,
          annotations: [
            ...LIAISON_TEXT.annotations,
            ...(mode === "grammar"
              ? [
                  {
                    type: "emphasis" as const,
                    start: 0,
                    end: 4,
                    level: "core" as const
                  }
                ]
              : formatting
                ? [{ type: "bold" as const, start: 0, end: 4 }]
                : [])
          ]
        }}
        onChange={onChange}
      />
    );
    const assertAnnotations = () => {
      expect(container.querySelectorAll(".tsz-ve-liaison-anchor")).toHaveLength(
        2
      );
      if (formatting)
        expect(
          Array.from(container.querySelectorAll("strong"))
            .map((node) => node.textContent)
            .join("")
        ).toBe("pick");
      if (mode === "grammar")
        expect(
          container.querySelector('strong[data-level="core"]')
        ).not.toBeNull();
    };
    assertAnnotations();
    for (const action of ["取消", "完成"]) {
      fireEvent.click(screen.getByLabelText(`打开${label}编辑器`));
      await screen.findByRole(
        "toolbar",
        { name: "标注工具栏" },
        { timeout: 10000 }
      );
      assertAnnotations();
      fireEvent.click(screen.getByLabelText(`${action}${label}编辑`));
      assertAnnotations();
    }
    expect(onChange).not.toHaveBeenCalled();
  }
);

// 编辑器里怎么连，收起后就怎么显示：实际发音、语法结构、英文正文（释义）三类字段都叠。
it.each([
  [undefined, "默认语音字段"],
  ["pronunciation", "通用发音"],
  ["actual-pron", "实际发音"],
  ["grammar", "语法结构 1 英美通用内容"],
  ["association", "定义 1 英美通用内容"]
] as const)(
  "%s 收起态输入框上标出连读两端；改字去掉连读后弧线层撤掉，输入框仍是同一个节点",
  async (mode, label) => {
    function Harness() {
      const [value, setValue] = useState<RichTextV3>(LIAISON_TEXT);
      return (
        <V3VoiceTextField
          mode={mode}
          ariaLabel={label}
          field="content"
          nodeId="p"
          value={value}
          onChange={(next) => setValue(next)}
        />
      );
    }
    const { container } = render(<Harness />);
    const anchors = () =>
      Array.from(container.querySelectorAll(".tsz-ve-liaison-anchor")).map(
        (node) => [node.getAttribute("data-end"), node.textContent]
      );
    const input = screen.getByLabelText(label);
    expect(input.tagName).toBe("TEXTAREA");
    if (mode === "actual-pron") {
      expect(input).toHaveClass("v3-voice-text-large-preview");
      expect(input).not.toHaveClass("tsz-entry-en");
    }
    expect((input as HTMLTextAreaElement).style.paddingTop).toBe(
      mode === "grammar" ? "calc(0.5em + 4px)" : "1em"
    );
    expect(input).toHaveAttribute("data-v3-field", "content");
    expect(anchors()).toEqual([
      ["start", "k"],
      ["end", "i"]
    ]);

    fireEvent.click(screen.getByLabelText(`打开${label}编辑器`));
    await screen.findByRole("toolbar", { name: "标注工具栏" });
    fireEvent.change(screen.getByLabelText(label), {
      target: { value: "pic it up" }
    });
    fireEvent.click(
      screen.getByRole("button", {
        name: mode === "actual-pron" ? "移除并修改" : "确认修改"
      })
    );
    fireEvent.click(screen.getByLabelText(`完成${label}编辑`));
    expect(anchors()).toEqual([]);
    expect(
      container.querySelector(".v3-voice-text-liaison-overlay")
    ).toBeNull();
    expect(screen.getByLabelText(label)).toBe(input);
    expect((input as HTMLTextAreaElement).style.paddingTop).toBe("");
  }
);

it.each([
  { editor: true, readOnly: false },
  { editor: true, readOnly: true },
  { editor: false, readOnly: true }
])(
  "grammar 只读预览聚焦保留颜色、粗体、斜体、下划线和连读 editor=$editor readOnly=$readOnly",
  ({ editor, readOnly }) => {
    state.flags.VOICE_EDITOR = editor;
    const onChange = vi.fn();
    const { container } = render(
      <V3VoiceTextField
        mode="grammar"
        ariaLabel="聚焦语法"
        nodeId="focus-grammar"
        field="content"
        readOnly={readOnly}
        value={{
          ...LIAISON_TEXT,
          version: 2,
          annotations: [
            ...LIAISON_TEXT.annotations,
            { type: "emphasis", start: 0, end: 4, level: "core" },
            { type: "italic", start: 0, end: 4 },
            { type: "underline", start: 0, end: 4 }
          ]
        }}
        onChange={onChange}
      />
    );
    const input = screen.getByLabelText("聚焦语法");
    const preview = container.querySelector(".v3-grammar-preview-content");
    const anchors = Array.from(
      container.querySelectorAll(".tsz-ve-liaison-anchor")
    );
    expect(input).toHaveAttribute("readonly");
    expect(preview).not.toBeNull();
    expect(anchors).toHaveLength(2);
    fireEvent.focus(input);
    expect(container.querySelector(".v3-grammar-preview-content")).toBe(
      preview
    );
    expect(
      Array.from(container.querySelectorAll('strong[data-level="core"]'))
        .map((node) => node.textContent)
        .join("")
    ).toBe("pick");
    expect(container.querySelector(".tsz-ve-italic")).not.toBeNull();
    expect(container.querySelector(".tsz-ve-underline")).not.toBeNull();
    expect(
      Array.from(container.querySelectorAll(".tsz-ve-liaison-anchor"))
    ).toEqual(anchors);
    fireEvent.change(input, { target: { value: "changed" } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(container.querySelector(".v3-grammar-preview-content")).toBe(
      preview
    );
    expect(screen.getByLabelText("聚焦语法")).toBe(input);
  }
);

it("grammar 降级输入可聚焦改字、撤销，失焦恢复格式且不重挂输入框", () => {
  state.flags.VOICE_EDITOR = false;
  const initial: RichTextV3 = {
    ...LIAISON_TEXT,
    version: 2,
    annotations: [
      ...LIAISON_TEXT.annotations,
      { type: "emphasis", start: 0, end: 4, level: "core" }
    ]
  };
  function Harness() {
    const [value, setValue] = useState(initial);
    return (
      <V3VoiceTextField
        mode="grammar"
        ariaLabel="语法正文"
        nodeId="g"
        field="content"
        value={value}
        onChange={setValue}
        invalid
      />
    );
  }
  const { container } = render(<Harness />);
  const input = screen.getByLabelText("语法正文");
  const emphasis = () =>
    Array.from(container.querySelectorAll('strong[data-level="core"]'))
      .map((node) => node.textContent)
      .join("");
  expect(emphasis()).toBe("pick");
  expect(container.querySelector(".tsz-ve-liaison-anchor")).not.toBeNull();
  expect(input).toHaveAttribute("aria-invalid", "true");
  fireEvent.focus(input);
  expect(emphasis()).toBe("");
  fireEvent.change(input, { target: { value: "pic it up" } });
  fireEvent.keyDown(input, { key: "z", ctrlKey: true });
  expect(input).toHaveValue("pick it up");
  fireEvent.blur(input);
  expect(emphasis()).toBe("pick");
  expect(screen.getByLabelText("语法正文")).toBe(input);
});

it.each([true, false])("grammar 只读和空值兼容语音开关=%s", (enabled) => {
  state.flags.VOICE_EDITOR = enabled;
  const onChange = vi.fn();
  const props = {
    mode: "grammar" as const,
    ariaLabel: "语法",
    nodeId: "g",
    field: "content",
    onChange
  };
  const { container, rerender } = render(
    <V3VoiceTextField {...props} value={LIAISON_TEXT} readOnly />
  );
  const input = screen.getByLabelText("语法");
  expect(container.querySelector(".tsz-ve-liaison-anchor")).not.toBeNull();
  expect(input).toHaveAttribute("readonly");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "changed" } });
  expect(onChange).not.toHaveBeenCalled();
  rerender(
    <V3VoiceTextField
      {...props}
      value={{ version: 2, text: "", annotations: [] }}
    />
  );
  fireEvent.blur(input);
  expect(container.querySelector(".v3-grammar-preview-content")).toBeNull();
  fireEvent.change(input, { target: { value: "new grammar" } });
  expect(onChange).toHaveBeenCalledWith(
    { version: 2, text: "new grammar", annotations: [] },
    undefined
  );
});

it("grammar 富文本位于紧凑组背景上方，透明输入框覆盖长预览以承接尾行点击", () => {
  // jsdom 不做布局；对应的长文本尾行点击和可见性另用 Chromium 验证。
  expect(fieldCss).toMatch(
    /\.v3-grammar-preview-content\s*\{[^}]*z-index:\s*5;/su
  );
  expect(fieldCss).toMatch(
    /\.v3-grammar-preview\s*>\s*textarea\.ui-input\s*\{[^}]*height:\s*100%\s*!important;[^}]*max-height:\s*none\s*!important;/su
  );
  expect(fieldCss).toMatch(
    /\[data-form-studio\][\s\S]*\.v3-voice-text-field-compact\[data-focus-group="true"\][\s\S]*:is\(\.v3-grammar-preview, \.v3-actual-pronunciation-preview\)[\s\S]*>\s*textarea\.ui-input\s*\{[^}]*height:\s*100%\s*!important;[^}]*min-height:\s*0\s*!important;[^}]*max-height:\s*none\s*!important;/su
  );
});

it("字典音标收起态不叠弧线层", () => {
  const { container } = render(
    <V3VoiceTextField
      mode="dict-phonetic"
      ariaLabel="字典音标"
      field="dict_phonetic"
      nodeId="d"
      value={LIAISON_TEXT}
      onChange={vi.fn()}
    />
  );
  expect(screen.getByLabelText("字典音标").tagName).toBe("TEXTAREA");
  expect(container.querySelector(".v3-voice-text-liaison-overlay")).toBeNull();
  expect(container.querySelector(".tsz-ve-liaison-anchor")).toBeNull();
});

it.each([
  ["meaning", "definition"],
  ["example", "example"]
] as const)("%s 的收起预览和编辑态保留字重用途", async (area, textRole) => {
  const { container } = render(
    <V3VoiceTextField
      mode="association"
      recommendationArea={area}
      ariaLabel="格式正文"
      field="content"
      nodeId="formatted"
      value={{
        version: 2,
        text: "hello there",
        annotations: [{ type: "bold", start: 0, end: 5 }]
      }}
      onChange={vi.fn()}
    />
  );
  expect(container.querySelector(".tsz-ve-readonly")).toHaveAttribute(
    "data-text-role",
    textRole
  );
  fireEvent.click(screen.getByLabelText("打开格式正文编辑器"));
  await waitFor(() =>
    expect(document.querySelector(".tsz-ve-editor")).toHaveAttribute(
      "data-text-role",
      textRole
    )
  );
});

it.each([
  ["association", "tsz-entry-en"],
  ["pronunciation", "tsz-entry-en"],
  ["grammar", "tsz-words"],
  ["spelling", "tsz-words"],
  ["dict-phonetic", "tsz-phonetics"],
  ["actual-pron", "tsz-phonetics"],
  [undefined, "tsz-entry-en"]
] as const)("%s 收起态输入框按内容角色选择字体", (mode, fontClass) => {
  render(
    <V3VoiceTextField
      mode={mode}
      ariaLabel="内容"
      field="content"
      nodeId="f"
      value={VALUE}
      onChange={vi.fn()}
    />
  );
  const input = screen.getByLabelText("内容");
  expect(input.tagName).toBe("TEXTAREA");
  expect(input).toHaveClass(fontClass);
  if (mode === "actual-pron")
    expect(input).toHaveClass("tsz-actual-pronunciation");
  else expect(input).not.toHaveClass("tsz-actual-pronunciation");
  if (mode === "grammar")
    expect(document.querySelector(".v3-grammar-preview-content")).toHaveClass(
      "tsz-words"
    );
});

it("弧线层内层扣掉输入框滚动条宽度，并随输入框滚动和尺寸变化跟进", () => {
  let resizeInput: (() => void) | undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      callback: ResizeObserverCallback;
      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
      }
      observe(target: Element) {
        // 只接住第一个观察输入框的，即弧线层在布局副作用里建的那个；antd 自适应高度的共享观察器
        // 在被动副作用里才观察输入框，单独跑本用例时由桩创建，不能让它覆盖掉。
        if (target instanceof HTMLTextAreaElement && !resizeInput)
          resizeInput = () =>
            this.callback([], this as unknown as ResizeObserver);
      }
      unobserve() {}
      disconnect() {}
    }
  );
  try {
    const { container } = render(
      <V3VoiceTextField
        mode="association"
        ariaLabel="英文例句"
        field="value"
        nodeId="s"
        value={LIAISON_TEXT}
        onChange={vi.fn()}
      />
    );
    const input = screen.getByLabelText("英文例句");
    const overlay = container.querySelector<HTMLElement>(
      ".v3-voice-text-liaison-overlay"
    );
    const content = container.querySelector<HTMLElement>(
      ".v3-voice-text-liaison-content"
    );
    expect(content).not.toBeNull();
    // 宽度不能写死成取整的 clientWidth：内层自动撑满，只用右外边距扣滚动条。
    expect(content!.style.width).toBe("");
    const style = getComputedStyle(input);
    expect(
      overlay!.style.getPropertyValue("--v3-voice-text-liaison-color")
    ).toBe(style.color);
    const borders =
      (Number.parseFloat(style.borderLeftWidth) || 0) +
      (Number.parseFloat(style.borderRightWidth) || 0);
    const define = (key: string, value: number) =>
      Object.defineProperty(input, key, { configurable: true, value });

    // jsdom 不做布局：直接给出输入框出现 15px 滚动条、往下滚两行之后的读数。
    define("clientWidth", 184);
    define("offsetWidth", 184 + 15 + borders);
    define("scrollTop", 44);
    fireEvent.scroll(input);
    expect(content!.style.marginRight).toBe("15px");
    expect(content!.style.transform).toBe("translateY(-44px)");

    // 删短内容后滚动条消失、scrollTop 归零，只保证有尺寸变化回调。
    define("offsetWidth", 184 + borders);
    define("scrollTop", 0);
    expect(resizeInput).toBeDefined();
    resizeInput!();
    expect(content!.style.marginRight).toBe("0px");
    expect(content!.style.transform).toBe("translateY(0px)");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("弧线层压在紧凑组员之上、点击穿透，并按输入框视口裁剪", () => {
  // jsdom 不做布局，层级、穿透和裁剪的回归单测拦不住，只能断言样式本身。
  const overlayRule =
    /\.v3-voice-text-liaison-overlay\s*\{([^}]*)\}/su.exec(fieldCss)?.[1] ?? "";
  expect(overlayRule).toMatch(/z-index:\s*5;/u);
  expect(overlayRule).toMatch(/pointer-events:\s*none;/u);
  expect(overlayRule).toMatch(/overflow:\s*hidden;/u);
  expect(overlayRule).toMatch(/color:\s*transparent;/u);
  expect(fieldCss).toMatch(
    /\.v3-voice-text-field-input\s*\{[^}]*margin-inline-end:\s*0;/su
  );
});

it("拼写编辑取消不改原值，完成保留斜体并在收起态回显", async () => {
  const changed = vi.fn();
  function Host() {
    const [value, setValue] = useState<RichTextV3>({
      version: 2,
      text: "boiled potatoes",
      annotations: []
    });
    return (
      <V3VoiceTextField
        mode="spelling"
        value={value}
        ariaLabel="拼写"
        nodeId="spelling"
        field="spelling"
        onChange={(next) => {
          setValue(next);
          changed(next);
        }}
      />
    );
  }
  const { container } = render(<Host />);
  fireEvent.click(screen.getByRole("button", { name: "打开拼写编辑器" }));
  const input = await screen.findByLabelText<HTMLTextAreaElement>("拼写");
  input.focus();
  input.setSelectionRange(7, 15);
  fireEvent.mouseUp(input);
  fireEvent.select(input);
  fireEvent.click(screen.getByRole("button", { name: "斜体" }));
  fireEvent.click(screen.getByLabelText("取消拼写编辑"));
  expect(changed).not.toHaveBeenCalled();
  expect(screen.getByLabelText("拼写")).toHaveValue("boiled potatoes");
  fireEvent.click(screen.getByRole("button", { name: "打开拼写编辑器" }));
  const again = await screen.findByLabelText<HTMLTextAreaElement>("拼写");
  again.focus();
  again.setSelectionRange(7, 15);
  fireEvent.mouseUp(again);
  fireEvent.select(again);
  fireEvent.click(screen.getByRole("button", { name: "斜体" }));
  fireEvent.click(screen.getByLabelText("完成拼写编辑"));
  await waitFor(() =>
    expect(changed).toHaveBeenCalledWith({
      version: 2,
      text: "boiled potatoes",
      annotations: [{ type: "italic", start: 7, end: 15 }]
    })
  );
  expect(
    container.querySelector(".v3-grammar-preview-content i")
  ).toHaveTextContent("potatoes");
});

it("关闭编辑器时拼写标注仍只读回显，降级改字保留未受影响的标注", () => {
  state.flags.VOICE_EDITOR = false;
  const rich: RichTextV3 = {
    version: 2,
    text: "boiled potatoes",
    annotations: [
      { type: "italic", start: 7, end: 15 },
      { type: "liaison", start: 5, end: 8 }
    ]
  };
  const changed = vi.fn();
  const { container } = render(
    <V3VoiceTextField
      mode="spelling"
      value={rich}
      ariaLabel="拼写"
      nodeId="spelling"
      field="spelling"
      onChange={changed}
    />
  );
  expect(
    Array.from(container.querySelectorAll(".v3-grammar-preview-content i"))
      .map((node) => node.textContent)
      .join("")
  ).toBe("potatoes");
  expect(container.querySelector(".tsz-ve-liaison-anchor")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "打开拼写编辑器" })).toBeNull();
  const input = screen.getByLabelText("拼写");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "boiled potatoes today" } });
  expect(changed).toHaveBeenCalledWith(
    {
      version: 2,
      text: "boiled potatoes today",
      annotations: [
        { type: "liaison", start: 5, end: 8, start_len: 1, end_len: 1 },
        { type: "italic", start: 7, end: 15 }
      ]
    },
    undefined
  );
});

it("释义完成后显示三种格式，重开取消保持保存内容和另一方言", async () => {
  const initial: Extract<EnglishTextV3, { mode: "distinguish" }> = {
    mode: "distinguish",
    source_dialect: "uk",
    uk: {
      state: "ready",
      variant: {
        id: "uk",
        origin: "manual",
        value: { version: 2, text: "a job", annotations: [] }
      }
    },
    us: {
      state: "ready",
      variant: {
        id: "us",
        origin: "manual",
        value: {
          version: 2,
          text: "a job",
          annotations: [{ type: "italic", start: 2, end: 5 }]
        }
      }
    }
  };
  function Host() {
    const [value, setValue] = useState<EnglishTextV3>(initial);
    return (
      <>
        <V3LinkedEnglishTextField
          value={value}
          label="释义"
          suffix="正文"
          linksEnabled={false}
          onChange={setValue}
        />
        <output data-testid="sentence-format">{JSON.stringify(value)}</output>
      </>
    );
  }
  const view = render(<Host />);
  fireEvent.click(screen.getByLabelText("打开释义 英式正文编辑器"));
  await screen.findByLabelText("标注工具栏", {}, { timeout: 10000 });
  const input = screen.getByLabelText("释义 英式正文") as HTMLTextAreaElement;
  const settings = within(screen.getByRole("group", { name: "配音设置" }));
  expect(settings.getByRole("button", { name: "停顿" })).toBeEnabled();
  expect(settings.getByLabelText("自定义停顿秒")).toBeEnabled();
  input.focus();
  input.setSelectionRange(2, 5);
  fireEvent.mouseUp(input);
  fireEvent.select(input);
  for (const name of ["加粗", "斜体", "下划线"])
    fireEvent.click(screen.getByLabelText(name));
  expect(
    JSON.parse(screen.getByTestId("sentence-format").textContent!)
  ).toEqual(initial);
  fireEvent.click(screen.getByLabelText("完成释义 英式正文编辑"));
  const saved = JSON.parse(screen.getByTestId("sentence-format").textContent!);
  expect(saved.uk.variant.value.annotations).toEqual([
    { type: "italic", start: 2, end: 5 },
    { type: "bold", start: 2, end: 5 },
    { type: "underline", start: 2, end: 5 }
  ]);
  expect(saved.us).toEqual(initial.us);
  expect(
    view.container.querySelector(".v3-association-preview-content .tsz-ve-bold")
  ).toHaveTextContent("job");
  expect(
    view.container.querySelector(
      ".v3-association-preview-content .tsz-ve-underline"
    )
  ).toHaveTextContent("job");
  fireEvent.click(screen.getByLabelText("打开释义 英式正文编辑器"));
  await screen.findByLabelText("标注工具栏", {}, { timeout: 10000 });
  fireEvent.click(screen.getByLabelText("清空标注"));
  fireEvent.click(screen.getByLabelText("取消释义 英式正文编辑"));
  expect(
    JSON.parse(screen.getByTestId("sentence-format").textContent!)
  ).toEqual(saved);
  expect(
    view.container.querySelector(".v3-association-preview-content .tsz-ve-bold")
  ).toHaveTextContent("job");
});

it.each([
  { editor: false, editing: true, leading: true },
  { editor: true, editing: false, leading: false }
])(
  "读取端 editor=$editor editing=$editing 关闭写入仍显示格式，聚焦降级输入仍可见",
  ({ editor, editing, leading }) => {
    state.flags.VOICE_EDITOR = editor;
    state.flags.SENTENCE_FORMATTING = false;
    const value: RichTextV3 = {
      version: 2,
      text: "jobs",
      annotations: [
        { type: "bold", start: 0, end: 4 },
        { type: "underline", start: 0, end: 4 }
      ]
    };
    const { container } = render(
      <V3VoiceTextField
        mode="association"
        ariaLabel="格式读取"
        nodeId="format-reader"
        field="value"
        value={value}
        editingEnabled={editing}
        leadingAction={leading ? <button>播放</button> : undefined}
        onChange={vi.fn()}
      />
    );
    const input = screen.getByLabelText("格式读取");
    expect(container.querySelector(".tsz-ve-bold")).toHaveTextContent("jobs");
    expect(container.querySelector(".tsz-ve-underline")).toHaveTextContent(
      "jobs"
    );
    expect(screen.queryByLabelText("打开格式读取编辑器")).toBeNull();
    fireEvent.focus(input);
    expect(container.querySelector(".v3-grammar-preview-content")).toBeNull();
    expect(input).not.toHaveAttribute("readonly");
    fireEvent.blur(input);
    expect(container.querySelector(".tsz-ve-bold")).toHaveTextContent("jobs");
    expect(screen.getByLabelText("格式读取")).toBe(input);
  }
);

it("弹窗新增关联后生成使用当前草稿关联，不读取打开前的关联", async () => {
  state.flags.VOICE_PREVIEW = true;
  const onChange = vi.fn();
  const generatedLinks: TextLinkV3[][] = [];
  const createPreviewAdapter = (links: TextLinkV3[]) => ({
    listVoices: state.listVoices,
    synthesize: state.synthesize,
    async generateAudio() {
      generatedLinks.push(links);
      return {
        id: "audio",
        locale: "en-GB" as const,
        gender: "female" as const,
        content_type: "audio/mpeg",
        size_bytes: 10,
        original_name: "audio.mp3",
        created_at: "2026-10-25T00:00:00Z"
      };
    }
  });
  render(
    <V3VoiceTextField<TextLinkV3>
      mode="association"
      value={VALUE}
      textLinks={[]}
      ariaLabel="草稿关联"
      nodeId="v"
      field="value"
      onChange={onChange}
      onVoiceProfileChange={vi.fn()}
      voiceProfile={{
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
      }}
      createPreviewAdapter={createPreviewAdapter}
      renderAssociationPicker={({ segments, onSelect }) => (
        <button
          onClick={() =>
            onSelect({
              id: "l",
              source_segments: segments,
              target_word_id: "w",
              target_pos_id: "p",
              target_base_form_id: "b",
              target_form_id: "f",
              target_variant_id: "v",
              target_meaning_id: "s"
            })
          }
        >
          关联此词
        </button>
      )}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "打开草稿关联编辑器" }));
  const editor = await screen.findByRole("dialog", { name: "编辑草稿关联" });
  fireEvent.click(
    await within(editor).findByRole("button", { name: "关联单词" })
  );
  fireEvent.mouseDown(within(editor).getByLabelText("关联 hello（1）"), {
    button: 0
  });
  fireEvent.click(await screen.findByText("关联此词"));
  expect(onChange).not.toHaveBeenCalled();
  const complete = within(editor).getByLabelText("完成草稿关联编辑");
  await waitFor(() => expect(complete).toBeEnabled());
  expect(generatedLinks).toHaveLength(0);
  fireEvent.click(complete);
  await waitFor(() => expect(generatedLinks).toHaveLength(1));
  expect(generatedLinks[0]).toEqual([
    expect.objectContaining({ target_word_id: "w" })
  ]);
});

it("仅关联保存通过独立回调保留原正文 wire 格式", async () => {
  const onChange = vi.fn();
  const onAssociationsChange = vi.fn();
  render(
    <V3VoiceTextField<TextLinkV3>
      mode="association"
      value={{ version: 1, text: "hello there", spans: [], liaisons: [] }}
      textLinks={[]}
      contentReadOnly
      ariaLabel="仅关联"
      nodeId="v"
      field="value"
      onChange={onChange}
      onAssociationsChange={onAssociationsChange}
      renderAssociationPicker={({ segments, onSelect }) => (
        <button
          onClick={() =>
            onSelect({
              id: "l",
              source_segments: segments,
              target_word_id: "w",
              target_pos_id: "p",
              target_base_form_id: "b",
              target_form_id: "f",
              target_variant_id: "v",
              target_meaning_id: "s"
            })
          }
        >
          关联此词
        </button>
      )}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "打开仅关联编辑器" }));
  fireEvent.click(await screen.findByRole("button", { name: "关联单词" }));
  fireEvent.mouseDown(screen.getByLabelText("关联 hello（1）"), { button: 0 });
  fireEvent.click(await screen.findByText("关联此词"));
  fireEvent.click(screen.getByRole("button", { name: "完成仅关联编辑" }));
  expect(onChange).not.toHaveBeenCalled();
  expect(onAssociationsChange).toHaveBeenCalledWith([
    expect.objectContaining({ target_word_id: "w" })
  ]);
});

it("拼写停顿与音色同时编辑：取消恢复，完成同时写回且不改变读法配置", async () => {
  state.flags.VOICE_PREVIEW = true;
  state.synthesize.mockImplementation(() => new Promise(() => {}));
  const initial = updateVariantSpelling(formsFixture(), UUIDS.common_variant, {
    version: 2,
    text: "hello there",
    annotations: [
      { type: "italic", start: 0, end: 5 },
      { type: "pause", at: 5, duration_ms: 500 }
    ]
  });
  const variantOf = (content: typeof initial) => {
    const regions = content.pos[0]!.forms[0]!.regional_variants;
    if (regions.mode !== "common") throw new Error("expected common");
    return regions.common;
  };
  function Host() {
    const [content, setContent] = useState(initial);
    const variant = variantOf(content);
    return (
      <>
        <V3VoiceTextField
          mode="spelling"
          ariaLabel="测试拼写"
          field="spelling"
          nodeId={variant.id}
          audioUploadEnabled={false}
          value={spellingEditorValue(variant)}
          voiceProfile={variant.spelling_speech?.voice_profile}
          onChange={(next) =>
            setContent(updateVariantSpelling(content, variant.id, next))
          }
          onVoiceProfileChange={(profile) =>
            setContent(
              updateSpellingVoiceProfile(content, [variant.id], profile)
            )
          }
        />
        <output data-testid="spelling-state">{JSON.stringify(content)}</output>
      </>
    );
  }
  render(<Host />);
  const saved = () =>
    variantOf(JSON.parse(screen.getByTestId("spelling-state").textContent!));
  const edit = async () => {
    fireEvent.click(screen.getByLabelText("打开测试拼写编辑器"));
    fireEvent.click(await screen.findByLabelText("编辑第 1 处停顿 0.5 秒"));
    fireEvent.click(screen.getByLabelText("停顿 1 秒"));
    fireEvent.click(await screen.findByLabelText("选用 Sonia"));
  };
  await edit();
  fireEvent.click(screen.getByLabelText("试听 Sonia"));
  await waitFor(() => expect(state.synthesize).toHaveBeenCalled());
  expect(state.synthesize.mock.lastCall?.[0]).toMatchObject({
    voiceId: "sonia",
    content: {
      text: "hello there",
      annotations: expect.arrayContaining([
        { type: "pause", at: 5, duration_ms: 1000 }
      ])
    }
  });
  expect(saved()).toEqual(variantOf(initial));
  fireEvent.click(screen.getByLabelText("取消测试拼写编辑"));
  expect(saved()).toEqual(variantOf(initial));
  await edit();
  fireEvent.click(screen.getByLabelText("完成测试拼写编辑"));
  expect(saved().spelling_speech).toEqual({
    content: {
      version: 2,
      text: "hello there",
      annotations: [{ type: "pause", at: 5, duration_ms: 1000 }]
    },
    voice_profile: {
      dubbing: {
        area: "word" as const,
        uk: { mode: "local" },
        us: { mode: "inherit" }
      },
      voices: [
        {
          voice_id: "sonia",
          enabled: true,
          rate_percent: 0,
          version_id: expect.any(String),
          version_name: "Sonia",
          locale: "en-GB"
        }
      ]
    }
  });
  expect(saved().spelling_rich?.annotations).toEqual([
    { type: "italic", start: 0, end: 5 }
  ]);
  expect(saved().pronunciations).toEqual(variantOf(initial).pronunciations);
  fireEvent.click(screen.getByLabelText("打开测试拼写编辑器"));
  expect(
    await screen.findByLabelText("编辑第 1 处停顿 1 秒")
  ).toBeInTheDocument();
  expect(await screen.findByLabelText("选用 Sonia")).toBeChecked();
});

it("业务保存以一次完整快照合并正文和参数，失败保留且连续点击只发一次请求", async () => {
  let reject!: (error: Error) => void;
  const pending = new Promise<boolean>((_resolve, fail) => {
    reject = fail;
  });
  const persist = vi.fn().mockReturnValueOnce(pending).mockResolvedValue(true);
  const committed = vi.fn();
  const oldChannel = vi.fn();
  const stored: unknown[] = [];
  function Host() {
    const [draft, setDraft] = useState({
      value: VALUE,
      voiceProfile: {
        dubbing: {
          area: "meaning" as const,
          uk: { mode: "local" as const },
          us: { mode: "local" as const }
        },
        voices: [
          {
            voice_id: "sonia",
            version_id: "11111111-1111-4111-8111-111111111111",
            version_name: "自然",
            locale: "en-GB" as const,
            enabled: true,
            rate_percent: -25
          }
        ]
      },
      unrelated: "另一个未保存字段"
    });
    return (
      <VoiceSaveContext.Provider
        value={{
          save: async () => {
            stored.push(structuredClone(draft));
            return persist();
          }
        }}
      >
        <V3VoiceTextField
          ariaLabel="原子正文"
          nodeId="atomic"
          field="value"
          mode="association"
          dialect="uk"
          value={draft.value}
          voiceProfile={draft.voiceProfile}
          onChange={oldChannel}
          onVoiceProfileChange={oldChannel}
          onCommit={(result) => {
            committed(result);
            setDraft((current) => ({
              ...current,
              value: result.value,
              voiceProfile: result.voiceProfile! as typeof current.voiceProfile
            }));
          }}
        />
      </VoiceSaveContext.Provider>
    );
  }
  render(<Host />);
  fireEvent.click(screen.getByLabelText("打开原子正文编辑器"));
  await screen.findByRole("toolbar", { name: "标注工具栏" });
  await waitFor(() =>
    expect(screen.getByLabelText("英式已获取音色")).toBeVisible()
  );
  const side = screen.getByLabelText("英式已获取音色");
  const edit = within(side).getByLabelText(/^修改 /);
  expect(edit).toBeVisible();
  expect(edit).toBeEnabled();
  fireEvent.click(edit);
  await waitFor(() =>
    expect(screen.getByLabelText("当前音色语速")).toBeVisible()
  );
  const rate = screen.getByLabelText("当前音色语速");
  fireEvent.change(rate, {
    target: { value: "0.73" }
  });
  const detail = rate.closest<HTMLElement>('[role="dialog"]')!;
  const save = within(detail)
    .getByText("保存配音设置")
    .closest<HTMLButtonElement>("button")!;
  await waitFor(() => {
    expect(save).toBeVisible();
    expect(save).toBeEnabled();
  });
  fireEvent.click(save);
  fireEvent.change(screen.getByLabelText("原子正文"), {
    target: { value: "hello changed" }
  });
  const button = screen.getByLabelText("保存原子正文修改");
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(persist).toHaveBeenCalledOnce());
  expect(committed).toHaveBeenCalledOnce();
  expect(oldChannel).not.toHaveBeenCalled();
  expect(stored[0]).toMatchObject({
    value: { text: "hello changed" },
    voiceProfile: { voices: [{ rate_percent: -27 }] },
    unrelated: "另一个未保存字段"
  });
  reject(new Error("revision_conflict：草稿版本已改变"));
  expect(
    await screen.findByText("revision_conflict：草稿版本已改变")
  ).toBeInTheDocument();
  expect(screen.getByLabelText("原子正文")).toHaveValue("hello changed");
  fireEvent.click(screen.getByLabelText("保存原子正文修改"));
  await waitFor(() => expect(persist).toHaveBeenCalledTimes(2));
  expect(stored[1]).toEqual(stored[0]);
});

it("实际发音只从编辑按钮打开，保存跳过无关音频任务等待", async () => {
  const save = vi.fn().mockResolvedValue(true);
  render(
    <VoiceSaveContext.Provider value={{ save }}>
      <V3VoiceTextField
        mode="actual-pron"
        ariaLabel="实际发音"
        nodeId="actual-pron"
        field="actual_pron"
        value={VALUE}
        onChange={vi.fn()}
      />
    </VoiceSaveContext.Provider>
  );
  fireEvent.click(
    screen.getByText("hello there", {
      selector: ".v3-actual-pronunciation-preview-content span"
    })
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("打开实际发音编辑器"));
  const dialog = await screen.findByRole("dialog");
  const input = await within(dialog).findByLabelText("实际发音");
  fireEvent.change(input, { target: { value: "hello changed" } });
  fireEvent.click(screen.getByLabelText("保存实际发音修改"));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save).toHaveBeenCalledWith(undefined, { skipAudioTasks: true });
});

it("新版无推荐空池整次拒绝保存，保留输入并定位当前编辑器", async () => {
  const persist = vi.fn().mockResolvedValue(true);
  const commit = vi.fn();
  render(
    <VoiceSaveContext.Provider value={{ save: persist }}>
      <V3VoiceTextField
        ariaLabel="空池正文"
        nodeId="empty-pool"
        field="value"
        mode="association"
        dialect="uk"
        value={VALUE}
        voiceProfile={{
          voices: [],
          dubbing: {
            area: "meaning",
            uk: { mode: "local" },
            us: { mode: "local" }
          }
        }}
        onChange={vi.fn()}
        onCommit={commit}
      />
    </VoiceSaveContext.Provider>
  );
  fireEvent.click(screen.getByLabelText("打开空池正文编辑器"));
  await screen.findByRole("toolbar", { name: "标注工具栏" });
  fireEvent.click(screen.getByLabelText("保存空池正文修改"));
  expect(
    await screen.findByText("英式没有实际可用的已选音色，请选择后保存")
  ).toBeInTheDocument();
  expect(commit).not.toHaveBeenCalled();
  expect(persist).not.toHaveBeenCalled();
  expect(screen.getByLabelText("空池正文")).toHaveValue(VALUE.text);
});

it.each([true, false])(
  "保存迟到回包 accepted=%s 不能关闭或覆盖切换后的业务目标",
  async (accepted) => {
    let resolve!: (value: boolean) => void;
    const onSave = vi.fn(
      () =>
        new Promise<boolean>((done) => {
          resolve = done;
        })
    );
    const onDone = vi.fn();
    const input = (nodeId: string, text: string) => (
      <V3VoiceTextField
        mode="association"
        presentation="editor"
        ariaLabel="切换正文"
        field="value"
        nodeId={nodeId}
        value={{ version: 2, text, annotations: [] }}
        onChange={vi.fn()}
        onCommit={vi.fn()}
        onSave={onSave}
        onDone={onDone}
      />
    );
    const view = render(input("a", "first"));
    await screen.findByRole("toolbar", { name: "标注工具栏" });
    fireEvent.click(screen.getByLabelText("保存切换正文修改"));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    view.rerender(input("b", "second"));
    resolve(accepted);
    await waitFor(() =>
      expect(screen.getByLabelText("保存切换正文修改")).toBeEnabled()
    );
    expect(screen.getByLabelText("切换正文")).toHaveValue("second");
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.queryByText("修改已保存为草稿")).toBeNull();
    expect(screen.queryByText(/保存未完成，全部修改已保留/)).toBeNull();
  }
);

it("仅关联权限的完整快照保留原正文 wire、读法、声音与资产", async () => {
  const original: RichTextV3 = {
    version: 1,
    text: "hello there",
    spans: [],
    liaisons: []
  };
  const profile: VoiceProfileV3 = {
    voices: [{ voice_id: "sonia", enabled: true, rate_percent: -25 }]
  };
  const commit = vi.fn();
  const persist = vi.fn().mockResolvedValue(true);
  render(
    <V3VoiceTextField
      mode="association"
      ariaLabel="仅关联快照"
      nodeId="association-only"
      field="value"
      value={original}
      voiceProfile={profile}
      audioAssets={[]}
      readingLinks={[]}
      contentReadOnly
      associationsReadOnly={false}
      renderAssociationPicker={() => null}
      onChange={vi.fn()}
      onCommit={commit}
      onSave={persist}
    />
  );
  fireEvent.click(screen.getByLabelText("打开仅关联快照编辑器"));
  await screen.findByRole("toolbar", { name: "标注工具栏" });
  fireEvent.click(screen.getByLabelText("保存仅关联快照修改"));
  await waitFor(() => expect(persist).toHaveBeenCalledOnce());
  expect(commit).toHaveBeenCalledWith(
    expect.objectContaining({
      value: original,
      voiceProfile: profile,
      audioAssets: [],
      readingLinks: []
    })
  );
});

it("首次正文的目录加载失败不能按历史缺省 profile 绕过整次保存校验", async () => {
  state.listVoices.mockRejectedValue(new Error("目录不可用"));
  const commit = vi.fn();
  const persist = vi.fn().mockResolvedValue(true);
  render(
    <V3VoiceTextField
      mode="association"
      presentation="editor"
      ariaLabel="首次快照"
      nodeId="new-profile"
      field="value"
      value={{ version: 2, text: "", annotations: [] }}
      onChange={vi.fn()}
      onCommit={commit}
      onSave={persist}
    />
  );
  await screen.findByRole("toolbar", { name: "标注工具栏" });
  fireEvent.change(screen.getByLabelText("首次快照"), {
    target: { value: "A new sentence." }
  });
  fireEvent.click(screen.getByLabelText("保存首次快照修改"));
  expect(
    await screen.findByText(
      "默认配音尚未配置，请加载目录并选择当前口音的可用音色后保存"
    )
  ).toBeInTheDocument();
  expect(screen.getByLabelText("首次快照")).toHaveValue("A new sentence.");
  expect(commit).not.toHaveBeenCalled();
  expect(persist).not.toHaveBeenCalled();
});

it.each([false, true])(
  "统一拼写混合协议只要求显式来源口音解析成功，英式失败=%s",
  async (failUk) => {
    state.flags.VOICE_PREVIEW = true;
    const profile: VoiceProfileV3 = {
      voices: [
        {
          voice_id: "sonia",
          locale: "en-GB",
          enabled: true,
          rate_percent: 0,
          audio_asset_id: "legacy-uk"
        }
      ]
    };
    const variants = [
      {
        dialect: "uk" as const,
        pronunciations: [
          pronunciationFixture({
            synthesis: {
              alphabet: "ipa",
              ipa: "",
              ups: "",
              uk: { source: "spelling", ipa: "", ups: "" }
            }
          })
        ]
      },
      { dialect: "us" as const, pronunciations: [pronunciationFixture()] }
    ];
    const audioTasks = new Map<string, () => Promise<boolean>>();
    const generateAudio = vi.fn();
    render(
      <VoiceSaveContext.Provider value={{ audioTasks, save: async () => true }}>
        <V3VoiceTextField
          mode="spelling"
          value={VALUE}
          nodeId="mixed-protocol"
          field="spelling"
          ariaLabel="混合拼写"
          spellingAudioScope={spellingAudioScope(variants)}
          voiceProfile={profile}
          onVoiceProfileChange={vi.fn()}
          onChange={vi.fn()}
          previewAdapter={{
            listVoices: state.listVoices,
            synthesize: state.synthesize,
            generateAudio,
            resolveVoices: async ({ accent }) => {
              if (accent === "us" || failUk) throw new Error("此口音解析失败");
              return {
                voices: profile.voices,
                source: { kind: "local" as const }
              };
            }
          }}
        />
      </VoiceSaveContext.Provider>
    );
    await waitFor(() => expect(audioTasks.size).toBe(1));
    await act(async () => {
      for (const wait of audioTasks.values())
        expect(await wait()).toBe(!failUk);
    });
    expect(generateAudio).not.toHaveBeenCalled();
  }
);

it("未启用的拼写设置可保存且不生成正式音频，启用后才补齐", async () => {
  state.flags.VOICE_PREVIEW = true;
  const generateAudio = vi.fn().mockResolvedValue({ id: "activated-spelling" });
  const audioTasks = new Map<string, () => Promise<boolean>>();
  const persisted = vi.fn();
  function Host() {
    const opener = useRef<SpellingSettingsOpener | null>(null);
    const [active, setActive] = useState(false);
    const [value, setValue] = useState<RichTextV3>({
      version: 2,
      text: VALUE.text,
      annotations: [{ type: "pause", at: 5, duration_ms: 500 }]
    });
    const [profile, setProfile] = useState<VoiceProfileV3>({
      dubbing: { area: "word", uk: { mode: "local" }, us: { mode: "local" } },
      voices: [
        {
          voice_id: "sonia",
          locale: "en-GB",
          enabled: true,
          rate_percent: 0,
          audio_asset_id: "cached-spelling"
        }
      ]
    });
    const latest = useRef({ value, profile });
    latest.current = { value, profile };
    return (
      <VoiceSaveContext.Provider
        value={{
          audioTasks,
          save: async () => {
            for (const wait of audioTasks.values())
              if (!(await wait())) return false;
            persisted(structuredClone(latest.current));
            return true;
          }
        }}
      >
        <button onClick={() => opener.current?.({ dialect: "uk" })}>
          候选拼写设置
        </button>
        <button onClick={() => setActive(true)}>启用拼写来源</button>
        <V3VoiceTextField
          mode="spelling"
          value={value}
          nodeId="inactive-spelling-owner"
          field="spelling"
          ariaLabel="未启用拼写"
          spellingSettingsRef={opener}
          spellingAudioScope={{
            activeLocales: active ? ["en-GB"] : [],
            requiredLocales: active ? ["en-GB"] : []
          }}
          voiceProfile={profile}
          onVoiceProfileChange={setProfile}
          onCommit={(result) => {
            setValue(result.value);
            setProfile(result.voiceProfile!);
          }}
          onChange={setValue}
          previewAdapter={{
            listVoices: state.listVoices,
            synthesize: state.synthesize,
            generateAudio
          }}
        />
      </VoiceSaveContext.Provider>
    );
  }
  render(<Host />);
  fireEvent.click(screen.getByText("候选拼写设置"));
  fireEvent.click(await screen.findByLabelText("编辑第 1 处停顿 0.5 秒"));
  fireEvent.click(screen.getByLabelText("停顿 1 秒"));
  const save = screen.getByRole("button", {
    name: "保存未启用拼写修改"
  });
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  await waitFor(() => expect(persisted).toHaveBeenCalledOnce());
  expect(persisted.mock.calls[0]![0].value.annotations).toEqual([
    { type: "pause", at: 5, duration_ms: 1000 }
  ]);
  expect(
    persisted.mock.calls[0]![0].profile.voices[0].audio_asset_id
  ).toBeUndefined();
  expect(generateAudio).not.toHaveBeenCalled();
  expect(audioTasks.size).toBe(0);
  fireEvent.click(screen.getByText("启用拼写来源"));
  expect(generateAudio).not.toHaveBeenCalled();
  await act(async () => {
    for (const wait of [...audioTasks.values()])
      expect(await wait()).toBe(true);
  });
  await waitFor(() => expect(generateAudio).toHaveBeenCalledOnce());
  expect(generateAudio).toHaveBeenCalledWith(
    expect.objectContaining({
      content: expect.objectContaining({
        annotations: [{ type: "pause", at: 5, duration_ms: 1000 }]
      }),
      setting: expect.objectContaining({ locale: "en-GB" })
    }),
    expect.anything()
  );
});

it("来源设置复用拼写字段，打开不生成音频或物化继承，取消恢复唯一的折叠任务", async () => {
  state.flags.VOICE_PREVIEW = true;
  const initial: VoiceProfileV3 = {
    dubbing: { area: "word", uk: { mode: "inherit" }, us: { mode: "inherit" } },
    voices: [
      {
        voice_id: "sonia",
        locale: "en-GB",
        enabled: true,
        rate_percent: 0,
        audio_asset_id: "cached-uk"
      }
    ]
  };
  const onProfile = vi.fn();
  const generateAudio = vi.fn();
  const audioTasks = new Map<string, () => Promise<boolean>>();
  function Host() {
    const opener = useRef<SpellingSettingsOpener | null>(null);
    return (
      <VoiceSaveContext.Provider value={{ save: async () => true, audioTasks }}>
        <button onClick={() => opener.current?.({ dialect: "uk" })}>
          来源设置
        </button>
        <V3VoiceTextField
          mode="spelling"
          value={VALUE}
          nodeId="shared-spelling-owner"
          field="spelling"
          ariaLabel="共享拼写"
          voiceProfile={initial}
          spellingSettingsRef={opener}
          onVoiceProfileChange={onProfile}
          onChange={vi.fn()}
          previewAdapter={{
            listVoices: state.listVoices,
            synthesize: state.synthesize,
            generateAudio
          }}
        />
      </VoiceSaveContext.Provider>
    );
  }
  render(<Host />);
  await waitFor(() => expect(audioTasks.size).toBe(1));
  fireEvent.click(screen.getByRole("button", { name: "来源设置" }));
  await screen.findByLabelText("标注工具栏");
  await screen.findByLabelText("选用 Sonia");
  expect(screen.getByRole("dialog")).toHaveTextContent("英式词形拼写配音设置");
  const text = within(screen.getByRole("dialog")).getByLabelText("共享拼写");
  expect(text).toHaveAttribute("readonly");
  fireEvent.click(text);
  fireEvent.change(text, { target: { value: "changed spelling" } });
  expect(text).toHaveValue(VALUE.text);
  expect(
    within(screen.getByRole("dialog")).queryByRole("button", {
      name: "编辑文本"
    })
  ).toBeNull();
  expect(generateAudio).not.toHaveBeenCalled();
  expect(onProfile).not.toHaveBeenCalled();
  expect(audioTasks.size).toBe(0);
  fireEvent.click(screen.getByRole("button", { name: "取消共享拼写编辑" }));
  await waitFor(() => expect(audioTasks.size).toBe(1));
  expect(generateAudio).not.toHaveBeenCalled();
  expect(onProfile).not.toHaveBeenCalled();
});

it("内容设置窗口提供直接打开词形拼写配音设置的入口", async () => {
  state.flags.VOICE_PREVIEW = true;
  const audioTasks = new Map<string, () => Promise<boolean>>();
  function Host() {
    const opener = useRef<SpellingSettingsOpener | null>(null);
    return (
      <VoiceSaveContext.Provider value={{ save: async () => true, audioTasks }}>
        <V3VoiceTextField
          mode="spelling"
          value={VALUE}
          nodeId="content-window-spelling"
          field="spelling"
          ariaLabel="原形拼写"
          compactFocusGroup
          spellingTextOnly
          dialect="uk"
          spellingSettingsRef={opener}
          onChange={vi.fn()}
          previewAdapter={{
            listVoices: state.listVoices,
            synthesize: state.synthesize
          }}
        />
      </VoiceSaveContext.Provider>
    );
  }
  render(<Host />);
  fireEvent.click(screen.getByRole("button", { name: "打开原形拼写编辑器" }));
  await screen.findByLabelText("标注工具栏");
  fireEvent.click(screen.getByRole("button", { name: "英式词形拼写配音设置" }));
  expect(
    await screen.findByRole("dialog", { name: "英式词形拼写配音设置" })
  ).toBeVisible();
});

it("打开直接拼写配音设置时保留内容窗口里的未应用草稿", async () => {
  state.flags.VOICE_PREVIEW = true;
  const opener = createRef<SpellingSettingsOpener | null>();
  const onChange = vi.fn();
  render(
    <VoiceSaveContext.Provider value={{ save: async () => true }}>
      <V3VoiceTextField
        mode="spelling"
        value={VALUE}
        nodeId="content-window-pending-spelling"
        field="spelling"
        ariaLabel="原形拼写"
        compactFocusGroup
        spellingTextOnly
        dialect="uk"
        spellingSettingsRef={opener}
        onChange={onChange}
        previewAdapter={{
          listVoices: state.listVoices,
          synthesize: state.synthesize
        }}
      />
    </VoiceSaveContext.Provider>
  );
  fireEvent.click(screen.getByRole("button", { name: "打开原形拼写编辑器" }));
  const text = await screen.findByLabelText("原形拼写");
  fireEvent.change(text, { target: { value: "pending spelling" } });
  expect(text).toHaveValue("pending spelling");

  fireEvent.click(screen.getByRole("button", { name: "英式词形拼写配音设置" }));
  const dialog = await screen.findByRole("dialog", {
    name: "英式词形拼写配音设置"
  });
  expect(within(dialog).getByLabelText("原形拼写")).toHaveValue(
    "pending spelling"
  );
  expect(onChange).not.toHaveBeenCalled();
});

it("词形草稿拼写设置只保存参数，保持正式生成队列为空", async () => {
  state.flags.VOICE_PREVIEW = true;
  const generateAudio = vi.fn().mockResolvedValue({ id: "deferred-spelling" });
  const audioTasks = new Map<string, () => Promise<boolean>>();
  const persisted = vi.fn().mockResolvedValue(true);
  function Host() {
    const opener = useRef<SpellingSettingsOpener | null>(null);
    return (
      <OnlineVoiceDraftContext.Provider value>
        <VoiceAudioTasksContext.Provider value={audioTasks}>
          <VoiceSaveContext.Provider
            value={{
              audioTasks,
              save: persisted
            }}
          >
            <button onClick={() => opener.current?.({ dialect: "uk" })}>
              延迟拼写设置
            </button>
            <V3VoiceTextField
              mode="spelling"
              value={{
                version: 2,
                text: VALUE.text,
                annotations: [{ type: "pause", at: 5, duration_ms: 500 }]
              }}
              nodeId="deferred-spelling-owner"
              field="spelling"
              ariaLabel="延迟拼写"
              spellingSettingsRef={opener}
              spellingAudioScope={{
                activeLocales: ["en-GB"],
                requiredLocales: ["en-GB"]
              }}
              voiceProfile={{
                dubbing: {
                  area: "word",
                  uk: { mode: "local" },
                  us: { mode: "local" }
                },
                voices: [
                  {
                    voice_id: "sonia",
                    locale: "en-GB",
                    enabled: true,
                    rate_percent: 0
                  }
                ]
              }}
              onVoiceProfileChange={vi.fn()}
              onChange={vi.fn()}
              previewAdapter={{
                listVoices: state.listVoices,
                synthesize: state.synthesize,
                generateAudio
              }}
            />
          </VoiceSaveContext.Provider>
        </VoiceAudioTasksContext.Provider>
      </OnlineVoiceDraftContext.Provider>
    );
  }
  render(<Host />);
  fireEvent.click(screen.getByText("延迟拼写设置"));
  await screen.findByLabelText("标注工具栏");
  fireEvent.click(await screen.findByLabelText("编辑第 1 处停顿 0.5 秒"));
  fireEvent.click(screen.getByLabelText("停顿 1 秒"));
  fireEvent.click(screen.getByRole("button", { name: "保存延迟拼写修改" }));
  await waitFor(() => expect(persisted).toHaveBeenCalledOnce());
  expect(generateAudio).not.toHaveBeenCalled();
  expect(audioTasks.size).toBe(0);
});

it("口音设置修改停顿后，宿主保存等待当前口音生成并保留另一口音音频和文本标注", async () => {
  state.flags.VOICE_PREVIEW = true;
  state.listVoices.mockResolvedValue([
    {
      id: "sonia",
      label: "Sonia",
      locale: "en-GB",
      gender: "female",
      styles: [],
      supportsRate: true,
      supportsPitch: true
    },
    {
      id: "aria",
      label: "Aria",
      locale: "en-US",
      gender: "female",
      styles: [],
      supportsRate: true,
      supportsPitch: true
    }
  ]);
  const generateAudio = vi
    .fn()
    .mockImplementation(async ({ setting }: { setting: VoiceSetting }) => {
      expect(screen.queryByRole("dialog")).toBeInTheDocument();
      return { id: `fresh-${setting.locale}` };
    });
  const audioTasks = new Map<string, () => Promise<boolean>>();
  const persisted = vi.fn();
  function Host() {
    const opener = useRef<SpellingSettingsOpener | null>(null);
    const [value, setValue] = useState<RichTextV3>({
      version: 2,
      text: "hello there",
      annotations: [
        { type: "italic", start: 0, end: 5 },
        { type: "pause", at: 5, duration_ms: 500 }
      ]
    });
    const [profile, setProfile] = useState<VoiceProfileV3>({
      dubbing: { area: "word", uk: { mode: "local" }, us: { mode: "local" } },
      voices: [
        {
          voice_id: "sonia",
          version_id: UUIDS.pronunciation,
          locale: "en-GB",
          enabled: true,
          rate_percent: 0,
          audio_asset_id: "cached-uk"
        },
        {
          voice_id: "aria",
          version_id: UUIDS.pronunciation_2,
          locale: "en-US",
          enabled: true,
          rate_percent: 0,
          audio_asset_id: "cached-us"
        }
      ]
    });
    const latest = useRef({ value, profile });
    latest.current = { value, profile };
    return (
      <VoiceSaveContext.Provider
        value={{
          audioTasks,
          save: async () => {
            for (const wait of audioTasks.values())
              if (!(await wait())) return false;
            persisted(structuredClone(latest.current));
            return true;
          }
        }}
      >
        <button onClick={() => opener.current?.({ dialect: "uk" })}>
          共享停顿设置
        </button>
        <V3VoiceTextField
          mode="spelling"
          value={value}
          nodeId="pause-owner"
          field="spelling"
          ariaLabel="停顿拼写"
          spellingSettingsRef={opener}
          spellingAudioScope={{
            activeLocales: ["en-GB", "en-US"],
            requiredLocales: []
          }}
          voiceProfile={profile}
          onChange={setValue}
          onVoiceProfileChange={setProfile}
          onCommit={(result) => {
            setValue(result.value);
            setProfile(result.voiceProfile!);
          }}
          previewAdapter={{
            listVoices: state.listVoices,
            synthesize: state.synthesize,
            generateAudio
          }}
        />
      </VoiceSaveContext.Provider>
    );
  }
  render(<Host />);
  fireEvent.click(screen.getByText("共享停顿设置"));
  await screen.findByLabelText("标注工具栏");
  expect(screen.queryByLabelText("斜体")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("连读")).not.toBeInTheDocument();
  fireEvent.click(await screen.findByLabelText("编辑第 1 处停顿 0.5 秒"));
  fireEvent.click(screen.getByLabelText("停顿 1 秒"));
  const save = await screen.findByRole("button", { name: "保存停顿拼写修改" });
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  await waitFor(() => expect(persisted).toHaveBeenCalledOnce());
  const result = persisted.mock.calls[0]![0];
  expect(result.value.annotations).toEqual([
    { type: "italic", start: 0, end: 5 },
    { type: "pause", at: 5, duration_ms: 1000 }
  ]);
  expect(
    result.profile.voices
      .map((voice: VoiceSetting) => voice.audio_asset_id)
      .sort()
  ).toEqual(["cached-us", "fresh-en-GB"]);
  expect(
    generateAudio.mock.calls.map(([request]) => request.setting.locale).sort()
  ).toEqual(["en-GB"]);
  expect(generateAudio.mock.calls[0]![0].content.annotations).toEqual([
    { type: "pause", at: 5, duration_ms: 1000 }
  ]);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("词形文本入口保留展示标注和配音资产，保存失败可重试", async () => {
  const commit = vi.fn();
  const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const profile: VoiceProfileV3 = {
    voices: [
      {
        voice_id: "sonia",
        locale: "en-GB",
        enabled: true,
        rate_percent: -20,
        audio_asset_id: "kept-audio"
      }
    ]
  };
  const assets = [
    {
      id: "kept-recording",
      locale: "en-GB" as const,
      gender: "female" as const,
      content_type: "audio/mpeg",
      size_bytes: 7,
      original_name: "kept.mp3",
      created_at: "2026-11-13T00:00:00Z"
    }
  ];
  render(
    <VoiceSaveContext.Provider value={{ save }}>
      <V3VoiceTextField
        mode="spelling"
        spellingTextOnly
        value={VALUE}
        nodeId="text-owner"
        field="spelling"
        ariaLabel="词形文本"
        voiceProfile={profile}
        audioAssets={assets}
        onChange={() => {}}
        onCommit={commit}
      />
    </VoiceSaveContext.Provider>
  );
  fireEvent.click(screen.getByLabelText("打开词形文本编辑器"));
  await screen.findByLabelText("标注工具栏");
  for (const name of ["停顿", "配音", "特殊读法", "音频"])
    expect(screen.queryByRole("button", { name })).toBeNull();
  expect(screen.queryByLabelText("局部配音音色池")).toBeNull();
  expect(screen.queryByText("添加连读")).toBeNull();
  const text = screen.getByLabelText<HTMLTextAreaElement>("词形文本");
  text.focus();
  text.setSelectionRange(0, 3);
  fireEvent.mouseUp(text);
  fireEvent.select(text);
  expect(screen.getByLabelText("斜体")).toBeVisible();
  expect(screen.getByText("添加连读")).toBeVisible();
  const complete = screen.getByLabelText("保存词形文本修改");
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(complete).toBeEnabled();
  fireEvent.click(complete);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(commit).toHaveBeenLastCalledWith(
    expect.objectContaining({ voiceProfile: profile, audioAssets: assets })
  );
  expect(save).toHaveBeenCalledTimes(2);
  expect(state.recommendations).not.toHaveBeenCalled();
  expect(state.synthesize).not.toHaveBeenCalled();
});

it("词形文本改字后宿主保存等待唯一所有者生成，旧音频引用不被写回", async () => {
  state.flags.VOICE_PREVIEW = true;
  const generateAudio = vi.fn().mockResolvedValue({ id: "changed-text-audio" });
  const tasks = new Map<string, () => Promise<boolean>>();
  const persisted = vi.fn();
  function Host() {
    const [value, setValue] = useState(VALUE);
    const [profile, setProfile] = useState<VoiceProfileV3>({
      voices: [
        {
          voice_id: "sonia",
          locale: "en-GB",
          enabled: true,
          rate_percent: 0,
          audio_asset_id: "old-text-audio"
        }
      ]
    });
    const latest = useRef({ value, profile });
    latest.current = { value, profile };
    return (
      <VoiceSaveContext.Provider
        value={{
          audioTasks: tasks,
          save: async () => {
            for (const wait of tasks.values())
              if (!(await wait())) return false;
            persisted(structuredClone(latest.current));
            return true;
          }
        }}
      >
        <V3VoiceTextField
          mode="spelling"
          spellingTextOnly
          dialect="uk"
          value={value}
          voiceProfile={profile}
          nodeId="text-generation-owner"
          field="spelling"
          ariaLabel="改字拼写"
          onChange={setValue}
          onVoiceProfileChange={setProfile}
          onCommit={(result) => {
            setValue(result.value);
            setProfile(result.voiceProfile!);
          }}
          previewAdapter={{
            listVoices: state.listVoices,
            synthesize: state.synthesize,
            generateAudio
          }}
        />
      </VoiceSaveContext.Provider>
    );
  }
  render(<Host />);
  fireEvent.click(screen.getByLabelText("打开改字拼写编辑器"));
  await screen.findByLabelText("标注工具栏");
  const dialog = screen.getByRole("dialog");
  fireEvent.input(within(dialog).getByRole("textbox", { name: "改字拼写" }), {
    target: { value: "hello friend" },
    inputType: "insertFromPaste"
  });
  const save = within(dialog).getByLabelText("保存改字拼写修改");
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  await waitFor(() => expect(persisted).toHaveBeenCalledOnce());
  expect(persisted.mock.calls[0]![0]).toMatchObject({
    value: { text: "hello friend" },
    profile: { voices: [{ audio_asset_id: "changed-text-audio" }] }
  });
  expect(generateAudio).toHaveBeenCalledOnce();
  expect(generateAudio).toHaveBeenCalledWith(
    expect.objectContaining({
      content: expect.objectContaining({ text: "hello friend" })
    }),
    expect.anything()
  );
});

it.each(["spelling", "grammar", "association"] as const)(
  "%s 弹窗选中后才展开连读，微调与删除可独立撤销并回写",
  async (mode) => {
    const changed = vi.fn();
    render(
      <V3VoiceTextField
        ariaLabel="正文"
        mode={mode}
        nodeId="annotation"
        field="content"
        spellingTextOnly={mode === "spelling"}
        value={VALUE}
        onChange={changed}
      />
    );
    fireEvent.click(screen.getByLabelText("打开正文编辑器"));
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByLabelText("标注工具栏");
    const input = dialog.getByLabelText<HTMLTextAreaElement>("正文");
    expect(dialog.queryByText("连读起点")).toBeNull();
    expect(dialog.queryByText("添加连读")).toBeNull();
    input.focus();
    input.setSelectionRange(3, 8);
    fireEvent.mouseUp(input);
    fireEvent.select(input);
    fireEvent.click(dialog.getByText("添加连读"));
    expect(dialog.getByRole("slider", { name: "整弧" })).toBeInTheDocument();
    expect(dialog.queryByRole("slider", { name: "左端点" })).toBeNull();
    fireEvent.click(dialog.getByRole("radio", { name: "左端点" }));
    expect(dialog.getByRole("slider", { name: "左端点" })).toBeInTheDocument();
    fireEvent.click(dialog.getByText("删除连读"));
    expect(dialog.queryByText("删除连读")).toBeNull();
    fireEvent.click(dialog.getByLabelText("上一步"));
    expect(changed).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByLabelText("完成正文编辑"));
    await waitFor(() =>
      expect(changed).toHaveBeenCalledWith(
        {
          ...VALUE,
          annotations: [
            {
              type: "liaison",
              start: 3,
              end: 8,
              start_len: 1,
              end_len: 1,
              bowl: {}
            }
          ]
        },
        mode === "association" ? [] : undefined
      )
    );
  }
);

it("可先选中目标词缝，再为该位置设置停顿", async () => {
  const changed = vi.fn();
  render(
    <V3VoiceTextField
      ariaLabel="语法正文"
      mode="grammar"
      nodeId="pause-gap-first"
      field="content"
      value={{ version: 2, text: "one two three", annotations: [] }}
      onChange={changed}
    />
  );
  fireEvent.click(screen.getByLabelText("打开语法正文编辑器"));
  const modal = await screen.findByRole("dialog");
  const dialog = within(modal);
  fireEvent.click(await dialog.findByRole("button", { name: "停顿" }));
  const gap = modal.querySelectorAll(".tsz-ve-gap")[1]!;
  fireEvent.mouseDown(gap);
  expect(gap).toHaveClass("is-pause-selected");
  fireEvent.click(dialog.getByLabelText("停顿 0.5 秒"));
  fireEvent.click(dialog.getByLabelText("完成语法正文编辑"));
  await waitFor(() =>
    expect(changed).toHaveBeenCalledWith(
      {
        version: 2,
        text: "one two three",
        annotations: [{ type: "pause", at: 7, duration_ms: 500 }]
      },
      undefined
    )
  );
});

it.each(["已有音标", "从空白粘贴"])(
  "%s 时长音标用紧凑字号和较宽弹窗给连读弧留出一行",
  async (source) => {
    const text =
      "ɡɪv ə mæn ə fɪʃ ən ju fid ɪm fɚ ə deɪ titʃ ə mæn tə fɪʃ ən ju fid ɪm fɚ ə ˈlaɪftaɪm";
    render(
      <V3VoiceTextField
        ariaLabel="实际发音"
        mode="actual-pron"
        nodeId="long-ipa"
        field="actual_pron"
        value={{
          version: 2,
          text: source === "已有音标" ? text : "",
          annotations: []
        }}
        onChange={vi.fn()}
      />
    );
    fireEvent.click(screen.getByLabelText("打开实际发音编辑器"));
    const modal = await screen.findByRole("dialog");
    const input = await within(modal).findByRole("textbox", {
      name: "实际发音"
    });
    if (source === "从空白粘贴") {
      expect(modal).toHaveStyle({ width: "640px" });
      fireEvent.input(input, {
        target: { value: text },
        inputType: "insertFromPaste"
      });
    }
    expect(modal).toHaveStyle({ width: "960px" });
    expect(input.closest(".tsz-ve-ipa")).toHaveAttribute(
      "data-compact",
      "true"
    );
  }
);

describe("实际发音弹窗", () => {
  // 使用 rc-dialog 的真实 ID，嵌套确认框和外层弹窗需要独立的可访问名称。
  beforeEach(() => vi.stubEnv("NODE_ENV", "development"));
  afterEach(() => vi.unstubAllEnvs());
  async function openPronunciation(
    text = "ˈmʌnkɪ",
    save = vi.fn().mockResolvedValue(true)
  ) {
    const change = vi.fn();
    render(
      <VoiceSaveContext.Provider value={{ save }}>
        <V3VoiceTextField
          mode="actual-pron"
          actualSpelling="monkey"
          ariaLabel="实际发音"
          dialect="common"
          nodeId="reading"
          field="actual_pron"
          value={{ version: 2, text, annotations: [] }}
          onChange={change}
        />
      </VoiceSaveContext.Provider>
    );
    fireEvent.click(screen.getByLabelText("打开实际发音编辑器"));
    const modal = within(await screen.findByRole("dialog"));
    const input = await modal.findByRole<HTMLTextAreaElement>(
      "textbox",
      { name: "实际发音" },
      { timeout: 10000 }
    );
    return {
      modal,
      input,
      change,
      save,
      submit: modal.getByLabelText("保存实际发音修改")
    };
  }

  it("口音切换保留键盘和当前侧焦点，未完成连读时不能跨侧覆盖", async () => {
    const editors = {
      uk: createRef<HTMLButtonElement>(),
      us: createRef<HTMLButtonElement>(),
      keyboard: createRef<PronunciationKeyboardMode>()
    };
    const save = vi.fn().mockResolvedValue(true);
    render(
      <FormStudioContext.Provider value={{ editors }}>
        <VoiceSaveContext.Provider value={{ save }}>
          {(["uk", "us"] as const).map((side) => (
            <V3VoiceTextField
              key={side}
              mode="actual-pron"
              actualSpelling="pick it up"
              dialect={side}
              ariaLabel={side + "实际发音"}
              nodeId={side}
              field="actual_pron"
              pronunciationIndex={1}
              value={{
                version: 2,
                text: side === "uk" ? "pɪk ɪt ʌp" : "pɪk ət ʌp",
                annotations: []
              }}
              onChange={vi.fn()}
            />
          ))}
        </VoiceSaveContext.Provider>
      </FormStudioContext.Provider>
    );
    fireEvent.click(screen.getByLabelText("打开uk实际发音编辑器"));
    fireEvent.click(await screen.findByRole("button", { name: "全部音标" }));
    fireEvent.click(screen.getByRole("radio", { name: "美式" }));
    const modal = within(await screen.findByRole("dialog"));
    expect(modal.getByText("第 1 条发音")).toBeVisible();
    expect(modal.getByRole("button", { name: "仅看常用" })).toBeVisible();
    const input = modal.getByRole<HTMLTextAreaElement>("textbox");
    await waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveValue("pɪk ət ʌp");
    expect(input.selectionStart).toBe(input.value.length);
    input.setSelectionRange(2, 3);
    fireEvent.mouseUp(input);
    fireEvent.select(input);
    fireEvent.click(await screen.findByRole("button", { name: "连读起点" }));
    expect(modal.getByRole("radio", { name: "英式" })).toBeDisabled();
    expect(modal.getByRole("button", { name: "应用到词形" })).toBeDisabled();
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });
    expect(save).not.toHaveBeenCalled();
    const toolbar = modal.getByRole("toolbar", { name: "标注工具栏" });
    expect(toolbar).toHaveTextContent("已标记起点");
    fireEvent.click(within(toolbar).getByRole("button", { name: "取消连读" }));
    expect(modal.getByRole("radio", { name: "英式" })).toBeEnabled();
  });

  it("完整键盘按组保留全部音标，复合键替换选区后恢复光标，撤销清掉原值提示", async () => {
    const { modal, input } = await openPronunciation();
    expect(modal.getByText("英美通用")).toBeVisible();
    const keys = within(modal.getByRole("group", { name: "音标键盘" }));
    expect(keys.queryByRole("button", { name: "aɪ" })).toBeNull();
    input.setSelectionRange(2, 4);
    fireEvent.select(input);
    fireEvent.click(keys.getByRole("button", { name: "全部音标" }));
    for (const [name, count] of [
      ["单元音", 12],
      ["双元音", 8],
      ["辅音", 8],
      ["标记", 3]
    ] as const)
      expect(
        within(keys.getByRole("group", { name })).getAllByRole("button")
      ).toHaveLength(count);
    fireEvent.click(keys.getByRole("button", { name: "aɪ" }));
    expect(input).toHaveValue("ˈmaɪkɪ");
    expect(input).toHaveFocus();
    expect(input.selectionStart).toBe(4);
    expect(modal.queryByText("原发音")).toBeNull();
    fireEvent.click(modal.getByLabelText("上一步"));
    expect(input).toHaveValue("ˈmʌnkɪ");
    expect(modal.queryByText("原发音")).toBeNull();
    expect(modal.getByLabelText("下一步")).toBeEnabled();
  });
  it("点击和快捷键均不能应用空值或控制字符，修正后可再次提交", async () => {
    const { modal, input, save, submit } = await openPronunciation("");
    fireEvent.click(submit);
    expect(save).not.toHaveBeenCalled();
    expect(input).toHaveFocus();
    expect(input).toHaveAccessibleDescription("请填写实际发音");
    fireEvent.change(input, { target: { value: "ˈmʌŋk\tɪ" } });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(modal.getByText(/第 6 个字符.*制表符/)).toBeVisible();
    expect(input).toHaveValue("ˈmʌŋk\tɪ");
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "ˈmʌŋkɪ" } });
    expect(input).not.toHaveAttribute("aria-invalid", "true");
    fireEvent.keyDown(input, {
      key: "Enter",
      metaKey: true,
      isComposing: true
    });
    expect(save).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
  });
  it("连读微调替换键盘，完成后回到触发按钮并保留键盘模式", async () => {
    const { input, modal } = await openPronunciation("pɪk ɪt ʌp");
    fireEvent.click(modal.getByRole("button", { name: "全部音标" }));
    input.focus();
    input.setSelectionRange(2, 5);
    fireEvent.mouseUp(input);
    fireEvent.select(input);
    fireEvent.click(await screen.findByRole("button", { name: "添加连读" }));
    expect(modal.getByRole("slider", { name: "整弧" })).toBeVisible();
    expect(modal.queryByRole("group", { name: "音标键盘" })).toBeNull();
    fireEvent.click(modal.getByRole("button", { name: "完成" }));
    expect(modal.getByRole("button", { name: "微调连读弧" })).toHaveFocus();
    expect(modal.getByRole("button", { name: "aɪ" })).toBeVisible();
  });
  it("改字影响连读时明确说明数量，确认后可整体撤销", async () => {
    const { modal, input } = await openPronunciation("pɪk ɪt ʌp");
    input.focus();
    input.setSelectionRange(2, 5);
    fireEvent.mouseUp(input);
    fireEvent.select(input);
    fireEvent.click(await screen.findByRole("button", { name: "添加连读" }));
    fireEvent.click(modal.getByRole("button", { name: "完成" }));
    fireEvent.click(modal.getByRole("button", { name: "全部音标" }));
    input.focus();
    input.setSelectionRange(2, 3);
    fireEvent.mouseUp(input);
    fireEvent.select(input);
    fireEvent.click(modal.getByRole("button", { name: "aɪ" }));
    const confirmation = within(
      screen.getByRole("dialog", { name: "移除受影响的连读？" })
    );
    expect(confirmation.getByText(/1 处连读/)).toBeVisible();
    expect(input).toHaveValue("pɪk ɪt ʌp");
    fireEvent.click(confirmation.getByRole("button", { name: "移除并修改" }));
    expect(input).toHaveValue("pɪaɪ ɪt ʌp");
    expect(input.selectionStart).toBe(4);
    expect(input.selectionEnd).toBe(4);
    fireEvent.click(modal.getByLabelText("上一步"));
    expect(input).toHaveValue("pɪk ɪt ʌp");
    expect(modal.getByRole("button", { name: "微调连读弧" })).toBeEnabled();
  });

  it("低窗口切换音标分类后仍在原来的位置插入", async () => {
    const match = vi
      .spyOn(window, "matchMedia")
      .mockReturnValue({ matches: true } as MediaQueryList);
    try {
      const { modal, input } = await openPronunciation();
      input.setSelectionRange(2, 4);
      fireEvent.click(modal.getByRole("radio", { name: "双元音" }));
      fireEvent.click(modal.getByRole("button", { name: "aɪ" }));
      expect(input).toHaveValue("ˈmaɪkɪ");
      expect(input.selectionStart).toBe(4);
      expect(input).toHaveFocus();
    } finally {
      match.mockRestore();
    }
  });

  it.each([false, true])(
    "保存失败后取消只回滚自己写入的发音，外部是否已更新 %s",
    async (external) => {
      const save = vi.fn().mockResolvedValue(false);
      let pushExternal!: () => void;
      function Host() {
        const [value, setValue] = useState<RichTextV3>({
          version: 2,
          text: "ˈsentə",
          annotations: []
        });
        pushExternal = () =>
          setValue({ version: 2, text: "kæt", annotations: [] });
        return (
          <VoiceSaveContext.Provider value={{ save }}>
            <V3VoiceTextField
              mode="actual-pron"
              ariaLabel="实际发音"
              nodeId="save"
              field="actual_pron"
              value={value}
              onChange={(next) => setValue(next)}
            />
          </VoiceSaveContext.Provider>
        );
      }
      render(<Host />);
      const open = async () => {
        fireEvent.click(screen.getByLabelText("打开实际发音编辑器"));
        return within(await screen.findByRole("dialog")).findByRole("textbox");
      };
      const input = await open();
      fireEvent.change(input, { target: { value: "ˈsentər" } });
      fireEvent.click(screen.getByLabelText("保存实际发音修改"));
      await screen.findByRole("button", { name: "重试" });
      if (external) act(pushExternal);
      fireEvent.click(screen.getByLabelText("取消实际发音编辑"));
      expect(await open()).toHaveValue(external ? "kæt" : "ˈsentə");
      expect(save).toHaveBeenCalledOnce();
    }
  );

  it("保存请求中微调工具不能删除或退出连读", async () => {
    let finish!: (ok: boolean) => void;
    const save = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        })
    );
    const { input, modal, submit } = await openPronunciation("pɪk ɪt ʌp", save);
    input.focus();
    input.setSelectionRange(2, 5);
    fireEvent.mouseUp(input);
    fireEvent.select(input);
    fireEvent.click(await screen.findByRole("button", { name: "添加连读" }));
    fireEvent.click(submit);
    expect(modal.getByRole("button", { name: "删除连读" })).toBeDisabled();
    expect(modal.getByRole("button", { name: "完成" })).toBeDisabled();
    await act(async () => finish(true));
  });

  it("保存中锁定重复请求，失败保留内容和键盘，原地重试", async () => {
    let finish!: (value: boolean) => void;
    const pending = new Promise<boolean>((resolve) => {
      finish = resolve;
    });
    const save = vi
      .fn()
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce(true);
    const { input, modal, submit } = await openPronunciation("ˈmʌnkɪ", save);
    fireEvent.change(input, { target: { value: "ˈmʌŋkɪ" } });
    fireEvent.click(submit);
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });
    expect(save).toHaveBeenCalledOnce();
    expect(modal.getByRole("button", { name: "ŋ" })).toBeDisabled();
    await act(async () => finish(false));
    expect(input).toHaveValue("ˈmʌŋkɪ");
    fireEvent.click(modal.getByRole("button", { name: "重试" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(save).toHaveBeenCalledTimes(2);
  });
});
