import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { App } from "@nyaapet/ui/admin/overlays";
import type {
  DialectRulesV3,
  DraftFormsStepContentV3,
  WordConcreteFormV3,
  VoiceProfileV3
} from "@tsz/types";
import type { VoiceEditorProps } from "@tsz/voice-editor/types";
import { regionalVariants } from "@tsz/shared";
import { PronunciationPreviewProvider } from "../../word-creation/PronunciationPreview";
import {
  commonFormFixture,
  formsFixture,
  pronunciationFixture,
  ukUsFormFixture,
  UUIDS
} from "../fixtures";
import { updatePronunciation, updateSpellingVoiceProfile } from "../operations";
import { VoiceSaveContext } from "../voiceSaveContext";
import { V3ConcreteFormRow } from "./V3ConcreteFormRow";
import {
  ReadingSpellingSpeechContext,
  SpeechSettingsProvider
} from "../speechSettingsContext";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/lib/env", () => ({
  env: {
    VOICE_EDITOR: true,
    AZURE_PRONUNCIATION_INPUTS: true,
    VOICE_PREVIEW: false
  }
}));
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  usePermission: () => true
}));
vi.mock("@/features/settings/useDialectPreference", () => ({
  useDialectPreference: () => ({ preference: "uk" })
}));
vi.mock("../../voice-editor/dataSource", () => ({
  loadAdminVoiceRecommendations: vi.fn().mockResolvedValue([]),
  adminVoicePreviewAdapter: {},
  adminAudioUploadAdapter: {},
  voicePreviewIsMock: false
}));
vi.mock("@tsz/voice-editor/editor", () => ({
  VoiceEditor: (props: VoiceEditorProps) => {
    const {
      value,
      voiceProfile,
      audioAssets,
      locale,
      contextLabel,
      onVoiceProfileChange,
      onChange,
      renderActions
    } = props;
    return (
      <div
        data-testid="settings-editor"
        data-locale={locale}
        data-text-readonly={String(props.textReadOnly)}
      >
        <output data-testid="settings-profile">
          {JSON.stringify(voiceProfile)}
        </output>
        <output data-testid="settings-content">{JSON.stringify(value)}</output>
        <button
          onClick={() =>
            onVoiceProfileChange?.({
              ...voiceProfile,
              ...(voiceProfile?.dubbing && {
                dubbing: {
                  ...voiceProfile.dubbing,
                  [locale === "en-GB" ? "uk" : "us"]: { mode: "local" }
                }
              }),
              voices: [
                ...(voiceProfile?.voices ?? []).filter(
                  (item) => item.locale !== locale
                ),
                {
                  voice_id: locale === "en-GB" ? "new-uk" : "new-us",
                  locale,
                  enabled: true,
                  version_id: crypto.randomUUID(),
                  version_name: "新音色",
                  rate_percent: -20
                }
              ]
            })
          }
        >
          更换当前音色
        </button>
        <button
          onClick={() =>
            onChange({
              version: 2,
              text: value.text,
              annotations: [
                ...(value.version === 2
                  ? value.annotations.filter((mark) => mark.type !== "pause")
                  : []),
                {
                  type: "pause",
                  at: 3,
                  duration_ms: locale === "en-GB" ? 10 : 500
                }
              ]
            })
          }
        >
          添加停顿
        </button>
        <button
          onClick={() =>
            onChange({ version: 2, text: value.text, annotations: [] })
          }
        >
          清空停顿
        </button>
        {renderActions?.(
          true,
          () => true,
          () => ({ value, voiceProfile, audioAssets: audioAssets ?? undefined })
        )}
        {props.afterText}
        <span>{contextLabel}</span>
      </div>
    );
  }
}));

