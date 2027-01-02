import { snapshotKey, writeSnapshot } from "@tsz/shared/recovery";
import { useState } from "react";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { InterfaceLocale } from "@tsz/shared/i18n";
import { sentenceWord, sentenceTarget, sentenceCandidate } from "./fixtures";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App } from "@nyaapet/ui/admin/overlays";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, Link, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SharedSentence, SharedSentenceAnnotation } from "@tsz/types";
import { SentenceEditor } from "./SentenceEditor";
import { LegacySentencesPage } from "@/pages/LegacySentences";
import { SharedSentenceAssociationPicker } from "./SharedSentenceAssociationPicker";
import { newSentence } from "./model";
import { HttpError } from "@tsz/api-client";
import { api } from "@/lib/auth";
const speech = vi.hoisted(() => ({
  preview: false,
  recommendations: vi.fn(),
  editor: true
}));
vi.mock("@/lib/env", () => ({
  env: {
    get VOICE_EDITOR() {
      return speech.editor;
    },
    get VOICE_PREVIEW() {
      return speech.preview;
    },
    VOICE_AUDIO_UPLOAD: false
  }
}));
vi.mock("../dictionary/voice-editor/dataSource", () => ({
  loadAdminVoiceRecommendations: speech.recommendations,
  adminVoicePreviewAdapter: {
    listVoices: async () => [
      {
        id: "jenny",
        label: "Jenny",
        locale: "en-US",
        gender: "female",
        styles: [],
        supportsRate: true,
        supportsPitch: true
      },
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
    synthesize: vi.fn()
  },
  adminAudioUploadAdapter: undefined,
  voicePreviewIsMock: false
}));
vi.mock("../dictionary/word-creation/PronunciationPreview", () => ({
  PronunciationPreviewProvider: ({
    children
  }: {
    children: React.ReactNode;
  }) => <>{children}</>
}));
const testActor = vi.hoisted(() => ({
  profile: {
    id: "test-super",
    role: "super_admin",
    permissions: [] as string[]
  }
}));
vi.mock("@/lib/auth", () => ({
  usePermission: (key: string) =>
    testActor.profile.role === "super_admin" ||
    testActor.profile.permissions.includes(key),
  useAuthStore: (
    select: (state: {
      profile: { id: string; role: string; permissions: string[] };
      setProfile: () => void;
    }) => unknown
  ) =>
    select({
      profile: testActor.profile,
      setProfile: vi.fn()
    }),
  api: {
    lexiconNext: { capabilities: vi.fn() },
    sentences: {
      list: vi.fn(),
      get: vi.fn(),
      targets: vi.fn(),
      update: vi.fn(),
      create: vi.fn()
    }
  }
}));
const searchTargets = vi.hoisted(() => vi.fn());
vi.mock("../dictionary/word-creation-v3/api", () => ({
  createV3WordRequests: () => ({
    searchComponentTargets: searchTargets
  })
}));
describe("新建例句保存与恢复", () => {
  it("例句只提供词义关联，不提供语音库的单词读法关联", async () => {
    show(<SentenceEditor onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByLabelText("标注工具栏");
    expect(screen.queryByLabelText("关联单词读法")).toBeNull();
    expect(screen.getByLabelText("关联单词")).toBeEnabled();
    expect(screen.getByLabelText("关联短语")).toBeEnabled();
  });

  it("选择放弃修改并离开后，应清除新例句的本地备份", async () => {
    sessionStorage.clear();
    const router = createMemoryRouter([
      {
        path: "/",
        element: (
          <>
            <Link to="/next">离开例句页</Link>
            <SentenceEditor onClose={vi.fn()} onSaved={vi.fn()} />
          </>
        )
      },
      { path: "/next", element: <div>已离开例句页</div> }
    ]);
    show(<RouterProvider router={router} />);
    fireEvent.change(await screen.findByLabelText("例句正文"), {
      target: { value: "We write stories." }
    });
    expect(sessionStorage.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText("离开例句页"));
    const dialog = (await screen.findByText("例句还有未保存的修改")).closest(
      '[role="dialog"]'
    )! as HTMLElement;
    fireEvent.click(within(dialog).getByRole("button", { name: "放弃修改" }));
    await screen.findByText("已离开例句页");
    const backups = Object.values(sessionStorage).filter((value) =>
      value.includes("We write stories.")
    );
    expect(backups).toEqual([]);
  });

  it("关闭语音编辑器开关时，填写正文和译文后仍应有保存入口", async () => {
    sessionStorage.clear();
    speech.editor = false;
    const onSaved = vi.fn();
    vi.mocked(api.sentences.create).mockImplementation(async (input) => ({
      ...example(),
      content: input.content
    }));
    show(<SentenceEditor onClose={vi.fn()} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText("例句正文"), {
      target: { value: "We write stories." }
    });
    fireEvent.change(
      screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!,
      { target: { value: "我们写故事。" } }
    );
    fireEvent.click(sentenceSaveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(
      vi.mocked(api.sentences.create).mock.calls[0]![0].content.sentence.en_text
    ).toMatchObject({ common: { value: { text: "We write stories." } } });
  });

  it("只有新建权限的账号能恢复已成功创建的例句，无需编辑权限", async () => {
    sessionStorage.clear();
    speech.editor = false;
    testActor.profile = {
      id: "creator",
      role: "admin",
      permissions: [
        "sentences.create",
        "sentences.access",
        "words.edit",
        "words.access"
      ]
    };
    let created: SharedSentence;
    vi.mocked(api.sentences.create)
      .mockImplementationOnce(async (input) => {
        created = {
          ...example(),
          id: input.content.sentence.id,
          content: structuredClone(input.content),
          revision: 1,
          created_by_admin_id: "creator"
        };
        throw new Error("创建响应丢失");
      })
      .mockImplementationOnce(async () => created);
    vi.mocked(api.sentences.get).mockImplementation(async () => created);
    vi.mocked(api.sentences.update).mockRejectedValue(
      new HttpError(403, "没有编辑权限")
    );
    const onSaved = vi.fn();
    show(<SentenceEditor onClose={vi.fn()} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText("例句正文"), {
      target: { value: "A recoverable example." }
    });
    fireEvent.change(
      screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!,
      { target: { value: "可恢复的例句。" } }
    );
    fireEvent.click(sentenceSaveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(api.sentences.update).not.toHaveBeenCalled();
    const calls = vi.mocked(api.sentences.create).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1]![0]).toEqual(calls[0]![0]);
  });

  it("只有新建权限时保留已创建草稿之外的新输入，仍可重试原创建请求", async () => {
    sessionStorage.clear();
    speech.editor = false;
    testActor.profile = {
      id: "creator",
      role: "admin",
      permissions: [
        "sentences.create",
        "sentences.access",
        "words.edit",
        "words.access"
      ]
    };
    let created: SharedSentence;
    vi.mocked(api.sentences.create).mockImplementation(async (input) => {
      created = {
        ...example(),
        id: input.content.sentence.id,
        content: structuredClone(input.content),
        revision: 1,
        created_by_admin_id: "creator"
      };
      created.content.sentence.zh_translations[0]!.content.text =
        "之前已创建的译文";
      throw new HttpError(
        409,
        "此创建 ID 已用于其他内容",
        [],
        "idempotency_conflict"
      );
    });
    vi.mocked(api.sentences.get).mockImplementation(async () => created);
    show(<SentenceEditor onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("例句正文"), {
      target: { value: "A recoverable example." }
    });
    fireEvent.change(
      screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!,
      { target: { value: "未保存的新译文" } }
    );
    fireEvent.click(sentenceSaveButton());
    await screen.findByText(
      "例句已创建，但当前账号没有修改例句的权限。新的输入已保留。"
    );
    expect(api.sentences.update).not.toHaveBeenCalled();
    expect(api.sentences.create).toHaveBeenCalledOnce();
    expect(screen.getByDisplayValue("未保存的新译文")).toBeInTheDocument();
    await waitFor(() => expect(sentenceSaveButton()).toBeEnabled());
  });

  it.each(["sentences.associate", "sentences.edit"])(
    "创建恢复被拒绝后仍可修正无权修改的内容：%s",
    async (grant) => {
      sessionStorage.clear();
      speech.preview = true;
      speech.recommendations.mockResolvedValue([
        {
          id: "r-uk",
          name: "英式",
          groupName: "例句",
          locale: "en-GB",
          setting: { voice_id: "sonia", enabled: true, rate_percent: -25 }
        },
        {
          id: "r-us",
          name: "美式",
          groupName: "例句",
          locale: "en-US",
          setting: { voice_id: "jenny", enabled: true, rate_percent: -20 }
        }
      ]);
      testActor.profile = {
        id: "creator",
        role: "admin",
        permissions: [
          "sentences.create",
          "sentences.access",
          "words.edit",
          "words.access",
          grant
        ]
      };
      let created: SharedSentence;
      let attempts = 0;
      vi.mocked(api.sentences.create).mockImplementation(async (input) => {
        if (attempts++ === 0) {
          created = {
            ...example(),
            id: input.content.sentence.id,
            content: structuredClone(input.content),
            revision: 1,
            created_by_admin_id: "creator"
          };
          throw new Error("创建响应丢失");
        }
        if (JSON.stringify(input.content) === JSON.stringify(created.content))
          return created;
        throw new HttpError(
          409,
          "此创建 ID 已用于其他内容",
          [],
          "idempotency_conflict"
        );
      });
      vi.mocked(api.sentences.get)
        .mockRejectedValueOnce(new Error("网络仍不可用"))
        .mockImplementation(async () => created);
      vi.mocked(api.sentences.update).mockRejectedValue(
        new HttpError(403, "本次修改缺少权限")
      );
      const onSaved = vi.fn();
      show(<SentenceEditor onClose={vi.fn()} onSaved={onSaved} />);
      const content = await screen.findByLabelText("例句正文");
      const save = sentenceSaveButton();
      fireEvent.change(content, { target: { value: "A new story." } });
      const translation =
        screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!;
      fireEvent.change(translation, { target: { value: "原来的译文" } });
      await waitFor(() => expect(save).toBeEnabled());
      fireEvent.click(save);
      await screen.findByText("创建响应丢失");
      if (grant === "sentences.associate") {
        fireEvent.change(translation, {
          target: { value: "没有权限改的译文" }
        });
      } else {
        fireEvent.click(screen.getByLabelText("关联单词"));
        fireEvent.mouseDown(screen.getByLabelText("关联 story.（3）"), {
          button: 0
        });
        const picker = await screen.findByLabelText("关联单词：story");
        fireEvent.click(
          within(picker).getByLabelText("词条未创建，记为待关联")
        );
        fireEvent.click(
          within(picker).getByText("确认关联", { selector: "button span" })
        );
      }
      await waitFor(() => expect(save).toBeEnabled());
      fireEvent.click(save);
      await screen.findByText("本次修改缺少权限");
      expect(onSaved).not.toHaveBeenCalled();
      if (grant === "sentences.associate") {
        expect(translation).not.toBeDisabled();
        fireEvent.change(translation, { target: { value: "原来的译文" } });
      } else {
        expect(screen.getByLabelText("关联单词")).toBeEnabled();
        fireEvent.click(screen.getByLabelText("关联单词"));
        fireEvent.mouseDown(screen.getByLabelText("关联 story.（3）"), {
          button: 0
        });
        fireEvent.click(
          await screen.findByText("清除关联", { selector: "button span" })
        );
      }
      await waitFor(() => expect(save).toBeEnabled());
      fireEvent.click(save);
      await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
      expect(api.sentences.update).toHaveBeenCalledOnce();
      const calls = vi.mocked(api.sentences.create).mock.calls;
      expect(calls).toHaveLength(3);
      expect(calls[2]![0]).toEqual(calls[0]![0]);
    }
  );

  it("首次创建响应丢失后修改译文，再次保存应能接续已创建草稿", async () => {
    sessionStorage.clear();
    speech.preview = true;
    speech.recommendations.mockResolvedValue([
      {
        id: "r-uk",
        name: "英式",
        groupName: "例句",
        locale: "en-GB",
        setting: { voice_id: "sonia", enabled: true, rate_percent: -25 }
      },
      {
        id: "r-us",
        name: "美式",
        groupName: "例句",
        locale: "en-US",
        setting: { voice_id: "jenny", enabled: true, rate_percent: -20 }
      }
    ]);
    const onSaved = vi.fn();
    let created: SharedSentence;
    vi.mocked(api.sentences.create)
      .mockImplementationOnce(async (input) => {
        created = {
          ...example(),
          id: input.content.sentence.id,
          content: structuredClone(input.content),
          revision: 1,
          created_by_admin_id: "test-super"
        };
        throw new Error("响应丢失，服务器已创建");
      })
      .mockRejectedValueOnce(
        new HttpError(
          409,
          "此创建 ID 已用于其他内容",
          [],
          "idempotency_conflict"
        )
      );
    vi.mocked(api.sentences.get)
      .mockRejectedValueOnce(new Error("网络仍然不可用"))
      .mockImplementationOnce(async () => created);
    vi.mocked(api.sentences.update).mockImplementation(async (_id, input) => ({
      ...created,
      content: input.content,
      revision: 2
    }));
    show(<SentenceEditor onClose={vi.fn()} onSaved={onSaved} />);
    fireEvent.change(await screen.findByLabelText("例句正文"), {
      target: { value: "We write stories." }
    });
    const translation =
      screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!;
    fireEvent.change(translation, { target: { value: "我们写故事。" } });
    await waitFor(() => expect(sentenceSaveButton()).toBeEnabled());
    fireEvent.click(sentenceSaveButton());
    await screen.findByText("响应丢失，服务器已创建");
    fireEvent.change(translation, { target: { value: "我们创作故事。" } });
    await waitFor(() => expect(sentenceSaveButton()).toBeEnabled());
    fireEvent.click(sentenceSaveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    const calls = vi.mocked(api.sentences.create).mock.calls;
    expect(calls[1]![0].content.sentence.id).toBe(
      calls[0]![0].content.sentence.id
    );
    expect(api.sentences.update).toHaveBeenCalledWith(
      created!.id,
      expect.objectContaining({
        base_revision: 1,
        content: expect.objectContaining({
          sentence: expect.objectContaining({
            zh_translations: expect.arrayContaining([
              expect.objectContaining({
                content: expect.objectContaining({ text: "我们创作故事。" })
              })
            ])
          })
        })
      })
    );
  });

  it("外部离开确认中的放弃操作同样清理备份", async () => {
    sessionStorage.clear();
    let guard: (() => Promise<boolean>) | undefined;
    show(
      <SentenceEditor
        onClose={vi.fn()}
        onSaved={vi.fn()}
        registerLeaveGuard={(next) => {
          guard = next;
        }}
      />
    );
    fireEvent.change(await screen.findByLabelText("例句正文"), {
      target: { value: "Discard this draft." }
    });
    let result: Promise<boolean>;
    act(() => {
      result = guard!();
    });
    const dialog = (
      await screen.findByText("例句还有未保存的修改", {
        selector: ".ui-modal-confirm-title"
      })
    ).closest('[role="dialog"]')! as HTMLElement;
    fireEvent.click(within(dialog).getByRole("button", { name: "放弃修改" }));
    await expect(result!).resolves.toBe(true);
    expect(
      Object.values(sessionStorage).some((value) =>
        value.includes("Discard this draft.")
      )
    ).toBe(false);
  });

  it("找回的创建草稿已有后续修改时，须显式比较再更新", async () => {
    sessionStorage.clear();
    speech.editor = false;
    const current = {
      ...example(),
      revision: 3,
      created_by_admin_id: "test-super"
    };
    vi.mocked(api.sentences.create).mockRejectedValue(
      new Error("创建响应丢失")
    );
    vi.mocked(api.sentences.get).mockResolvedValue(current);
    const onSaved = vi.fn();
    show(<SentenceEditor onClose={vi.fn()} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText("例句正文"), {
      target: { value: "My new text." }
    });
    fireEvent.change(
      screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!,
      { target: { value: "我的新译文" } }
    );
    fireEvent.click(sentenceSaveButton());
    await screen.findByText("例句版本冲突");
    expect(api.sentences.update).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByLabelText("例句正文")).toHaveValue("My new text.");
    expect(sentenceSaveButton()).toBeDisabled();
    vi.mocked(api.sentences.update).mockImplementation(async (_id, input) => ({
      ...current,
      revision: 4,
      content: input.content
    }));
    fireEvent.click(screen.getByText("保留本地修改"));
    fireEvent.click(sentenceSaveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(api.sentences.update).toHaveBeenCalledWith(
      current.id,
      expect.objectContaining({ base_revision: 3 })
    );
  });
});

const target = {
  id: "source",
  headword: "make",
  kind: "word",
  surfaces: [{ surface: "make", dialect: "uk" }]
};
function example(annotations: SharedSentenceAnnotation[] = []): SharedSentence {
  const content = newSentence();
  if (content.sentence.en_text.mode === "unified")
    content.sentence.en_text.common.value.text = "We make stories.";
  content.sentence.zh_translations[0]!.content.text = "我们编故事。";
  content.annotations = annotations;
  return {
    id: content.sentence.id,
    content,
    revision: 3,
    lifecycle_revision: 1,
    view: "draft",
    entries: [],
    created_by: "测试",
    created_by_admin_id: "11111111-1111-4111-8111-111111111111",
    created_at: "2026-09-13T00:00:00Z",
    updated_at: "2026-09-13T00:00:00Z"
  };
}
function sentenceSaveButton() {
  return screen.getByLabelText(speech.editor ? "保存例句正文修改" : "保存例句");
}

function show(ui: React.ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <App>{ui}</App>
    </QueryClientProvider>
  );
}
beforeEach(() => {
  testActor.profile = {
    id: "test-super",
    role: "super_admin",
    permissions: []
  };
  vi.resetAllMocks();
  speech.preview = false;
  speech.editor = true;
  speech.recommendations.mockResolvedValue([]);
  searchTargets.mockResolvedValue({
    matches: [sentenceCandidate("source", "make")],
    truncated: false
  });
  vi.mocked(api.sentences.targets).mockResolvedValue({
    items: [target],
    total: 1
  });
});
it.each([true, false])(
  "旧例句库按服务能力控制已有 Pre-A1 例句编辑（开放=%s）",
  async (enabled) => {
    const item = example();
    item.content.sentence.level = "Pre-A1";
    vi.mocked(api.lexiconNext.capabilities, {
      partial: true
    }).mockResolvedValue({ pre_a1_editing: enabled });
    vi.mocked(api.sentences.list).mockResolvedValue({
      items: [item],
      total: 1
    });
    vi.mocked(api.sentences.get).mockResolvedValue(item);
    const router = createMemoryRouter(
      [{ path: "/sentences/legacy", element: <LegacySentencesPage /> }],
      { initialEntries: ["/sentences/legacy"] }
    );
    show(<RouterProvider router={router} />);
    fireEvent.click((await screen.findByText(/^编\s*辑$/)).closest("button")!);
    const level = await screen.findByRole("combobox", { name: "例句等级" });
    if (enabled) await waitFor(() => expect(level).toBeEnabled());
    else expect(level).toBeDisabled();
  }
);
describe("当前词条关联与离开保护", () => {
  it("新例句输入与自动配音同批更新时正文和推荐均保存", async () => {
    speech.preview = true;
    speech.recommendations.mockResolvedValue([
      {
        id: "r",
        name: "慢读",
        groupName: "例句",
        locale: "en-GB",
        setting: { voice_id: "sonia", enabled: true, rate_percent: -25 }
      },
      {
        id: "r-us",
        name: "美式慢读",
        groupName: "例句",
        locale: "en-US",
        setting: { voice_id: "jenny", enabled: true, rate_percent: -20 }
      }
    ]);
    const current = example();
    if (current.content.sentence.en_text.mode === "unified")
      current.content.sentence.en_text.common.value.text = "";
    vi.mocked(api.sentences.update).mockImplementation(async (_id, input) => ({
      ...current,
      content: input.content,
      revision: 4
    }));
    show(
      <SentenceEditor sentence={current} onClose={vi.fn()} onSaved={vi.fn()} />
    );
    await screen.findByRole("group", { name: "英式 局部推荐" });
    fireEvent.change(screen.getByLabelText("例句正文"), {
      target: { value: "A new sentence." }
    });
    await waitFor(() =>
      expect(
        within(screen.getByRole("group", { name: "英式 局部推荐" })).getByRole(
          "checkbox",
          { name: "慢读" }
        )
      ).toBeChecked()
    );
    const accents = within(
      screen.getByRole("radiogroup", { name: "配音口音" })
    );
    fireEvent.click(accents.getByRole("radio", { name: /美式/ }));
    expect(screen.getByRole("checkbox", { name: "美式慢读" })).toBeChecked();
    const search = screen.getByRole("searchbox", { name: "搜索推荐配音" });
    fireEvent.change(search, { target: { value: "美式" } });
    expect(screen.queryByRole("checkbox", { name: "慢读" })).toBeNull();
    fireEvent.click(accents.getByRole("radio", { name: /英式/ }));
    expect(screen.getByRole("checkbox", { name: "慢读" })).toBeChecked();
    expect(screen.getByLabelText("例句正文")).toHaveValue("A new sentence.");
    fireEvent.click(sentenceSaveButton());
    await waitFor(() => expect(api.sentences.update).toHaveBeenCalled());
    expect(
      vi.mocked(api.sentences.update).mock.calls[0]![1].content.sentence.en_text
    ).toMatchObject({
      common: {
        value: { text: "A new sentence." },
        voice_profile: {
          voices: [
            { voice_id: "sonia", enabled: true, rate_percent: -25 },
            { voice_id: "jenny", enabled: true, rate_percent: -20 }
          ],
          dubbing: {
            area: "example" as const,
            uk: { mode: "inherit" },
            us: { mode: "inherit" }
          }
        }
      }
    });
  }, 15000);

  it("保存失败后保留例句录音，重试时提交同一音频资产", async () => {
    const current = example();
    const asset = {
      id: "11111111-1111-4111-8111-111111111112",
      locale: "en-GB" as const,
      gender: "female" as const,
      content_type: "audio/wav",
      size_bytes: 110520,
      duration_ms: null,
      original_name: "sentence.wav",
      created_at: current.created_at
    };
    if (current.content.sentence.en_text.mode === "unified")
      current.content.sentence.en_text.common.audio_assets = [asset];
    vi.mocked(api.sentences.update)
      .mockRejectedValueOnce(new HttpError(422, "invalid request body"))
      .mockImplementation(async (_id, input) => ({
        ...current,
        content: input.content,
        revision: 4
      }));
    const onSaved = vi.fn();
    show(
      <SentenceEditor sentence={current} onClose={vi.fn()} onSaved={onSaved} />
    );
    fireEvent.change(await screen.findByLabelText("例句正文"), {
      target: { value: "We make new stories." }
    });
    fireEvent.click(sentenceSaveButton());
    expect(await screen.findByText("invalid request body")).toBeInTheDocument();
    expect(screen.getByLabelText("例句正文")).toHaveValue(
      "We make new stories."
    );
    expect(onSaved).not.toHaveBeenCalled();
    fireEvent.click(sentenceSaveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(api.sentences.update).toHaveBeenCalledTimes(2);
    for (const [, input] of vi.mocked(api.sentences.update).mock.calls)
      expect(input.content.sentence.en_text).toMatchObject({
        common: {
          audio_assets: [asset],
          value: { text: "We make new stories." }
        }
      });
  });
  it("只显示一个正文保存入口，正文与译文修改一次保存", async () => {
    const current = example();
    show(
      <SentenceEditor sentence={current} onClose={vi.fn()} onSaved={vi.fn()} />
    );
    const input = await screen.findByLabelText("例句正文");
    fireEvent.change(input, { target: { value: "We write stories." } });
    expect(screen.queryByLabelText("完成例句正文编辑")).toBeNull();
    expect(screen.queryByLabelText("取消例句正文编辑")).toBeNull();
    expect(
      screen.getAllByText(/^取\s*消$/, { selector: "button span" })
    ).toHaveLength(1);
    expect(
      screen.getAllByText("保存修改", { selector: "button span" })
    ).toHaveLength(1);
    const footer = screen
      .getByLabelText("保存例句正文修改")
      .closest(".ui-modal-footer");
    expect(footer).toContainElement(screen.getByLabelText("取消例句编辑"));
    expect(
      screen.getByLabelText("保存例句正文修改").closest(".tsz-ve-editing-area")
    ).toBeNull();
    const translations =
      screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!;
    const voiceSettings = screen.getByRole("region", {
      name: "局部配音音色池"
    });
    expect(voiceSettings).toBeVisible();
    expect(voiceSettings.closest("details")).toBeNull();
    expect(
      translations.compareDocumentPosition(voiceSettings) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(screen.getByLabelText("保存例句正文修改")).toBeEnabled();
    fireEvent.change(
      screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!,
      {
        target: { value: "我们写故事。" }
      }
    );
    expect(api.sentences.update).not.toHaveBeenCalled();
    vi.mocked(api.sentences.update).mockImplementation(
      async (_id, payload) => ({ ...current, content: payload.content })
    );
    fireEvent.click(screen.getByLabelText("保存例句正文修改"));
    await waitFor(() => expect(api.sentences.update).toHaveBeenCalledOnce());
    expect(
      vi.mocked(api.sentences.update).mock.calls[0]![1].content.sentence.en_text
    ).toMatchObject({ common: { value: { text: "We write stories." } } });
    expect(
      vi.mocked(api.sentences.update).mock.calls[0]![1].content.sentence
        .zh_translations[0]!.content.text
    ).toBe("我们写故事。");
  });
  it("确认放弃后回到编辑入口，未处理的旧备份不会被丢弃的译文覆盖", async () => {
    const item = example();
    const key = snapshotKey(testActor.profile.id, `sentence:${item.id}`);
    writeSnapshot(key, item.revision, item.content, sessionStorage);
    const original = sessionStorage.getItem(key);
    expect(original).not.toBeNull();
    function FromList() {
      const [trigger, open] = useState<HTMLElement>();
      return (
        <>
          <button onClick={(event) => open(event.currentTarget)}>
            编辑入口
          </button>
          {trigger && (
            <SentenceEditor
              sentence={item}
              unmountFocusTarget={trigger}
              onClose={() => open(undefined)}
              onSaved={vi.fn()}
            />
          )}
        </>
      );
    }
    show(<FromList />);
    const trigger = screen.getByRole("button", { name: "编辑入口" });
    fireEvent.click(trigger);
    const back = await screen.findByLabelText("取消例句编辑");
    fireEvent.change(
      (await screen.findAllByPlaceholderText("请输入对应的中文译文"))[0]!,
      { target: { value: "放弃此译文" } }
    );
    expect(sessionStorage.getItem(key)).toBe(original);
    back.focus();
    fireEvent.click(back);
    const discard = await screen.findByRole("button", { name: "放弃修改" });
    discard.focus();
    fireEvent.click(discard);
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(api.sentences.update).not.toHaveBeenCalled();
  });
  it("底部取消确认后关闭，正文和译文修改均不写入接口", async () => {
    const current = example();
    const onClose = vi.fn();
    show(
      <SentenceEditor sentence={current} onClose={onClose} onSaved={vi.fn()} />
    );
    fireEvent.change(await screen.findByLabelText("例句正文"), {
      target: { value: "Unsaved sentence." }
    });
    fireEvent.change(
      screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!,
      {
        target: { value: "不保存的译文" }
      }
    );
    fireEvent.click(screen.getByLabelText("取消例句编辑"));
    const dialog = (
      await screen.findByText("放弃本次未完成的例句编辑？", {
        selector: ".ui-modal-confirm-title"
      })
    ).closest('[role="dialog"]')! as HTMLElement;
    fireEvent.click(within(dialog).getByRole("button", { name: "继续编辑" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("不保存的译文")).toBeVisible();
    fireEvent.click(screen.getByLabelText("取消例句编辑"));
    fireEvent.click(await screen.findByRole("button", { name: "放弃修改" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(api.sentences.update).not.toHaveBeenCalled();
    expect(api.sentences.create).not.toHaveBeenCalled();
    expect(current.content.sentence.en_text).toMatchObject({
      common: { value: { text: "We make stories." } }
    });
  });
  it("冲突后保留输入，比较最新草稿，显式确认后用最新 revision 重提", async () => {
    const current = example();
    const latest = structuredClone(current);
    latest.revision = 4;
    if (latest.content.sentence.en_text.mode === "unified")
      latest.content.sentence.en_text.common.value.text = "Remote sentence.";
    vi.mocked(api.sentences.get).mockResolvedValue(latest);
    vi.mocked(api.sentences.update)
      .mockRejectedValueOnce(
        new HttpError(409, "stale", [], "revision_conflict")
      )
      .mockImplementation(async (_id, input) => ({
        ...latest,
        content: input.content,
        revision: 5
      }));
    const onSaved = vi.fn();
    show(
      <SentenceEditor sentence={current} onClose={vi.fn()} onSaved={onSaved} />
    );
    fireEvent.click(sentenceSaveButton());
    fireEvent.click(
      await screen.findByText("刷新并比较", { selector: "button span" })
    );
    const comparison = await screen.findByLabelText("草稿差异");
    expect(comparison).toHaveTextContent("Remote sentence.");
    expect(comparison).toHaveTextContent("We make stories.");
    expect(api.sentences.get).toHaveBeenCalledWith(current.id, "draft");
    fireEvent.click(sentenceSaveButton());
    expect(api.sentences.update).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByText("保留本地修改", { selector: "button span" })
    );
    fireEvent.click(sentenceSaveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(vi.mocked(api.sentences.update).mock.calls[1]![1]).toMatchObject({
      base_revision: 4,
      content: { sentence: { en_text: current.content.sentence.en_text } }
    });
  });

  it("获取最新内容失败和再次版本冲突都不会自动重试写入", async () => {
    const current = example();
    vi.mocked(api.sentences.update).mockRejectedValue(
      new HttpError(409, "stale", [], "revision_conflict")
    );
    vi.mocked(api.sentences.get)
      .mockRejectedValueOnce(new Error("暂时无法读取"))
      .mockResolvedValue({ ...current, revision: 4 });
    show(
      <SentenceEditor sentence={current} onClose={vi.fn()} onSaved={vi.fn()} />
    );
    fireEvent.click(sentenceSaveButton());
    fireEvent.click(
      await screen.findByText("刷新并比较", { selector: "button span" })
    );
    expect(await screen.findByText("暂时无法读取")).toBeInTheDocument();
    expect(
      screen.queryByText("保留本地修改", { selector: "button span" })
    ).toBeNull();
    fireEvent.click(sentenceSaveButton());
    expect(api.sentences.update).toHaveBeenCalledTimes(1);
    fireEvent.click(
      await screen.findByText("刷新并比较", { selector: "button span" })
    );
    fireEvent.click(
      await screen.findByText("保留本地修改", { selector: "button span" })
    );
    fireEvent.click(sentenceSaveButton());
    await waitFor(() => expect(api.sentences.update).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("例句版本冲突")).toBeInTheDocument();
    expect(screen.queryByLabelText("草稿差异")).toBeNull();
    fireEvent.click(sentenceSaveButton());
    expect(api.sentences.update).toHaveBeenCalledTimes(2);
    expect(await screen.findByLabelText("例句正文")).toHaveValue(
      "We make stories."
    );
  });

  it("放弃输入须二次确认，确认后改用最新内容但不自动保存", async () => {
    const current = example();
    const latest = structuredClone(current);
    latest.revision = 4;
    if (latest.content.sentence.en_text.mode === "unified")
      latest.content.sentence.en_text.common.value.text = "Remote sentence.";
    vi.mocked(api.sentences.update).mockRejectedValue(
      new HttpError(409, "stale", [], "revision_conflict")
    );
    vi.mocked(api.sentences.get).mockResolvedValue(latest);
    show(
      <SentenceEditor sentence={current} onClose={vi.fn()} onSaved={vi.fn()} />
    );
    fireEvent.click(sentenceSaveButton());
    fireEvent.click(
      await screen.findByText("刷新并比较", { selector: "button span" })
    );
    fireEvent.click(
      await screen.findByText("放弃本地修改", { selector: "button span" })
    );
    expect(screen.getByLabelText("例句正文")).toHaveValue("We make stories.");
    const dialog = (
      await screen.findByText("放弃本地修改？", {
        selector: ".ui-modal-confirm-title"
      })
    ).closest('[role="dialog"]')! as HTMLElement;
    fireEvent.click(within(dialog).getByRole("button", { name: /OK|确.*定/ }));
    await waitFor(() =>
      expect(screen.getByLabelText("例句正文")).toHaveValue("Remote sentence.")
    );
    expect(api.sentences.update).toHaveBeenCalledTimes(1);
  });

  it("删除整个发现区域，只保留 voice-editor 编辑与关联", () => {
    show(
      <SentenceEditor
        sentence={example()}
        sourceWord={sentenceWord("source", "make")}
        sourceMeaningId="meaning"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    );
    expect(screen.queryByText("发现并关联词条")).toBeNull();
    expect(screen.queryByText("从例句中发现已有词条")).toBeNull();
    expect(screen.queryByRole("button", { name: "一键发现" })).toBeNull();
    expect(screen.queryByLabelText("手动选择")).toBeNull();
    expect(screen.getByLabelText("例句正文")).toBeEnabled();
  });

  it("保存仍保留 voice-editor 的已有标注与当前词义关联", async () => {
    const original: SharedSentenceAnnotation = {
      id: "existing",
      source_dialect: "common",
      source_segments: [{ start: 3, end: 7, surface: "make" }],
      target: sentenceTarget("source")
    };
    const current = example([original]);
    vi.mocked(api.sentences.update).mockImplementation(async (_id, input) => ({
      ...current,
      content: input.content,
      revision: 4
    }));
    show(
      <SentenceEditor
        sentence={current}
        sourceWord={sentenceWord("source", "make")}
        sourceMeaningId="meaning"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    );
    fireEvent.click(sentenceSaveButton());
    await waitFor(() => expect(api.sentences.update).toHaveBeenCalledTimes(1));
    expect(
      vi.mocked(api.sentences.update).mock.calls[0]![1].content.annotations
    ).toEqual([original]);
  });

  it.each(["made", "make"])(
    "调序后首候选文案跟随配置，%s 不会自动绑定或绕过同拼写歧义保护",
    async (spelling) => {
      const word = sentenceWord("source", "make");
      const pos = word.forms.pos[0]!;
      const past = structuredClone(pos.forms[0]!);
      past.id = "past";
      past.form_type = "past_tense";
      if (past.regional_variants.mode !== "common")
        throw new Error("fixture must be common");
      past.regional_variants.common.id = "past-variant";
      past.regional_variants.common.spelling = spelling;
      pos.forms.push(past);
      pos.form_groups = [
        {
          id: "group",
          is_regular: true,
          scope: "general",
          dialect_rules: { spelling_mode: "unified", phonetic_mode: "unified" },
          members: [
            { id: "past-member", form_id: "past" },
            { id: "base-member", form_id: pos.forms[0]!.id }
          ]
        }
      ];
      show(
        <SentenceEditor
          sentence={example()}
          sourceWord={word}
          sourceMeaningId="meaning"
          onClose={vi.fn()}
          onSaved={vi.fn()}
        />
      );
      await screen.findByText(new RegExp(`请关联当前词义：${spelling}`));
      const shortcut = screen.queryByRole("button", { name: /确认关联 make/ });
      if (spelling === "make") expect(shortcut).toBeNull();
      else expect(shortcut).toBeEnabled();
      expect(sentenceSaveButton()).toBeDisabled();
      expect(api.sentences.update).not.toHaveBeenCalled();
      expect(api.sentences.create).not.toHaveBeenCalled();
    }
  );
  it.each(["homograph", "pending", "other-meaning", "entry_only"])(
    "%s 不能满足当前关联，但仍允许进入编辑器修复",
    async (state) => {
      const annotation: SharedSentenceAnnotation = {
        id: "a",
        source_dialect: "common",
        source_segments: [{ start: 3, end: 7, surface: "make" }],
        target:
          state === "pending"
            ? { state: "pending", kind: "word", headword: "make" }
            : state === "entry_only"
              ? { state: "entry_only", target_entry_id: "source" }
              : {
                  ...sentenceTarget(
                    state === "homograph" ? "other-make" : "source"
                  ),
                  target_meaning_id:
                    state === "other-meaning" ? "other-meaning" : "meaning"
                }
      };
      show(
        <SentenceEditor
          sentence={example([annotation])}
          sourceWord={sentenceWord("source", "make")}
          sourceMeaningId="meaning"
          onClose={vi.fn()}
          onSaved={vi.fn()}
        />
      );
      await screen.findByText(/请关联当前词义：make/);
      expect(screen.getByLabelText("例句正文")).toBeEnabled();
      expect(sentenceSaveButton()).toBeDisabled();
      expect(api.sentences.update).not.toHaveBeenCalled();
    }
  );
  it("旧词条级关联可以直接补选词义，保留片段和标注ID后保存", async () => {
    const old: SharedSentenceAnnotation = {
      id: "legacy-link",
      source_dialect: "common",
      source_segments: [{ start: 3, end: 7, surface: "make" }],
      target: { state: "entry_only", target_entry_id: "source" }
    };
    const item = example([old]);
    vi.mocked(api.sentences.update).mockImplementation(async (_id, input) => ({
      ...item,
      content: input.content,
      revision: 4
    }));
    show(
      <SentenceEditor
        sentence={item}
        sourceWord={sentenceWord("source", "make")}
        sourceMeaningId="meaning"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    );
    await screen.findByRole("toolbar", { name: "标注工具栏" });
    fireEvent.click(screen.getByLabelText("关联单词"));
    fireEvent.mouseDown(screen.getByLabelText("关联 make（2）"), { button: 0 });
    await screen.findByText("旧关联尚未选择具体词义，请补全或清除。");
    const picker = await screen.findByRole("group", { name: "关联单词：make" });
    fireEvent.click(
      await within(picker).findByText("make", {
        selector: ".v3-component-usage-entry strong"
      })
    );
    fireEvent.click(
      await within(picker).findByText(/原形 make/, {}, { timeout: 5000 })
    );
    fireEvent.click(await within(picker).findByText("编造（故事、借口等）"));
    fireEvent.click(within(picker).getByRole("button", { name: "确认关联" }));
    const done = sentenceSaveButton();
    await waitFor(() => expect(done).toBeEnabled());
    fireEvent.click(done);
    await waitFor(() => expect(api.sentences.update).toHaveBeenCalledOnce());
    expect(vi.mocked(api.sentences.update).mock.calls[0]![1]).toMatchObject({
      context_entry_id: "source",
      context_meaning_id: "meaning",
      content: { annotations: [{ ...old, target: sentenceTarget("source") }] }
    });
  });
  it("新版例句只从新版查找关联目标，并允许保存待关联文本", async () => {
    const select = vi.fn();
    const matchEntries = vi
      .fn()
      .mockResolvedValue({ items: [], pagination: { total_pages: 2 } });
    show(
      <SharedSentenceAssociationPicker
        kind="word"
        dialect="uk"
        segments={[{ start: 0, end: 4, surface: "make" }]}
        labels={{}}
        onSelect={select}
        onTargetLabel={vi.fn()}
        nextRequests={{ ...api.lexiconNext, matchEntries }}
      />
    );
    await waitFor(() =>
      expect(matchEntries).toHaveBeenCalledWith(
        expect.objectContaining({ surface: "make" }),
        undefined,
        true
      )
    );
    fireEvent.click(await screen.findByRole("button", { name: "下一页" }));
    await waitFor(() =>
      expect(matchEntries).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2, surface: "make" }),
        undefined,
        true
      )
    );
    expect(api.sentences.targets).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("radio", { name: "词条未创建，记为待关联" })
    );
    fireEvent.click(screen.getByRole("button", { name: "确认关联" }));
    expect(select).toHaveBeenCalledWith(
      expect.objectContaining({
        target: {
          state: "pending",
          kind: "word",
          headword: "make",
          gloss: null
        }
      })
    );
  });
  it("关联层级为词条、匹配词形、词义，不能只选择词条就提交", async () => {
    const select = vi.fn();
    // 等异步候选和 Cascader 的初始化 effect 完成，再点击展开路径。
    await act(async () => {
      show(
        <SharedSentenceAssociationPicker
          kind="word"
          dialect="common"
          segments={[{ start: 3, end: 7, surface: "make" }]}
          labels={{}}
          onSelect={select}
          onTargetLabel={vi.fn()}
        />
      );
    });
    fireEvent.click(
      await screen.findByText("make", {
        selector: ".v3-component-usage-entry strong"
      })
    );
    expect(screen.getByRole("button", { name: "确认关联" })).toBeDisabled();
    fireEvent.click(
      await screen.findByText(/原形 make/, {}, { timeout: 5000 })
    );
    expect(screen.getByRole("button", { name: "确认关联" })).toBeDisabled();
    fireEvent.click(await screen.findByText("编造（故事、借口等）"));
    fireEvent.click(screen.getByRole("button", { name: "确认关联" }));
    expect(select).toHaveBeenCalledWith(
      expect.objectContaining({ target: sentenceTarget("source") })
    );
    expect(searchTargets).toHaveBeenCalledWith(
      expect.objectContaining({
        q: "make",
        match: "exact",
        kind: "word"
      }),
      expect.any(AbortSignal)
    );
  });
  it("已关联仍查询候选并可展开词形词义，但不能直接更换关联", async () => {
    searchTargets.mockResolvedValue({
      matches: [sentenceCandidate("source", "for")],
      truncated: false
    });
    const select = vi.fn();
    // 等异步候选和 Cascader 的初始化 effect 完成，再点击展开路径。
    await act(async () => {
      show(
        <SharedSentenceAssociationPicker
          kind="word"
          dialect="common"
          segments={[{ start: 0, end: 3, surface: "for" }]}
          selected={{
            id: "existing",
            source_dialect: "common",
            source_segments: [{ start: 0, end: 3, surface: "for" }],
            target: sentenceTarget("source")
          }}
          labels={{ "source:meaning": { headword: "for", gloss: "对于" } }}
          onSelect={select}
          onTargetLabel={vi.fn()}
        />
      );
    });
    expect(screen.getByText(/已关联：/)).toHaveTextContent(
      "已关联：for · 对于"
    );
    fireEvent.click(
      await screen.findByText("for", {
        selector: ".v3-component-usage-entry strong"
      })
    );
    expect(searchTargets).toHaveBeenCalledWith(
      expect.objectContaining({ q: "for", match: "exact", kind: "word" }),
      expect.any(AbortSignal)
    );
    fireEvent.click(await screen.findByText(/原形 for/, {}, { timeout: 5000 }));
    const meaning = await screen.findByText("编造（故事、借口等）");
    expect(meaning.closest("li")).toHaveClass("ui-cascader-menu-item-disabled");
    expect(meaning.querySelector(".v3-component-usage-radio")).toHaveClass(
      "is-checked"
    );
    fireEvent.click(meaning);
    fireEvent.keyDown(meaning.closest("li")!, { key: "Enter" });
    expect(select).not.toHaveBeenCalled();
    expect(screen.queryByText("确认关联")).toBeNull();
    fireEvent.click(screen.getByText("清除关联"));
    expect(select).toHaveBeenCalledExactlyOnceWith(undefined);
  });
  it("正文方言匹配的词形不被管理员默认方言偏好过滤", async () => {
    const candidate = sentenceCandidate("source", "color");
    candidate.forms[0]!.dialect = "us";
    candidate.matched_dialect = "us";
    searchTargets.mockResolvedValue({ matches: [candidate], truncated: false });
    const select = vi.fn();
    // 等异步候选和 Cascader 的初始化 effect 完成，再点击展开路径。
    await act(async () => {
      show(
        <SharedSentenceAssociationPicker
          kind="word"
          dialect="us"
          segments={[{ start: 0, end: 5, surface: "color" }]}
          labels={{}}
          onSelect={select}
          onTargetLabel={vi.fn()}
        />
      );
    });
    fireEvent.click(
      await screen.findByText("color", {
        selector: ".v3-component-usage-entry strong"
      })
    );
    fireEvent.click(
      await screen.findByText(/原形 color/, {}, { timeout: 5000 })
    );
    fireEvent.click(await screen.findByText("编造（故事、借口等）"));
    fireEvent.click(screen.getByRole("button", { name: "确认关联" }));
    expect(select).toHaveBeenCalledWith(
      expect.objectContaining({
        source_dialect: "us",
        target: sentenceTarget("source", "us")
      })
    );
  });
  it("路由离开提供继续、放弃和独立保存；保存失败停留原页面并保留输入", async () => {
    const item = example();
    vi.mocked(api.sentences.update)
      .mockRejectedValueOnce(new Error("版本已变化"))
      .mockImplementationOnce(async (_id, input) => ({
        ...item,
        content: input.content,
        revision: 4
      }));
    const router = createMemoryRouter([
      {
        path: "/",
        element: (
          <>
            <Link to="/next">离开词条</Link>
            <SentenceEditor
              sentence={item}
              onClose={vi.fn()}
              onSaved={vi.fn()}
            />
          </>
        )
      },
      { path: "/next", element: <div>下个页面</div> }
    ]);
    show(<RouterProvider router={router} />);
    fireEvent.change(
      screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!,
      { target: { value: "保留我的修改" } }
    );
    fireEvent.click(screen.getByText("离开词条"));
    let dialog = (await screen.findByText("例句还有未保存的修改")).closest(
      '[role="dialog"]'
    )! as HTMLElement;
    fireEvent.click(within(dialog).getByRole("button", { name: "继续编辑" }));
    expect(router.state.location.pathname).toBe("/");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    fireEvent.click(screen.getByText("离开词条"));
    dialog = (await screen.findByText("例句还有未保存的修改")).closest(
      '[role="dialog"]'
    )! as HTMLElement;
    fireEvent.click(
      within(dialog).getByRole("button", { name: "保存例句后离开" })
    );
    await screen.findByText("版本已变化");
    expect(router.state.location.pathname).toBe("/");
    expect(screen.getByDisplayValue("保留我的修改")).toBeInTheDocument();
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    fireEvent.click(screen.getByText("离开词条"));
    const retry = await screen.findByRole("button", { name: "保存例句后离开" });
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);
    await screen.findByText("下个页面");
    expect(api.sentences.update).toHaveBeenCalledTimes(2);
    expect(
      vi.mocked(api.sentences.update).mock.calls[0]![1]
    ).not.toHaveProperty("context_entry_id");
  });
});

it("仅关联账号打开本人例句，正文、等级和译文不可改，关联入口可用", async () => {
  const sentence = example();
  testActor.profile = {
    id: sentence.created_by_admin_id,
    role: "admin",
    permissions: ["sentences.access", "words.access", "sentences.associate"]
  };
  show(
    <SentenceEditor sentence={sentence} onClose={vi.fn()} onSaved={vi.fn()} />
  );
  // 工具已有明确 aria-label，避免覆盖率模式下反复计算整棵弹窗的可访问名称。
  expect(screen.getByLabelText("例句等级")).toBeDisabled();
  expect(await screen.findByLabelText("关联单词")).toBeEnabled();
  expect(screen.queryByLabelText("编辑文本")).toBeNull();
  expect(screen.queryByLabelText("音频")).toBeNull();
});

it.each([
  ["registered", true],
  ["registered", false],
  ["router", true],
  ["router", false]
] as const)(
  "例句 %s 离开保存复用正文快照与有效池校验，配置有效=%s",
  async (kind, configured) => {
    const item = example();
    if (item.content.sentence.en_text.mode !== "unified")
      throw new Error("expected unified fixture");
    item.content.sentence.en_text.common.voice_profile = {
      dubbing: {
        area: "example",
        uk: { mode: configured ? "inherit" : "local" },
        us: { mode: configured ? "inherit" : "local" }
      },
      voices: []
    };
    if (configured)
      speech.recommendations.mockResolvedValue([
        {
          id: "22222222-2222-4222-8222-222222222221",
          name: "英式",
          groupName: "例句",
          locale: "en-GB",
          setting: { voice_id: "sonia", enabled: true, rate_percent: -27 }
        },
        {
          id: "22222222-2222-4222-8222-222222222222",
          name: "美式",
          groupName: "例句",
          locale: "en-US",
          setting: { voice_id: "jenny", enabled: true, rate_percent: -20 }
        }
      ]);
    vi.mocked(api.sentences.update).mockImplementation(async (_id, input) => ({
      ...item,
      revision: 4,
      content: input.content
    }));
    let leave: (() => Promise<boolean>) | undefined;
    const router = createMemoryRouter([
      {
        path: "/",
        element: (
          <>
            <Link to="/next">离开例句</Link>
            <SentenceEditor
              sentence={item}
              registerLeaveGuard={
                kind === "registered"
                  ? (guard) => {
                      leave = guard;
                    }
                  : undefined
              }
              onClose={vi.fn()}
              onSaved={vi.fn()}
            />
          </>
        )
      },
      { path: "/next", element: <div>例句保存后页面</div> }
    ]);
    show(<RouterProvider router={router} />);
    await screen.findByRole("toolbar", { name: "标注工具栏" });
    if (configured)
      await waitFor(() =>
        expect(
          within(
            screen.getByRole("group", { name: "英式 局部推荐" })
          ).getByRole("checkbox", { name: "英式" })
        ).toBeChecked()
      );
    fireEvent.change(
      screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!,
      {
        target: { value: "离开时保留全部修改" }
      }
    );
    let outcome: Promise<boolean> | undefined;
    if (kind === "registered")
      act(() => {
        outcome = leave!();
      });
    else fireEvent.click(screen.getByText("离开例句"));
    fireEvent.click(
      await screen.findByRole("button", { name: "保存例句后离开" })
    );
    if (configured) {
      await waitFor(() => expect(api.sentences.update).toHaveBeenCalledOnce());
      expect(vi.mocked(api.sentences.update).mock.calls[0]![1]).toMatchObject({
        base_revision: 3,
        content: {
          sentence: {
            en_text: {
              common: {
                voice_profile:
                  item.content.sentence.en_text.common.voice_profile
              }
            },
            zh_translations: [{ content: { text: "离开时保留全部修改" } }]
          }
        }
      });
      if (outcome) expect(await outcome).toBe(true);
      else await screen.findByText("例句保存后页面");
    } else {
      await screen.findByText(/英式没有实际可用的已选音色/);
      expect(api.sentences.update).not.toHaveBeenCalled();
      expect(
        screen.getByDisplayValue("离开时保留全部修改")
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe("/");
      if (outcome) expect(await outcome).toBe(false);
    }
  }
);

it("保存 pending 与失败期间切换语言保留例句草稿及 ID，重试只提交原文 DTO", async () => {
  speech.editor = false;
  const sentence = example();
  const saved = vi.fn();
  let rejectSave!: (reason?: unknown) => void;
  vi.mocked(api.sentences.update).mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectSave = reject;
      })
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <QueryClientProvider client={client}>
        <App>
          <SentenceEditor
            sentence={sentence}
            onClose={vi.fn()}
            onSaved={saved}
          />
        </App>
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  const input = screen.getByLabelText("例句正文");
  fireEvent.change(input, { target: { value: "We retain original words." } });
  const translation =
    screen.getAllByPlaceholderText("请输入对应的中文译文")[0]!;
  fireEvent.change(translation, { target: { value: "保留中文原文" } });
  fireEvent.click(sentenceSaveButton());
  await waitFor(() => expect(api.sentences.update).toHaveBeenCalledOnce());
  const first = structuredClone(
    vi.mocked(api.sentences.update).mock.calls[0]![1]
  );
  view.rerender(content("en-US"));
  expect(screen.getByLabelText("Example text")).toBe(input);
  expect(input).toHaveValue("We retain original words.");
  expect(translation).toHaveValue("保留中文原文");
  expect(screen.getByLabelText("Save example")).toBeDisabled();
  expect(api.sentences.update).toHaveBeenCalledOnce();
  await act(async () => rejectSave(undefined));
  expect(
    await screen.findByText("Saving failed. Input is retained. Try again.")
  ).toBeVisible();
  view.rerender(content("zh-Hant"));
  expect(screen.getByText("儲存失敗，輸入已保留，請重試")).toBeVisible();
  vi.mocked(api.sentences.update).mockResolvedValueOnce({
    ...sentence,
    revision: 4,
    content: first.content
  });
  fireEvent.click(screen.getByLabelText("儲存例句"));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  const second = vi.mocked(api.sentences.update).mock.calls[1]![1];
  expect(second).toEqual(first);
  expect(second.content.sentence.id).toBe(sentence.content.sentence.id);
  expect(second.content.sentence.en_text).toMatchObject({
    common: {
      id:
        sentence.content.sentence.en_text.mode === "unified"
          ? sentence.content.sentence.en_text.common.id
          : "",
      value: { text: "We retain original words." }
    }
  });
  expect(second.content.sentence.zh_translations[0]!.content.text).toBe(
    "保留中文原文"
  );
});
