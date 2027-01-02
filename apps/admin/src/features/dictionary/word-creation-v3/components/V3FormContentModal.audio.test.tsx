import { OnlineVoiceDraftContext } from "@tsz/voice-editor/online-draft";
import { App } from "@nyaapet/ui/admin/overlays";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import type {
  GenerateVoiceAudioRequest,
  RichTextV2,
  VoiceSettingV3,
  SharedFormsStepContentV3,
  WordPronunciationV3
} from "@tsz/types";
import {
  focusPublicationIssue,
  publicationIssueLocation
} from "@/features/lexicon-next/publicationIssueFocus";
import { PronunciationPreviewProvider } from "../../word-creation/PronunciationPreview";
import { V3FormContentModal } from "./V3FormContentModal";
import { ReadingSpellingSpeechContext } from "../speechSettingsContext";
import { VoiceSaveContext } from "../voiceSaveContext";
import {
  commonFormFixture,
  formsFixture,
  pronunciationFixture,
  ukUsFormFixture
} from "../fixtures";
import { applyFormsStructure, expandFormContents } from "../sharedFormsModel";
import { createStableVariantIdFactory } from "../operations";

const speech = vi.hoisted(() => ({
  catalog: vi.fn(),
  generate: vi.fn(),
  resolve: vi.fn()
}));
vi.mock("@/features/dictionary/voice-editor/speechResolution", () => ({
  resolveAdminSpeech: speech.resolve
}));
vi.mock("@/lib/auth", () => ({
  usePermission: () => true,
  api: { speech: { generateAudio: speech.generate, resolve: speech.resolve } }
}));
vi.mock("@/lib/env", () => ({
  env: {
    VOICE_EDITOR: true,
    VOICE_PREVIEW: true,
    AZURE_PRONUNCIATION_INPUTS: true,
    VOICE_AUDIO_UPLOAD: false
  }
}));
vi.mock("@/features/settings/useDialectPreference", () => ({
  useDialectPreference: () => ({ preference: "uk" })
}));
vi.mock("../../voice-editor/dataSource", () => ({
  adminVoicePreviewAdapter: {
    listVoices: speech.catalog,
    resolveVoices: speech.resolve,
    generateAudio: async (input: {
      content: RichTextV2;
      setting: VoiceSettingV3;
    }) =>
      (
        await speech.generate({
          source: { kind: "text", content: input.content },
          setting: input.setting
        })
      ).asset
  },
  adminAudioUploadAdapter: {},
  loadAdminVoiceRecommendations: async () => [],
  voicePreviewIsMock: false
}));
beforeEach(() => {
  speech.catalog.mockReset().mockResolvedValue([]);
  speech.generate
    .mockReset()
    .mockImplementation(async (input: GenerateVoiceAudioRequest) => ({
      asset: {
        id: `formal-${input.source.kind === "phoneme" ? input.source.phoneme_locale : input.setting.locale}`
      }
    }));
  speech.resolve
    .mockReset()
    .mockImplementation(async ({ accent }: { accent: string }) => ({
      voices: [
        {
          voice_id: accent === "gb" ? "sonia" : "aria",
          locale: accent === "gb" ? "en-GB" : "en-US",
          enabled: true,
          rate_percent: 0
        }
      ]
    }));
});
function setup(
  source: "ipa" | "ups" | "spelling" | undefined,
  emptySides: readonly ("uk" | "us")[] = [],
  distinguish = false,
  options: {
    loadCatalogOnMount?: boolean;
    save?: () => Promise<boolean>;
    saveAudio?: () => Promise<boolean>;
    onlineDraft?: boolean;
    pronunciation?: Partial<WordPronunciationV3>;
  } = {}
) {
  const pronunciation = pronunciationFixture({
    synthesis: {
      alphabet: source === "ups" ? "ups" : "ipa",
      ipa: "",
      ups: "",
      use_spelling: false,
      uk: {
        ...(source ? { source } : {}),
        ipa: emptySides.includes("uk") ? "" : "sentə",
        ups: emptySides.includes("uk") ? "" : "S EH N T AX"
      },
      us: {
        ...(source ? { source } : {}),
        ipa: emptySides.includes("us") ? "" : "sentɚ",
        ups: emptySides.includes("us") ? "" : "S EH N T ER"
      }
    },
    ...options.pronunciation
  });
  const form = distinguish
    ? ukUsFormFixture({
        uk: { pronunciations: [pronunciation] },
        us: {
          pronunciations: [
            {
              ...structuredClone(pronunciation),
              id: "00000000-0000-4000-8000-000000000999"
            }
          ]
        }
      })
    : commonFormFixture({ pronunciations: [pronunciation] });
  const forms = applyFormsStructure(
    { forms_format: "shared_v1", contents: [], pos: [] },
    formsFixture({ forms: [form] })
  ) as SharedFormsStepContentV3;
  const confirmed = vi.fn();
  const applied = vi.fn();
  const modal = (
    <V3FormContentModal
      forms={forms}
      formId={form.id}
      issues={[]}
      retiredContentSlots={[]}
      stableVariantIds={createStableVariantIdFactory(
        expandFormContents(forms),
        []
      )}
      loadCatalogOnMount={options.loadCatalogOnMount}
      onApply={options.save ? applied : undefined}
      onCancel={vi.fn()}
      onConfirm={confirmed}
    />
  );
  render(
    <App>
      <OnlineVoiceDraftContext.Provider value={options.onlineDraft ?? false}>
        <PronunciationPreviewProvider>
          {options.save ? (
            <VoiceSaveContext.Provider
              value={{
                save: options.save,
                saveAudio: options.saveAudio
              }}
            >
              <ReadingSpellingSpeechContext.Provider value>
                {modal}
              </ReadingSpellingSpeechContext.Provider>
            </VoiceSaveContext.Provider>
          ) : (
            modal
          )}
        </PronunciationPreviewProvider>
      </OnlineVoiceDraftContext.Provider>
    </App>
  );
  return { applied, confirmed, forms };
}