const profile: VoiceProfileV3 = {
  voices: [
    {
      voice_id: "original-uk",
      locale: "en-GB",
      enabled: true,
      rate_percent: 0,
      audio_asset_id: "old-uk"
    },
    {
      voice_id: "original-us",
      locale: "en-US",
      enabled: true,
      rate_percent: 0,
      audio_asset_id: "old-us"
    }
  ]
};
function setupForm(
  mode: "common" | "unified" | "distinguish"
): WordConcreteFormV3 {
  const pronunciations = [
    pronunciationFixture({
      synthesis: {
        alphabet: "ipa",
        ipa: "",
        ups: "",
        uk: { source: "none", ipa: "", ups: "" },
        us: { source: "spelling", ipa: "", ups: "" }
      }
    }),
    pronunciationFixture({ id: UUIDS.pronunciation_2 })
  ];
  const form =
    mode === "common"
      ? commonFormFixture({ pronunciations })
      : ukUsFormFixture({
          us: { spelling: mode === "unified" ? "centre" : "center" }
        });
  for (const variant of regionalVariants(form.regional_variants))
    variant.spelling_speech = {
      content: { version: 2, text: variant.spelling, annotations: [] },
      voice_profile: structuredClone(profile)
    };
  return form;
}
function Host({
  form,
  mode = "common"
}: {
  form: WordConcreteFormV3;
  mode?: "common" | "unified" | "distinguish";
}) {
  const rules: DialectRulesV3 = {
    spelling_mode: mode === "distinguish" ? "distinguish" : "unified",
    phonetic_mode: mode === "common" ? "unified" : "distinguish"
  };
  const [content, setContent] = useState(() =>
    formsFixture({ forms: [form], dialect_rules: rules })
  );
  return (
    <App>
      <PronunciationPreviewProvider>
        <VoiceSaveContext.Provider value={{ save }}>
          <V3ConcreteFormRow
            content={content}
            form={content.pos[0]!.forms[0]!}
            dialectRules={rules}
            issues={[]}
            membershipCount={1}
            idFactory={() => crypto.randomUUID()}
            onChange={setContent}
            presentation="content"
          />
          <button
            onClick={() => {
              const owner = regionalVariants(
                content.pos[0]!.forms[0]!.regional_variants
              )[0]!;
              const next = updateSpellingVoiceProfile(content, [owner.id], {
                voices: profile.voices.map((voice) =>
                  voice.locale === "en-US"
                    ? {
                        ...voice,
                        rate_percent: 35,
                        audio_asset_id: "concurrent-us"
                      }
                    : voice
                )
              });
              setContent(
                updatePronunciation(next, owner.pronunciations.at(-1)!.id, {
                  actual_pron: "concurrent-reading"
                })
              );
            }}
          >
            模拟另一侧与读法更新
          </button>
          <output data-testid="draft">{JSON.stringify(content)}</output>
        </VoiceSaveContext.Provider>
      </PronunciationPreviewProvider>
    </App>
  );
}
function draft(): DraftFormsStepContentV3 {
  return JSON.parse(screen.getByTestId("draft").textContent!);
}
function owners() {
  return regionalVariants(draft().pos[0]!.forms[0]!.regional_variants);
}
beforeEach(() => save.mockReset().mockResolvedValue(true));

it("智能词库拼写设置弹窗显示只读文本编辑区", async () => {
  render(
    <SpeechSettingsProvider>
      <Host form={setupForm("common")} />
    </SpeechSettingsProvider>
  );
  fireEvent.click(
    screen.getAllByRole("button", { name: "英式词形拼写配音设置" })[0]!
  );
  const editor = await screen.findByTestId("settings-editor");
  expect(editor).toHaveAttribute("data-text-readonly", "true");
});

