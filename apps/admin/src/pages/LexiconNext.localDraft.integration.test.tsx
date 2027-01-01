import "fake-indexeddb/auto";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError, RequestTimeoutError } from "@tsz/api-client";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { NextCapabilities, NextEntry } from "@tsz/types";
import { adminShellResources } from "@/i18n";
import { bindAdminAuthorizationCache } from "@/lib/adminAuthorization";
import { api as profileApi, tokens, useAuthStore } from "@/lib/auth";
import * as localDraftStore from "@/features/lexicon-next/localDraftStore";
import { isSharedForms } from "@tsz/shared";
import {
  formsFixture,
  commonFormFixture,
  pronunciationFixture
} from "@/features/dictionary/word-creation-v3/fixtures";
import { adminVoicePreviewAdapter } from "@/features/dictionary/voice-editor/dataSource";
import { applyFormsStructure } from "@/features/dictionary/word-creation-v3/sharedFormsModel";
import { emptyFormEditor } from "@/features/lexicon-next/FormsStep";
import { LexiconNextPage, type LexiconNextRequests } from "./LexiconNext";
import { partOfSpeechCatalogFixture } from "@/features/dictionary/word-creation/partOfSpeech.test.helper";

const audioFlags = vi.hoisted(() => ({ preview: false }));

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      get VOICE_PREVIEW() {
        return audioFlags.preview;
      }
    }
  };
});
vi.mock("@/features/dictionary/dataSource", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/dictionary/dataSource")>();
  return {
    ...actual,
    partOfSpeechDataSource: {
      ...actual.partOfSpeechDataSource,
      catalog: async () => partOfSpeechCatalogFixture
    }
  };
});

const accountId = "00000000-0000-4000-8000-000000000002";
const entryId = "00000000-0000-4000-8000-000000000001";
const meaningId = "00000000-0000-4000-8000-000000000007";
const peerId = "00000000-0000-4000-8000-000000000008";
const dbName = "tsz-admin-drafts";
const detachCaches: (() => void)[] = [];
const caps: NextCapabilities = {
  medium_ownership: true,
  schema_version: 1,
  language_rules_version: "lexicon-next-en-zh-1",
  manual_drafts: true,
  generation: false,
  publishing: false,
  dialect_pairs: true,
  languages: [
    {
      target_language: "en",
      target_locales: ["en-GB", "en-US"],
      medium_locales: ["zh-Hans", "zh-Hant"],
      common_target_locale: "en",
      part_of_speech_codes: ["noun", "verb"]
    }
  ]
};
const entry: NextEntry = {
  medium_locale: "zh-Hans",
  id: entryId,
  owner_id: accountId,
  target_language: "en",
  kind: "word",
  revision: 1,
  updated_at: "2026-11-11T00:00:00Z",
  dialect_meanings: [
    {
      meaning_id: meaningId,
      usage: "en-GB",
      paired: true,
      no_equivalent: false,
      note: "",
      target: {
        entry_id: peerId,
        meaning_id: "00000000-0000-4000-8000-000000000009",
        revision: 1,
        headword: "apartment",
        gloss: "公寓",
        part_of_speech: "noun"
      }
    }
  ],
  draft: {
    schema_version: 1,
    headword: "flat",
    forms: [],
    meanings: [
      {
        id: meaningId,
        part_of_speech: "noun",
        definitions: [],
        equivalents: []
      }
    ]
  }
};

function requests() {
  return {
    assessment: vi.fn(),
    reviewAssessment: vi.fn(),
    publication: vi.fn(),
    publicationPreview: vi.fn(),
    publish: vi.fn(),
    sentences: vi.fn(),
    sentence: vi.fn(),
    createSentence: vi.fn(),
    saveSentence: vi.fn(),
    equivalentCatalog: vi
      .fn()
      .mockResolvedValue({ registers: [], domains: [] }),
    list: vi.fn(),
    inboundReferences: vi.fn(),
    workspaceEntry: vi.fn().mockResolvedValue({
      id: entryId,
      headword: "flat",
      target_language: "en",
      kind: "word",
      owner_id: accountId,
      revision: 1,
      lifecycle_revision: 1,
      status: "draft",
      updated_at: entry.updated_at,
      created_at: entry.updated_at,
      created_by_name: "编辑",
      updated_by_name: "编辑",
      part_of_speech: ["noun"],
      gloss: "公寓",
      forms: [],
      annotation: null,
      annotation_revision: 1,
      annotation_visible: false
    }),
    stats: vi.fn().mockResolvedValue({ total: 0, today: 0, month: 0 }),
    creators: vi.fn().mockResolvedValue([]),
    updaters: vi.fn().mockResolvedValue([]),
    command: vi.fn(),
    annotation: vi.fn(),
    workspaceList: vi.fn().mockResolvedValue({
      items: [],
      pagination: { total: 0, page: 1, page_size: 20, total_pages: 0 }
    }),
    generate: vi.fn(),
    generationCandidates: vi.fn(),
    refreshDictionaryReference: vi.fn(),
    capabilities: vi.fn().mockResolvedValue(caps),
    draftSchema: vi.fn().mockResolvedValue({
      draft_schema_version: 1,
      supported_draft_schema_versions: [1]
    }),
    get: vi.fn().mockResolvedValue(structuredClone(entry)),
    detect: vi.fn(),
    matchEntries: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    view: vi.fn()
  } satisfies LexiconNextRequests;
}

function mount(
  requests: LexiconNextRequests,
  targetLocale: "en-GB" | "en-US" = "en-GB",
  step = "meanings"
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false }
    }
  });
  detachCaches.push(bindAdminAuthorizationCache(useAuthStore, queryClient));
  const router = createMemoryRouter(
    [
      {
        path: "/lexicon-next/:entryId?",
        element: <LexiconNextPage requests={requests} />
      }
    ],
    {
      initialEntries: [
        `/lexicon-next/${entryId}?target_locale=${targetLocale}&medium_locale=zh-Hans&step=${step}`
      ]
    }
  );
  const view = render(
    <InterfaceI18nProvider resources={adminShellResources}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  return { ...view, router };
}

async function openProperties(scope: ReturnType<typeof within> = screen) {
  fireEvent.click(await scope.findByRole("button", { name: "更多属性" }));
}

async function resetDraftStore() {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(dbName);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    // 关闭中的连接会暂时阻塞删除，等待最终结果，持续阻塞由测试钩子超时兜底。
  });
}