it("智能词库应用草稿仅保存编辑结果", async () => {
  const save = vi.fn(async () => true);
  const { applied, confirmed } = setup("ipa", [], false, {
    loadCatalogOnMount: false,
    save,
    saveAudio: vi.fn(async () => true),
    onlineDraft: true
  });
  fireEvent.click(screen.getByRole("button", { name: "保存草稿" }));
  await waitFor(() => expect(confirmed).toHaveBeenCalledOnce());
  expect(save).toHaveBeenCalledWith(undefined, {
    allowContentSave: true,
    skipAudioTasks: true
  });
  expect(applied).toHaveBeenCalledOnce();
  expect(save).toHaveBeenCalledOnce();
  expect(speech.generate).not.toHaveBeenCalled();
});

it("直接应用草稿保留默认拼写来源，不自动配置或生成正式音频", async () => {
  const { applied, forms } = setup(undefined, [], false, {
    onlineDraft: true,
    save: async () => true,
    pronunciation: {
      synthesis: { alphabet: "ipa", ipa: "", ups: "", use_spelling: true }
    }
  });
  expect(
    screen.queryAllByRole("button", { name: /配置正式配音/ })
  ).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "保存草稿" }));
  await waitFor(() => expect(applied).toHaveBeenCalledWith(forms));
  expect(speech.generate).not.toHaveBeenCalled();
});

it("发布检查定位到美式配音，手动保存默认音色不改动英式或生成正式音频", async () => {
  const { applied, forms } = setup(undefined, [], false, {
    loadCatalogOnMount: false,
    onlineDraft: true,
    save: async () => true,
    pronunciation: {
      synthesis: {
        alphabet: "ipa",
        ipa: "",
        ups: "",
        use_spelling: true,
        uk: { source: "none", ipa: "", ups: "" },
        us: { ipa: "", ups: "" }
      }
    }
  });
  const us = screen.getByRole("region", { name: "美式配音来源" });
  const regional = forms.contents[0]!.regional_variants;
  if (regional.mode !== "common") throw new Error("fixture changed");
  const location = publicationIssueLocation(
    {
      schema_version: 1,
      headword: "centre",
      forms: [],
      meanings: [],
      form_editor: forms
    },
    {
      field: "follow_along_readiness",
      node_id: regional.common.pronunciations[0]!.id,
      target_locale: "en-US",
      message: ""
    },
    "en-GB"
  );
  const scroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  onTestFinished(() => {
    HTMLElement.prototype.scrollIntoView = scroll;
  });
  await new Promise<void>((resolve) =>
    focusPublicationIssue(location, new AbortController().signal, resolve)
  );
  expect(document.activeElement?.closest('[role="radiogroup"]')).toBe(
    within(us).getByRole("radiogroup")
  );
  const settings = "美式词形拼写配音设置";
  const trigger = within(us).getByRole("button", { name: settings });
  trigger.focus();
  await act(async () => {
    fireEvent.click(within(us).getByRole("button", { name: settings }));
    // 保存按钮由懒加载的语音编辑器渲染，等待首次加载完成。
    await import("@tsz/voice-editor/editor");
  });
  const apply = screen.getByRole("button", { name: "应用到词形" });
  apply.focus();
  fireEvent.click(apply);
  await waitFor(() => expect(trigger).toHaveFocus());
  fireEvent.click(screen.getByRole("button", { name: "保存草稿" }));
  await waitFor(() => expect(applied).toHaveBeenCalledOnce());
  const saved = applied.mock.calls[0]![0] as SharedFormsStepContentV3;
  const savedRegional = saved.contents[0]!.regional_variants;
  if (savedRegional.mode !== "common") throw new Error("fixture changed");
  expect(savedRegional.common.pronunciations[0]?.synthesis).toMatchObject({
    uk: { source: "none" },
    us: { source: "spelling" }
  });
  expect(speech.generate).not.toHaveBeenCalled();
});