it("非活动拼写入口不切来源，取消不写回；第二条读法的拼写配音独立保存并保留并发更新", async () => {
  const form = setupForm("common");
  const shared = regionalVariants(form.regional_variants)[0]!.spelling_speech!;
  shared.voice_profile.voices.push({
    voice_id: "supplementary",
    locale: "en-ZA",
    accent: "none",
    enabled: true,
    rate_percent: 0
  });
  render(
    <ReadingSpellingSpeechContext.Provider value>
      <Host form={form} />
    </ReadingSpellingSpeechContext.Provider>
  );
  const before = draft();
  const entries = screen.getAllByRole("button", {
    name: "英式词形拼写配音设置"
  });
  fireEvent.click(entries[0]!);
  const editor = await screen.findByTestId("settings-editor");
  expect(editor).toHaveAttribute("data-locale", "en-GB");
  expect(editor).toHaveAttribute("data-text-readonly", "true");
  fireEvent.click(screen.getByText("更换当前音色"));
  fireEvent.click(screen.getByRole("button", { name: /^取消.*编辑$/ }));
  expect(draft()).toEqual(before);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(entries[1]!);
  await screen.findByTestId("settings-editor");
  fireEvent.click(screen.getByText("更换当前音色"));
  fireEvent.click(screen.getByText("模拟另一侧与读法更新"));
  expect(
    JSON.parse(screen.getByTestId("settings-profile").textContent!).voices
  ).toContainEqual(expect.objectContaining({ voice_id: "new-uk" }));
  fireEvent.click(screen.getByRole("button", { name: /^保存.*修改$/ }));
  await waitFor(() =>
    expect(screen.queryByTestId("settings-editor")).not.toBeInTheDocument()
  );
  expect(save).toHaveBeenCalledWith("word");
  const [owner] = owners();
  expect(owner!.spelling_speech!.voice_profile.voices).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        voice_id: "original-us",
        rate_percent: 35,
        audio_asset_id: "concurrent-us"
      }),
      expect.objectContaining({
        voice_id: "original-uk",
        audio_asset_id: "old-uk"
      })
    ])
  );
  expect(owner!.pronunciations[0]!.synthesis!.uk!.source).toBe("none");
  expect(owner!.pronunciations[1]!.actual_pron).toBe("concurrent-reading");
  expect(
    owner!.pronunciations[1]!.synthesis?.uk?.spelling_speech?.voice_profile
      .voices
  ).toContainEqual(
    expect.objectContaining({ voice_id: "new-uk", rate_percent: -20 })
  );
  const saved = owner!.pronunciations[1]!.synthesis?.uk?.spelling_speech;
  expect(saved?.voice_profile.voices.map((voice) => voice.voice_id)).toEqual([
    "new-uk"
  ]);
  expect(owner!.pronunciations.every((row) => !row.voice_profile)).toBe(true);
  fireEvent.click(
    screen.getAllByRole("button", { name: "英式词形拼写配音设置" })[0]!
  );
  await screen.findByTestId("settings-editor");
  expect(screen.getByTestId("settings-profile")).toHaveTextContent(
    "original-uk"
  );
});

it.each([
  {
    side: "uk",
    other: "us",
    locale: "en-GB",
    label: "英式首次保存",
    existing: false
  },
  {
    side: "us",
    other: "uk",
    locale: "en-US",
    label: "美式首次保存",
    existing: false
  },
  {
    side: "uk",
    other: "us",
    locale: "en-GB",
    label: "英式重开后换音色",
    existing: true
  }
] as const)(
  "$label时只保存本条读法的当前口音",
  async ({ side, other, locale, existing }) => {
    const form = setupForm("common");
    const [variant] = regionalVariants(form.regional_variants);
    const shared = variant!.spelling_speech!;
    const voices = profile.voices.map((voice) => ({
      ...voice,
      version_id: crypto.randomUUID(),
      version_name: voice.voice_id
    }));
    const localRecommendation = (voice: (typeof voices)[number]) => ({
      mode: "local" as const,
      recommendations: [
        {
          group_id: crypto.randomUUID(),
          recommendation_id: crypto.randomUUID(),
          voice_id: voice.voice_id,
          contribution_id: voice.version_id
        }
      ]
    });
    shared.voice_profile = {
      voices,
      dubbing: {
        area: "word",
        uk: localRecommendation(voices[0]!),
        us: localRecommendation(voices[1]!)
      }
    };
    const savedCandidate = (savedSide: "uk" | "us") => ({
      source: "spelling" as const,
      ipa: "",
      ups: "",
      spelling_speech: {
        content: shared.content,
        voice_profile: {
          voices: [voices[savedSide === "uk" ? 0 : 1]!],
          dubbing: {
            ...shared.voice_profile.dubbing!,
            [savedSide === "uk" ? "us" : "uk"]: { mode: "inherit" as const }
          }
        }
      }
    });
    variant!.pronunciations[1]!.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      [other]: savedCandidate(other),
      ...(existing ? { [side]: savedCandidate(side) } : {})
    };
    render(
      <ReadingSpellingSpeechContext.Provider value>
        <Host form={form} />
      </ReadingSpellingSpeechContext.Provider>
    );
    const before = owners()[0]!;
    const label = side === "uk" ? "英式" : "美式";
    fireEvent.click(
      screen.getAllByRole("button", { name: `${label}词形拼写配音设置` })[1]!
    );
    await screen.findByTestId("settings-editor");
    const opened = JSON.parse(
      screen.getByTestId("settings-profile").textContent!
    ) as VoiceProfileV3;
    fireEvent.click(screen.getByText("更换当前音色"));
    fireEvent.click(screen.getByRole("button", { name: /^保存.*修改$/ }));
    await waitFor(() =>
      expect(screen.queryByTestId("settings-editor")).not.toBeInTheDocument()
    );

    const [owner] = owners();
    const saved =
      owner!.pronunciations[1]!.synthesis?.[side]?.spelling_speech
        ?.voice_profile;
    expect(saved?.voices).toEqual([
      expect.objectContaining({ voice_id: `new-${side}`, locale })
    ]);
    expect(saved?.voices[0]?.audio_asset_id).toBeUndefined();
    expect(saved?.dubbing?.[side]).toEqual({ mode: "local" });
    expect(saved?.dubbing?.[other]).toEqual({ mode: "inherit" });
    expect(opened.dubbing?.[other]).toEqual({ mode: "inherit" });
    expect(opened.dubbing?.[side]).toEqual(
      shared.voice_profile.dubbing?.[side]
    );
    expect(opened.voices[0]?.audio_asset_id).toBe(
      existing ? `old-${side}` : undefined
    );
    expect(owner!.spelling_speech).toEqual(before.spelling_speech);
    expect(owner!.pronunciations[0]).toEqual(before.pronunciations[0]);
    expect(owner!.pronunciations[1]!.synthesis?.[other]).toEqual(
      before.pronunciations[1]!.synthesis?.[other]
    );
  }
);

