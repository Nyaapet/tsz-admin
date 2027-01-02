import { OnlineVoiceDraftContext } from "@tsz/voice-editor/online-draft";
import { HttpError } from "@tsz/api-client";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { InterfaceLocale } from "@tsz/shared/i18n";
import { App } from "@nyaapet/ui/admin/overlays";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type {
  Dialect,
  PronunciationSynthesisCandidateV3,
  SpellingSpeechV3,
  V3DraftValidationIssue,
  WordPronunciationV3
} from "@tsz/types";
import { PronunciationPreviewProvider } from "../../word-creation/PronunciationPreview";
import { deferred } from "../../word-creation/wordCreation.test.helper";
import { adminVoicePreviewAdapter } from "../../voice-editor/dataSource";
import { V3PhonemeSpeechSettings } from "./V3PhonemeSpeechSettings";
import { V3SynthesisInputs } from "./V3SynthesisInputs";
import { V3PronunciationConvertAll } from "./V3PronunciationConvertAll";
import { V3PronunciationAudioUpload } from "./V3PronunciationAudioUpload";
import { VoiceSaveContext, VoiceAudioTasksContext } from "../voiceSaveContext";
import { pronunciationPlaybackSource } from "@tsz/shared";
import { SpeechSettingsProvider } from "../speechSettingsContext";

const speech = vi.hoisted(() => ({
  canGenerate: true,
  canUpload: true,
  upload: vi.fn(),
  synthesize: vi.fn(),
  resolveAudio: vi.fn(),
  generateAudio: vi.fn(),
  resolve: vi.fn(),
  recommendations: vi.fn()
}));
vi.mock("@/features/dictionary/voice-editor/speechResolution", () => ({
  resolveAdminSpeech: speech.resolve
}));
vi.mock("@/lib/auth", () => ({
  usePermission: (permission: string) =>
    permission === "speech.generate"
      ? speech.canGenerate
      : permission === "speech.upload_audio"
        ? speech.canUpload
        : true,
  api: {
    speech: { generateAudio: speech.generateAudio, resolve: speech.resolve }
  }
}));
vi.mock("@/lib/env", () => ({
  env: { VOICE_PREVIEW: true, VOICE_AUDIO_UPLOAD: true }
}));
vi.mock("@/features/settings/useDialectPreference", () => ({
  useDialectPreference: () => ({ preference: "us" })
}));
vi.mock("../../voice-editor/dataSource", () => ({
  loadAdminVoiceRecommendations: speech.recommendations,
  adminVoicePreviewAdapter: {
    listVoices: async () => [
      {
        id: "en-gb-sonia",
        locale: "en-GB",
        gender: "female",
        label: "Sonia",
        styles: [],
        supportsRate: true,
        supportsPitch: true,
        isDefault: true
      },
      {
        id: "en-us-aria",
        locale: "en-US",
        gender: "female",
        label: "Aria",
        styles: [],
        supportsRate: true,
        supportsPitch: true,
        isDefault: false
      }
    ],
    synthesize: speech.synthesize,
    resolveAudio: speech.resolveAudio,
    resolveVoices: (input: unknown) => speech.resolve(input)
  },
  adminAudioUploadAdapter: { upload: speech.upload },
  voicePreviewIsMock: false
}));

function sourceRadio(name: string, side = "美式") {
  const group =
    screen.queryByRole("radiogroup", { name: `${side}配音来源` }) ??
    screen.getByRole("radiogroup", { name: "英式配音来源" });
  return within(group).getByRole("radio", {
    name: new RegExp(
      `^(?:(?:英式|美式) )?${name === "上传录音" ? "上传音频" : name}$`
    )
  });
}

async function applyAudioTasks(tasks: Map<string, () => Promise<boolean>>) {
  await waitFor(() => expect(tasks.size).toBeGreaterThan(0));
  await act(async () => {
    for (const wait of [...tasks.values()]) await wait();
  });
}
beforeEach(() => {
  speech.canGenerate = true;
  speech.canUpload = true;
  speech.upload.mockReset();
  speech.recommendations.mockReset().mockResolvedValue([]);
  speech.resolve
    .mockReset()
    .mockImplementation(
      async (input: {
        profile: { voices: unknown[] };
        accent: "gb" | "us";
      }) => ({
        voices: input.profile.voices.length
          ? input.profile.voices
          : [
              {
                voice_id: input.accent === "gb" ? "en-gb-sonia" : "en-us-aria",
                version_id: "11111111-1111-4111-8111-111111111111",
                version_name: "自然",
                locale: input.accent === "gb" ? "en-GB" : "en-US",
                enabled: true,
                rate_percent: 0
              }
            ]
      })
    );
  speech.generateAudio
    .mockReset()
    .mockResolvedValue({ asset: { id: "new-audio" } });
  speech.synthesize.mockReset().mockResolvedValue({
    audioUrl: "/test-audio.mp3",
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    cached: false
  });
  speech.resolveAudio.mockReset().mockResolvedValue({
    audioUrl: "/saved-audio.mp3",
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    cached: false
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});

function Harness({
  dialect,
  index = 0,
  legacy = false,
  empty = false,
  profiled = false,
  bothVoices = false,
  rowAudio,
  legacyPhrase = false,
  settingsPhrase = false,
  generated = false,
  generatedLocale,
  spellingSpeech,
  recording = false,
  recordingLocale = "en-GB",
  extraRecording = false,
  eagerPreview = true,
  issues = [],
  audioTasks = null,
  onLatestChange
}: {
  dialect: Dialect;
  index?: number;
  legacy?: boolean;
  empty?: boolean;
  profiled?: boolean;
  bothVoices?: boolean;
  rowAudio?: string;
  legacyPhrase?: boolean;
  settingsPhrase?: boolean;
  generated?: boolean;
  generatedLocale?: "en-GB";
  spellingSpeech?: SpellingSpeechV3;
  recording?: boolean;
  recordingLocale?: "en-GB" | "en-US";
  extraRecording?: boolean;
  eagerPreview?: boolean;
  issues?: readonly V3DraftValidationIssue[];
  audioTasks?: Map<string, () => Promise<boolean>> | null;
  onLatestChange?: (next: WordPronunciationV3) => void;
}) {
  const generatedSpeech = {
    content: { version: 2 as const, text: "far", annotations: [] },
    voice_profile: {
      dubbing: {
        area: "azure" as const,
        uk: { mode: "inherit" as const },
        us: { mode: "inherit" as const }
      },
      voices: [
        {
          voice_id: "en-gb-sonia",
          enabled: true,
          rate_percent: 0,
          ...(generatedLocale ? { locale: generatedLocale } : {}),
          audio_asset_id: "stored-audio"
        }
      ]
    }
  };
  const [pronunciation, setPronunciation] = useState<WordPronunciationV3>({
    id: "p",
    dict_phonetic: "fɑː",
    actual_pron: "fɑː",
    style: "normal",
    ...(recording
      ? {
          audio_assets: [
            {
              id: "old-recording",
              locale: recordingLocale,
              gender: "female" as const,
              content_type: "audio/mpeg",
              size_bytes: 1024,
              original_name: "recording.mp3",
              created_at: "2026-11-11T07:00:00Z",
              is_default: true
            },
            ...(extraRecording
              ? [
                  {
                    id: "old-alternative",
                    locale: "en-GB" as const,
                    gender: "female" as const,
                    content_type: "audio/mpeg",
                    size_bytes: 1024,
                    original_name: "alternative.mp3",
                    created_at: "2026-11-11T07:00:00Z"
                  }
                ]
              : [])
          ]
        }
      : {}),
    synthesis: settingsPhrase
      ? {
          alphabet: "ipa",
          use_spelling: false,
          ipa: "",
          ups: "",
          uk: {
            ipa: "fɑː ə.ˈweɪ",
            ups: "F AA lng AX . S1 W EY",
            ups_words: [
              { text: "far", phoneme: "F AA lng" },
              { text: "away", phoneme: "AX . S1 W EY" }
            ]
          },
          us: {
            ipa: "fɑɹ ə.ˈweɪ",
            ups: "F AA R AX . S1 W EY",
            ups_words: [
              { text: "far", phoneme: "F AA R" },
              { text: "away", phoneme: "AX . S1 W EY" }
            ]
          }
        }
      : legacyPhrase
        ? {
            alphabet: "ups",
            ipa: "",
            ups: "F AA R AX W EY",
            ups_locale: "en-US"
          }
        : legacy || empty
          ? {
              alphabet: "ipa",
              use_spelling: false,
              ipa: empty ? "" : "fɑː",
              ...(empty ? {} : { ipa_locale: "en-GB" as const }),
              ups: ""
            }
          : {
              alphabet: "ipa",
              use_spelling: !profiled,
              ipa: "",
              ups: "",
              uk: {
                ipa: "fɑː",
                ups: "F AA",
                ...(generated
                  ? { ipa_speech: generatedSpeech, ups_speech: generatedSpeech }
                  : {})
              },
              us: {
                ipa: "fɑɹ",
                ups: "F AA R",
                ...(generated
                  ? { ipa_speech: generatedSpeech, ups_speech: generatedSpeech }
                  : {})
              }
            },
    ...(profiled
      ? {
          voice_profile: {
            voices: [
              {
                voice_id: "en-gb-sonia",
                enabled: true,
                rate_percent: -10,
                ...(rowAudio ? { audio_asset_id: rowAudio } : {}),
                ...(bothVoices ? { locale: "en-GB" as const } : {})
              },
              ...(bothVoices
                ? [
                    {
                      voice_id: "en-us-aria",
                      locale: "en-US" as const,
                      enabled: true,
                      rate_percent: 0
                    }
                  ]
                : [])
            ]
          }
        }
      : {})
  });
  return (
    <App>
      <VoiceAudioTasksContext.Provider value={audioTasks}>
        <PronunciationPreviewProvider
          loadVoicesOnMount={eagerPreview}
          resolveVoicesOnMount={eagerPreview}
        >
          <V3SynthesisInputs
            pronunciation={pronunciation}
            synthesisEditable
            spelling={legacyPhrase || settingsPhrase ? "far away" : "far"}
            spellingSpeech={spellingSpeech}
            dialect={dialect}
            index={index}
            issues={issues}
            onSpellingSettings={() => {}}
            onChange={(patch) =>
              setPronunciation((value) => {
                const next = { ...value, ...patch };
                onLatestChange?.(next);
                return next;
              })
            }
          />
          <output data-testid="pronunciation-wire">
            {JSON.stringify(pronunciation)}
          </output>
        </PronunciationPreviewProvider>
      </VoiceAudioTasksContext.Provider>
    </App>
  );
}

it("音色解析失败时仍可读取编辑窗中已保存的正式音频", async () => {
  speech.resolve.mockRejectedValue(new Error("音色目录暂不可用"));
  render(<Harness dialect="uk" generated generatedLocale="en-GB" />);
  const play = screen.getByLabelText(
    "第 1 条发音 英式 Azure IPA 最终读音 播放语音"
  );
  expect(play).toBeEnabled();
  fireEvent.click(play);
  await waitFor(() =>
    expect(speech.resolveAudio).toHaveBeenCalledWith("stored-audio", {
      signal: expect.any(AbortSignal)
    })
  );
  expect(speech.synthesize).not.toHaveBeenCalled();
});

it("发音行显示正式音频的音色，推荐更新后仍指向同一个录音", async () => {
  speech.resolve.mockResolvedValue({
    voices: [
      {
        voice_id: "en-gb-ryan",
        locale: "en-GB",
        enabled: true,
        rate_percent: 0
      }
    ]
  });
  render(<Harness dialect="uk" generated generatedLocale="en-GB" />);
  fireEvent.click(sourceRadio("Azure IPA", "英式"));
  const row = within(screen.getByRole("region", { name: "英式配音来源" }));
  expect(await row.findByText("Sonia")).toBeVisible();
  expect(row.queryByText("en-gb-ryan")).not.toBeInTheDocument();
  fireEvent.click(
    row.getByRole("button", {
      name: "第 1 条发音 英式 Azure IPA 最终读音 播放语音"
    })
  );
  await waitFor(() =>
    expect(speech.resolveAudio).toHaveBeenCalledWith("stored-audio", {
      signal: expect.any(AbortSignal)
    })
  );
});

it("显示继承音色后仍可按需解析并试听未选中的来源", async () => {
  render(<Harness dialect="uk" eagerPreview={false} />);
  const row = within(screen.getByRole("region", { name: "英式配音来源" }));
  expect(await row.findByText("Sonia")).toBeVisible();
  const play = row.getByRole("button", {
    name: "第 1 条发音 英式 Azure IPA 最终读音 播放语音"
  });
  expect(play).toBeEnabled();
  fireEvent.click(play);
  await waitFor(() =>
    expect(speech.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({ voiceId: "en-gb-sonia" }),
      expect.anything()
    )
  );
});

it("词形拼写同时有录音和合成资产时，播放同口音默认录音", async () => {
  const spellingSpeech: SpellingSpeechV3 = {
    content: { version: 2, text: "far", annotations: [] },
    voice_profile: {
      voices: [
        {
          voice_id: "en-gb-sonia",
          locale: "en-GB",
          enabled: true,
          rate_percent: 0,
          audio_asset_id: "generated-spelling"
        }
      ]
    },
    audio_assets: [
      {
        id: "recorded-spelling",
        locale: "en-GB",
        gender: "female",
        content_type: "audio/mpeg",
        size_bytes: 1024,
        original_name: "spelling.mp3",
        created_at: "2026-11-22T00:00:00Z",
        is_default: true
      }
    ]
  };
  render(<Harness dialect="uk" spellingSpeech={spellingSpeech} />);
  expect(sourceRadio("词形拼写", "英式")).toHaveAccessibleDescription(
    "far spelling.mp3"
  );
  fireEvent.click(
    screen.getByLabelText("第 1 条发音 英式 词形拼写 最终读音 播放语音")
  );
  await waitFor(() =>
    expect(speech.resolveAudio).toHaveBeenCalledExactlyOnceWith(
      "recorded-spelling",
      expect.anything()
    )
  );
});

it("真实音素设置保存先回写最新配音资产再触发业务保存", async () => {
  let latest: WordPronunciationV3 | undefined;
  const save = vi.fn().mockImplementation(async () => {
    expect(
      latest?.synthesis?.uk?.ipa_speech?.voice_profile?.voices[0]
    ).toMatchObject({
      audio_asset_id: "new-audio"
    });
    return true;
  });
  const defaultRecommendations = [
    {
      id: "first",
      name: "自然",
      groupName: "发音",
      locale: "en-GB",
      setting: {
        voice_id: "en-gb-sonia",
        version_id: "11111111-1111-4111-8111-111111111111",
        version_name: "自然",
        locale: "en-GB",
        enabled: true,
        rate_percent: 0
      }
    }
  ];
  const recommendations = deferred<typeof defaultRecommendations>();
  speech.recommendations.mockReturnValue(recommendations.promise);
  renderWithUps(
    <VoiceSaveContext.Provider value={{ save }}>
      <Harness
        dialect="uk"
        onLatestChange={(next) => {
          latest = next;
        }}
      />
    </VoiceSaveContext.Provider>
  );
  fireEvent.change(screen.getByLabelText("第 1 条发音的英式 Azure IPA"), {
    target: { value: "fɑːɹ" }
  });
  fireEvent.click(sourceRadio("Azure IPA", "英式"));
  const label = "第 1 条发音 英式 Azure IPA";
  fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
  await screen.findByLabelText(`${label}音标编辑`);
  const complete = screen.getByLabelText(`保存${label}修改`);
  expect(complete).toBeDisabled();
  await act(async () => recommendations.resolve(defaultRecommendations));
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await waitFor(() =>
    expect(save).toHaveBeenCalledExactlyOnceWith("azure", {
      skipAudioTasks: true
    })
  );
});

it("切换 IPA 局部音色时跳过空选解析，选好音色后可保存并重新打开", async () => {
  const voice = {
    voice_id: "en-us-aria",
    version_name: "Aria",
    locale: "en-US" as const,
    enabled: true,
    rate_percent: 0
  };
  const catalog = await adminVoicePreviewAdapter.listVoices({ language: "en" });
  const listVoices = vi
    .spyOn(adminVoicePreviewAdapter, "listVoices")
    .mockResolvedValue([
      ...catalog,
      {
        ...catalog.find(({ id }) => id === voice.voice_id)!,
        id: "en-us-jenny",
        label: "Jenny"
      }
    ]);
  onTestFinished(() => listVoices.mockRestore());
  speech.resolve.mockImplementation(async ({ profile }) => {
    const voices = profile.voices.filter(
      (setting: { enabled: boolean }) => setting.enabled
    );
    if (!voices.length) throw new Error("当前口音没有可用的已选音色");
    return { voices, source: { kind: "local" } };
  });
  const audioTasks = new Map<string, () => Promise<boolean>>();
  const save = vi.fn().mockResolvedValue(true);
  const label = "美式 IPA";
  function Draft() {
    const [candidate, setCandidate] =
      useState<PronunciationSynthesisCandidateV3>({
        source: "ipa",
        ipa: "fɑːɹ",
        ups: "",
        ipa_speech: {
          content: { version: 2, text: "far", annotations: [] },
          voice_profile: {
            voices: [voice],
            dubbing: {
              area: "azure",
              uk: { mode: "inherit" },
              us: { mode: "local" }
            }
          }
        }
      });
    return (
      <App>
        <VoiceSaveContext.Provider value={{ save, audioTasks }}>
          <V3PhonemeSpeechSettings
            active
            spelling="far"
            nodeId="replace-ipa-voice"
            field="synthesis.us.ipa_speech"
            alphabet="ipa"
            locale="en-US"
            label={label}
            candidate={candidate}
            onChange={setCandidate}
          />
        </VoiceSaveContext.Provider>
      </App>
    );
  }

  render(<Draft />);
  const open = () =>
    fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
  open();
  const remove = await screen.findByRole("button", { name: "移除 Aria" });
  await waitFor(() => expect(speech.resolve).toHaveBeenCalledOnce());
  fireEvent.click(remove);
  expect(await screen.findByText("暂无已选音色")).toBeVisible();
  const complete = screen.getByLabelText(`保存${label}修改`);
  expect(speech.resolve).toHaveBeenCalledOnce();
  expect(complete).toBeDisabled();
  fireEvent.click(complete);
  expect(save).not.toHaveBeenCalled();
  expect(speech.generateAudio).not.toHaveBeenCalled();

  // The parent may apply its draft while the unconfirmed IPA dialog is open.
  await act(async () => {
    for (const run of [...audioTasks.values()]) expect(await run()).toBe(true);
  });
  expect(speech.resolve).toHaveBeenCalledOnce();

  fireEvent.click(screen.getByText("完整音色目录"));
  fireEvent.click(await screen.findByRole("checkbox", { name: "选用 Jenny" }));
  await waitFor(() => {
    expect(speech.resolve).toHaveBeenCalledTimes(2);
    expect(complete).toBeEnabled();
  });
  fireEvent.click(complete);
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  await waitFor(() => expect(complete).not.toBeInTheDocument());

  open();
  expect(
    await screen.findByRole("button", { name: "移除 Jenny" })
  ).toBeVisible();
  expect(speech.generateAudio).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      setting: expect.objectContaining({ voice_id: "en-us-jenny" })
    }),
    expect.anything()
  );
});