it.each([
  ["ipa", false],
  ["ups", false],
  ["spelling", false],
  ["ipa", true]
] as const)(
  "应用草稿自动补齐两侧 %s 音频（分栏=%s），无需打开设置或点击播放",
  async (source, distinguish) => {
    const { confirmed } = setup(source, [], distinguish);
    await act(async () => {});
    expect(speech.generate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "确认，应用到草稿" }));
    await waitFor(() => expect(confirmed).toHaveBeenCalledOnce());
    expect(speech.generate).toHaveBeenCalledTimes(2);
    const result = confirmed.mock.calls[0]![0] as SharedFormsStepContentV3;
    const regions = result.contents[0]!.regional_variants;
    if (regions.mode !== "common" && regions.mode !== "uk_us")
      throw new Error("fixture");
    for (const side of ["uk", "us"] as const) {
      const variant =
        regions.mode === "common" ? regions.common : regions[side];
      const profile =
        source === "spelling"
          ? variant.spelling_speech!.voice_profile
          : variant.pronunciations[0]!.synthesis![side]![`${source}_speech`]!
              .voice_profile;
      expect(
        profile.voices.find(
          (voice) => voice.locale === (side === "uk" ? "en-GB" : "en-US")
        )!.audio_asset_id
      ).toBe(`formal-${side === "uk" ? "en-GB" : "en-US"}`);
    }
  }
);

it.each([
  { emptySides: [] },
  { emptySides: ["uk"] },
  { emptySides: ["uk", "us"] }
] as const)(
  "默认 IPA 首次应用只生成已填口音，空侧 $emptySides 跳过且不生成拼写语音",
  async ({ emptySides }) => {
    const { confirmed } = setup(undefined, emptySides);
    await act(async () => {});
    expect(speech.generate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "确认，应用到草稿" }));
    await waitFor(() => expect(confirmed).toHaveBeenCalledOnce());
    expect(speech.generate).toHaveBeenCalledTimes(2 - emptySides.length);
    for (const [input] of speech.generate.mock.calls) {
      expect(input.source).toMatchObject({ kind: "phoneme", alphabet: "ipa" });
    }
  }
);

it.each([
  { alphabet: "ipa", retry: false },
  { alphabet: "ups", retry: false },
  { alphabet: "ipa", retry: true }
] as const)(
  "弹窗按目录口音判断历史 $alphabet 候选并保留显式无配音（目录重试=$retry）",
  async ({ alphabet, retry }) => {
    const catalog = [{ id: "reassigned", locale: "en-US", accent: "gb" }];
    if (retry) speech.catalog.mockRejectedValue(new Error("目录暂不可用"));
    else speech.catalog.mockResolvedValue(catalog);
    speech.resolve.mockImplementation(async ({ source }) => {
      if (source) throw new Error("此口音无原生音色");
      return { voices: [] };
    });
    const { confirmed } = setup(undefined, [], false, {
      pronunciation: {
        voice_profile: {
          dubbing: {
            area: "word",
            uk: { mode: "local" },
            us: { mode: "local" }
          },
          voices: [
            {
              voice_id: "reassigned",
              locale: "en-US",
              enabled: true,
              rate_percent: 0
            }
          ]
        },
        synthesis: {
          alphabet,
          ipa: "",
          ups: "",
          uk: { source: "none", ipa: "", ups: "" },
          us: { ipa: "sentɚ", ups: "S EH N T ER" }
        }
      }
    });
    const apply = () =>
      fireEvent.click(screen.getByRole("button", { name: "确认，应用到草稿" }));
    apply();
    if (retry) {
      const problem = await screen.findByText("此口音无原生音色");
      expect(confirmed).not.toHaveBeenCalled();
      speech.catalog.mockResolvedValue(catalog);
      fireEvent.click(screen.getByRole("button", { name: "重试生成音频" }));
      await waitFor(() => expect(problem).not.toBeInTheDocument());
      apply();
    }
    await waitFor(() => expect(confirmed).toHaveBeenCalledOnce());
    expect(speech.catalog).toHaveBeenCalled();
    expect(
      speech.resolve.mock.calls.filter(([input]) => input.source)
    ).toHaveLength(retry ? 1 : 0);
    expect(speech.generate).not.toHaveBeenCalled();
    const saved =
      confirmed.mock.calls[0]![0].contents[0].regional_variants.common;
    expect(saved.pronunciations[0].synthesis.uk.source).toBe("none");
    expect(
      saved.pronunciations[0].synthesis.us[`${alphabet}_speech`]
    ).toBeUndefined();
  }
);