it("专属设置保留旧共享拼写实际播放的未标默认录音", async () => {
  const form = setupForm("common");
  const shared = regionalVariants(form.regional_variants)[0]!.spelling_speech!;
  shared.voice_profile = { voices: [] };
  shared.audio_assets = [
    {
      id: "legacy-recording",
      locale: "en-GB",
      gender: "female",
      content_type: "audio/mpeg",
      size_bytes: 42,
      original_name: "recording.mp3",
      created_at: "2026-11-01T00:00:00Z"
    }
  ];
  render(
    <ReadingSpellingSpeechContext.Provider value>
      <Host form={form} />
    </ReadingSpellingSpeechContext.Provider>
  );
  fireEvent.click(
    screen.getAllByRole("button", { name: "英式词形拼写配音设置" })[1]!
  );
  await screen.findByTestId("settings-editor");
  fireEvent.click(screen.getByText("更换当前音色"));
  fireEvent.click(screen.getByRole("button", { name: /^保存.*修改$/ }));
  await waitFor(() =>
    expect(screen.queryByTestId("settings-editor")).not.toBeInTheDocument()
  );
  const [owner] = owners();
  const saved = owner!.pronunciations[1]!.synthesis?.uk?.spelling_speech;
  expect(saved?.audio_assets?.[0]).toMatchObject({
    id: "legacy-recording",
    is_default: true
  });
  expect(owner!.spelling_speech?.audio_assets?.[0]?.is_default).toBeUndefined();
});

it.each(["unified", "distinguish"] as const)(
  "%s 拼写按 ID 回写到正确所有者，不覆盖其他口音或音素配置",
  async (mode) => {
    const form = setupForm(mode);
    const regions = regionalVariants(form.regional_variants);
    regions[0]!.pronunciations[0]!.synthesis = {
      alphabet: "ipa",
      ipa: "kæt",
      ups: "",
      uk: {
        ipa: "kæt",
        ups: "",
        source: "ipa",
        ipa_speech: {
          content: { version: 2, text: "centre", annotations: [] },
          voice_profile: profile
        }
      }
    };
    render(<Host form={form} mode={mode} />);
    const before = owners();
    fireEvent.click(
      screen.getByRole("button", { name: "美式词形拼写配音设置" })
    );
    await screen.findByTestId("settings-editor");
    expect(screen.getByTestId("settings-content")).toHaveTextContent(
      mode === "distinguish" ? "center" : "centre"
    );
    fireEvent.click(screen.getByText("更换当前音色"));
    fireEvent.click(screen.getByRole("button", { name: /^保存.*修改$/ }));
    await waitFor(() =>
      expect(screen.queryByTestId("settings-editor")).not.toBeInTheDocument()
    );
    const after = owners();
    expect(after[1]!.spelling_speech!.voice_profile.voices).toContainEqual(
      expect.objectContaining({ voice_id: "new-us" })
    );
    expect(after[1]!.spelling_speech!.voice_profile.voices).toContainEqual(
      profile.voices[0]
    );
    expect(after[0]!.pronunciations).toEqual(before[0]!.pronunciations);
    if (mode === "distinguish") expect(after[0]).toEqual(before[0]);
    else expect(after[0]!.spelling_speech).toEqual(after[1]!.spelling_speech);
  }
);