it("音色目录为空时仍可保存未选中来源的音素设置", async () => {
  const listVoices = vi
    .spyOn(adminVoicePreviewAdapter, "listVoices")
    .mockResolvedValue([]);
  onTestFinished(() => {
    listVoices.mockRestore();
  });
  const save = vi.fn().mockResolvedValue(true);
  renderWithUps(
    <VoiceSaveContext.Provider value={{ save }}>
      <Harness dialect="uk" />
    </VoiceSaveContext.Provider>
  );
  expect(sourceRadio("词形拼写", "英式")).toBeChecked();
  const label = "第 1 条发音 英式 Azure IPA";
  fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
  await screen.findByLabelText(`${label}音标编辑`);
  const complete = screen.getByLabelText(`保存${label}修改`);
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await waitFor(() =>
    expect(save).toHaveBeenCalledExactlyOnceWith("azure", {
      skipAudioTasks: true
    })
  );
  expect(speech.generateAudio).not.toHaveBeenCalled();
});

it("音素设置弹窗不提前生成，点击完成才生成并应用最新配音", async () => {
  speech.recommendations.mockResolvedValue([
    {
      id: "first",
      name: "自然",
      groupName: "发音",
      locale: "en-GB",
      setting: {
        voice_id: "en-gb-sonia",
        version_id: "11111111-1111-4111-8111-111111111111",
        version_name: "自然",
        locale: "en-GB",
        enabled: true,
        rate_percent: 0
      }
    }
  ]);
  renderWithUps(<Harness dialect="uk" audioTasks={new Map()} />);
  fireEvent.change(screen.getByLabelText("第 1 条发音的英式 Azure IPA"), {
    target: { value: "fɑːɹ" }
  });
  fireEvent.click(sourceRadio("Azure IPA", "英式"));
  const label = "第 1 条发音 英式 Azure IPA";
  fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
  await screen.findByLabelText("修改 自然");
  await act(async () => {});
  expect(speech.generateAudio).not.toHaveBeenCalled();
  const complete = screen.getByLabelText(`完成${label}设置`);
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await waitFor(() =>
    expect(screen.queryByLabelText(`完成${label}设置`)).not.toBeInTheDocument()
  );
  expect(speech.generateAudio).toHaveBeenCalledOnce();
  expect(speech.generateAudio.mock.calls[0]![0].source).toMatchObject({
    kind: "phoneme",
    phoneme_locale: "en-GB",
    phoneme: "fɑːɹ"
  });
  const saved = JSON.parse(
    screen.getByTestId("pronunciation-wire").textContent!
  );
  expect(
    saved.synthesis.uk.ipa_speech.voice_profile.voices[0].audio_asset_id
  ).toBe("new-audio");
});

const renderWithUps = (ui: Parameters<typeof render>[0]) => {
  const view = render(ui);
  for (const toggle of screen.queryAllByRole("button", {
    name: /^展开第 \d+ 条发音的 UPS$/
  }))
    fireEvent.click(toggle);
  return view;
};

it("四种配音来源都在来源行提供试听按钮", () => {
  renderWithUps(<Harness dialect="uk" recording />);

  for (const source of ["词形拼写", "Azure IPA", "Azure UPS", "上传音频"]) {
    const radio = sourceRadio(source, "英式");
    const option = radio.closest(".word-synthesis-source-option");
    expect(option).not.toBeNull();
    expect(option).toContainElement(
      screen.getByLabelText(`第 1 条发音 英式 ${source} 最终读音 播放语音`)
    );
  }
  expect(
    document.querySelectorAll(
      ".word-synthesis-control .word-pronunciation-play-action"
    )
  ).toHaveLength(0);
});