it("生成失败保留弹窗和输入，再次应用自动重试并复用请求身份", async () => {
  speech.generate.mockRejectedValueOnce(new Error("Azure unavailable"));
  const { confirmed } = setup("ipa");
  fireEvent.click(screen.getByRole("button", { name: "确认，应用到草稿" }));
  await screen.findByText("Azure unavailable");
  expect(confirmed).not.toHaveBeenCalled();
  expect(screen.getByLabelText("第 1 条发音的英式 Azure IPA")).toHaveValue(
    "sentə"
  );
  const request = speech.generate.mock.calls[0]![0].request_id;
  fireEvent.click(screen.getByRole("button", { name: "确认，应用到草稿" }));
  await waitFor(() => expect(confirmed).toHaveBeenCalledOnce());
  expect(speech.generate.mock.calls[1]![0].request_id).toBe(request);
});

it.each(["ipa", "ups"] as const)(
  "%s 为空的口音跳过生成，保留空值并继续应用另一侧音频",
  async (source) => {
    const { confirmed } = setup(source, ["uk"]);
    fireEvent.click(screen.getByRole("button", { name: "确认，应用到草稿" }));
    await waitFor(() => expect(confirmed).toHaveBeenCalledOnce());
    expect(speech.generate).toHaveBeenCalledTimes(1);
    expect(speech.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        source: expect.objectContaining({ phoneme_locale: "en-US" })
      }),
      expect.anything()
    );
    const regions = confirmed.mock.calls[0]![0].contents[0].regional_variants;
    expect(regions.common.pronunciations[0].synthesis.uk[source]).toBe("");
    expect(
      regions.common.pronunciations[0].synthesis.uk[`${source}_speech`]
    ).toBeUndefined();
    expect(
      regions.common.pronunciations[0].synthesis.us[`${source}_speech`]
        .voice_profile.voices[0].audio_asset_id
    ).toBe("formal-en-US");
  }
);

it("两侧 IPA 都为空时原样应用，不生成语音或修改草稿", async () => {
  const { confirmed, forms } = setup("ipa", ["uk", "us"]);
  fireEvent.click(screen.getByRole("button", { name: "确认，应用到草稿" }));
  await waitFor(() => expect(confirmed).toHaveBeenCalledOnce());
  expect(confirmed).toHaveBeenCalledWith(forms);
  expect(speech.generate).not.toHaveBeenCalled();
});

it.each(["ipa", "ups"] as const)(
  "已生成 %s 清空后可应用，提交草稿不携带旧配音绑定或再次生成",
  async (source) => {
    const { confirmed } = setup(source);
    if (source === "ups")
      fireEvent.click(screen.getByLabelText("展开第 1 条发音的 UPS"));
    fireEvent.click(screen.getByRole("button", { name: "确认，应用到草稿" }));
    await waitFor(() => expect(confirmed).toHaveBeenCalledOnce());
    const generated = speech.generate.mock.calls.length;
    for (const side of ["英式", "美式"]) {
      fireEvent.change(
        screen.getByLabelText(
          `第 1 条发音的${side} Azure ${source.toUpperCase()}`
        ),
        { target: { value: "" } }
      );
    }
    fireEvent.click(screen.getByRole("button", { name: "确认，应用到草稿" }));
    await waitFor(() => expect(confirmed).toHaveBeenCalledTimes(2));
    const regions = confirmed.mock.calls[1]![0].contents[0].regional_variants;
    for (const side of ["uk", "us"] as const) {
      expect(regions.common.pronunciations[0].synthesis[side][source]).toBe("");
      expect(
        regions.common.pronunciations[0].synthesis[side][`${source}_speech`]
      ).toBeUndefined();
    }
    expect(speech.generate).toHaveBeenCalledTimes(generated);
  }
);