it("保存失败保留设置输入，重试沿用宿主保存；只更新当前口音停顿并保留另一侧旧音频", async () => {
  save.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const form = setupForm("common");
  if (form.regional_variants.mode !== "common") throw new Error();
  form.regional_variants.common.spelling_speech!.content.annotations = [
    { type: "pause", at: 3, duration_ms: 250 }
  ];
  render(<Host form={form} />);
  fireEvent.click(
    screen.getAllByRole("button", { name: "英式词形拼写配音设置" })[0]!
  );
  await screen.findByTestId("settings-editor");
  fireEvent.click(screen.getByText("更换当前音色"));
  fireEvent.click(screen.getByText("添加停顿"));
  fireEvent.click(screen.getByRole("button", { name: /^保存.*修改$/ }));
  await screen.findByRole("alert");
  expect(screen.getByTestId("settings-profile")).toHaveTextContent("new-uk");
  expect(screen.getByTestId("settings-content")).toHaveTextContent("pause");
  fireEvent.click(screen.getByRole("button", { name: /^保存.*修改$/ }));
  await waitFor(() =>
    expect(screen.queryByTestId("settings-editor")).not.toBeInTheDocument()
  );
  expect(save).toHaveBeenCalledTimes(2);
  const speech = owners()[0]!.spelling_speech!;
  expect(speech.content_by_accent?.uk?.annotations).toEqual([
    expect.objectContaining({ type: "pause", duration_ms: 10 })
  ]);
  expect(
    speech.voice_profile.voices.find((voice) => voice.locale === "en-US")
  ).toEqual(profile.voices.find((voice) => voice.locale === "en-US"));
  const open = async (label: string) => {
    fireEvent.click(screen.getAllByRole("button", { name: label })[0]!);
    await screen.findByTestId("settings-editor");
  };
  const saveSettings = async () => {
    fireEvent.click(screen.getByRole("button", { name: /^保存.*修改$/ }));
    await waitFor(() =>
      expect(screen.queryByTestId("settings-editor")).not.toBeInTheDocument()
    );
  };
  await open("美式词形拼写配音设置");
  expect(screen.getByTestId("settings-content")).toHaveTextContent(
    '"duration_ms":250'
  );
  fireEvent.click(screen.getByText("添加停顿"));
  await saveSettings();
  await open("英式词形拼写配音设置");
  expect(screen.getByTestId("settings-content")).toHaveTextContent(
    '"duration_ms":10'
  );
  fireEvent.click(screen.getByText("清空停顿"));
  await saveSettings();
  await open("美式词形拼写配音设置");
  expect(screen.getByTestId("settings-content")).toHaveTextContent(
    '"duration_ms":500'
  );
  fireEvent.click(screen.getByRole("button", { name: /^取消.*编辑$/ }));
  await open("英式词形拼写配音设置");
  expect(screen.getByTestId("settings-content")).toHaveTextContent(
    '"annotations":[]'
  );
});

it("分口音停顿保存和重开时保留特殊读法一次", async () => {
  const form = setupForm("common");
  if (form.regional_variants.mode !== "common") throw new Error("fixture");
  const alias = { type: "sub" as const, start: 0, end: 3, alias: "sea" };
  form.regional_variants.common.spelling_speech!.content.annotations = [alias];
  render(<Host form={form} />);
  const openUk = async () => {
    fireEvent.click(
      screen.getAllByRole("button", { name: "英式词形拼写配音设置" })[0]!
    );
    return screen.findByTestId("settings-content");
  };
  await openUk();
  fireEvent.click(screen.getByText("添加停顿"));
  fireEvent.click(screen.getByRole("button", { name: /^保存.*修改$/ }));
  await waitFor(() =>
    expect(screen.queryByTestId("settings-editor")).not.toBeInTheDocument()
  );
  expect(
    owners()[0]!.spelling_speech!.content_by_accent?.uk?.annotations
  ).toEqual([alias, { type: "pause", at: 3, duration_ms: 10 }]);
  const readback = JSON.parse((await openUk()).textContent!);
  expect(
    readback.annotations.filter((mark: { type: string }) => mark.type === "sub")
  ).toEqual([alias]);
});