it("来源行按选择、试听、设置、名称排序", () => {
  renderWithUps(<Harness dialect="uk" recording />);

  for (const source of ["词形拼写", "Azure IPA", "Azure UPS", "上传音频"]) {
    const radio = sourceRadio(source, "英式");
    const option = radio.closest<HTMLElement>(".word-synthesis-source-option");
    expect(option).not.toBeNull();
    const play = option?.querySelector<HTMLElement>(
      ".word-pronunciation-play-action"
    );
    const settings = option?.querySelector<HTMLElement>(
      ".word-synthesis-source-settings"
    );
    const label = option?.querySelector<HTMLElement>(
      ".word-synthesis-choice-content"
    );
    expect(play).not.toBeNull();
    expect(settings).not.toBeNull();
    expect(label).not.toBeNull();
    expect(
      radio.compareDocumentPosition(play!) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      play!.compareDocumentPosition(settings!) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      settings!.compareDocumentPosition(label!) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  }
});

it("没有既有音标配置时默认使用词形拼写配音", () => {
  render(
    <App>
      <VoiceAudioTasksContext.Provider value={null}>
        <PronunciationPreviewProvider resolveVoicesOnMount>
          <V3SynthesisInputs
            pronunciation={{
              id: "p",
              dict_phonetic: "fɑː",
              actual_pron: "fɑː",
              style: "normal"
            }}
            synthesisEditable
            spelling="far"
            dialect="common"
            index={0}
            issues={[]}
            onChange={vi.fn()}
          />
        </PronunciationPreviewProvider>
      </VoiceAudioTasksContext.Provider>
    </App>
  );

  expect(sourceRadio("词形拼写", "英式")).toBeChecked();
  expect(sourceRadio("词形拼写", "美式")).toBeChecked();
  expect(sourceRadio("Azure IPA", "英式")).not.toBeChecked();
  expect(sourceRadio("Azure IPA", "美式")).not.toBeChecked();
});

it("上传音频来源的文件名和试听跟随当前口音的默认录音", async () => {
  render(<Harness dialect="common" recording extraRecording />);
  const uk = sourceRadio("上传音频", "英式");
  expect(uk).toHaveAccessibleDescription("recording.mp3");
  expect(sourceRadio("上传音频", "美式")).not.toHaveAccessibleDescription();
  fireEvent.click(
    screen.getByRole("button", { name: "第 1 条发音 英式上传音频" })
  );
  fireEvent.click(await screen.findByLabelText("设为默认播放 alternative.mp3"));
  await waitFor(() =>
    expect(uk).toHaveAccessibleDescription("alternative.mp3")
  );
  const play = screen.getByLabelText(
    "第 1 条发音 英式 上传音频 最终读音 播放语音"
  );
  await waitFor(() => expect(play).toBeEnabled());
  fireEvent.click(play);
  await waitFor(() =>
    expect(speech.resolveAudio).toHaveBeenCalledWith("old-alternative", {
      signal: expect.any(AbortSignal)
    })
  );
});

it("来源候选显示同口音的拼写和音标，并跟随输入编辑", () => {
  render(<Harness dialect="common" />);
  const uk = sourceRadio("Azure IPA", "英式");
  const us = sourceRadio("Azure IPA", "美式");
  expect(sourceRadio("词形拼写", "英式")).toHaveAccessibleDescription("far");
  expect(uk).toHaveAccessibleDescription("/fɑː/");
  expect(us).toHaveAccessibleDescription("/fɑɹ/");

  const input = screen.getByLabelText("第 1 条发音的英式 Azure IPA");
  fireEvent.change(input, { target: { value: "kæt" } });
  expect(uk).toHaveAccessibleDescription("/kæt/");
  fireEvent.change(input, { target: { value: "/kæt/" } });
  expect(uk).toHaveAccessibleDescription("/kæt/");
  fireEvent.change(input, { target: { value: "" } });
  expect(uk).not.toHaveAccessibleDescription();
  expect(us).toHaveAccessibleDescription("/fɑɹ/");
  expect(speech.synthesize).not.toHaveBeenCalled();
});

it.each(["ipa", "ups"] as const)(
  "活动 %s 保存补齐音频后仍可撤销全部转换，旧资产不复活",
  async (alphabet) => {
    const tasks = new Map<string, () => Promise<boolean>>();
    function ConversionHarness() {
      const [pronunciation, setPronunciation] = useState<WordPronunciationV3>({
        id: "convert-active",
        style: "normal",
        dict_phonetic: "fɑː",
        actual_pron: "manual",
        synthesis: {
          alphabet,
          ipa: "",
          ups: "",
          use_spelling: false,
          uk: {
            source: alphabet,
            ipa: "fɑɹ",
            ups: "F AA R",
            [`${alphabet}_speech`]: {
              content: { version: 2, text: "far", annotations: [] },
              voice_profile: {
                voices: [
                  {
                    voice_id: "en-gb-sonia",
                    locale: "en-GB",
                    enabled: true,
                    rate_percent: -20,
                    audio_asset_id: "original-audio"
                  }
                ],
                dubbing: {
                  area: "azure",
                  uk: { mode: "local" },
                  us: { mode: "local" }
                }
              }
            }
          }
        }
      });
      const change = (patch: Partial<WordPronunciationV3>) =>
        setPronunciation((current) => ({ ...current, ...patch }));
      return (
        <App>
          <VoiceAudioTasksContext.Provider value={tasks}>
            <PronunciationPreviewProvider resolveVoicesOnMount>
              <V3PronunciationConvertAll
                pronunciation={pronunciation}
                spelling="far"
                dialect="uk"
                onChange={change}
              />
              <V3SynthesisInputs
                pronunciation={pronunciation}
                spelling="far"
                dialect="uk"
                index={0}
                issues={[]}
                synthesisEditable
                onChange={change}
              />
              <output data-testid="conversion-wire">
                {JSON.stringify(pronunciation)}
              </output>
            </PronunciationPreviewProvider>
          </VoiceAudioTasksContext.Provider>
        </App>
      );
    }
    const wire = () =>
      JSON.parse(
        screen.getByTestId("conversion-wire").textContent!
      ) as WordPronunciationV3;
    render(<ConversionHarness />);
    fireEvent.click(screen.getByRole("button", { name: "全部转换" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "应用转换结果"
      })
    );
    expect(speech.generateAudio).not.toHaveBeenCalled();
    await applyAudioTasks(tasks);
    await waitFor(() =>
      expect(
        wire().synthesis?.uk?.[`${alphabet}_speech`]?.voice_profile.voices[0]
          ?.audio_asset_id
      ).toBe("new-audio")
    );
    const undo = screen.getByRole("button", { name: "撤销全部转换" });
    fireEvent.click(undo);
    expect(wire()).toMatchObject({
      actual_pron: "manual",
      synthesis: { uk: { source: alphabet, ipa: "fɑɹ", ups: "F AA R" } }
    });
    expect(
      wire().synthesis?.uk?.[`${alphabet}_speech`]?.voice_profile.voices[0]
    ).toMatchObject({ rate_percent: -20 });
    expect(
      wire().synthesis?.uk?.[`${alphabet}_speech`]?.voice_profile.voices[0]
    ).not.toHaveProperty("audio_asset_id");
  }
);

it("配音配置问题说明实际原因，不误报为音标或逐词边界问题", () => {
  renderWithUps(
    <Harness
      dialect="uk"
      issues={[
        {
          schema_version: 3,
          step: "forms",
          node_id: "p",
          field: "synthesis.uk.ipa_speech",
          code: "voice_profile_invalid",
          message: "invalid voice metadata",
          node_location: { node_role: "pronunciation", ancestor_node_ids: [] }
        }
      ]}
    />
  );
  expect(screen.queryByText("请检查合成输入与逐词边界")).toBeNull();
  expect(screen.getByText(/配音配置无法保存/)).toBeVisible();
  expect(
    screen.getByLabelText("第 1 条发音的英式 Azure IPA")
  ).not.toHaveAttribute("aria-invalid", "true");
});

it("配音弹窗展示宿主保存失败原因并保留输入，重试成功后关闭", async () => {
  const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const failure = "尚未保存，修改已保留。词条已有新版本，请处理版本冲突。";
  renderWithUps(
    <VoiceSaveContext.Provider value={{ save, failure }}>
      <Harness dialect="uk" />
    </VoiceSaveContext.Provider>
  );
  const label = "第 1 条发音 英式 Azure IPA";
  fireEvent.change(screen.getByLabelText("第 1 条发音的英式 Azure IPA"), {
    target: { value: "fɑːɹ" }
  });
  fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
  const input = await screen.findByLabelText(`${label}音标编辑`);
  const button = screen.getByLabelText(`保存${label}修改`);
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  expect(await screen.findByText(failure)).toBeVisible();
  expect(input).toHaveValue("fɑːɹ");
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  await waitFor(() => expect(input).not.toBeInTheDocument());
  expect(save).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenNthCalledWith(1, "azure", {
    skipAudioTasks: true
  });
});

it("UPS 缺少当前口音 IPA 时在 IPA 框内提示并聚焦，补齐后恢复转换", () => {
  renderWithUps(<Harness dialect="common" empty />);
  const ipa = screen.getByLabelText("第 1 条发音的美式 Azure IPA");
  const before = screen.getByTestId("pronunciation-wire").textContent;
  fireEvent.click(screen.getByLabelText("第 1 条发音转换为美式 Azure UPS"));
  expect(ipa).toHaveFocus();
  expect(ipa).toHaveAttribute("aria-invalid", "true");
  expect(
    document.getElementById(ipa.getAttribute("aria-describedby")!)
  ).toBeVisible();
  expect(
    screen.getByLabelText("第 1 条发音的英式 Azure IPA")
  ).not.toHaveAttribute("aria-invalid", "true");
  expect(screen.getByTestId("pronunciation-wire").textContent).toBe(before);
  fireEvent.change(ipa, { target: { value: "fɑɹ" } });
  expect(ipa).not.toHaveAttribute("aria-invalid", "true");
  fireEvent.click(screen.getByLabelText("第 1 条发音转换为美式 Azure UPS"));
  expect(screen.getByLabelText("第 1 条发音的美式 Azure UPS")).toHaveValue(
    "F AA R"
  );
});

it("智能词库 IPA 为空时禁用齿轮并用 Popover 提示先填写", async () => {
  renderWithUps(
    <SpeechSettingsProvider>
      <Harness dialect="uk" empty />
    </SpeechSettingsProvider>
  );
  const open = screen.getByLabelText(
    "打开第 1 条发音 英式 Azure IPA TTS 设置器"
  );
  expect(open).toBeDisabled();
  fireEvent.click(open.parentElement!);
  expect(await screen.findByText("请先填写对应口音的 Azure IPA")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("智能词库的 IPA 设置弹窗显示只读文本并保留停顿工具", async () => {
  renderWithUps(
    <SpeechSettingsProvider>
      <Harness dialect="uk" />
    </SpeechSettingsProvider>
  );
  fireEvent.click(screen.getByLabelText("第 1 条发音的英式 Azure IPA"));
  fireEvent.click(
    screen.getByLabelText("打开第 1 条发音 英式 Azure IPA TTS 设置器")
  );
  const dialog = await screen.findByRole("dialog", {
    name: "第 1 条发音 英式 Azure IPA · 音标、停顿与音色"
  });
  const pause = await within(dialog).findByRole("button", { name: "停顿" });
  expect(pause).toHaveAttribute("aria-expanded", "false");
  expect(pause).toBeDisabled();
  expect(within(dialog).queryByLabelText("停顿 0.5 秒")).toBeNull();
  const textInput = dialog.querySelector(".tsz-ve-canvas-input");
  expect(textInput).not.toBeNull();
  expect(textInput).toHaveAttribute("readonly");
  expect(
    within(dialog).getByLabelText("完成第 1 条发音 英式 Azure IPA设置")
  ).toBeVisible();
});

async function phonemeDialog(label: string) {
  const input = await screen.findByLabelText(`${label}音标编辑`);
  const dialog = input.closest<HTMLElement>('[role="dialog"]')!;
  await waitFor(() => {
    expect(input).toBeVisible();
    expect(dialog).toBeVisible();
    expect(dialog).toHaveAccessibleName(`${label} · 音标、停顿与音色`);
  });
  return dialog;
}

describe("双口音真实试听控件", () => {
  it("后台生成在设置按钮原位反馈，生成期间仍可打开配音设置", async () => {
    const tasks = new Map<string, () => Promise<boolean>>();
    renderWithUps(<Harness dialect="uk" profiled audioTasks={tasks} />);
    const label = "第 1 条发音 英式 Azure IPA";
    const open = screen.getByLabelText(`打开${label} TTS 设置器`);
    expect(speech.generateAudio).not.toHaveBeenCalled();
    expect(open).toBeEnabled();
    fireEvent.click(open);
    await phonemeDialog(label);
    expect(speech.generateAudio).not.toHaveBeenCalled();
  });
  it("音素字段保存和弹窗完成都只采用当前原生地区的 fallback", async () => {
    const tasks = new Map<string, () => Promise<boolean>>();
    renderWithUps(
      <Harness dialect="common" profiled bothVoices audioTasks={tasks} />
    );
    const label = "第 1 条发音 英式 Azure IPA";
    const open = () => screen.getByLabelText(`打开${label} TTS 设置器`);
    await waitFor(() => expect(open()).toBeEnabled());
    fireEvent.click(open());
    const dialog = await phonemeDialog(label);
    const complete = () => screen.getByLabelText(`完成${label}设置`);
    await waitFor(() => expect(complete()).toBeEnabled());
    fireEvent.click(complete());
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await applyAudioTasks(tasks);
    await waitFor(() => {
      const saved = JSON.parse(
        screen.getByTestId("pronunciation-wire").textContent!
      );
      expect(
        saved.synthesis.uk.ipa_speech.voice_profile.voices
          .filter((setting: { enabled: boolean }) => setting.enabled)
          .map((setting: { locale: string }) => setting.locale)
      ).toEqual(["en-GB"]);
      expect(
        saved.synthesis.us.ipa_speech.voice_profile.voices
          .filter((setting: { enabled: boolean }) => setting.enabled)
          .map((setting: { locale: string }) => setting.locale)
      ).toEqual(["en-US"]);
    });
    for (const [input] of speech.resolve.mock.calls) {
      if (input.source?.phoneme_locale === "en-GB") {
        expect(
          input.profile.voices.some(
            (setting: { enabled: boolean; locale: string }) =>
              setting.enabled && setting.locale === "en-US"
          )
        ).toBe(false);
      }
    }
  });
  it("展开音素设置器保留生成权限门禁，禁止改字且不触发自动正式生成", async () => {
    speech.canGenerate = false;
    renderWithUps(<Harness dialect="uk" profiled />);
    const label = "第 1 条发音 英式 Azure IPA";
    const open = () => screen.getByLabelText(`打开${label} TTS 设置器`);
    await waitFor(() => expect(open()).toBeEnabled());
    fireEvent.click(open());
    const input = await screen.findByLabelText(`${label}音标编辑`);
    const dialog = input.closest<HTMLElement>('[role="dialog"]')!;
    expect(within(dialog).queryByRole("button", { name: "音频" })).toBeNull();
    expect(within(dialog).queryByLabelText("上传音频")).toBeNull();
    expect(input).toHaveAttribute("readonly");
    fireEvent.change(input, { target: { value: "fɑːɹ" } });
    expect(input).toHaveValue("fɑː");
    await waitFor(() =>
      expect(screen.getByLabelText(`完成${label}设置`)).toBeEnabled()
    );
    expect(speech.generateAudio).not.toHaveBeenCalled();
  });
  it("空音标目录试听使用普通示例文本，不经过音素转换或修改草稿", async () => {
    renderWithUps(<Harness dialect="uk" empty />);
    const before = screen.getByTestId("pronunciation-wire").textContent;
    const label = "第 1 条发音 英式 Azure IPA";
    fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
    await act(async () => {});
    await screen.findByLabelText(`${label}音标编辑`);
    fireEvent.click(screen.getByText("完整音色目录"));
    const preview = await screen.findByLabelText("试听目录音色 Sonia");
    await waitFor(() => expect(preview).toBeEnabled());
    expect(preview).toBeVisible();
    fireEvent.click(preview);
    await waitFor(() =>
      expect(speech.synthesize).toHaveBeenCalledWith(
        expect.objectContaining({
          voiceId: "en-gb-sonia",
          content: {
            version: 2,
            text: "Hello, this is a voice preview.",
            annotations: []
          }
        }),
        expect.anything()
      )
    );
    expect(screen.getByTestId("pronunciation-wire").textContent).toBe(before);
  });
  it("从旧读法继承音素参数时，历史成品只留在原读法", async () => {
    renderWithUps(
      <OnlineVoiceDraftContext.Provider value>
        <Harness dialect="uk" profiled bothVoices rowAudio="row-audio" />
      </OnlineVoiceDraftContext.Provider>
    );
    const label = "第 1 条发音 英式 Azure IPA";
    fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
    const editor = await phonemeDialog(label);
    const done = within(editor).getByLabelText(`完成${label}设置`);
    await waitFor(() => expect(done).toBeEnabled());
    fireEvent.click(done);
    await waitFor(() => expect(editor).not.toBeInTheDocument());
    const saved = JSON.parse(
      screen.getByTestId("pronunciation-wire").textContent!
    );
    expect(saved.voice_profile.voices[0].audio_asset_id).toBe("row-audio");
    const setting = saved.synthesis.uk.ipa_speech.voice_profile.voices[0];
    expect(setting).toMatchObject({
      voice_id: "en-gb-sonia",
      rate_percent: -10
    });
    expect(setting.audio_asset_id).toBeUndefined();
    expect(speech.generateAudio).not.toHaveBeenCalled();
  });
  it.each([
    ["ipa", "fɑːɹ"],
    ["ups", "F AA R"]
  ] as const)(
    "智能词库完成 %s 设置只保存参数，然后按本次英式音素试读",
    async (alphabet, phoneme) => {
      renderWithUps(
        <OnlineVoiceDraftContext.Provider value>
          <Harness dialect="uk" generated generatedLocale="en-GB" recording />
        </OnlineVoiceDraftContext.Provider>
      );
      const label = `第 1 条发音 英式 Azure ${alphabet.toUpperCase()}`;
      fireEvent.click(sourceRadio(`Azure ${alphabet.toUpperCase()}`, "英式"));
      fireEvent.change(
        screen.getByLabelText(
          `第 1 条发音的英式 Azure ${alphabet.toUpperCase()}`
        ),
        { target: { value: phoneme } }
      );
      fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
      const editor = await phonemeDialog(label);
      const done = within(editor).getByLabelText(`完成${label}设置`);
      await waitFor(() => expect(done).toBeEnabled());
      fireEvent.click(done);
      await waitFor(() => expect(editor).not.toBeInTheDocument());
      const saved = JSON.parse(
        screen.getByTestId("pronunciation-wire").textContent!
      );
      expect(saved.synthesis.uk[alphabet]).toEqual(phoneme);
      expect(saved.audio_assets[0].id).toBe("old-recording");
      expect(speech.generateAudio).not.toHaveBeenCalled();
      const play = screen.getByLabelText(`${label} 试读 播放语音`);
      await waitFor(() => expect(play).toBeEnabled());
      fireEvent.click(play);
      await waitFor(() =>
        expect(speech.synthesize).toHaveBeenCalledWith(
          expect.objectContaining({
            voiceId: "en-gb-sonia",
            content: {
              version: 2,
              text: "far",
              annotations: expect.arrayContaining([
                expect.objectContaining({ type: "phoneme", alphabet, phoneme })
              ])
            }
          }),
          expect.anything()
        )
      );
      expect(speech.resolveAudio).not.toHaveBeenCalled();
      expect(speech.generateAudio).not.toHaveBeenCalled();
    }
  );
  it.each(["ipa", "ups"] as const)(
    "%s 外部改音素后配置配音并完成，字段播放新配音而非整条发音的默认录音",
    async (alphabet) => {
      speech.recommendations.mockResolvedValue([
        {
          id: "first",
          name: "自然",
          groupName: "发音",
          locale: "en-GB",
          setting: {
            version_id: "11111111-1111-4111-8111-111111111111",
            version_name: "自然",
            locale: "en-GB",
            voice_id: "en-gb-sonia",
            enabled: true,
            rate_percent: 0
          }
        }
      ]);
      renderWithUps(<Harness dialect="uk" recording />);
      fireEvent.click(sourceRadio(`Azure ${alphabet.toUpperCase()}`, "英式"));
      const label = `第 1 条发音 英式 Azure ${alphabet.toUpperCase()}`;
      fireEvent.change(
        screen.getByLabelText(
          `第 1 条发音的英式 Azure ${alphabet.toUpperCase()}`
        ),
        {
          target: { value: alphabet === "ipa" ? "fɑːɹ" : "F AA R" }
        }
      );
      fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
      const input = await screen.findByLabelText(`${label}音标编辑`);
      const editor = input.closest('[role="dialog"]') as HTMLElement;
      const complete = within(editor).getByLabelText(`完成${label}设置`);
      await waitFor(() => expect(complete).toBeEnabled());
      fireEvent.click(complete);
      await waitFor(() => expect(editor).not.toBeInTheDocument());
      const saved = JSON.parse(
        screen.getByTestId("pronunciation-wire").textContent!
      );
      expect(saved.synthesis.uk[alphabet]).toBe(
        alphabet === "ipa" ? "fɑːɹ" : "F AA R"
      );
      expect(
        saved.synthesis.uk[`${alphabet}_speech`].voice_profile.voices[0]
          .audio_asset_id
      ).toBe("new-audio");
      expect(speech.generateAudio).toHaveBeenCalledWith(
        expect.objectContaining({
          source: expect.objectContaining({
            alphabet,
            phoneme_locale: "en-GB",
            phoneme: saved.synthesis.uk[alphabet]
          })
        }),
        expect.any(AbortSignal)
      );
      await waitFor(() => expect(editor).not.toBeInTheDocument());
      const play = screen.getByLabelText(`${label} 最终读音 播放语音`);
      await waitFor(() => expect(play).toBeEnabled());
      fireEvent.click(play);
      await waitFor(() =>
        expect(speech.resolveAudio).toHaveBeenCalledWith("new-audio", {
          signal: expect.any(AbortSignal)
        })
      );
      expect(saved.audio_assets[0].id).toBe("old-recording");
      expect(saved.audio_assets[0].is_default).toBe(false);
    }
  );
  it("默认录音不能启用空音标，填写音标后按字段内容试听", async () => {
    renderWithUps(<Harness dialect="uk" empty recording />);
    const play = screen.getByLabelText(
      "第 1 条发音 英式 Azure IPA 最终读音 播放语音"
    );
    await waitFor(() => expect(play).toBeDisabled());
    fireEvent.change(screen.getByLabelText("第 1 条发音的英式 Azure IPA"), {
      target: { value: "fɑː" }
    });
    await waitFor(() => expect(play).toBeEnabled());
    fireEvent.click(play);
    await waitFor(() => expect(speech.synthesize).toHaveBeenCalled());
    expect(speech.resolveAudio).not.toHaveBeenCalled();
    expect(speech.synthesize.mock.lastCall![0].content.annotations).toEqual([
      { type: "phoneme", start: 0, end: 3, alphabet: "ipa", phoneme: "fɑː" }
    ]);
  });
  it.each(["IPA", "UPS"] as const)(
    "清空已生成的 %s 移除失效配音绑定，撤销恢复参数但不复活旧音频",
    (alphabet) => {
      renderWithUps(<Harness dialect="common" generated />);
      const wire = () =>
        JSON.parse(screen.getByTestId("pronunciation-wire").textContent!);
      const initial = wire();
      const field = screen.getByLabelText(
        `第 1 条发音的英式 Azure ${alphabet}`
      );
      fireEvent.change(field, { target: { value: " " } });
      expect(wire().synthesis.uk[alphabet.toLowerCase()]).toBe(" ");
      expect(
        wire().synthesis.uk[`${alphabet.toLowerCase()}_speech`]
      ).toBeUndefined();
      expect(wire().synthesis.us).toEqual(initial.synthesis.us);
      fireEvent.keyDown(field, { key: "z", ctrlKey: true });
      expect(wire().synthesis.uk[alphabet.toLowerCase()]).toBe(
        initial.synthesis.uk[alphabet.toLowerCase()]
      );
      expect(
        wire().synthesis.uk[`${alphabet.toLowerCase()}_speech`].voice_profile
          .voices[0]
      ).toEqual({ voice_id: "en-gb-sonia", enabled: true, rate_percent: 0 });
    }
  );
  it("改音素只清除对应音频引用，保留参数、另一读法和另一口音", () => {
    renderWithUps(<Harness dialect="common" generated />);
    fireEvent.change(screen.getByLabelText("第 1 条发音的英式 Azure IPA"), {
      target: { value: "fɑːɹ" }
    });
    const saved = JSON.parse(
      screen.getByTestId("pronunciation-wire").textContent!
    );
    expect(saved.synthesis.uk.ipa_speech.voice_profile.dubbing).toEqual({
      area: "azure",
      uk: { mode: "inherit" },
      us: { mode: "inherit" }
    });
    expect(saved.synthesis.uk.ipa_speech.voice_profile.voices[0]).toEqual({
      voice_id: "en-gb-sonia",
      enabled: true,
      rate_percent: 0
    });
    expect(
      saved.synthesis.uk.ups_speech.voice_profile.voices[0].audio_asset_id
    ).toBe("stored-audio");
    expect(
      saved.synthesis.us.ipa_speech.voice_profile.voices[0].audio_asset_id
    ).toBe("stored-audio");
    fireEvent.keyDown(screen.getByLabelText("第 1 条发音的英式 Azure IPA"), {
      key: "z",
      ctrlKey: true
    });
    const undone = JSON.parse(
      screen.getByTestId("pronunciation-wire").textContent!
    );
    expect(undone.synthesis.uk.ipa).toBe("fɑː");
    expect(
      undone.synthesis.uk.ipa_speech.voice_profile.voices[0]
    ).not.toHaveProperty("audio_asset_id");
  });
  it.each(
    (["common", "uk", "us"] as const).flatMap((dialect) =>
      (["ipa", "ups"] as const).map((alphabet) => ({ dialect, alphabet }))
    )
  )(
    "审查回归：$dialect 的扁平 $alphabet 提交错误显示在可定位字段",
    ({ dialect, alphabet }) => {
      const view = render(<Harness dialect={dialect} empty />);
      if (alphabet === "ups")
        fireEvent.click(
          screen.getByRole("button", { name: "展开第 1 条发音的 UPS" })
        );
      fireEvent.click(sourceRadio("词形拼写"));
      fireEvent.click(sourceRadio(`Azure ${alphabet.toUpperCase()}`));
      const accent = dialect === "uk" ? "英式" : "美式";
      const input = screen.getByLabelText(
        `第 1 条发音的${accent} Azure ${alphabet.toUpperCase()}`
      );
      expect(input).toHaveAttribute("aria-invalid", "false");
      expect(
        screen.queryByText(`请填写 Azure ${alphabet.toUpperCase()}`)
      ).toBeNull();
      view.rerender(
        <Harness
          dialect={dialect}
          empty
          issues={[
            {
              schema_version: 3,
              step: "forms",
              node_id: "p",
              field: `synthesis.${alphabet}`,
              code: "pronunciation_required",
              message: "请填写合成音素",
              node_location: {
                node_role: "pronunciation",
                ancestor_node_ids: [],
                pronunciation_id: "p"
              }
            }
          ]}
        />
      );
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input).toHaveAttribute("data-v3-field", `synthesis.${alphabet}`);
      expect(
        document.querySelectorAll(
          `[data-v3-node-id="p"][data-v3-field="synthesis.${alphabet}"]`
        )
      ).toHaveLength(1);
      expect(
        screen.getByText(`请填写 Azure ${alphabet.toUpperCase()}`)
      ).toBeInTheDocument();
    }
  );

  it.each(["common", "us"] as const)(
    "审查回归：%s 扁平旧音标错误始终定位到可见口音",
    (dialect) => {
      render(
        <Harness
          dialect={dialect}
          legacy
          issues={[
            {
              schema_version: 3,
              step: "forms",
              node_id: "p",
              field: "synthesis.ipa",
              code: "phonetic_rich_text_invalid",
              message: "请确认口音",
              node_location: {
                node_role: "pronunciation",
                ancestor_node_ids: [],
                pronunciation_id: "p"
              }
            }
          ]}
        />
      );
      const input = screen.getByLabelText(
        `第 1 条发音的${dialect === "common" ? "英式" : "美式"} Azure IPA`
      );
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input).toHaveAttribute("data-v3-field", "synthesis.ipa");
      expect(
        document.querySelectorAll(
          '[data-v3-node-id="p"][data-v3-field="synthesis.ipa"]'
        )
      ).toHaveLength(1);
    }
  );

  it("审查回归：相同 UPS 错误的新数组不覆盖主动收起，新错误才重新展开", () => {
    const issue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "forms",
      node_id: "p",
      field: "synthesis.us.ups",
      code: "phonetic_rich_text_invalid",
      message: "请检查 UPS",
      node_location: { node_role: "pronunciation", ancestor_node_ids: [] }
    };
    const other = { ...issue, field: "synthesis.uk.ups" };
    const view = render(<Harness dialect="common" issues={[issue, other]} />);
    fireEvent.click(
      screen.getByRole("button", { name: "收起第 1 条发音的 UPS" })
    );
    view.rerender(
      <Harness dialect="common" issues={[{ ...other }, { ...issue }]} />
    );
    expect(
      screen.getByRole("button", { name: "展开第 1 条发音的 UPS" })
    ).toHaveAttribute("aria-expanded", "false");
    view.rerender(
      <Harness
        dialect="common"
        issues={[{ ...issue, message: "UPS 内容已失效，请重新转换" }]}
      />
    );
    expect(
      screen.getByRole("button", { name: "收起第 1 条发音的 UPS" })
    ).toHaveAttribute("aria-expanded", "true");
  });

  it("审查回归：收起保留 UPS 面板、试听结果与播放状态，重开不重复合成", async () => {
    const dispose = vi.fn();
    speech.synthesize.mockResolvedValue({
      audioUrl: "/ups-preview.mp3",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
      cached: false,
      dispose
    });
    renderWithUps(<Harness dialect="common" />);
    const play = screen.getByLabelText(
      "第 1 条发音 美式 Azure UPS 最终读音 播放语音"
    );
    await waitFor(() => expect(play).toBeEnabled());
    fireEvent.click(play);
    await waitFor(() => expect(speech.synthesize).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(play).toBeEnabled());
    const pause = vi.mocked(HTMLMediaElement.prototype.pause);
    pause.mockClear();
    const input = screen.getByLabelText("第 1 条发音的美式 Azure UPS");
    fireEvent.click(
      screen.getByRole("button", { name: "收起第 1 条发音的 UPS" })
    );
    expect(dispose).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
    expect(input).toBeInTheDocument();
    expect(input).not.toBeVisible();
    expect(input.closest(".word-synthesis-ups-fields")).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    expect(input.closest(".word-synthesis-ups-fields")).toHaveAttribute(
      "inert"
    );
    fireEvent.click(
      screen.getByRole("button", { name: "展开第 1 条发音的 UPS" })
    );
    expect(
      screen.getByLabelText("第 1 条发音 美式 Azure UPS 最终读音 播放语音")
    ).toBe(play);
    const plays = vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
    fireEvent.click(play);
    await waitFor(() =>
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(plays + 1)
    );
    expect(speech.synthesize).toHaveBeenCalledTimes(1);
  });

  it("UPS 默认收起，展开后可编辑，收起再展开不丢失内容或回退选择", () => {
    render(<Harness dialect="common" />);
    expect(screen.queryByRole("radio", { name: "英式 Azure UPS" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "美式 Azure UPS" })).toBeNull();
    expect(screen.queryByLabelText("第 1 条发音的美式 Azure UPS")).toBeNull();
    expect(screen.getByLabelText("第 1 条发音的美式 Azure IPA")).toBeVisible();
    const toggle = screen.getByRole("button", {
      name: "展开第 1 条发音的 UPS"
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("UPS");
    expect(toggle.closest(".word-synthesis-source-label")).toHaveTextContent(
      "语音来源"
    );
    fireEvent.click(toggle);
    expect(toggle).toHaveTextContent("UPS");
    expect(sourceRadio("Azure UPS", "英式")).toBeVisible();
    expect(sourceRadio("Azure UPS", "美式")).toBeVisible();
    const ups = screen.getByLabelText("第 1 条发音的美式 Azure UPS");
    expect(ups).toHaveValue("F AA R");
    fireEvent.change(ups, { target: { value: "K AE T" } });
    fireEvent.click(
      screen.getByRole("button", { name: "收起第 1 条发音的 UPS" })
    );
    expect(ups).toBeInTheDocument();
    expect(ups).not.toBeVisible();
    expect(screen.queryByRole("radio", { name: "美式 Azure UPS" })).toBeNull();
    expect(sourceRadio("词形拼写")).toBeChecked();
    expect(
      JSON.parse(screen.getByTestId("pronunciation-wire").textContent!)
        .synthesis.us.ups
    ).toBe("K AE T");
    fireEvent.click(
      screen.getByRole("button", { name: "展开第 1 条发音的 UPS" })
    );
    expect(screen.getByLabelText("第 1 条发音的美式 Azure UPS")).toHaveValue(
      "K AE T"
    );
  });

  it("校验发现 UPS 错误时自动展开，让错误字段可以定位", () => {
    const view = render(<Harness dialect="common" />);
    expect(screen.queryByLabelText("第 1 条发音的美式 Azure UPS")).toBeNull();
    view.rerender(
      <Harness
        dialect="common"
        issues={[
          {
            schema_version: 3,
            step: "forms",
            node_id: "p",
            field: "synthesis.us.ups",
            code: "phonetic_rich_text_invalid",
            message: "请检查 UPS",
            node_location: { node_role: "pronunciation", ancestor_node_ids: [] }
          }
        ]}
      />
    );
    expect(
      screen.getByRole("button", { name: "收起第 1 条发音的 UPS" })
    ).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByLabelText("第 1 条发音的美式 Azure UPS")
    ).toHaveAttribute("aria-invalid", "true");
    fireEvent.click(sourceRadio("Azure UPS"));
    fireEvent.change(screen.getByLabelText("第 1 条发音的美式 Azure UPS"), {
      target: { value: "" }
    });
    expect(
      screen.getByLabelText("第 1 条发音的美式 Azure UPS")
    ).toHaveAttribute("aria-invalid", "true");
  });

  it("同拼写读法两侧选源独立，切换UPS保留本侧资料，切回IPA恢复原缓存", () => {
    renderWithUps(<Harness dialect="common" generated />);
    const before = JSON.parse(
      screen.getByTestId("pronunciation-wire").textContent!
    );
    fireEvent.click(sourceRadio("Azure UPS", "英式"));
    let saved = JSON.parse(
      screen.getByTestId("pronunciation-wire").textContent!
    );
    expect(saved.synthesis.uk).toEqual({
      ...before.synthesis.uk,
      source: "ups"
    });
    expect(saved.synthesis.us).toEqual(before.synthesis.us);
    expect(
      screen.getByLabelText("第 1 条发音 英式 Azure IPA 最终读音 播放语音")
    ).toBeDisabled();
    fireEvent.click(sourceRadio("Azure IPA", "美式"));
    saved = JSON.parse(screen.getByTestId("pronunciation-wire").textContent!);
    expect(saved.synthesis.uk.source).toBe("ups");
    expect(saved.synthesis.us).toEqual({
      ...before.synthesis.us,
      source: "ipa"
    });
    fireEvent.click(sourceRadio("Azure IPA", "英式"));
    saved = JSON.parse(screen.getByTestId("pronunciation-wire").textContent!);
    expect(saved.synthesis.uk).toEqual({
      ...before.synthesis.uk,
      source: "ipa"
    });
    expect(saved.synthesis.us.source).toBe("ipa");
  });
  it("不在每条发音下重复说明 UPS 选源规则", () => {
    renderWithUps(<Harness dialect="common" />);
    expect(
      screen.queryByText("UPS 已填写时优先使用，留空时使用所选来源。")
    ).toBeNull();
  });

  it("空输入不常驻提示必填，已填音素的格式错误仍提示", () => {
    renderWithUps(<Harness dialect="common" />);
    fireEvent.click(sourceRadio("Azure IPA"));
    const ups = screen.getByLabelText("第 1 条发音的美式 Azure UPS");
    fireEvent.change(ups, { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("第 1 条发音的美式 Azure IPA"), {
      target: { value: " " }
    });
    expect(screen.queryByText("请填写 Azure IPA")).toBeNull();
    expect(
      screen.getByLabelText("第 1 条发音 美式 Azure IPA 最终读音 播放语音")
    ).toBeDisabled();
    fireEvent.click(sourceRadio("Azure UPS"));
    fireEvent.change(ups, { target: { value: "错误" } });
    expect(
      screen.getByText("UPS 使用区分大小写、以空格分隔的 ASCII 音素")
    ).toBeInTheDocument();
  });

  it("单侧选源与 UPS 输入收展独立，收起后仍直接显示当前来源", async () => {
    render(<Harness dialect="common" />);
    expect(screen.queryByRole("radio", { name: "美式 Azure UPS" })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "展开第 1 条发音的 UPS" })
    );
    const ups = sourceRadio("Azure UPS");
    expect(ups).not.toBeChecked();
    fireEvent.click(ups);
    expect(ups).toBeChecked();
    expect(
      JSON.parse(screen.getByTestId("pronunciation-wire").textContent!)
        .synthesis
    ).toMatchObject({ us: { source: "ups" } });
    fireEvent.click(
      screen.getByRole("button", { name: "收起第 1 条发音的 UPS" })
    );
    expect(screen.queryByRole("radio", { name: "美式 Azure UPS" })).toBeNull();
    const source = within(screen.getByRole("region", { name: "美式配音来源" }));
    expect(source.getByText(/当前来源.*Azure UPS/)).toBeVisible();
    expect(source.getByText("F AA R")).toBeVisible();
    expect(await source.findByText("Aria")).toBeVisible();
    expect(
      screen.getByLabelText("第 1 条发音的美式 Azure UPS")
    ).not.toBeVisible();
    expect(
      JSON.parse(screen.getByTestId("pronunciation-wire").textContent!)
        .synthesis
    ).toMatchObject({ us: { source: "ups" } });
    fireEvent.click(
      screen.getByRole("button", { name: "展开第 1 条发音的 UPS" })
    );
    expect(sourceRadio("Azure UPS")).toBeChecked();
    const input = screen.getByLabelText("第 1 条发音的美式 Azure UPS");
    expect(input).toHaveValue("F AA R");
    for (const source of ["Azure IPA", "词形拼写"]) {
      fireEvent.click(sourceRadio(source));
      fireEvent.change(input, { target: { value: "K AE T" } });
      expect(sourceRadio(source)).toBeChecked();
      fireEvent.change(input, { target: { value: "" } });
      expect(sourceRadio(source)).toBeChecked();
      expect(screen.queryByText("请填写 Azure UPS")).toBeNull();
    }
  });

  it.each([
    ["英式", "IPA"],
    ["美式", "IPA"],
    ["英式", "UPS"],
    ["美式", "UPS"]
  ])("%s %s 提示使用统一的简短文案", (accent, alphabet) => {
    renderWithUps(<Harness dialect="common" />);
    expect(
      screen.getByLabelText(`第 1 条发音的${accent} Azure ${alphabet}`)
    ).toHaveAttribute("placeholder", `请输入${accent}${alphabet}`);
  });

  it.each(["common", "uk", "us"] as const)(
    "%s 词形只试听可见的对应口音候选，不受全局来源影响",
    async (dialect) => {
      renderWithUps(<Harness dialect={dialect} />);
      for (const source of ["词形拼写", "Azure IPA", "Azure UPS"]) {
        fireEvent.click(sourceRadio(source));
        for (const [accent, alphabet, voiceId, phoneme] of [
          ["英式", "IPA", "en-gb-sonia", "fɑː"],
          ["美式", "IPA", "en-us-aria", "fɑɹ"],
          ["英式", "UPS", "en-gb-sonia", "F AA"],
          ["美式", "UPS", "en-us-aria", "F AA R"]
        ] as const) {
          if (
            (dialect === "uk" && accent === "美式") ||
            (dialect === "us" && accent === "英式")
          ) {
            expect(
              screen.queryByLabelText(
                `第 1 条发音 ${accent} Azure ${alphabet} 最终读音 播放语音`
              )
            ).toBeNull();
            continue;
          }
          const play = screen.getByLabelText(
            `第 1 条发音 ${accent} Azure ${alphabet} 最终读音 播放语音`
          );
          await waitFor(() => expect(play).toBeEnabled());
          fireEvent.click(play);
          await waitFor(() =>
            expect(speech.synthesize).toHaveBeenLastCalledWith(
              {
                language: "en",
                voiceId,
                ratePercent: 0,
                content: {
                  version: 2,
                  text: "far",
                  annotations: [
                    {
                      type: "phoneme",
                      start: 0,
                      end: 3,
                      alphabet: alphabet.toLowerCase(),
                      phoneme
                    }
                  ]
                }
              },
              { signal: expect.any(AbortSignal) }
            )
          );
        }
      }
    }
  );
  it("缺省来源的旧 UPS 短语仍可按整段音素试听", async () => {
    renderWithUps(<Harness dialect="common" legacyPhrase />);
    const play = screen.getByLabelText(
      "第 1 条发音 美式 Azure UPS 最终读音 播放语音"
    );
    await waitFor(() => expect(play).toBeEnabled());
    fireEvent.click(play);
    await waitFor(() =>
      expect(speech.synthesize).toHaveBeenLastCalledWith(
        {
          language: "en",
          voiceId: "en-us-aria",
          ratePercent: 0,
          content: {
            version: 2,
            text: "far away",
            annotations: [
              {
                type: "phoneme",
                start: 0,
                end: 8,
                alphabet: "ups",
                phoneme: "F AA R AX W EY"
              }
            ]
          }
        },
        { signal: expect.any(AbortSignal) }
      )
    );
  });
  it("已标记英式的历史输入只显示在英式，美式留空且不可借用试听", async () => {
    renderWithUps(<Harness dialect="common" legacy />);
    expect(sourceRadio("Azure IPA", "英式")).toHaveAccessibleDescription(
      "/fɑː/"
    );
    expect(sourceRadio("Azure IPA", "美式")).not.toHaveAccessibleDescription();
    expect(screen.getByLabelText("第 1 条发音的英式 Azure IPA")).toHaveValue(
      "fɑː"
    );
    expect(screen.getByLabelText("第 1 条发音的美式 Azure IPA")).toHaveValue(
      ""
    );
    await waitFor(() =>
      expect(
        screen.getByLabelText("第 1 条发音 英式 Azure IPA 最终读音 播放语音")
      ).toBeEnabled()
    );
    expect(
      screen.getByLabelText("第 1 条发音 美式 Azure IPA 最终读音 播放语音")
    ).toBeDisabled();
  });
});

it.each([
  ["英式", "uk", "IPA", "fɑː", "dʒɒb"],
  ["美式", "us", "UPS", "F AA R", "JH AA B"]
] as const)(
  "%s %s 配音设置禁止改音标，试听和保存保留原音标，取消不保存",
  async (accent, side, alphabet, initial, edited) => {
    renderWithUps(<Harness dialect="common" />);
    const label = `第 1 条发音 ${accent} Azure ${alphabet}`;
    const open = async () => {
      fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
      return screen.findByLabelText(`${label}音标编辑`);
    };
    const input = await open();
    expect(input).toHaveValue(initial);
    expect(input).toHaveAttribute("readonly");
    fireEvent.change(input, { target: { value: edited } });
    expect(input).toHaveValue(initial);
    const voice = side === "uk" ? "Sonia" : "Aria";
    const selectedVoice = await screen.findByLabelText<HTMLInputElement>(
      `选用 ${voice}`
    );
    if (!selectedVoice.checked) fireEvent.click(selectedVoice);
    fireEvent.click(screen.getByLabelText(`试听 ${voice}`));
    await waitFor(() =>
      expect(speech.synthesize).toHaveBeenLastCalledWith(
        expect.objectContaining({
          content: {
            version: 2,
            text: "far",
            annotations: [
              {
                type: "phoneme",
                start: 0,
                end: 3,
                alphabet: alphabet.toLowerCase(),
                phoneme: initial
              }
            ]
          }
        }),
        { signal: expect.any(AbortSignal) }
      )
    );
    await waitFor(() =>
      expect(screen.getByLabelText(`完成${label}设置`)).toBeEnabled()
    );
    fireEvent.click(screen.getByLabelText(`完成${label}设置`));
    await waitFor(() => expect(input).not.toBeInTheDocument());
    expect(
      screen.getByLabelText(`第 1 条发音的${accent} Azure ${alphabet}`)
    ).toHaveValue(initial);
    const saved = JSON.parse(
      screen.getByTestId("pronunciation-wire").textContent!
    );
    expect(saved.synthesis[side][alphabet.toLowerCase()]).toBe(initial);
    expect(
      saved.synthesis[side][`${alphabet.toLowerCase()}_speech`].content.text
    ).toBe("far");
    const reopened = await open();
    expect(reopened).toHaveValue(initial);
    fireEvent.change(reopened, { target: { value: initial } });
    fireEvent.click(screen.getByLabelText(`取消${label}设置`));
    await waitFor(() => expect(reopened).not.toBeInTheDocument());
    expect(
      JSON.parse(screen.getByTestId("pronunciation-wire").textContent!)
    ).toEqual(saved);
  }
);

it("外部修改短语 UPS 并撤销保留词界，设置器保存配音和停顿", async () => {
  renderWithUps(<Harness dialect="common" settingsPhrase />);
  fireEvent.click(sourceRadio("Azure UPS", "英式"));
  const label = "第 1 条发音 英式 Azure UPS";
  const field = screen.getByLabelText("第 1 条发音的英式 Azure UPS");
  fireEvent.change(field, {
    target: { value: "F AA R lng AX . S1 W EY" }
  });
  fireEvent.change(field, { target: { value: "JH Q B" } });
  fireEvent.keyDown(field, { key: "z", ctrlKey: true });
  expect(field).toHaveValue("F AA R lng AX . S1 W EY");
  expect(
    JSON.parse(screen.getByTestId("pronunciation-wire").textContent!).synthesis
      .uk.ups_words
  ).toEqual([
    { text: "far", phoneme: "F AA R lng" },
    { text: "away", phoneme: "AX . S1 W EY" }
  ]);
  fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
  const input = await screen.findByLabelText(`${label}音标编辑`);
  expect(input).toHaveAttribute("readonly");
  const pause = screen.getByLabelText("停顿");
  expect(pause).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(pause);
  expect(pause).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(screen.getByLabelText("停顿 0.5 秒"));
  const dialog = screen.getByRole("dialog");
  fireEvent.mouseDown(dialog.querySelectorAll(".tsz-ve-gap")[3]!);
  fireEvent.click(screen.getByLabelText("选用 Sonia"));
  fireEvent.click(screen.getByLabelText("试听 Sonia"));
  await waitFor(() =>
    expect(speech.synthesize).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: {
          version: 2,
          text: "far away",
          annotations: [
            {
              type: "phoneme",
              start: 0,
              end: 3,
              alphabet: "ups",
              phoneme: "F AA R lng"
            },
            {
              type: "phoneme",
              start: 4,
              end: 8,
              alphabet: "ups",
              phoneme: "AX . S1 W EY"
            },
            { type: "pause", at: 3, duration_ms: 500 }
          ]
        }
      }),
      { signal: expect.any(AbortSignal) }
    )
  );
  const complete = screen.getByLabelText(`完成${label}设置`);
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await waitFor(() => expect(input).not.toBeInTheDocument());
  const saved = JSON.parse(
    screen.getByTestId("pronunciation-wire").textContent!
  ).synthesis.uk;
  expect(saved.ups_words).toEqual([
    { text: "far", phoneme: "F AA R lng" },
    { text: "away", phoneme: "AX . S1 W EY" }
  ]);
  expect(saved.ups_speech.content.annotations).toEqual([
    { type: "pause", at: 3, duration_ms: 500 }
  ]);
  expect(saved.ups_speech.voice_profile.voices[0].audio_asset_id).toBe(
    "new-audio"
  );
  fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
  expect(await screen.findByLabelText(`${label}音标编辑`)).toHaveValue(
    saved.ups
  );
  expect(screen.getByLabelText("编辑第 4 处停顿 0.5 秒")).toBeInTheDocument();
});