describe("LexiconNext 与真实 IndexedDB 草稿存储联动", () => {
  beforeEach(async () => {
    await resetDraftStore();
    useAuthStore.setState({
      profile: {
        id: accountId,
        phone: "test-only",
        display_name: "编辑",
        role: "admin",
        permission_version: 1,
        catalog_version: "test",
        permissions: ["words.access", "words.create", "words.edit"],
        preferences: { dialect: "uk" }
      }
    });
    vi.spyOn(profileApi, "profile").mockImplementation(async () =>
      structuredClone(useAuthStore.getState().profile!)
    );
  });

  afterEach(async () => {
    cleanup();
    audioFlags.preview = false;
    detachCaches.splice(0).forEach((detach) => detach());
    await resetDraftStore();
    vi.restoreAllMocks();
  });

  it.each(["归档", "无编辑权限"])(
    "%s的词形详情可播放已保存的读音，且不能修改",
    async (reason) => {
      audioFlags.preview = true;
      const api = requests();
      api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
      if (reason === "归档") {
        api.workspaceEntry.mockResolvedValue({
          ...((await api.workspaceEntry()) as object),
          status: "archived"
        });
      } else {
        const profile = useAuthStore.getState().profile!;
        useAuthStore.setState({
          profile: { ...profile, permissions: ["words.access"] }
        });
      }
      const assetId = "00000000-0000-4000-8000-000000000019";
      const legacyAssetId = "00000000-0000-4000-8000-000000000020";
      const form = commonFormFixture({
        spelling: "flat",
        pronunciations: [
          pronunciationFixture({
            audio_assets: [
              {
                id: assetId,
                locale: "en-GB",
                gender: "female",
                content_type: "audio/mpeg",
                size_bytes: 1024,
                original_name: "flat.mp3",
                created_at: entry.updated_at,
                is_default: true
              }
            ]
          }),
          pronunciationFixture({
            id: "00000000-0000-4000-8000-000000000021",
            voice_profile: {
              voices: [
                {
                  voice_id: "en-gb-sonia",
                  locale: "en-GB",
                  enabled: true,
                  rate_percent: 0,
                  audio_asset_id: legacyAssetId
                }
              ]
            },
            synthesis: {
              alphabet: "ipa",
              ipa: "",
              ups: "",
              use_spelling: false,
              uk: {
                source: "ipa",
                ipa: "flæt",
                ups: "F L AE T",
                ups_words: [{ text: "flat", phoneme: "F L AE T" }]
              }
            }
          })
        ]
      });
      api.get.mockResolvedValue({
        ...entry,
        draft: {
          ...entry.draft,
          form_editor: applyFormsStructure(
            emptyFormEditor(),
            formsFixture({ forms: [form] })
          )
        }
      });
      const resolveAudio = vi
        .spyOn(adminVoicePreviewAdapter, "resolveAudio")
        .mockResolvedValue({
          audioUrl: "/test-flat.mp3",
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          cached: true
        });
      const synthesize = vi
        .spyOn(adminVoicePreviewAdapter, "synthesize")
        .mockRejectedValue(new Error("只读播放不得请求合成"));
      const playAudio = vi
        .spyOn(HTMLMediaElement.prototype, "play")
        .mockResolvedValue();
      vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(
        () => {}
      );
      mount(api, "en-GB", "forms");
      fireEvent.click(
        await screen.findByRole("button", { name: "打开原形编辑器" })
      );
      const dialog = within(
        await screen.findByRole("dialog", { name: "flat · 原形内容设置" })
      );
      const play = dialog.getByRole("button", {
        name: "第 1 条发音 英式 上传音频 最终读音 播放语音"
      });
      expect(play).toBeEnabled();
      fireEvent.click(play);
      await waitFor(() => expect(playAudio).toHaveBeenCalledOnce());
      expect(resolveAudio).toHaveBeenCalledWith(assetId, expect.anything());
      expect(synthesize).not.toHaveBeenCalled();
      expect(
        dialog.getByRole("button", {
          name: "第 1 条发音 美式 词形拼写 最终读音 播放语音"
        })
      ).toBeDisabled();
      fireEvent.click(
        dialog.getByRole("button", { name: "展开第 1 条发音的 UPS" })
      );
      expect(
        dialog.getByRole("textbox", {
          name: "第 1 条发音的英式 Azure UPS"
        })
      ).toBeDisabled();
      fireEvent.click(
        dialog.getByRole("button", { name: "展开第 2 条发音的 UPS" })
      );
      const legacyIpa = dialog.getByRole("button", {
        name: "第 2 条发音 英式 Azure IPA 最终读音 播放语音"
      });
      expect(legacyIpa).toBeEnabled();
      expect(
        dialog.getByRole("button", {
          name: "第 2 条发音 英式 Azure UPS 最终读音 播放语音"
        })
      ).toBeDisabled();
      fireEvent.click(legacyIpa);
      await waitFor(() =>
        expect(resolveAudio).toHaveBeenLastCalledWith(
          legacyAssetId,
          expect.anything()
        )
      );
      expect(synthesize).not.toHaveBeenCalled();
      for (const radio of dialog.getAllByRole("radio", {
        name: "英式 词形拼写"
      }))
        expect(radio).toBeDisabled();
      expect(
        dialog.getByRole("switch", { name: "词形不规则变化" })
      ).toBeDisabled();
      expect(
        dialog.getByRole("button", { name: "删除第 1 条发音" })
      ).toBeDisabled();
      expect(
        dialog.getAllByRole("button", {
          name: "从字典音标填入实际发音"
        })[0]
      ).toBeDisabled();
      expect(
        dialog.queryByRole("button", { name: "保存草稿" })
      ).not.toBeInTheDocument();
      fireEvent.click(dialog.getByRole("button", { name: "关闭词形内容设置" }));
      expect(screen.queryByText("词形内容尚未保存")).not.toBeInTheDocument();
      expect(api.save).not.toHaveBeenCalled();
    },
    15_000
  );

  it.each(["关闭按钮", "Escape", "面包屑"])(
    "归档词形用%s可直接返回列表",
    async (exit) => {
      const api = requests();
      api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
      api.workspaceEntry.mockResolvedValue({
        ...((await api.workspaceEntry()) as object),
        status: "archived"
      });
      api.get.mockResolvedValue({
        ...entry,
        draft: {
          ...entry.draft,
          form_editor: applyFormsStructure(
            emptyFormEditor(),
            formsFixture({ forms: [commonFormFixture({ spelling: "flat" })] })
          )
        }
      });
      const { router } = mount(api, "en-GB", "forms");
      await screen.findByText(/此词条已归档/);
      const trigger = screen.getByRole("button", { name: "打开原形编辑器" });
      trigger.focus();
      fireEvent.click(trigger);
      const dialog = await screen.findByRole("dialog", {
        name: "flat · 原形内容设置"
      });
      expect(
        within(dialog).getByRole("textbox", { name: "词形英美通用拼写" })
      ).toHaveValue("flat");
      expect(
        within(dialog).queryByRole("button", { name: "保存草稿" })
      ).not.toBeInTheDocument();
      expect(
        within(dialog).queryByRole("button", { name: "新增标签" })
      ).not.toBeInTheDocument();
      const close = within(dialog).getByRole("button", {
        name: "关闭词形内容设置"
      });
      expect(close).toBeEnabled();
      if (exit === "面包屑") {
        expect(
          window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
        ).toBe(true);
      } else {
        if (exit === "Escape") fireEvent.keyDown(close, { key: "Escape" });
        else fireEvent.click(close);
        expect(dialog).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
      }
      fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
      await waitFor(() =>
        expect(router.state.location.pathname).toBe("/lexicon-next")
      );
      expect(screen.queryByText("有未保存修改")).not.toBeInTheDocument();
      expect(api.save).not.toHaveBeenCalled();
    }
  );

  it.each([
    ["断开", new TypeError("Failed to fetch")],
    ["超时", new RequestTimeoutError("PUT")]
  ])("保存请求%s时保留输入并用原版本重试", async (_kind, error) => {
    const api = requests();
    api.capabilities.mockResolvedValue({ ...caps, definition_details: true });
    api.save
      .mockRejectedValueOnce(error)
      .mockImplementationOnce(async (_id, payload) => ({
        ...entry,
        revision: 2,
        draft: payload.draft
      }));
    const view = mount(api);
    fireEvent.click(
      await screen.findByRole("button", { name: "添加中文释义" })
    );
    const input = screen.getByRole("textbox", { name: "中文释义 1" });
    fireEvent.change(input, { target: { value: "雨后路面上的一小摊水" } });
    fireEvent.click(screen.getByRole("button", { name: "保存完整草稿" }));
    const alert = await screen.findByText(/草稿保存结果未确认，修改已保留/);
    expect(input).toHaveValue("雨后路面上的一小摊水");
    const retry = within(
      alert.closest('[role="alert"]') as HTMLElement
    ).getByRole("button", { name: "重试保存" });
    fireEvent.click(retry);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    expect(api.save.mock.calls[0]).toEqual(api.save.mock.calls[1]);
    expect(api.save.mock.calls[1]?.[1].expected_revision).toBe(1);
    await waitFor(() => expect(alert).not.toBeInTheDocument());
    const saved = await api.save.mock.results[1]!.value;
    api.get.mockResolvedValue(saved);
    view.unmount();
    mount(api);
    expect(
      await screen.findByRole("textbox", { name: "中文释义 1" })
    ).toHaveValue("雨后路面上的一小摊水");
  });

  it.each(["保存草稿", "保存并离开"])(
    "词形弹窗%s失败时在当前弹窗保留音标和重试入口",
    async (applyAction) => {
      const api = requests();
      api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
      api.get.mockResolvedValue({
        ...entry,
        draft: {
          ...entry.draft,
          form_editor: applyFormsStructure(
            emptyFormEditor(),
            formsFixture({ forms: [commonFormFixture({ spelling: "flat" })] })
          )
        }
      });
      api.save
        .mockRejectedValueOnce(new TypeError("Load failed"))
        .mockImplementationOnce(async (_id, payload) => ({
          ...entry,
          revision: 2,
          draft: payload.draft
        }));
      mount(api, "en-GB", "forms");
      fireEvent.click(
        await screen.findByRole("button", { name: "编辑原形内容" })
      );
      const dialog = await screen.findByRole("dialog", {
        name: "flat · 原形内容设置"
      });
      const phonetic = within(dialog).getByRole("textbox", {
        name: "第 1 条发音的字典音标"
      });
      fireEvent.change(phonetic, { target: { value: "flæt" } });
      expect(phonetic).toHaveValue("flæt");
      let activeDialog = dialog;
      if (applyAction === "保存并离开") {
        fireEvent.click(
          within(dialog).getByRole("button", { name: "关闭词形内容设置" })
        );
        activeDialog = (await screen.findByText("词形内容尚未保存")).closest(
          '[role="dialog"]'
        ) as HTMLElement;
      }
      fireEvent.click(
        within(activeDialog).getByRole("button", { name: applyAction })
      );
      const retry = await within(activeDialog).findByRole("button", {
        name: "重试保存"
      });
      expect(within(activeDialog).getByRole("alert")).toHaveTextContent(
        "草稿保存结果未确认，修改已保留"
      );
      expect(phonetic).toHaveValue("flæt");
      fireEvent.click(retry);
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
      expect(activeDialog).not.toBeInTheDocument();
      expect(api.save).toHaveBeenCalledTimes(2);
      expect(api.save.mock.calls[0]).toEqual(api.save.mock.calls[1]);
    }
  );

  it("空解释已经备份后继续输入，重开可恢复最新正文", async () => {
    const api = requests();
    api.capabilities.mockResolvedValue({ ...caps, definition_details: true });
    api.get.mockResolvedValue({ ...entry, sentence_resources: [] });
    const key = {
      account_id: accountId,
      entry_id: entryId,
      target_locale: "en-GB",
      medium_locale: "zh-Hans"
    };
    const text = "自动备份之后补写的解释";
    const first = mount(api);
    fireEvent.click(
      await screen.findByRole("button", { name: "添加中文释义" })
    );
    await waitFor(async () => {
      const stored = await localDraftStore.readNextLocalDraft(key);
      expect(stored?.draft.meanings[0]?.definitions).toEqual([
        expect.objectContaining({ locale: "zh-Hans", text: "" })
      ]);
    });

    fireEvent.change(screen.getByRole("textbox", { name: "中文释义 1" }), {
      target: { value: text }
    });
    await waitFor(async () => {
      const stored = await localDraftStore.readNextLocalDraft(key);
      expect(stored?.draft.meanings[0]?.definitions[0]?.text).toBe(text);
    });
    first.unmount();

    mount(api);
    fireEvent.click(
      await screen.findByRole("button", { name: "恢复本地草稿" })
    );
    expect(screen.getByRole("textbox", { name: "中文释义 1" })).toHaveValue(
      text
    );
    expect(api.save).not.toHaveBeenCalled();
  });

  it.each([
    { label: "恢复草稿时保留新版例句", restore: true, serverRevision: 4 },
    { label: "放弃草稿时保留新版例句", restore: false, serverRevision: 4 },
    {
      label: "重开后例句再次更新仍可保存释义",
      restore: true,
      serverRevision: 5
    }
  ])("草稿恢复回归：$label", async ({ restore, serverRevision }) => {
    const api = requests();
    api.capabilities.mockResolvedValue({
      ...caps,
      definition_details: true,
      sentences: true,
      sentence_details: true,
      sentence_drafts: true
    });
    const profile = useAuthStore.getState().profile!;
    useAuthStore.setState({
      profile: {
        ...profile,
        permissions: [
          ...profile.permissions,
          "sentences.access",
          "sentences.edit"
        ]
      }
    });
    const sentenceId = "00000000-0000-4000-8000-000000000010";
    const variantId = "00000000-0000-4000-8000-000000000011";
    const oldText = "The old sentence stayed in the backup.";
    const newText = "The sentence was updated independently.";
    const variant = (text: string) => ({
      id: variantId,
      locale: "en-GB",
      level: "A1" as const,
      content: { version: 2 as const, text, annotations: [] },
      translations: []
    });
    const sentence: NonNullable<NextEntry["sentence_resources"]>[number] = {
      id: sentenceId,
      owner_id: accountId,
      target_language: "en",
      revision: 3,
      reference_count: 1,
      updated_at: entry.updated_at,
      draft: { schema_version: 1, variants: [variant(oldText)] }
    };
    const linkedEntry: NextEntry = {
      ...entry,
      draft: {
        ...entry.draft,
        meanings: entry.draft.meanings.map((meaning) => ({
          ...meaning,
          sentence_ids: [sentenceId]
        }))
      },
      sentence_resources: [sentence]
    };
    api.get.mockResolvedValue(linkedEntry);
    const first = mount(api);
    const editDefinition = async () => {
      fireEvent.click(
        await screen.findByRole("button", { name: "添加中文释义" })
      );
      fireEvent.change(screen.getByRole("textbox", { name: "中文释义 1" }), {
        target: { value: "只改释义" }
      });
    };
    await editDefinition();
    await waitFor(async () => {
      const stored = await localDraftStore.readNextLocalDraft({
        account_id: accountId,
        entry_id: entryId,
        target_locale: "en-GB",
        medium_locale: "zh-Hans"
      });
      expect(stored?.draft.meanings[0]?.definitions[0]?.text).toBe("只改释义");
      expect(stored?.sentence_resources[0]).toMatchObject({
        revision: 3,
        draft: { variants: [variant(oldText)] }
      });
    });
    first.unmount();

    const current = {
      ...sentence,
      revision: 4,
      draft: { ...sentence.draft, variants: [variant(newText)] }
    };
    let storedSentence = { ...current, revision: serverRevision };
    api.get.mockResolvedValue({
      ...linkedEntry,
      sentence_resources: [current]
    });
    api.save.mockImplementation(async (_id, input) => {
      const change = input.sentence_changes?.[0];
      if (change) {
        if (change.expected_revision !== storedSentence.revision) {
          throw new HttpError(
            409,
            "例句已更新，所有修改均未保存",
            [],
            "revision_conflict"
          );
        }
        storedSentence = {
          ...storedSentence,
          revision: storedSentence.revision + 1,
          draft: { ...storedSentence.draft, variants: [change.variant] }
        };
      }
      return {
        ...linkedEntry,
        revision: linkedEntry.revision + 1,
        draft: input.draft,
        sentence_resources: [storedSentence]
      };
    });
    mount(api);
    await screen.findByText("发现未提交的本地草稿", {}, { timeout: 5000 });
    fireEvent.click(
      screen.getByRole("button", {
        name: restore ? "恢复本地草稿" : "放弃本地草稿"
      })
    );
    if (!restore) await editDefinition();
    expect(api.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "保存完整草稿" }));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const input = api.save.mock.calls[0]![1];
    expect(input.expected_revision).toBe(1);
    expect(input.draft.meanings[0]?.definitions[0]?.text).toBe("只改释义");
    expect(input.sentence_changes).toBeUndefined();
    expect(storedSentence.draft.variants[0]?.content.text).toBe(newText);
  });

  it("选择继续编辑后保留方言配对修改，意外离开后仍可恢复", async () => {
    const api = requests();
    const first = mount(api);
    await openProperties();

    fireEvent.click(screen.getByRole("button", { name: "解除配对" }));
    await waitFor(async () => {
      const stored = await localDraftStore.readNextLocalDraft({
        account_id: accountId,
        entry_id: entryId,
        target_locale: "en-GB",
        medium_locale: "zh-Hans"
      });
      expect(stored?.edited_pairs[meaningId]).toMatchObject({
        usage: "en-GB",
        paired: false,
        target: null
      });
    });
    fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
    fireEvent.click(await screen.findByRole("button", { name: "继续编辑" }));
    expect(screen.getByRole("button", { name: "选择对应词义" })).toBeEnabled();
    first.unmount();

    const second = mount(api);
    await screen.findByText("发现未提交的本地草稿");
    fireEvent.click(screen.getByRole("button", { name: "恢复本地草稿" }));
    await openProperties();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "选择对应词义" })
      ).toBeEnabled();
      expect(
        screen.queryByRole("button", { name: "解除配对" })
      ).not.toBeInTheDocument();
    });
    second.unmount();
  });

  it.each(["已落盘", "等待写入"] as const)(
    "本地草稿%s时放弃空变化组并离开，重开直接使用服务端版本",
    async (timing) => {
      const key = {
        account_id: accountId,
        entry_id: entryId,
        target_locale: "en-GB",
        medium_locale: "zh-Hans"
      };
      const api = requests();
      const formEditor = applyFormsStructure(
        emptyFormEditor(),
        formsFixture({ forms: [commonFormFixture({ spelling: "flat" })] })
      );
      if (!isSharedForms(formEditor))
        throw new Error("Expected shared fixture");
      api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
      api.get.mockResolvedValue({
        ...entry,
        draft: { ...entry.draft, form_editor: formEditor }
      });
      const read = vi.spyOn(localDraftStore, "readNextLocalDraft");
      const write = vi.spyOn(localDraftStore, "writeNextLocalDraft");
      const discard = vi.spyOn(localDraftStore, "discardEditedLocalDraft");
      const { router } = mount(api, "en-GB", "forms");
      const addGroup = await screen.findByRole("button", {
        name: "新增名词变化组"
      });
      await act(async () => {
        await read.mock.results[0]!.value;
      });
      try {
        if (timing === "等待写入")
          vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        fireEvent.click(addGroup);
        expect(
          screen.getByRole("button", { name: "为第 2 组增加词形" })
        ).toBeEnabled();
        if (timing === "已落盘") {
          await waitFor(async () => {
            const stored = await localDraftStore.readNextLocalDraft(key);
            expect(
              stored?.draft.form_editor?.pos[0]?.form_groups[1]?.members
            ).toEqual([]);
          });
        }
        fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
        if (timing === "等待写入") expect(write).not.toHaveBeenCalled();
        await act(async () => {
          fireEvent.click(
            screen.getByRole("button", { name: "放弃修改并离开" })
          );
          if (timing === "等待写入") {
            await vi.advanceTimersByTimeAsync(600);
          } else {
            expect(discard).toHaveBeenCalledOnce();
            await discard.mock.results[0]!.value;
          }
        });
      } finally {
        vi.useRealTimers();
      }
      await screen.findByText("智能词库", { selector: "h1" });
      if (timing === "等待写入") expect(write).not.toHaveBeenCalled();
      read.mockClear();
      await act(() => router.navigate(-1));
      await screen.findByRole("button", { name: "新增名词变化组" });
      await act(async () => {
        await read.mock.results[0]!.value;
      });
      expect(
        screen.queryByText("发现未提交的本地草稿")
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "新增名词变化组" })
      ).toBeEnabled();
      expect(
        screen.queryByRole("button", { name: "为第 2 组增加词形" })
      ).toBeNull();
      await expect(
        localDraftStore.readNextLocalDraft(key)
      ).resolves.toBeUndefined();
      expect(api.save).not.toHaveBeenCalled();
    }
  );

  it("一个标签页放弃后，另一个标签页后来写入的同词条备份仍可恢复", async () => {
    const api = requests();
    const key = {
      account_id: accountId,
      entry_id: entryId,
      target_locale: "en-GB",
      medium_locale: "zh-Hans"
    };
    const first = mount(api);
    const second = mount(api);
    const a = within(first.container);
    const b = within(second.container);
    await openProperties(a);
    await openProperties(b);
    fireEvent.click(a.getByRole("button", { name: "解除配对" }));
    const firstSnapshot = await waitFor(async () => {
      const snapshot = await localDraftStore.readNextLocalDraft(key);
      expect(snapshot?.edited_pairs[meaningId]?.paired).toBe(false);
      return snapshot!;
    });
    fireEvent.click(b.getByRole("button", { name: "解除配对" }));
    const secondSnapshot = await waitFor(async () => {
      const snapshot = await localDraftStore.readNextLocalDraft(key);
      expect(snapshot?.updated_at).toBeDefined();
      expect(snapshot?.updated_at).not.toBe(firstSnapshot.updated_at);
      return snapshot!;
    });
    fireEvent.click(a.getByRole("link", { name: "智能词库" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "放弃修改并离开" })
    );
    await a.findByText("智能词库", { selector: "h1" });
    second.unmount();
    await expect(localDraftStore.readNextLocalDraft(key)).resolves.toEqual(
      secondSnapshot
    );
  });

  it("恢复旧格式备份后立即放弃会删除已恢复的快照", async () => {
    const key = {
      account_id: accountId,
      entry_id: entryId,
      target_locale: "en-GB",
      medium_locale: "zh-Hans"
    };
    await localDraftStore.writeNextLocalDraft(key, {
      ...key,
      snapshot_version: 1,
      draft_schema_version: 1,
      base_revision: 1,
      draft: { ...entry.draft, headword: "restored-flat" },
      edited_pairs: {},
      sentence_resources: [],
      updated_at: entry.updated_at
    });
    const write = vi.spyOn(localDraftStore, "writeNextLocalDraft");
    mount(requests());
    await screen.findByText("发现未提交的本地草稿");
    fireEvent.click(screen.getByRole("button", { name: "恢复本地草稿" }));
    fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
    fireEvent.click(screen.getByRole("button", { name: "放弃修改并离开" }));
    await screen.findByText("智能词库", { selector: "h1" });
    expect(write).not.toHaveBeenCalled();
    await expect(
      localDraftStore.readNextLocalDraft(key)
    ).resolves.toBeUndefined();
  });

  it("清除事务中止时留在编辑器，允许重试放弃", async () => {
    const api = requests();
    const { router } = mount(api);
    await openProperties();
    fireEvent.click(screen.getByRole("button", { name: "解除配对" }));
    const key = {
      account_id: accountId,
      entry_id: entryId,
      target_locale: "en-GB",
      medium_locale: "zh-Hans"
    };
    await waitFor(async () =>
      expect(
        (await localDraftStore.readNextLocalDraft(key))?.edited_pairs[meaningId]
          ?.paired
      ).toBe(false)
    );
    const remove = IDBObjectStore.prototype.delete;
    vi.spyOn(IDBObjectStore.prototype, "delete").mockImplementationOnce(
      function (this: IDBObjectStore, key) {
        const request = remove.call(this, key);
        request.addEventListener("success", () => this.transaction.abort());
        return request;
      }
    );
    fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
    const discard = screen.getByRole("button", { name: "放弃修改并离开" });
    fireEvent.click(discard);
    await screen.findByText("无法清除本地草稿，请重试。");
    expect(router.state.location.pathname).toBe(`/lexicon-next/${entryId}`);
    expect(
      (await localDraftStore.readNextLocalDraft(key))?.edited_pairs[meaningId]
        ?.paired
    ).toBe(false);
    fireEvent.click(discard);
    await screen.findByText("智能词库", { selector: "h1" });
    await expect(
      localDraftStore.readNextLocalDraft(key)
    ).resolves.toBeUndefined();
  });

  it("读取本地草稿失败时仍可继续编辑", async () => {
    const read = vi
      .spyOn(localDraftStore, "readNextLocalDraft")
      .mockRejectedValue(new Error("indexedDB unavailable"));
    const api = requests();
    mount(api);

    await openProperties();
    await expect(
      screen.findByRole("button", { name: "解除配对" })
    ).resolves.toBeTruthy();
    await waitFor(() => expect(read).toHaveBeenCalledOnce());
    expect(screen.queryByText("发现未提交的本地草稿")).not.toBeInTheDocument();
  });

  it("写入本地草稿失败时仍可继续编辑配对字段", async () => {
    vi.spyOn(localDraftStore, "readNextLocalDraft").mockResolvedValue(
      undefined
    );
    const write = vi
      .spyOn(localDraftStore, "writeNextLocalDraft")
      .mockRejectedValue(new Error("quota exceeded"));
    const api = requests();
    mount(api);

    await openProperties();
    fireEvent.click(screen.getByRole("button", { name: "解除配对" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "选择对应词义" })).toBeEnabled()
    );
    await waitFor(() => expect(write).toHaveBeenCalledOnce());
  });

  it("同一账号重登后保存遇到版本冲突时直接保留表单输入", async () => {
    const api = requests();
    api.save.mockRejectedValue(new HttpError(409, "revision conflict"));
    const view = mount(api);
    try {
      await openProperties();
      fireEvent.click(screen.getByRole("button", { name: "解除配对" }));
      const save = screen.getByRole("button", { name: "保存完整草稿" });
      expect(save).toBeEnabled();
      act(() => {
        tokens.setAccessToken("test-session-after-reauthentication");
        useAuthStore.getState().setProfile(useAuthStore.getState().profile);
      });
      fireEvent.click(save);

      await screen.findByRole("button", { name: "比较服务器版本" });
      expect(
        screen.getByRole("button", { name: "选择对应词义" })
      ).toBeEnabled();
      expect(screen.queryByRole("button", { name: "恢复本地草稿" })).toBeNull();
    } finally {
      view.unmount();
      tokens.setAccessToken(null);
    }
  });

  it("同一账号重登后打开未指定语言的链接，先等账号偏好再显示编辑器", async () => {
    const view = mount(requests());
    try {
      await openProperties();
      const profile = useAuthStore.getState().profile!;
      let finishRead!: () => void;
      const pending = new Promise<typeof profile>((resolve) => {
        finishRead = () => resolve(profile);
      });
      vi.mocked(profileApi.profile).mockReturnValue(pending);
      act(() => tokens.setAccessToken("test-session-after-reauthentication"));
      await act(() => view.router.navigate(`/lexicon-next/${entryId}`));
      expect(
        screen.queryByTestId("lexicon-next-editor")
      ).not.toBeInTheDocument();
      await act(finishRead);
      await screen.findByTestId("lexicon-next-editor");
    } finally {
      view.unmount();
      tokens.setAccessToken(null);
    }
  });

  it("本地配对草稿遇到 409 后保留本地内容并用新版本继续保存", async () => {
    const api = requests();
    const remote = {
      ...structuredClone(entry),
      revision: 2,
      draft: { ...entry.draft, headword: "remote-flat" }
    };
    api.get
      .mockResolvedValueOnce(structuredClone(entry))
      .mockResolvedValue(remote);
    api.save
      .mockRejectedValueOnce(
        new HttpError(409, "revision conflict", [], "revision_conflict", {
          type: "urn:tsz:problem:revision_conflict",
          title: "Revision conflict",
          status: 409,
          detail: "revision conflict",
          code: "revision_conflict",
          field: "expected_revision"
        })
      )
      .mockResolvedValue({ ...remote, revision: 3 });
    mount(api);

    await openProperties();
    fireEvent.click(screen.getByRole("button", { name: "解除配对" }));
    await waitFor(async () => {
      const stored = await localDraftStore.readNextLocalDraft({
        account_id: accountId,
        entry_id: entryId,
        target_locale: "en-GB",
        medium_locale: "zh-Hans"
      });
      expect(stored?.edited_pairs[meaningId]?.paired).toBe(false);
    });

    fireEvent.click(screen.getByRole("button", { name: "保存完整草稿" }));
    await screen.findByText("服务器版本已更新。本地草稿已保留，请先比较版本。");
    fireEvent.click(screen.getByRole("button", { name: "比较服务器版本" }));
    await screen.findByText("服务器 · 版本 2");
    fireEvent.click(
      screen.getByRole("button", { name: "保留本地草稿并继续保存" })
    );
    await screen.findByRole("button", { name: "保留本地并继续" });
    fireEvent.click(screen.getByRole("button", { name: "保留本地并继续" }));
    fireEvent.click(screen.getByRole("button", { name: "保存完整草稿" }));

    await waitFor(() => {
      expect(api.save).toHaveBeenCalledTimes(2);
      expect(api.save.mock.calls[1]![1].expected_revision).toBe(2);
      expect(api.save.mock.calls[1]![1].draft.headword).toBe("flat");
      expect(api.save.mock.calls[1]![1].dialect_changes).toEqual([
        {
          meaning_id: meaningId,
          usage: "en-GB",
          no_equivalent: false,
          note: "",
          target: null,
          previous_target_revision: 1
        }
      ]);
    });
    await waitFor(async () => {
      await expect(
        localDraftStore.readNextLocalDraft({
          account_id: accountId,
          entry_id: entryId,
          target_locale: "en-GB",
          medium_locale: "zh-Hans"
        })
      ).resolves.toBeUndefined();
    });
  });

  it.each([
    {
      name: "新版配音推荐冲突",
      detail: "fixture detail in another language",
      reason: "speech_recommendation_changed",
      recovery: /重新解析并生成音频/
    },
    {
      name: "旧版配音推荐冲突",
      detail: "有效推荐已变化，请重新解析并生成音频",
      recovery: /重新解析并生成音频/
    },
    {
      name: "旧版拓展词引用冲突",
      detail: "词条或词义仍被其他词条的拓展词引用，请先解除关联",
      recovery: /请先解除关联/
    }
  ])(
    "$name 显示对应处理说明并保留草稿，允许用同一版本重试",
    async ({ detail, reason, recovery }) => {
      const api = requests();
      const meta = reason ? { code: reason } : undefined;
      api.save
        .mockRejectedValueOnce(
          new HttpError(409, detail, [], "revision_conflict", [], meta, {
            type: "urn:tsz:problem:revision_conflict",
            title: "Revision conflict",
            status: 409,
            detail,
            code: "revision_conflict",
            ...(meta && { meta })
          })
        )
        .mockResolvedValue({ ...entry, revision: 2 });
      mount(api);

      await openProperties();
      fireEvent.click(screen.getByRole("button", { name: "解除配对" }));
      const save = screen.getByRole("button", { name: "保存完整草稿" });
      fireEvent.click(save);

      expect(await screen.findByText(recovery)).toHaveTextContent(
        "本地草稿已保留"
      );
      expect(
        screen.queryByRole("button", { name: "比较服务器版本" })
      ).toBeNull();
      expect(save).toBeEnabled();
      expect(
        screen.getByRole("button", { name: "选择对应词义" })
      ).toBeEnabled();
      expect(api.get).toHaveBeenCalledOnce();
      fireEvent.click(save);

      await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
      expect(api.save.mock.calls[1]![1]).toMatchObject({
        expected_revision: 1,
        dialect_changes: [
          expect.objectContaining({ meaning_id: meaningId, target: null })
        ]
      });
      await screen.findByText("草稿已保存");
    }
  );

  it("恢复基于旧版本的本地草稿后要求比较并继续保存", async () => {
    const api = requests();
    const remote = {
      ...structuredClone(entry),
      revision: 2,
      draft: { ...entry.draft, headword: "remote-flat" }
    };
    api.get.mockResolvedValue(remote);
    api.save.mockResolvedValue({ ...remote, revision: 3 });
    await localDraftStore.writeNextLocalDraft(
      {
        account_id: accountId,
        entry_id: entryId,
        target_locale: "en-GB",
        medium_locale: "zh-Hans"
      },
      {
        snapshot_version: 1,
        account_id: accountId,
        entry_id: entryId,
        target_locale: "en-GB",
        medium_locale: "zh-Hans",
        base_revision: 1,
        draft_schema_version: 1,
        draft: { ...entry.draft, headword: "local-flat" },
        edited_pairs: {
          [meaningId]: {
            meaning_id: meaningId,
            usage: "en-GB",
            paired: false,
            no_equivalent: false,
            note: "",
            target: null
          }
        },
        sentence_resources: [],
        updated_at: "2026-11-18T00:00:00.000Z"
      } satisfies localDraftStore.NextLocalDraftSnapshot
    );
    mount(api);

    await screen.findByText("发现基于版本 1 的本地草稿");
    fireEvent.click(screen.getByRole("button", { name: "恢复本地草稿" }));
    await screen.findByText(
      "本地草稿基于版本 1，服务器当前为版本 2，请先比较版本。"
    );
    expect(screen.getByRole("button", { name: "保存完整草稿" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "比较服务器版本" }));
    for (const title of ["服务器 · 版本 2", "本地草稿 · 基于版本 1"]) {
      const summary = await screen.findByText(title, { selector: "summary" });
      expect(summary).toBeVisible();
      expect(summary.closest("details")).toHaveAttribute("open");
    }
    fireEvent.click(
      screen.getByRole("button", { name: "保留本地草稿并继续保存" })
    );
    await screen.findByRole("button", { name: "保留本地并继续" });
    fireEvent.click(screen.getByRole("button", { name: "保留本地并继续" }));
    fireEvent.click(screen.getByRole("button", { name: "保存完整草稿" }));
    await waitFor(() => {
      expect(api.save).toHaveBeenCalledWith(
        entryId,
        expect.objectContaining({
          expected_revision: 2,
          draft: expect.objectContaining({ headword: "local-flat" }),
          dialect_changes: [
            expect.objectContaining({ meaning_id: meaningId, target: null })
          ]
        })
      );
    });
    await waitFor(async () => {
      await expect(
        localDraftStore.readNextLocalDraft({
          account_id: accountId,
          entry_id: entryId,
          target_locale: "en-GB",
          medium_locale: "zh-Hans"
        })
      ).resolves.toBeUndefined();
    });
  });

  it("确认切换后立即刷新可恢复未保存修改，切换本身不保存到服务器", async () => {
    const api = requests();
    const first = mount(api);
    await openProperties();
    fireEvent.click(screen.getByRole("button", { name: "解除配对" }));
    await act(() =>
      first.router.navigate(
        `/lexicon-next/${entryId}?target_locale=en-US&medium_locale=zh-Hans&step=meanings`
      )
    );
    const confirm = await screen.findByRole("button", {
      name: "保留草稿并切换"
    });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(first.router.state.location.search).toContain(
        "target_locale=en-US"
      )
    );
    expect(screen.queryByText("发现未提交的本地草稿")).toBeNull();
    first.unmount();
    const key = {
      account_id: accountId,
      entry_id: entryId,
      target_locale: "en-US",
      medium_locale: "zh-Hans"
    };
    expect(
      (await localDraftStore.readNextLocalDraft(key))?.edited_pairs[meaningId]
    ).toMatchObject({ paired: false });
    mount(api, "en-US");
    fireEvent.click(
      await screen.findByRole(
        "button",
        { name: "恢复本地草稿" },
        { timeout: 5000 }
      )
    );
    expect(api.save).not.toHaveBeenCalled();
    api.save.mockResolvedValue({ ...entry, revision: 2 });
    fireEvent.click(screen.getByRole("button", { name: "保存完整草稿" }));
    await screen.findByText("草稿已保存");
    expect(api.save.mock.calls[0]![1]).toMatchObject({
      expected_revision: 1,
      dialect_changes: [
        expect.objectContaining({ meaning_id: meaningId, target: null })
      ]
    });
    for (const target_locale of ["en-GB", "en-US"]) {
      await waitFor(async () =>
        expect(
          await localDraftStore.readNextLocalDraft({ ...key, target_locale })
        ).toBeUndefined()
      );
    }
  });

  it("放弃目标变体的独立备份后，保存原稿不会留下来源变体的旧备份", async () => {
    const api = requests();
    const key = {
      account_id: accountId,
      entry_id: entryId,
      target_locale: "en-US",
      medium_locale: "zh-Hans"
    };
    await localDraftStore.writeNextLocalDraft(key, {
      ...key,
      snapshot_version: 1,
      base_revision: 1,
      draft_schema_version: 1,
      draft: { ...entry.draft, headword: "independent" },
      edited_pairs: {},
      sentence_resources: [],
      updated_at: "2026-11-18T00:00:00.000Z"
    });
    const { router } = mount(api);
    await openProperties();
    fireEvent.click(screen.getByRole("button", { name: "解除配对" }));
    await act(() =>
      router.navigate(
        `/lexicon-next/${entryId}?target_locale=en-US&medium_locale=zh-Hans&step=meanings`
      )
    );
    const confirm = await screen.findByRole("button", {
      name: "保留草稿并切换"
    });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    await screen.findByText("发现未提交的本地草稿", undefined, {
      timeout: 3000
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "放弃本地草稿" })
    );
    await waitFor(() =>
      expect(screen.queryByText("发现未提交的本地草稿")).toBeNull()
    );
    const save = screen.getByRole("button", { name: "保存完整草稿" });
    await waitFor(() => expect(save).toBeEnabled());
    api.save.mockResolvedValue({ ...entry, revision: 2 });
    fireEvent.click(save);
    await screen.findByText("草稿已保存");
    expect(api.save.mock.calls[0]![1].dialect_changes).toMatchObject([
      { meaning_id: meaningId, target: null }
    ]);
    for (const target_locale of ["en-GB", "en-US"]) {
      await waitFor(async () =>
        expect(
          await localDraftStore.readNextLocalDraft({ ...key, target_locale })
        ).toBeUndefined()
      );
    }
  }, 15_000);

  it("恢复另一语言变体的当前版本草稿时不沿用上一份草稿的旧基线", async () => {
    const api = requests();
    api.get.mockResolvedValue({ ...entry, revision: 2 });
    for (const [targetLocale, baseRevision] of [
      ["en-GB", 1],
      ["en-US", 2]
    ] as const) {
      const key = {
        account_id: accountId,
        entry_id: entryId,
        target_locale: targetLocale,
        medium_locale: "zh-Hans"
      };
      await localDraftStore.writeNextLocalDraft(key, {
        ...key,
        snapshot_version: 1,
        base_revision: baseRevision,
        draft_schema_version: 1,
        draft: { ...entry.draft, headword: "local-flat" },
        edited_pairs: {},
        sentence_resources: [],
        updated_at: "2026-11-18T00:00:00.000Z"
      });
    }
    const { router } = mount(api);
    await screen.findByText("发现基于版本 1 的本地草稿");
    fireEvent.click(screen.getByRole("button", { name: "恢复本地草稿" }));
    await screen.findByRole("button", { name: "比较服务器版本" });
    await act(() =>
      router.navigate(
        `/lexicon-next/${entryId}?target_language=en&target_locale=en-US&medium_locale=zh-Hans&step=meanings`
      )
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "保留草稿并切换" })
    );
    await screen.findByText("发现未提交的本地草稿", undefined, {
      timeout: 3000
    });
    expect(
      await localDraftStore.readNextLocalDraft({
        account_id: accountId,
        entry_id: entryId,
        target_locale: "en-GB",
        medium_locale: "zh-Hans"
      })
    ).toMatchObject({ base_revision: 1, draft: { headword: "local-flat" } });
    fireEvent.click(screen.getByRole("button", { name: "恢复本地草稿" }));
    expect(screen.getByRole("button", { name: "保存完整草稿" })).toBeEnabled();
  });

  it("放弃过期本地草稿后清除快照并退出比较状态", async () => {
    const api = requests();
    const remote = { ...structuredClone(entry), revision: 2 };
    api.get.mockResolvedValue(remote);
    await localDraftStore.writeNextLocalDraft(
      {
        account_id: accountId,
        entry_id: entryId,
        target_locale: "en-GB",
        medium_locale: "zh-Hans"
      },
      {
        snapshot_version: 1,
        account_id: accountId,
        entry_id: entryId,
        target_locale: "en-GB",
        medium_locale: "zh-Hans",
        base_revision: 1,
        draft_schema_version: 1,
        draft: entry.draft,
        edited_pairs: {},
        sentence_resources: [],
        updated_at: "2026-11-18T00:00:00.000Z"
      } satisfies localDraftStore.NextLocalDraftSnapshot
    );
    mount(api);

    await screen.findByText("发现基于版本 1 的本地草稿");
    fireEvent.click(screen.getByRole("button", { name: "恢复本地草稿" }));
    await screen.findByRole("button", { name: "比较服务器版本" });
    fireEvent.click(screen.getByRole("button", { name: "比较服务器版本" }));
    await screen.findByText("服务器 · 版本 2");
    fireEvent.click(screen.getByRole("button", { name: "放弃本地修改并重载" }));
    await screen.findByRole("button", { name: "放弃并重载" });
    fireEvent.click(screen.getByRole("button", { name: "放弃并重载" }));
    await waitFor(async () => {
      await expect(
        localDraftStore.readNextLocalDraft({
          account_id: accountId,
          entry_id: entryId,
          target_locale: "en-GB",
          medium_locale: "zh-Hans"
        })
      ).resolves.toBeUndefined();
    });
  });

  it("英式和美式页面使用不同的本地草稿范围", async () => {
    const api = requests();
    const first = mount(api);
    await openProperties();
    fireEvent.click(screen.getByRole("button", { name: "解除配对" }));
    await waitFor(async () => {
      await expect(
        localDraftStore.readNextLocalDraft({
          account_id: accountId,
          entry_id: entryId,
          target_locale: "en-GB",
          medium_locale: "zh-Hans"
        })
      ).resolves.toBeDefined();
    });
    first.unmount();

    const american = mount(api, "en-US");
    await screen.findByRole("combobox", { name: "目标语言" });
    expect(screen.queryByText("发现未提交的本地草稿")).not.toBeInTheDocument();
    await expect(
      localDraftStore.readNextLocalDraft({
        account_id: accountId,
        entry_id: entryId,
        target_locale: "en-US",
        medium_locale: "zh-Hans"
      })
    ).resolves.toBeUndefined();
    american.unmount();

    const british = mount(api);
    await screen.findByText("发现未提交的本地草稿");
    expect(screen.getByRole("button", { name: "恢复本地草稿" })).toBeEnabled();
    british.unmount();
  });
});