it("同名的多个美式拼写按稳定 ID 定位，不覆盖相邻拼写", async () => {
  const form = setupForm("distinguish");
  if (form.regional_variants.mode !== "uk_us") throw Error();
  const { uk, us } = form.regional_variants;
  const second = structuredClone(us);
  second.id = UUIDS.common_variant_2;
  second.pronunciations[0]!.id = UUIDS.pronunciation;
  form.regional_variants = { mode: "uk_us_many", uk: [uk], us: [us, second] };
  const { container } = render(<Host form={form} mode="distinguish" />);
  const spellingInputs = screen.getAllByRole("textbox", {
    name: /词形第 \d+ 条美式拼写/
  });
  expect(new Set(spellingInputs.map((input) => input.id)).size).toBe(2);
  for (const input of spellingInputs) {
    expect(
      Array.from(container.querySelectorAll("label")).some(
        (label) => label.htmlFor === input.id
      )
    ).toBe(true);
  }
  const before = owners();
  fireEvent.click(
    screen.getAllByRole("button", { name: "美式词形拼写配音设置" })[1]!
  );
  await screen.findByTestId("settings-editor");
  fireEvent.click(screen.getByText("更换当前音色"));
  fireEvent.click(screen.getByRole("button", { name: /^保存.*修改$/ }));
  await waitFor(() =>
    expect(screen.queryByTestId("settings-editor")).not.toBeInTheDocument()
  );
  const after = owners();
  expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
  expect(after[2]!.id).toBe(second.id);
  expect(after[2]!.spelling_speech!.voice_profile.voices).toContainEqual(
    expect.objectContaining({ voice_id: "new-us" })
  );
});

it("拼写编辑器展开后，标题不会把焦点抢回折叠输入框", async () => {
  render(<Host form={setupForm("common")} />);
  const input = screen.getByRole("textbox", {
    name: /词形英美通用拼写/
  });
  const label = Array.from(document.querySelectorAll("label")).find(
    (element) => element.htmlFor === input.id
  );
  expect(label).toBeDefined();
  fireEvent.click(
    screen.getByRole("button", {
      name: /打开词形英美通用拼写编辑器/
    })
  );
  await screen.findByTestId("settings-editor");
  expect(input).toHaveAttribute("readonly");
  expect(input).not.toHaveAttribute("id");
  document.body.focus();
  fireEvent.mouseDown(label!);
  expect(input).not.toHaveFocus();
});

it("统一拼写中的美式设置读取美式变体自己的音色并保留英式池", async () => {
  const form = setupForm("unified");
  if (form.regional_variants.mode !== "uk_us") throw new Error("fixture");
  const { uk, us } = form.regional_variants;
  uk.spelling_speech!.voice_profile.voices = [
    structuredClone(profile.voices[0]!)
  ];
  us.spelling_speech!.voice_profile.voices = [
    structuredClone(profile.voices[1]!)
  ];
  render(<Host form={form} mode="unified" />);
  const open = () =>
    fireEvent.click(
      screen.getByRole("button", {
        name: "美式词形拼写配音设置"
      })
    );
  open();
  expect(await screen.findByTestId("settings-profile")).toHaveTextContent(
    "original-us"
  );
  fireEvent.click(screen.getByText("更换当前音色"));
  fireEvent.click(screen.getByRole("button", { name: /^保存.*修改$/ }));
  await waitFor(() =>
    expect(screen.queryByTestId("settings-editor")).not.toBeInTheDocument()
  );
  expect(owners()[0]!.spelling_speech!.voice_profile).toEqual(
    uk.spelling_speech!.voice_profile
  );
  expect(owners()[1]!.spelling_speech!.voice_profile.voices).toContainEqual(
    expect.objectContaining({ voice_id: "new-us" })
  );
  const storedProfiles = owners().map(
    (owner) => owner.spelling_speech!.voice_profile
  );
  fireEvent.click(
    screen.getByRole("button", { name: /打开词形英美通用拼写编辑器/ })
  );
  await screen.findByTestId("settings-editor");
  fireEvent.click(screen.getByRole("button", { name: /^保存.*修改$/ }));
  await waitFor(() =>
    expect(screen.queryByTestId("settings-editor")).not.toBeInTheDocument()
  );
  expect(owners().map((owner) => owner.spelling_speech!.voice_profile)).toEqual(
    storedProfiles
  );
  open();
  expect(await screen.findByTestId("settings-profile")).toHaveTextContent(
    "new-us"
  );
});