it("UPS 音素间空格不能被保存为英文词间停顿", async () => {
  renderWithUps(<Harness dialect="uk" />);
  const label = "第 1 条发音 英式 Azure UPS";
  fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
  await screen.findByLabelText(`${label}音标编辑`);
  fireEvent.click(screen.getByLabelText("停顿"));
  fireEvent.click(screen.getByLabelText("停顿 0.5 秒"));
  fireEvent.mouseDown(screen.getByRole("dialog").querySelector(".tsz-ve-gap")!);
  expect(screen.getByText(/停顿须在词间/)).toBeInTheDocument();
  expect(screen.getByLabelText(`完成${label}设置`)).toBeDisabled();
});

it("第 2 条美式 IPA 移除推荐后，取消不落草稿，完成重开保留目录音色", async () => {
  const catalogue = await adminVoicePreviewAdapter.listVoices({
    language: "en"
  });
  const andrew = {
    ...catalogue.find((voice) => voice.id === "en-us-aria")!,
    id: "en-us-andrew",
    label: "Andrew"
  };
  const listVoices = vi
    .spyOn(adminVoicePreviewAdapter, "listVoices")
    .mockResolvedValue([...catalogue, andrew]);
  onTestFinished(() => {
    listVoices.mockRestore();
  });
  speech.recommendations.mockResolvedValue([
    {
      id: "11111111-1111-4111-8111-111111111112",
      groupId: "11111111-1111-4111-8111-111111111113",
      name: "自然发音",
      groupName: "词形拼写和音标",
      locale: "en-US",
      setting: { voice_id: andrew.id, enabled: true, rate_percent: -35 }
    }
  ]);
  render(<Harness dialect="common" index={1} />);
  fireEvent.click(sourceRadio("Azure IPA"));
  const label = "第 2 条发音 美式 Azure IPA";
  const wire = () =>
    JSON.parse(screen.getByTestId("pronunciation-wire").textContent!);
  const initial = wire();
  async function open() {
    fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
    return within(await phonemeDialog(label));
  }
  async function removeRecommendation(dialog: ReturnType<typeof within>) {
    fireEvent.click(dialog.getByRole("radio", { name: "完整音色目录" }));
    const aria = await dialog.findByRole("checkbox", { name: "选用 Aria" });
    await waitFor(() => expect(aria).toBeEnabled());
    if (aria.getAttribute("aria-checked") !== "true") fireEvent.click(aria);
    fireEvent.click(dialog.getByRole("radio", { name: "推荐配音" }));
    const natural = await dialog.findByRole("checkbox", { name: "自然发音" });
    await waitFor(() => expect(natural).toBeEnabled());
    if (natural.getAttribute("aria-checked") !== "true")
      fireEvent.click(natural);
    await waitFor(() => expect(natural).toBeChecked());
    fireEvent.click(
      await dialog.findByRole("button", { name: "移除 自然发音" })
    );
    expect(natural).not.toBeChecked();
    fireEvent.click(dialog.getByRole("radio", { name: "完整音色目录" }));
    expect(dialog.getByRole("checkbox", { name: "选用 Aria" })).toBeChecked();
  }

  let dialog = await open();
  await removeRecommendation(dialog);
  fireEvent.click(dialog.getByLabelText(`取消${label}设置`));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  );
  expect(wire()).toEqual(initial);

  dialog = await open();
  await removeRecommendation(dialog);
  const complete = dialog.getByLabelText(`完成${label}设置`);
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  );
  const saved = wire().synthesis.us.ipa_speech.voice_profile;
  expect(saved.dubbing.us).toEqual({ mode: "local" });
  expect(saved.voices).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ voice_id: andrew.id, enabled: false }),
      expect.objectContaining({ voice_id: "en-us-aria", enabled: true })
    ])
  );

  dialog = await open();
  expect(
    await dialog.findByRole("checkbox", { name: "自然发音" })
  ).not.toBeChecked();
  expect(dialog.queryByRole("checkbox", { name: "不使用推荐配音" })).toBeNull();
  fireEvent.click(dialog.getByRole("radio", { name: "完整音色目录" }));
  expect(dialog.getByRole("checkbox", { name: "选用 Aria" })).toBeChecked();
});

it("未配置的音素设置器采用首位推荐，完成时保存参数", async () => {
  speech.recommendations.mockResolvedValue([
    {
      id: "r",
      name: "慢读",
      groupName: "发音",
      locale: "en-GB",
      setting: { voice_id: "en-gb-sonia", enabled: true, rate_percent: -25 }
    }
  ]);
  render(<Harness dialect="uk" />);
  fireEvent.click(sourceRadio("Azure IPA", "英式"));
  const label = "第 1 条发音 英式 Azure IPA";
  fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
  await waitFor(() =>
    expect(
      within(screen.getByRole("group", { name: "英式 局部推荐" })).getByRole(
        "checkbox",
        { name: "慢读" }
      )
    ).toBeChecked()
  );
  const complete = screen.getByLabelText(`完成${label}设置`);
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await waitFor(() =>
    expect(screen.queryByLabelText(`完成${label}设置`)).not.toBeInTheDocument()
  );
  const saved = JSON.parse(
    screen.getByTestId("pronunciation-wire").textContent!
  );
  expect(saved.synthesis.uk.ipa_speech.voice_profile.voices[0]).toEqual(
    expect.objectContaining({ rate_percent: -25, audio_asset_id: "new-audio" })
  );
  expect(speech.generateAudio).toHaveBeenCalledWith(
    expect.objectContaining({
      setting: expect.objectContaining({ rate_percent: -25 })
    }),
    expect.any(AbortSignal)
  );
  expect(speech.synthesize).not.toHaveBeenCalled();
});

it.each([
  ["英式", "uk", "IPA", 500, "Sonia", "en-gb-sonia"],
  ["美式", "us", "IPA", 1000, "Aria", "en-us-aria"],
  ["英式", "uk", "UPS", 2000, "Sonia", "en-gb-sonia"],
  ["美式", "us", "UPS", 3000, "Aria", "en-us-aria"]
] as const)(
  "%s %s %s TTS 设置器完成后独立保存，取消不影响字段试听",
  async (accent, side, alphabet, duration, voice, voiceId) => {
    renderWithUps(<Harness dialect="common" settingsPhrase />);
    fireEvent.click(sourceRadio(`Azure ${alphabet}`, accent));
    const wire = () =>
      JSON.parse(screen.getByTestId("pronunciation-wire").textContent!);
    const initial = wire();
    const label = `第 1 条发音 ${accent} Azure ${alphabet}`;
    fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
    const dialog = await phonemeDialog(label);
    const control = (label: string) =>
      dialog.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
    await waitFor(() => expect(control(`选用 ${voice}`)).not.toBeNull());
    await waitFor(() =>
      expect(within(dialog).getByLabelText(`试听 ${voice}`)).toBeVisible()
    );
    // 继承目录初值是有效声音，不是本地目录单选。
    expect(control(`选用 ${voice}`)).not.toBeChecked();
    expect(control("音频")).toBeNull();
    expect(
      dialog.querySelector('[aria-label="局部配音音色池"]')
    ).not.toBeNull();
    for (const name of ["连读", "斜体", "语法结构", "编辑文本"])
      expect(control(name)).toBeNull();
    expect(control(`${label}音标编辑`)).toHaveAttribute("readonly");
    expect(control(`${label}音标编辑`)).toHaveValue(
      wire().synthesis[side][alphabet.toLowerCase()]
    );
    await waitFor(() => expect(control(`完成${label}设置`)).toBeEnabled());
    fireEvent.click(control("停顿"));
    fireEvent.click(control(`停顿 ${duration / 1000} 秒`));
    fireEvent.mouseDown(
      dialog.querySelectorAll(".tsz-ve-gap")[alphabet === "UPS" ? 2 : 0]!
    );
    expect(speech.generateAudio).not.toHaveBeenCalled();
    const poolPreview = () => within(dialog).getByLabelText(`试听 ${voice}`);
    await waitFor(() => expect(poolPreview()).toBeVisible());
    fireEvent.click(poolPreview());
    await waitFor(() => expect(speech.synthesize).toHaveBeenCalled());
    expect(speech.generateAudio).not.toHaveBeenCalled();
    expect(
      wire().synthesis[side][`${alphabet.toLowerCase()}_speech`]
    ).toBeUndefined();
    fireEvent.click(control(`完成${label}设置`));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(speech.generateAudio).toHaveBeenCalledWith(
      expect.objectContaining({
        setting: expect.objectContaining({ voice_id: voiceId }),
        source: expect.objectContaining({
          content: expect.objectContaining({
            text: "far away",
            annotations: expect.arrayContaining([
              { type: "pause", at: 3, duration_ms: duration }
            ])
          })
        })
      }),
      expect.any(AbortSignal)
    );
    expect(
      wire().synthesis[side][`${alphabet.toLowerCase()}_speech`].content
        .annotations
    ).toEqual([{ type: "pause", at: 3, duration_ms: duration }]);
    const saved = wire();
    const field = `${alphabet.toLowerCase()}_speech`;
    expect(saved.synthesis).toEqual({
      ...initial.synthesis,
      [side]: {
        ...initial.synthesis[side],
        [field]: saved.synthesis[side][field]
      }
    });
    fireEvent.click(screen.getByLabelText(`打开${label} TTS 设置器`));
    const reopened = await phonemeDialog(label);
    const selectedVoice = () =>
      within(reopened).getByLabelText(`选用 ${voice}`);
    await waitFor(() =>
      expect(within(reopened).getByLabelText(`试听 ${voice}`)).toBeVisible()
    );
    expect(selectedVoice()).not.toBeChecked();
    fireEvent.click(selectedVoice());
    await waitFor(() => expect(selectedVoice()).toBeChecked());
    fireEvent.click(within(reopened).getByLabelText(`取消${label}设置`));
    await waitFor(() => expect(reopened).not.toBeInTheDocument());
    expect(wire()).toEqual(saved);
    const play = screen.getByLabelText(`${label} 最终读音 播放语音`);
    await waitFor(() => expect(play).toBeEnabled());
    speech.synthesize.mockClear();
    fireEvent.click(play);
    await waitFor(() =>
      expect(speech.resolveAudio).toHaveBeenLastCalledWith(
        saved.synthesis[side][field].voice_profile.voices[0].audio_asset_id,
        { signal: expect.any(AbortSignal) }
      )
    );
    expect(speech.synthesize).not.toHaveBeenCalled();
  }
);

it("语言切换保留待确认转换、草稿和撤销历史且不请求音频", async () => {
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <Harness dialect="uk" />
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  const field = screen.getByLabelText("第 1 条发音的英式 Azure IPA");
  fireEvent.change(field, { target: { value: "edited IPA" } });
  const before = screen.getByTestId("pronunciation-wire").textContent;
  fireEvent.click(
    screen.getByRole("button", { name: "第 1 条发音转换为英式 Azure IPA" })
  );
  await screen.findByRole("dialog");
  for (const locale of ["en-US", "zh-Hant", "en-GB", "zh-Hans"] as const) {
    view.rerender(content(locale));
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(field).toHaveValue("edited IPA");
    expect(screen.getByTestId("pronunciation-wire").textContent).toBe(before);
  }
  fireEvent.click(within(screen.getByRole("dialog")).getByText("应用转换结果"));
  await waitFor(() => expect(field).toHaveValue("fɑː"));
  view.rerender(content("en-US"));
  fireEvent.keyDown(field, { key: "z", ctrlKey: true });
  expect(field).toHaveValue("edited IPA");
  expect(screen.getByTestId("pronunciation-wire").textContent).toBe(before);
  expect(speech.synthesize).not.toHaveBeenCalled();
  expect(speech.generateAudio).not.toHaveBeenCalled();
});

it("已显示的音素后端兼容诊断随语言更新，不重建设置器或重新生成", async () => {
  speech.recommendations.mockResolvedValue([
    {
      id: "first",
      name: "自然",
      groupName: "发音",
      locale: "en-GB",
      setting: {
        version_id: "11111111-1111-4111-8111-111111111111",
        version_name: "自然",
        locale: "en-GB",
        voice_id: "en-gb-sonia",
        enabled: true,
        rate_percent: 0
      }
    }
  ]);
  speech.generateAudio.mockRejectedValue(
    new HttpError(422, "phoneme_locale unsupported")
  );
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <Harness dialect="uk" />
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  fireEvent.change(screen.getByLabelText("第 1 条发音的英式 Azure IPA"), {
    target: { value: "fɑːɹ" }
  });
  fireEvent.click(sourceRadio("Azure IPA", "英式"));
  fireEvent.click(
    screen.getByLabelText("打开第 1 条发音 英式 Azure IPA TTS 设置器")
  );
  const input = await screen.findByLabelText(
    "第 1 条发音 英式 Azure IPA音标编辑"
  );
  expect(input).toHaveAttribute("readonly");
  await screen.findByLabelText("修改 自然");
  const complete = screen.getByLabelText("完成第 1 条发音 英式 Azure IPA设置");
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await screen.findByText(/当前后端尚未支持精确地区音素生成/);
  const before = screen.getByTestId("pronunciation-wire").textContent;
  const calls = [
    speech.generateAudio.mock.calls.length,
    speech.resolve.mock.calls.length,
    speech.recommendations.mock.calls.length
  ];
  view.rerender(content("en-GB"));
  await screen.findByText(
    /This backend does not support generation for the exact phoneme locale yet/
  );
  expect(screen.getByTestId("pronunciation-wire").textContent).toBe(before);
  expect(input).toHaveValue("fɑːɹ");
  expect([
    speech.generateAudio.mock.calls.length,
    speech.resolve.mock.calls.length,
    speech.recommendations.mock.calls.length
  ]).toEqual(calls);
});

it("外层人工上传按口音保存并选源，上传未完成时阻止保存，切回合成不影响另一侧录音", async () => {
  const tasks = new Map<string, () => Promise<boolean>>();
  let finish!: (asset: unknown) => void;
  speech.upload.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  render(<Harness dialect="common" recording audioTasks={tasks} />);
  expect(screen.getByRole("radio", { name: "英式 上传音频" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "美式 上传音频" })).toBeDisabled();
  fireEvent.click(
    screen.getByRole("button", { name: "第 1 条发音 美式上传音频" })
  );
  expect(screen.queryByLabelText("试听 recording.mp3")).not.toBeInTheDocument();
  const fileInput = await screen.findByLabelText("上传音频", {
    selector: "input"
  });
  expect(screen.getByRole("radio", { name: "男声" })).toBeChecked();
  const file = new File(["fixture"], "american.mp3", { type: "audio/mpeg" });
  fireEvent.change(fileInput, { target: { files: [file] } });
  await waitFor(() =>
    expect(speech.upload).toHaveBeenCalledWith(
      expect.objectContaining({ file, locale: "en-US", gender: "male" })
    )
  );
  expect(await tasks.get("p:en-US:upload")!()).toBe(false);
  const settingsLabel = "第 1 条发音 美式 Azure IPA";
  fireEvent.click(screen.getByLabelText(`打开${settingsLabel} TTS 设置器`));
  const settings = await phonemeDialog(settingsLabel);
  finish({
    id: "uploaded-us",
    locale: "en-US",
    gender: "male",
    content_type: "audio/mpeg",
    size_bytes: 7,
    original_name: "american.mp3",
    created_at: "2026-11-12T00:00:00Z"
  });
  await waitFor(() =>
    expect(screen.getByTestId("pronunciation-wire").textContent).toContain(
      "uploaded-us"
    )
  );
  expect(await tasks.get("p:en-US:upload")!()).toBe(true);
  expect(
    JSON.parse(screen.getByTestId("pronunciation-wire").textContent!)
      .audio_assets
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: "uploaded-us",
        gender: "male",
        is_default: false
      })
    ])
  );
  const complete = within(settings).getByLabelText(`完成${settingsLabel}设置`);
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await waitFor(() => expect(settings).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("radio", { name: "美式 上传音频" }));
  const saved = () =>
    JSON.parse(screen.getByTestId("pronunciation-wire").textContent!);
  expect(saved().audio_assets).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: "old-recording", is_default: true }),
      expect.objectContaining({ id: "uploaded-us", is_default: true })
    ])
  );
  fireEvent.click(screen.getByRole("radio", { name: "美式 Azure IPA" }));
  expect(saved().audio_assets).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: "old-recording", is_default: true }),
      expect.objectContaining({ id: "uploaded-us", is_default: false })
    ])
  );
});

it.each([
  {
    scenario: "英式首次上传",
    locale: "en-GB",
    recording: false,
    chooseFemale: false
  },
  {
    scenario: "美式手动选女声",
    locale: "en-US",
    recording: false,
    chooseFemale: true
  },
  {
    scenario: "替换美式女声录音",
    locale: "en-US",
    recording: true,
    chooseFemale: false
  }
] as const)(
  "$scenario 按面板选中的女声上传",
  async ({ locale, recording, chooseFemale }) => {
    speech.upload.mockResolvedValue({
      id: "uploaded-female",
      locale,
      gender: "female",
      content_type: "audio/mpeg",
      size_bytes: 7,
      original_name: "female.mp3",
      created_at: "2026-11-12T00:00:00Z"
    });
    const british = locale === "en-GB";
    render(
      <Harness
        dialect={british ? "uk" : "us"}
        recording={recording}
        recordingLocale={locale}
      />
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: `第 1 条发音 ${british ? "英式" : "美式"}上传音频`
      })
    );
    const female = await screen.findByRole("radio", { name: "女声" });
    if (chooseFemale) fireEvent.click(female);
    expect(female).toBeChecked();
    const file = new File(["fixture"], "female.mp3", { type: "audio/mpeg" });
    fireEvent.change(screen.getByLabelText("上传音频", { selector: "input" }), {
      target: { files: [file] }
    });
    await waitFor(() =>
      expect(speech.upload).toHaveBeenCalledWith(
        expect.objectContaining({ file, locale, gender: "female" })
      )
    );
    expect(
      await screen.findByRole("list", { name: "已上传音频" })
    ).toHaveTextContent("female.mp3");
  }
);

it("外层上传权限不足时保留已有录音，文件校验和失败重试仍使用原上传流程", async () => {
  speech.canUpload = false;
  const view = render(<Harness dialect="uk" recording />);
  fireEvent.click(
    screen.getByRole("button", { name: "第 1 条发音 英式上传音频" })
  );
  expect(
    await screen.findByLabelText("上传音频", { selector: "input" })
  ).toBeDisabled();
  expect(screen.getByRole("list", { name: "已上传音频" })).toHaveTextContent(
    "recording.mp3"
  );
  view.unmount();
  speech.canUpload = true;
  speech.upload
    .mockRejectedValueOnce(new Error("temporary failure"))
    .mockResolvedValueOnce({
      id: "retry-audio",
      locale: "en-US",
      gender: "female",
      content_type: "audio/mpeg",
      size_bytes: 7,
      original_name: "retry.mp3",
      created_at: "2026-11-12T00:00:00Z"
    });
  render(<Harness dialect="us" />);
  fireEvent.click(
    screen.getByRole("button", { name: "第 1 条发音 美式上传音频" })
  );
  const input = await screen.findByLabelText("上传音频", { selector: "input" });
  fireEvent.change(input, {
    target: { files: [new File(["bad"], "bad.txt", { type: "text/plain" })] }
  });
  expect(speech.upload).not.toHaveBeenCalled();
  fireEvent.change(input, {
    target: {
      files: [new File(["fixture"], "retry.mp3", { type: "audio/mpeg" })]
    }
  });
  const retry = await screen.findByRole("button", { name: "重试 retry.mp3" });
  fireEvent.click(retry);
  await waitFor(() =>
    expect(
      JSON.parse(screen.getByTestId("pronunciation-wire").textContent!)
        .audio_assets
    ).toEqual([expect.objectContaining({ id: "retry-audio", locale: "en-US" })])
  );
});

it("面板取消和移除默认录音均保留显式选择，不把本口音旧录音重新当作回退", async () => {
  render(<Harness dialect="uk" recording extraRecording />);
  const saved = () =>
    JSON.parse(screen.getByTestId("pronunciation-wire").textContent!);
  fireEvent.click(
    screen.getByRole("button", { name: "第 1 条发音 英式上传音频" })
  );
  fireEvent.click(await screen.findByLabelText("取消默认播放 recording.mp3"));
  await waitFor(() =>
    expect(
      saved().audio_assets.every(
        (asset: { is_default?: boolean }) => asset.is_default === false
      )
    ).toBe(true)
  );
  expect(screen.getByRole("radio", { name: "上传音频" })).not.toBeChecked();
  expect(
    pronunciationPlaybackSource("far", saved(), undefined, "en-GB", "uk")
      .assetId
  ).toBeUndefined();
  fireEvent.click(screen.getByLabelText("设为默认播放 recording.mp3"));
  await waitFor(() =>
    expect(screen.getByRole("radio", { name: "上传音频" })).toBeChecked()
  );
  fireEvent.click(screen.getByLabelText("移除 recording.mp3"));
  fireEvent.click(await screen.findByRole("button", { name: /^移除$/ }));
  await waitFor(() =>
    expect(saved().audio_assets).toEqual([
      expect.objectContaining({ id: "old-alternative", is_default: false })
    ])
  );
  expect(
    pronunciationPlaybackSource("far", saved(), undefined, "en-GB", "uk")
      .assetId
  ).toBeUndefined();
});

it("切换到合成来源后仍可看见录音候选的文件名", async () => {
  render(<Harness dialect="uk" recording />);
  const row = within(screen.getByRole("region", { name: "英式配音来源" }));
  expect(row.getByText("recording.mp3")).toBeVisible();
  expect(row.queryByText("Sonia")).not.toBeInTheDocument();

  fireEvent.click(sourceRadio("Azure IPA", "英式"));

  expect(await row.findByText("Sonia")).toBeVisible();
  expect(row.getByText("recording.mp3")).toBeVisible();
  expect(speech.synthesize).not.toHaveBeenCalled();
});

it("设为默认播放会同步上传来源，取消后清除上传来源", async () => {
  render(<Harness dialect="uk" recording />);
  const saved = () =>
    JSON.parse(screen.getByTestId("pronunciation-wire").textContent!);

  fireEvent.click(sourceRadio("Azure IPA", "英式"));
  expect(saved().synthesis.uk.source).toBe("ipa");
  fireEvent.click(
    screen.getByRole("button", { name: "第 1 条发音 英式上传音频" })
  );
  fireEvent.click(await screen.findByLabelText("设为默认播放 recording.mp3"));

  await waitFor(() => {
    expect(sourceRadio("上传音频", "英式")).toBeChecked();
  });
  expect(saved().synthesis.uk.source).toBe("upload");
  expect(saved().audio_assets).toEqual([
    expect.objectContaining({ id: "old-recording", is_default: true })
  ]);

  fireEvent.click(await screen.findByLabelText("取消默认播放 recording.mp3"));
  await waitFor(() => {
    expect(sourceRadio("词形拼写", "英式")).toBeChecked();
  });
  expect(saved().synthesis.uk.source).toBeUndefined();
  expect(saved().audio_assets[0].is_default).toBe(false);
});

it("上传完成使用宿主当前回调，保留上传期间编辑的其他字段", async () => {
  let finish!: (asset: unknown) => void;
  speech.upload.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  function RaceHarness() {
    const [draft, setDraft] = useState({
      note: "",
      assets: [] as import("@tsz/types").AudioAssetV3[]
    });
    return (
      <App>
        <input
          aria-label="其他字段"
          value={draft.note}
          onChange={(event) => setDraft({ ...draft, note: event.target.value })}
        />
        <V3PronunciationAudioUpload
          nodeId="race"
          locale="en-US"
          label="人工上传"
          assets={draft.assets}
          onChange={(assets) => setDraft({ ...draft, assets })}
        />
        <output data-testid="upload-race-wire">{JSON.stringify(draft)}</output>
      </App>
    );
  }
  render(<RaceHarness />);
  fireEvent.click(screen.getByRole("button", { name: "人工上传" }));
  fireEvent.change(
    await screen.findByLabelText("上传音频", { selector: "input" }),
    {
      target: {
        files: [new File(["fixture"], "race.mp3", { type: "audio/mpeg" })]
      }
    }
  );
  await waitFor(() => expect(speech.upload).toHaveBeenCalledOnce());
  fireEvent.change(screen.getByLabelText("其他字段"), {
    target: { value: "上传期间的编辑" }
  });
  finish({
    id: "race-upload",
    locale: "en-US",
    gender: "female",
    content_type: "audio/mpeg",
    size_bytes: 7,
    original_name: "race.mp3",
    created_at: "2026-11-12T00:00:00Z"
  });
  await waitFor(() =>
    expect(screen.getByTestId("upload-race-wire").textContent).toContain(
      "race-upload"
    )
  );
  expect(screen.getByLabelText("其他字段")).toHaveValue("上传期间的编辑");
});

it("明确选择IPA来源时，旧录音默认标记不阻止本侧生成", async () => {
  const tasks = new Map<string, () => Promise<boolean>>();
  render(
    <VoiceAudioTasksContext.Provider value={tasks}>
      <App>
        <V3PhonemeSpeechSettings
          active
          spelling="far"
          nodeId="explicit-source"
          field="synthesis.uk.ipa_speech"
          alphabet="ipa"
          locale="en-GB"
          label="明确IPA来源"
          candidate={{
            source: "ipa",
            ipa: "fɑː",
            ups: "F AA",
            ipa_speech: {
              content: { version: 2, text: "far", annotations: [] },
              voice_profile: {
                voices: [
                  {
                    voice_id: "en-gb-sonia",
                    locale: "en-GB",
                    enabled: true,
                    rate_percent: 0
                  }
                ],
                dubbing: {
                  area: "azure",
                  uk: { mode: "local" },
                  us: { mode: "local" }
                }
              }
            }
          }}
          audioAssets={[
            {
              id: "retained-recording",
              locale: "en-GB",
              gender: "female",
              content_type: "audio/mpeg",
              size_bytes: 7,
              original_name: "old.mp3",
              created_at: "2026-11-12T00:00:00Z",
              is_default: true
            }
          ]}
          onChange={vi.fn()}
        />
      </App>
    </VoiceAudioTasksContext.Provider>
  );
  expect(speech.generateAudio).not.toHaveBeenCalled();
  await applyAudioTasks(tasks);
  await waitFor(() =>
    expect(speech.generateAudio).toHaveBeenCalledWith(
      expect.objectContaining({
        setting: expect.objectContaining({ voice_id: "en-gb-sonia" })
      }),
      expect.any(AbortSignal)
    )
  );
});

it.each([
  ["词形拼写", "spelling", "IPA"],
  ["上传音频", "upload", "IPA"],
  ["词形拼写", "spelling", "UPS"],
  ["上传音频", "upload", "UPS"]
] as const)(
  "%s 时配置非活动 %s %s：试听和保存不启用候选，也不要求正式音频",
  async (sourceLabel, source, alphabet) => {
    const tasks = new Map<string, () => Promise<boolean>>();
    const save = vi.fn().mockResolvedValue(true);
    renderWithUps(
      <VoiceSaveContext.Provider value={{ save }}>
        <Harness dialect="uk" recording audioTasks={tasks} />
      </VoiceSaveContext.Provider>
    );
    fireEvent.click(sourceRadio(sourceLabel, "英式"));
    const wire = () =>
      JSON.parse(screen.getByTestId("pronunciation-wire").textContent!);
    const selectedSource = wire().synthesis.uk.source;
    const label = `第 1 条发音 英式 Azure ${alphabet}`;
    fireEvent.change(
      screen.getByLabelText(`第 1 条发音的英式 Azure ${alphabet}`),
      {
        target: { value: alphabet === "IPA" ? "fɑːɹ" : "F AA R" }
      }
    );
    const open = screen.getByLabelText(`打开${label} TTS 设置器`);
    expect(open.closest(".word-synthesis-source-option")).not.toBeNull();
    expect(open.closest("label")).toBeNull();
    expect(open.closest(".word-synthesis-control")).toBeNull();
    fireEvent.click(open);
    const dialog = await phonemeDialog(label);
    expect(sourceRadio(sourceLabel, "英式")).toBeChecked();
    const input = within(dialog).getByLabelText(`${label}音标编辑`);
    expect(input).toHaveAttribute("readonly");
    await waitFor(() =>
      expect(within(dialog).getByLabelText("试听 Sonia")).toBeEnabled()
    );
    fireEvent.click(within(dialog).getByLabelText("试听 Sonia"));
    await waitFor(() =>
      expect(speech.synthesize).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.objectContaining({
            annotations: expect.arrayContaining([
              expect.objectContaining({
                type: "phoneme",
                alphabet: alphabet.toLowerCase(),
                phoneme: alphabet === "IPA" ? "fɑːɹ" : "F AA R"
              })
            ])
          })
        }),
        expect.anything()
      )
    );
    expect(speech.resolve).toHaveBeenCalledWith(
      expect.objectContaining({
        source: expect.objectContaining({
          kind: "phoneme",
          alphabet: alphabet.toLowerCase()
        })
      }),
      expect.anything()
    );
    const complete = within(dialog).getByLabelText(`保存${label}修改`);
    await waitFor(() => expect(complete).toBeEnabled());
    fireEvent.click(complete);
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(save).toHaveBeenCalledWith("azure", { skipAudioTasks: true });
    expect(wire().synthesis.uk.source).toBe(selectedSource);
    expect(sourceRadio(sourceLabel, "英式")).toBeChecked();
    if (selectedSource) expect(selectedSource).toBe(source);
    expect(wire().synthesis.uk[alphabet.toLowerCase()]).toBe(
      alphabet === "IPA" ? "fɑːɹ" : "F AA R"
    );
    expect(
      wire().synthesis.uk[`${alphabet.toLowerCase()}_speech`]
    ).toBeDefined();
    expect(speech.generateAudio).not.toHaveBeenCalled();
    expect(
      [...tasks.keys()].filter((key) => key.includes("synthesis.uk."))
    ).toEqual([]);
    expect(wire().audio_assets[0].id).toBe("old-recording");
  }
);

it("UPS 来源收起时保留音频任务，重新展开后仍可打开设置器", async () => {
  const tasks = new Map<string, () => Promise<boolean>>();
  renderWithUps(<Harness dialect="uk" audioTasks={tasks} />);
  fireEvent.click(sourceRadio("Azure UPS", "英式"));
  await waitFor(() =>
    expect(
      [...tasks.keys()].some((key) => key.includes("synthesis.uk.ups_speech"))
    ).toBe(true)
  );
  fireEvent.click(screen.getByLabelText("收起第 1 条发音的 UPS"));
  expect(
    screen.getByLabelText("第 1 条发音的英式 Azure UPS")
  ).not.toBeVisible();
  expect(
    [...tasks.keys()].some((key) => key.includes("synthesis.uk.ups_speech"))
  ).toBe(true);
  fireEvent.click(screen.getByLabelText("展开第 1 条发音的 UPS"));
  fireEvent.click(
    screen.getByLabelText("打开第 1 条发音 英式 Azure UPS TTS 设置器")
  );
  const dialog = await phonemeDialog("第 1 条发音 英式 Azure UPS");
  fireEvent.click(screen.getByLabelText("收起第 1 条发音的 UPS"));
  expect(dialog).toBeVisible();
  fireEvent.click(
    within(dialog).getByLabelText("取消第 1 条发音 英式 Azure UPS设置")
  );
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  await waitFor(() =>
    expect(
      [...tasks.keys()].some((key) => key.includes("synthesis.uk.ups_speech"))
    ).toBe(true)
  );
});

it("词形草稿选中异常 UPS 时标出可疑片段，修正后移除反馈", () => {
  renderWithUps(
    <OnlineVoiceDraftContext.Provider value>
      <Harness dialect="uk" />
    </OnlineVoiceDraftContext.Provider>
  );
  const field = screen.getByRole("textbox", { name: /英式 Azure UPS/ });
  fireEvent.change(field, { target: { value: "S1 F AA ???" } });
  fireEvent.click(sourceRadio("Azure UPS", "英式"));
  expect(field).toHaveAttribute("aria-invalid", "true");
  expect(field).toHaveAccessibleDescription(/\?\?\?/);
  fireEvent.change(field, { target: { value: "S1 F AA lng + AX" } });
  expect(field).toHaveAttribute("aria-invalid", "false");
});
