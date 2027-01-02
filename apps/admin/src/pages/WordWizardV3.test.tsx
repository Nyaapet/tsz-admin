import { primaryRegionalVariant } from "@tsz/shared";
import { expandFormContents, isSharedForms } from "@tsz/shared";
import { applyFormsStructure } from "@/features/dictionary/word-creation-v3/sharedFormsModel";
import { changeVoiceText } from "@/features/dictionary/word-creation-v3/components/V3VoiceTextField.test-helper";
import { wordKeys } from "@/features/dictionary/api";
import { partOfSpeechKeys } from "@/features/dictionary/part-of-speech/api";
import { partOfSpeechCatalogFixture } from "@/features/dictionary/word-creation/partOfSpeech.test.helper";
import {
  QueryClient,
  QueryClientProvider,
  focusManager
} from "@tanstack/react-query";
import { HttpError } from "@tsz/api-client";
import { confirmedPublicationAudioFixture } from "@/features/dictionary/PublicationAudioReviewPanel.test-helper";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
  act
} from "@testing-library/react";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import type {
  AdminWordPublicationV3,
  AdminWordV3,
  DraftMeaningsStepContentWritableV3,
  SharedFormsStepContentV3,
  SurfaceMatchPageV3,
  V3DraftValidationIssue
} from "@tsz/types";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  createV3WordRequests,
  type V3WordsApi,
  type V3WordRequests
} from "@/features/dictionary/word-creation-v3/api";
import {
  commonFormFixture,
  formsFixture,
  pronunciationFixture,
  ukUsFormFixture,
  uuidFromInt,
  UUIDS
} from "@/features/dictionary/word-creation-v3/fixtures";
import { WordWizardV3Page, type V3MeaningsStepRenderer } from "./WordWizardV3";

// 原有编排用例覆盖正文编辑器关闭时的手动草稿保存；默认编辑器的直接持久化另有下方回归。
const voiceEditorMode = vi.hoisted(() => ({ enabled: false }));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      get VOICE_EDITOR() {
        return voiceEditorMode.enabled;
      }
    }
  };
});
vi.mock("@/features/dictionary/voice-editor/dataSource", () => {
  const previewAdapter = {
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
    ]
  };
  return {
    adminVoicePreviewAdapter: previewAdapter,
    adminGrammarVoicePreviewAdapter: previewAdapter,
    loadAdminVoiceRecommendations: async () => [],
    adminAudioUploadAdapter: undefined,
    voicePreviewIsMock: false
  };
});

// 编辑用例使用超管，默认只读用例显式切换为普通管理员。
const authMocks = vi.hoisted(() => ({
  profile: {
    id: "019d2c55-1f9e-7f88-a189-a2b8a07153fc",
    permissions: ["words.access", "words.publish"],
    role: "super_admin"
  } as { id: string; role: string; permissions?: string[] } | null
}));

// 页面测试验证词形编辑与保存编排；Azure 合成面板由 V3SynthesisInputs 测试覆盖。
vi.mock(
  "@/features/dictionary/word-creation-v3/components/V3SynthesisInputs",
  () => ({
    V3SynthesisInputs: () => null
  })
);

// 只覆盖 useAuthStore：@/lib/auth 的其余导出被 api/dataSource 真实依赖，整体替换会让模块加载失败。
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ profile: authMocks.profile })
}));

const WORD_ID = "019d2c55-1f9e-7f88-a189-a2b8a07153fb";

function cleanMeanings(posId?: string): AdminWordV3["meanings"] {
  return {
    meaning_groups: [{ id: uuidFromInt(299), name_zh: "", name_en: "" }],
    pos: posId ? [{ pos_id: posId, grammar_structures: [], meanings: [] }] : []
  };
}

function canonicalMeaningsFromWritable(
  content: DraftMeaningsStepContentWritableV3
): AdminWordV3["meanings"] {
  return {
    meaning_groups: content.meaning_groups,
    pos: content.pos.map((pos) => ({
      ...pos,
      meanings: pos.meanings.map((meaning) => ({
        ...meaning,
        sentences: meaning.sentences.map((sentence) => ({
          ...sentence,
          associations: [],
          associations_state: "unresolved"
        }))
      }))
    }))
  };
}

function word(
  overrides: Partial<AdminWordV3> = {}
): AdminWordV3 & { forms: SharedFormsStepContentV3 } {
  const source = overrides.forms ?? formsFixture();
  const forms = isSharedForms(source)
    ? source
    : applyFormsStructure(
        { forms_format: "shared_v1", contents: [], pos: [] },
        source
      );
  if (!isSharedForms(forms)) throw new Error("expected shared fixture");
  return {
    schema_version: 3,
    id: WORD_ID,
    language: "en",
    kind: "word",
    status: "draft",
    revision: 1,
    lifecycle_revision: 1,
    annotation: null,
    annotation_revision: 1,
    has_unpublished_changes: true,
    presentation: {
      label: "centre",
      matched_surfaces: ["centre"],
      strategy_version: "v3"
    },
    meanings: overrides.meanings ?? cleanMeanings(forms.pos[0]?.pos_id),
    completed_steps: ["basics"],
    max_reachable_step: "forms",
    created_by: "019d2c55-1f9e-7f88-a189-a2b8a07153fc",
    created_at: "2026-08-25T00:00:00Z",
    updated_at: "2026-08-25T00:00:00Z",
    ...overrides,
    forms,
    capabilities: {
      shared_form_contents: true,
      publication: { mode: "native" },
      pronunciation_normalization_version: "nfkc_trim_lower_v1",
      ...overrides.capabilities
    }
  };
}

function source(getAnyValue: unknown) {
  return {
    detectV3: vi.fn(),
    surfaceMatchSnapshotPage: vi.fn(),
    createV3: vi.fn(),
    get: vi.fn(async () => getAnyValue),
    inboundReferencesV3: vi.fn(async (wordId: string) => ({
      entry_id: wordId,
      revision: 1,
      nodes: [],
      items: [],
      truncated: false
    })),
    previewFormsImpactV3: vi.fn(async () => ({
      schema_version: 3,
      base_revision: 1,
      requires_confirmation: false,
      affected: []
    })),
    saveFormsStepV3: vi.fn(),
    saveMeaningsStepV3: vi.fn(),
    validateV3: vi.fn(async () => ({
      schema_version: 3,
      validated_revision: 1,
      valid: true,
      issues: []
    })),
    publishV3: vi.fn(),
    listPublications: vi.fn(async () => ({ publications: [] })),
    getPublication: vi.fn(),
    restoreDraftFromPublicationV3: vi.fn()
  } as unknown as V3WordsApi;
}

function publication(
  current: AdminWordV3,
  overrides: Partial<AdminWordPublicationV3> = {}
): AdminWordPublicationV3 {
  return {
    schema_version: 3,
    publication_id: "publication-v3-history",
    entry_id: current.id,
    publication_number: 1,
    source_revision: current.revision,
    published_by_admin_id: current.created_by,
    published_at: "2026-08-25T01:00:00Z",
    is_current: false,
    word: {
      ...current,
      status: "published",
      has_unpublished_changes: false
    },
    ...overrides
  };
}

function impactSurfacePage(nextCursor: string | null): SurfaceMatchPageV3 {
  return {
    schema_version: 3,
    snapshot_id: "impact-snapshot",
    items: [],
    total: 0,
    matched_entry_contexts: [],
    confirmation_reasons: ["unacknowledged_surface_matches"],
    policy_name: "surface_warning_acknowledgement",
    policy_epoch: 9,
    continuation_policy: "enabled",
    next_cursor: nextCursor,
    ...(nextCursor === null
      ? {
          surface_confirmation_token: "surface-terminal-token",
          impact_confirmation_token: "impact-terminal-token"
        }
      : {})
  } as SurfaceMatchPageV3;
}

function renderPage(
  entry: string,
  requests: V3WordRequests,
  renderMeaningsStep?: V3MeaningsStepRenderer,
  state?: unknown,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
) {
  const router = createMemoryRouter(
    [
      {
        path: "/words/:wordId/v3/wizard/:step",
        element: (
          <WordWizardV3Page
            requests={requests}
            renderMeaningsStep={renderMeaningsStep}
          />
        )
      }
    ],
    {
      initialEntries: [state === undefined ? entry : { pathname: entry, state }]
    }
  );
  render(
    <QueryClientProvider client={client}>
      <FeedbackApp>
        <RouterProvider router={router} />
      </FeedbackApp>
    </QueryClientProvider>
  );
  return router;
}

async function contentEditButton(formId = UUIDS.form) {
  return waitFor(() => {
    const button = document.querySelector<HTMLButtonElement>(
      `[data-v3-open-content="${formId}"]`
    );
    expect(button).not.toBeNull();
    return button!;
  });
}

async function openContentEditor(formId = UUIDS.form) {
  fireEvent.click(await contentEditButton(formId));
  return screen.findByLabelText("词形英美通用拼写");
}

function confirmContentEditor() {
  fireEvent.click(screen.getByText("确认，应用到草稿").closest("button")!);
}

async function editContentSpelling(value: string) {
  await changeVoiceText(await openContentEditor(), { target: { value } });
  confirmContentEditor();
}

describe("WordWizardV3Page", () => {
  it("新建后直接输入词义可独立保存，不被自动补齐词形的同形确认拦截", async () => {
    const current = word({ meanings: { meaning_groups: [], pos: [] } });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.previewFormsImpactV3).mockResolvedValue({
      schema_version: 3,
      base_revision: 1,
      requires_confirmation: false,
      affected: [],
      surface_match_page: impactSurfacePage(null)
    });
    vi.mocked(endpoints.saveMeaningsStepV3).mockImplementation(
      async (_wordId, input) => ({
        word: {
          ...current,
          revision: 2,
          meanings: canonicalMeaningsFromWritable(input.content)
        }
      })
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });
    client.setQueryData(partOfSpeechKeys.catalog(), partOfSpeechCatalogFixture);
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints),
      undefined,
      { creationSource: "dictionary" },
      client
    );
    await screen.findByText("词条草稿有未保存修改");
    fireEvent.click(screen.getByText("词义与例句"));
    fireEvent.change(await screen.findByLabelText("定义 1 内容"), {
      target: { value: "博客；网络日志" }
    });
    fireEvent.click(screen.getByText("保存草稿").closest("button")!);
    await waitFor(() =>
      expect(endpoints.saveMeaningsStepV3).toHaveBeenCalledTimes(1)
    );
    expect(endpoints.previewFormsImpactV3).not.toHaveBeenCalled();
    expect(endpoints.saveFormsStepV3).not.toHaveBeenCalled();
    expect(screen.queryByText("词形变更需要在上一步确认")).toBeNull();
    await waitFor(() =>
      expect(screen.getByText("保存草稿").closest("button")).toBeDisabled()
    );
    expect(screen.getByLabelText("定义 1 内容")).toHaveValue("博客；网络日志");
    expect(screen.getByText("词条草稿有未保存修改")).toBeInTheDocument();
  });

  it.each([
    ["content", false],
    ["form_type", false],
    ["content", true],
    ["form_type", true]
  ] as const)(
    "隐藏列偏好不阻断 %s 的深链定位，收起分组=%s",
    async (target, collapsed) => {
      const storageKey = "tsz:admin:table-columns:v1:form-content-overview";
      onTestFinished(() => localStorage.removeItem(storageKey));
      localStorage.setItem(
        storageKey,
        JSON.stringify([
          { key: "edit", visible: false, fixed: "right" },
          { key: "label", visible: false, fixed: "left" },
          { key: "volume", visible: false, fixed: false }
        ])
      );
      const current = word();
      const form = expandFormContents(current.forms).pos[0]!.forms[0]!;
      const variant =
        form.regional_variants.mode === "common"
          ? form.regional_variants.common
          : primaryRegionalVariant(form.regional_variants, "uk");
      const entry = `/words/${WORD_ID}/v3/wizard/forms`;
      const focusedEntry = `${entry}?focus_node=${target === "content" ? variant.id : form.id}`;
      // 先完成异步词条加载及深链 effect，再开始等待目标控件。
      const router = await act(async () =>
        renderPage(
          collapsed ? entry : focusedEntry,
          createV3WordRequests(
            source({ word: current, retired_stable_nodes: [] })
          )
        )
      );
      if (collapsed) {
        const collapse = await waitFor(() => {
          const button = document.querySelector<HTMLButtonElement>(
            'button[aria-label="收起第 1 组词形变化"]'
          );
          expect(button).not.toBeNull();
          return button!;
        });
        fireEvent.click(collapse);
        expect(document.querySelector(".v3-form-overview")).toBeNull();
        await act(() => router.navigate(focusedEntry));
      }
      if (target === "content") {
        // 深链打开懒加载编辑器，覆盖率插桩时首次渲染可能超过默认一秒等待。
        expect(
          await screen.findByLabelText(
            "词形英美通用拼写",
            {},
            { timeout: 5_000 }
          )
        ).toBeVisible();
      } else {
        await waitFor(() => {
          const field = document.querySelector(
            `[data-v3-node-id="${form.id}"][data-v3-field="form_type"]`
          );
          expect(field).not.toBeNull();
          expect(field).toHaveFocus();
        });
      }
      expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual([
        { key: "edit", visible: target === "content", fixed: "right" },
        { key: "label", visible: target === "form_type", fixed: "left" },
        { key: "volume", visible: false, fixed: false }
      ]);
    },
    10_000
  );

  it.each([true, undefined])(
    "展开响应不能因能力位为 %s 而进入编辑",
    async (capability) => {
      const current: AdminWordV3 = { ...word(), forms: formsFixture() };
      if (capability === undefined) {
        delete current.capabilities.shared_form_contents;
      } else {
        current.capabilities.shared_form_contents = capability;
      }
      const endpoints = source({ word: current, retired_stable_nodes: [] });
      renderPage(
        `/words/${WORD_ID}/v3/wizard/forms`,
        createV3WordRequests(endpoints)
      );
      expect(await screen.findByText("词形编辑暂不可用")).toBeVisible();
      expect(screen.queryByText("保存草稿")).not.toBeInTheDocument();
      expect(document.querySelector("[data-v3-open-content]")).toBeNull();
      expect(endpoints.previewFormsImpactV3).not.toHaveBeenCalled();
      expect(endpoints.saveFormsStepV3).not.toHaveBeenCalled();
    }
  );

  it("来源节点已移除时明确提示，并在步骤重定向后保留定位参数", async () => {
    const endpoints = source({ word: word(), retired_stable_nodes: [] });
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/preview?focus_node=removed-source`,
      createV3WordRequests(endpoints)
    );
    expect(await screen.findByText("未找到关联来源内容")).toBeVisible();
    expect(router.state.location.pathname).toContain("/wizard/meanings");
    expect(
      new URLSearchParams(router.state.location.search).get("focus_node")
    ).toBe("removed-source");
    expect(screen.getByText(/请检查来源词条的草稿和已发布内容/)).toBeVisible();
    await act(() => router.navigate(`/words/${WORD_ID}/v3/wizard/forms`));
    expect(screen.queryByText("未找到关联来源内容")).not.toBeInTheDocument();
  });

  it("有效来源节点不会提示丢失", async () => {
    const current = word();
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms?focus_node=${current.forms.pos[0]!.pos_id}`,
      createV3WordRequests(endpoints)
    );
    await contentEditButton();
    expect(screen.queryByText("未找到关联来源内容")).not.toBeInTheDocument();
  });

  it("共享正文确认后才进入页面草稿，影响与保存期间禁止再次编辑", async () => {
    const initial = word();
    const current: AdminWordV3 = {
      ...initial,
      forms: initial.forms
    };
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    let finishImpact!: (
      value: Awaited<ReturnType<V3WordsApi["previewFormsImpactV3"]>>
    ) => void;
    let finishSave!: (
      value: Awaited<ReturnType<V3WordsApi["saveFormsStepV3"]>>
    ) => void;
    vi.mocked(endpoints.previewFormsImpactV3).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishImpact = resolve;
        })
    );
    vi.mocked(endpoints.saveFormsStepV3).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishSave = resolve;
        })
    );
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints)
    );
    // 限定业务入口，避免对整张 AntD 表格计算可访问名。
    const edit = await waitFor(() => {
      const button = document.querySelector<HTMLButtonElement>(
        `[data-v3-open-content="${initial.forms.pos[0]!.forms[0]!.id}"]`
      );
      expect(button).not.toBeNull();
      return button!;
    });
    fireEvent.click(edit);
    const input = await screen.findByLabelText("词形英美通用拼写");
    await changeVoiceText(input, { target: { value: "shared edited" } });
    expect(endpoints.previewFormsImpactV3).not.toHaveBeenCalled();
    expect(endpoints.saveFormsStepV3).not.toHaveBeenCalled();
    expect(screen.getByText("进入词义与例句").closest("button")).toBeDisabled();
    expect(screen.getByText("保存草稿").closest("button")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "收起" }));
    expect(screen.getByText("进入词义与例句").closest("button")).toBeDisabled();
    expect(input).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "展开" }));
    expect(screen.getByLabelText("词形英美通用拼写")).toBe(input);
    fireEvent.click(screen.getByText("确认，应用到草稿").closest("button")!);
    const save = screen.getByText("保存草稿").closest("button")!;
    fireEvent.click(save);
    await waitFor(() =>
      expect(endpoints.previewFormsImpactV3).toHaveBeenCalledOnce()
    );
    expect(edit).toBeDisabled();
    expect(screen.getByText("进入词义与例句").closest("button")).toBeDisabled();
    await act(async () =>
      finishImpact({
        schema_version: 3,
        base_revision: 1,
        requires_confirmation: false,
        affected: []
      })
    );
    await waitFor(() =>
      expect(endpoints.saveFormsStepV3).toHaveBeenCalledOnce()
    );
    expect(edit).toBeDisabled();
    const payload = vi.mocked(endpoints.saveFormsStepV3).mock.calls[0]![1]
      .content;
    expect(JSON.stringify(payload)).toContain("shared edited");
    expect(payload).toHaveProperty("forms_format", "shared_v1");
    await act(async () =>
      finishSave({ word: { ...current, revision: 2, forms: payload } })
    );
    await waitFor(() => expect(edit).toBeEnabled());
    expect(save).toBeDisabled();
    expect(screen.getAllByText("shared edited").length).toBeGreaterThan(0);
  });

  it.each(["forms", "meanings"])(
    "%s 保存按钮在修改后启用，还原原值后禁用",
    async (step) => {
      const current = word();
      const endpoints = source({ word: current, retired_stable_nodes: [] });
      renderPage(
        `/words/${WORD_ID}/v3/wizard/${step}`,
        createV3WordRequests(endpoints)
      );
      const input =
        step === "forms"
          ? await openContentEditor()
          : await screen.findByLabelText("语义区间 1 中文");
      const save = screen.getByText("保存草稿").closest("button")!;
      const original = (input as HTMLInputElement).value;
      expect(save).toBeDisabled();
      await changeVoiceText(input, { target: { value: "edited" } });
      if (step === "forms") confirmContentEditor();
      expect(save).toBeEnabled();
      const restoredInput =
        step === "forms" ? await openContentEditor() : input;
      await changeVoiceText(restoredInput, { target: { value: original } });
      if (step === "forms") confirmContentEditor();
      expect(save).toBeDisabled();
      expect(endpoints.saveFormsStepV3).not.toHaveBeenCalled();
      expect(endpoints.saveMeaningsStepV3).not.toHaveBeenCalled();
    }
  );

  it.each(["forms", "meanings"])(
    "%s 保存失败可重试，成功后禁用并保留输入",
    async (step) => {
      const current = word();
      const endpoints = source({ word: current, retired_stable_nodes: [] });
      if (step === "forms") {
        vi.mocked(endpoints.saveFormsStepV3)
          .mockRejectedValueOnce(new Error("temporary failure"))
          .mockImplementation(async (_id, input) => ({
            word: { ...current, revision: 2, forms: input.content }
          }));
      } else {
        vi.mocked(endpoints.saveMeaningsStepV3)
          .mockRejectedValueOnce(new Error("temporary failure"))
          .mockImplementation(async (_id, input) => ({
            word: {
              ...current,
              revision: 2,
              meanings: canonicalMeaningsFromWritable(input.content)
            }
          }));
      }
      renderPage(
        `/words/${WORD_ID}/v3/wizard/${step}`,
        createV3WordRequests(endpoints)
      );
      const input =
        step === "forms"
          ? await openContentEditor()
          : await screen.findByLabelText("语义区间 1 中文");
      const save = screen.getByText("保存草稿").closest("button")!;
      expect(save).toBeDisabled();
      await changeVoiceText(input, { target: { value: "edited" } });
      if (step === "forms") confirmContentEditor();
      expect(save).toBeEnabled();
      fireEvent.click(save);
      const request =
        step === "forms"
          ? endpoints.saveFormsStepV3
          : endpoints.saveMeaningsStepV3;
      await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(save).toBeEnabled());
      fireEvent.click(save);
      await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(save).toBeDisabled());
      expect(step === "forms" ? await openContentEditor() : input).toHaveValue(
        "edited"
      );
    }
  );

  it.each(["019d2c55-1f9e-7f88-a189-a2b8a07153fc", "someone-else"])(
    "普通管理员 %s 的草稿编辑被强制成只读预览",
    async (id) => {
      authMocks.profile = { id, role: "admin" };
      try {
        const current = word();
        const api = source({ word: current, retired_stable_nodes: [] });
        const router = renderPage(
          `/words/${WORD_ID}/v3/wizard/meanings`,
          createV3WordRequests(api)
        );
        await waitFor(() =>
          expect(router.state.location.pathname).toContain("/preview")
        );
        expect(screen.queryByLabelText("语义区间 1 中文")).toBeNull();
      } finally {
        authMocks.profile = {
          id: "019d2c55-1f9e-7f88-a189-a2b8a07153fc",
          permissions: ["words.access", "words.publish"],
          role: "super_admin"
        };
      }
    }
  );

  it("已有发布授权的普通管理员保留发布检查，但不开放内容编辑", async () => {
    const previous = authMocks.profile;
    authMocks.profile = {
      id: "019d2c55-1f9e-7f88-a189-a2b8a07153fc",
      role: "admin",
      permissions: ["words.access", "words.publish"]
    };
    try {
      const api = source({ word: word(), retired_stable_nodes: [] });
      renderPage(
        `/words/${WORD_ID}/v3/wizard/forms`,
        createV3WordRequests(api)
      );
      expect(await screen.findByText("检查发布条件")).toBeVisible();
      expect(screen.queryByLabelText("语义区间 1 中文")).toBeNull();
    } finally {
      authMocks.profile = previous;
    }
  });

  it("超管可以照常编辑别人的草稿", async () => {
    authMocks.profile = { id: "admin-9", role: "super_admin" };
    try {
      const current = word();
      const api = source({ word: current, retired_stable_nodes: [] });
      const router = renderPage(
        `/words/${WORD_ID}/v3/wizard/meanings`,
        createV3WordRequests(api)
      );
      expect(await screen.findByLabelText("语义区间 1 中文")).toBeVisible();
      expect(router.state.location.pathname).toContain("/meanings");
    } finally {
      authMocks.profile = {
        id: "019d2c55-1f9e-7f88-a189-a2b8a07153fc",
        permissions: ["words.access", "words.publish"],
        role: "super_admin"
      };
    }
  });

  it("未保存摘要实时更新并在返回词形步骤时保留，期间不调用保存或校验", async () => {
    const current = word();
    const api = source({ word: current, retired_stable_nodes: [] });
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/meanings`,
      createV3WordRequests(api)
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "展开词条概览" })
    );
    const field = await screen.findByLabelText("语义区间 1 中文");
    fireEvent.change(field, { target: { value: "即时语义区间" } });
    // 左栏明细现在默认收起，点开才列出条目。
    fireEvent.click(screen.getByRole("button", { name: "展开语义区间" }));
    const group = screen.getByRole("region", { name: "语义区间摘要" });
    expect(within(group).getByText("即时语义区间")).toBeVisible();
    expect(group.querySelector("button")).toHaveAttribute(
      "data-readiness-state",
      "incomplete"
    );
    fireEvent.click(
      within(
        document.querySelector<HTMLElement>(".word-creation-stepper")!
      ).getByText("词形与发音")
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toContain("/forms")
    );
    expect(
      within(screen.getByRole("region", { name: "语义区间摘要" })).getByText(
        "即时语义区间"
      )
    ).toBeVisible();
    expect(screen.getByRole("region", { name: "词条摘要" })).toHaveTextContent(
      "centre"
    );
    expect(api.saveMeaningsStepV3).not.toHaveBeenCalled();
    expect(api.saveFormsStepV3).not.toHaveBeenCalled();
    expect(api.validateV3).not.toHaveBeenCalled();
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("renders the V3 basics route with the established V2 first-step structure instead of a placeholder card", async () => {
    const current = word();
    const api = source({ word: current, retired_stable_nodes: [] });
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/basics`,
      createV3WordRequests(api)
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "展开词条概览" })
    );

    expect(await screen.findByText("STEP 01")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "创建词条" })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /返回智能词库/ })).toBeVisible();
    expect(screen.getByText("当前词条")).toBeVisible();
    expect(document.querySelector(".v3-summary-headword")).toHaveTextContent(
      "centre"
    );
    expect(screen.getByText("完成情况")).toBeVisible();
    expect(screen.getByText("语言识别")).toBeVisible();
    expect(screen.getByText("录入与检测")).toBeInTheDocument();
    expect(screen.getByText("词典检测结果")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "进入词形与发音" })
    ).toBeInTheDocument();
    expect(screen.queryByText("创建信息")).toBeNull();
    expect(screen.getByLabelText("录入词条")).toHaveValue("centre");
    expect(screen.getByLabelText("录入词条")).toHaveAttribute("readonly");

    fireEvent.click(screen.getByRole("button", { name: "进入词形与发音" }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/words/${WORD_ID}/v3/wizard/forms`
      )
    );
    expect(api.detectV3).not.toHaveBeenCalled();
    expect(api.createV3).not.toHaveBeenCalled();
    expect(api.saveFormsStepV3).not.toHaveBeenCalled();
  });

  it("presents all canonical dictionary suggestions without exposing stable IDs or internal names", async () => {
    const firstPos = formsFixture({
      pos: "noun",
      forms: [
        commonFormFixture({
          id: uuidFromInt(301),
          spelling: "centre",
          pronunciations: [
            pronunciationFixture({
              id: uuidFromInt(401),
              dict_phonetic: "/ˈsen.tər/",
              actual_pron: "SEN-tuh"
            }),
            pronunciationFixture({
              id: uuidFromInt(402),
              dict_phonetic: "/ˈsen.trə/",
              actual_pron: "SEN-truh",
              style: "weak"
            })
          ]
        }),
        ukUsFormFixture({
          id: uuidFromInt(302),
          form_type: "plural",
          uk: { spelling: "centres" },
          us: { spelling: "centers" }
        })
      ]
    }).pos[0]!;
    const secondPos = formsFixture({
      pos: "verb",
      pos_id: uuidFromInt(303),
      forms: [
        commonFormFixture({
          id: uuidFromInt(304),
          spelling: "centre"
        })
      ]
    }).pos[0]!;
    const current = word({ forms: { pos: [firstPos, secondPos] } });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/basics`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] }))
    );

    expect(await screen.findByText("确认英美主词与词形")).toBeVisible();
    expect(screen.getAllByText("名词").length).toBeGreaterThan(0);
    expect(screen.getAllByText("动词").length).toBeGreaterThan(0);
    expect(screen.getByText("英式英语 · BrE")).toBeVisible();
    expect(screen.getByText("美式英语 · AmE")).toBeVisible();
    expect(screen.getByDisplayValue("centres")).toHaveAttribute("readonly");
    expect(screen.getByDisplayValue("centers")).toHaveAttribute("readonly");
    expect(screen.getByText("/ˈsen.tər/").parentElement).toHaveTextContent(
      "词典音标：/ˈsen.tər/"
    );
    expect(screen.getByText("/ˈsen.tər/")).toHaveClass("tsz-phonetics");
    expect(screen.getByText("SEN-truh").parentElement).toHaveTextContent(
      "实际发音：SEN-truh"
    );
    expect(screen.getByText("SEN-truh")).toHaveClass(
      "tsz-actual-pronunciation"
    );
    expect(screen.queryByText(uuidFromInt(301))).toBeNull();
    expect(screen.queryByText("membership")).toBeNull();
    expect(screen.queryByText("form_type")).toBeNull();
  });

  it("uses a product empty state instead of the internal unnamed placeholder", async () => {
    const current = word({
      presentation: {
        label: "未命名词条 · 01a03e0c",
        matched_surfaces: ["未命名词条 · 01a03e0c"],
        strategy_version: "v3"
      },
      forms: { pos: [] }
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/basics`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] }))
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "展开词条概览" })
    );

    expect(await screen.findByText("完成情况")).toBeVisible();
    expect(screen.queryByText("完成检测后显示")).toBeNull();
    expect(screen.getByText("未找到内置词典建议")).toBeVisible();
    expect(screen.queryByText(/未命名词条/)).toBeNull();
    expect(screen.getByLabelText("录入词条")).toHaveValue("");
  });

  it("展示词义进度，展开明细不跳转，顶部步骤导航可进入词义页", async () => {
    const current = word({
      presentation: {
        label: "未命名词条 · 01a03e0c",
        matched_surfaces: ["未命名词条", "surface fallback"],
        strategy_version: "v3"
      },
      forms: formsFixture({ pos_id: uuidFromInt(502) }),
      meanings: {
        meaning_groups: [
          { id: uuidFromInt(501), name_zh: "动作", name_en: "action" }
        ],
        pos: [
          {
            pos_id: uuidFromInt(502),
            grammar_structures: [{ id: uuidFromInt(503), variants: [] }],
            meanings: [
              {
                id: uuidFromInt(504),
                sub_pos: "",
                level: "A1",
                depends_on_context: false,
                definitions: [],
                sentences: [
                  {
                    id: uuidFromInt(505),
                    level: "A1",
                    en_text: {
                      mode: "unified",
                      common: {
                        id: uuidFromInt(506),
                        origin: "manual",
                        value: {
                          version: 1,
                          text: "Example.",
                          spans: [],
                          liaisons: []
                        }
                      }
                    },
                    zh_text_id: uuidFromInt(507),
                    zh_text: {
                      version: 1,
                      text: "例句。",
                      spans: [],
                      liaisons: []
                    },
                    zh_translations: [
                      {
                        id: uuidFromInt(507),
                        band: "adapted_creation",
                        content: {
                          version: 1,
                          text: "例句。",
                          spans: [],
                          liaisons: []
                        }
                      }
                    ],
                    links: [],
                    associations: [],
                    associations_state: "resolved"
                  }
                ],
                relations: []
              }
            ]
          }
        ]
      }
    });
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/basics`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] }))
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "展开词条概览" })
    );

    expect(await screen.findByLabelText("录入词条")).toHaveValue(
      "surface fallback"
    );
    // 进度行的可及名现在由 aria-label 给出（展开/收起 + 名称），计数只在文本里。
    expect(
      screen.getByRole("button", { name: "展开语义区间" })
    ).toHaveTextContent("1");
    expect(
      screen.getByRole("button", { name: "展开语法结构" })
    ).toHaveTextContent("1");
    expect(
      screen.getByRole("button", { name: "展开多维词义" })
    ).toHaveTextContent("1");
    fireEvent.click(screen.getByRole("button", { name: "展开多维例句" }));
    expect(router.state.location.pathname).toBe(
      `/words/${WORD_ID}/v3/wizard/basics`
    );
    expect(
      screen.getByRole("button", { name: "收起多维例句" })
    ).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(
      within(
        document.querySelector<HTMLElement>(".word-creation-stepper")!
      ).getByText("词义与例句")
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/words/${WORD_ID}/v3/wizard/meanings`
      )
    );
  });

  it("falls back to a regional canonical spelling and presents missing pronunciation safely", async () => {
    const regional = ukUsFormFixture({
      id: uuidFromInt(601),
      uk: { spelling: "", pronunciations: [] },
      us: {
        spelling: "color",
        pronunciations: [
          {
            id: uuidFromInt(602),
            dict_phonetic: "",
            actual_pron: ""
          }
        ]
      }
    });
    const current = word({
      presentation: {
        label: " ",
        matched_surfaces: ["未命名词条"],
        strategy_version: "v3"
      },
      forms: formsFixture({ forms: [regional] })
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/basics`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] }))
    );

    expect(await screen.findByLabelText("录入词条")).toHaveValue("color");
    expect(screen.getByText("暂无词典发音建议")).toBeVisible();
    expect(screen.queryByText(/词典音标：/)).toBeNull();
    expect(screen.queryByText(/实际发音：/)).toBeNull();
  });

  it("loads through get, narrows V3 and wires the controlled T4 forms slot", async () => {
    const current = word();
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints)
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "展开词条概览" })
    );

    expect(await screen.findByText("centre · 词形与发音")).toBeInTheDocument();
    expect(screen.getByText("STEP 02")).toBeVisible();
    expect(screen.getByText("当前词条")).toBeVisible();
    expect(document.querySelector(".v3-summary-headword")).toHaveTextContent(
      "centre"
    );
    expect(screen.getByText("完成情况")).toBeVisible();
    expect(document.querySelector(".word-creation-page")).not.toBeNull();
    expect(document.querySelector(".word-creation-stepper")).not.toBeNull();
    expect(document.querySelector(".word-creation-summary")).not.toBeNull();
    // 全页角色查询会在 jsdom 中反复计算继承样式；按可见词性文字定位所属 tab。
    const nounTab = screen
      .getByText("名词", { exact: true })
      .closest('[role="tab"]');
    expect(nounTab).toBeInTheDocument();
    expect(nounTab).toBeVisible();
    const actions = within(
      document.querySelector<HTMLElement>(".word-step-actions")!
    );
    expect(actions.queryByRole("button", { name: "上一步" })).toBeNull();
    expect(
      screen.getByText("保存草稿", { exact: true }).closest("button")!
    ).toBeInTheDocument();
    expect(screen.getByText("进入词义与例句").closest("button")).toBeVisible();
    expect(endpoints.get).toHaveBeenCalledWith(WORD_ID);
  }, 20_000);

  it("loads every surface page and saves the draft with both tokens without a second confirmation", async () => {
    const current = word();
    const firstPage = impactSurfacePage("cursor-2");
    const terminalPage = impactSurfacePage(null);
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.previewFormsImpactV3).mockResolvedValueOnce({
      schema_version: 3,
      base_revision: 1,
      requires_confirmation: true,
      affected: [
        {
          node_id: current.forms.pos[0]!.forms[0]!.id,
          node_type: "form",
          reason: "referenced by an existing meaning"
        }
      ],
      surface_match_page: firstPage
    });
    let finishSurface!: (page: SurfaceMatchPageV3) => void;
    vi.mocked(endpoints.surfaceMatchSnapshotPage).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSurface = resolve;
        })
    );
    vi.mocked(endpoints.saveFormsStepV3).mockResolvedValueOnce({
      word: { ...current, revision: 2 }
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints)
    );

    const editedForms = structuredClone(current.forms);
    const firstVariant = editedForms.contents[0]!.regional_variants;
    if (firstVariant.mode !== "common")
      throw new Error("expected common fixture");
    firstVariant.common.spelling = "centre-edited";
    await editContentSpelling("centre-edited");
    fireEvent.click(await screen.findByText("保存草稿"));

    await waitFor(() =>
      expect(endpoints.previewFormsImpactV3).toHaveBeenCalledWith(WORD_ID, {
        schema_version: 3,
        base_revision: 1,
        content: editedForms
      })
    );
    await waitFor(() =>
      expect(endpoints.surfaceMatchSnapshotPage).toHaveBeenCalledWith(
        "impact-snapshot",
        "cursor-2",
        expect.any(AbortSignal)
      )
    );
    expect(endpoints.saveFormsStepV3).not.toHaveBeenCalled();
    expect(screen.queryByText("保存前请确认影响")).toBeNull();
    expect(screen.queryByText("确认影响并保存草稿")).toBeNull();
    expect(screen.getByText("保存草稿").closest("button")).toBeDisabled();
    await act(async () => finishSurface(terminalPage));

    await waitFor(() =>
      expect(endpoints.saveFormsStepV3).toHaveBeenCalledWith(WORD_ID, {
        schema_version: 3,
        base_revision: 1,
        intent: "save",
        content: editedForms,
        confirmed_surface_match_token: "surface-terminal-token",
        confirmed_impact_token: "impact-terminal-token"
      })
    );
  });

  it("automatically includes an impact-only token when saving a forms draft", async () => {
    const current = word();
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.previewFormsImpactV3).mockResolvedValueOnce({
      schema_version: 3,
      base_revision: 1,
      requires_confirmation: true,
      affected: [
        {
          node_id: UUIDS.form,
          node_type: "form",
          reason: "referenced by an existing meaning"
        }
      ],
      confirmation_token: "impact-only-token"
    });
    vi.mocked(endpoints.saveFormsStepV3).mockResolvedValueOnce({
      word: { ...current, revision: 2 }
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints)
    );
    await editContentSpelling("centre-updated");
    fireEvent.click(screen.getByText("保存草稿"));
    await waitFor(() =>
      expect(endpoints.saveFormsStepV3).toHaveBeenCalledWith(
        WORD_ID,
        expect.objectContaining({
          intent: "save",
          confirmed_impact_token: "impact-only-token"
        })
      )
    );
    expect(endpoints.surfaceMatchSnapshotPage).not.toHaveBeenCalled();
    expect(screen.queryByText("确认影响并保存草稿")).toBeNull();
    expect(
      vi.mocked(endpoints.saveFormsStepV3).mock.calls[0]![1]
    ).not.toHaveProperty("confirmed_surface_match_token");
  });

  it("saves immediately after an impact preview that needs no confirmation", async () => {
    const current = word();
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.saveFormsStepV3).mockResolvedValueOnce({
      word: { ...current, revision: 2 }
    });
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: 60_000, retry: false } }
    });
    const listKey = wordKeys.list({ page: 1 });
    client.setQueryData(listKey, { annotation_visible: false });
    client.setQueryData(wordKeys.stats(), { total: 1 });
    expect(client.getQueryState(listKey)?.isInvalidated).toBe(false);
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints),
      undefined,
      undefined,
      client
    );

    const editedForms = structuredClone(current.forms);
    const firstVariant = editedForms.contents[0]!.regional_variants;
    if (firstVariant.mode !== "common")
      throw new Error("expected common fixture");
    firstVariant.common.spelling = "centre-edited";
    await editContentSpelling("centre-edited");
    fireEvent.click(await screen.findByText("保存草稿"));

    await waitFor(() =>
      expect(endpoints.previewFormsImpactV3).toHaveBeenCalledTimes(1)
    );
    await waitFor(() =>
      expect(endpoints.saveFormsStepV3).toHaveBeenCalledWith(WORD_ID, {
        schema_version: 3,
        base_revision: 1,
        intent: "save",
        content: editedForms
      })
    );
    await waitFor(() =>
      expect(client.getQueryState(listKey)?.isInvalidated).toBe(true)
    );
    expect(client.getQueryState(wordKeys.stats())?.isInvalidated).toBe(true);
    expect(
      client.getQueryData<{ word: AdminWordV3 }>([
        "admin-words",
        "detail-v3",
        WORD_ID
      ])?.word.revision
    ).toBe(2);
  });

  it("影响预览提示引用破坏但允许保存草稿，节点徽标仍保留", async () => {
    const current = word();
    const pos = current.forms.pos[0]!;
    const base = pos.forms[0]!;
    const variantId =
      base.regional_bindings.mode === "common"
        ? base.regional_bindings.common.id
        : primaryRegionalVariant(base.regional_bindings, "uk").id;
    const reference = {
      id: "shared_sentence:annotation-1",
      kind: "shared_sentence" as const,
      target: {
        pos_id: pos.pos_id,
        base_form_id: base.id,
        form_id: base.id,
        variant_id: variantId,
        meaning_id: "meaning-1"
      },
      stale: false,
      source: {
        sentence_id: "sentence-1",
        sentence_revision: 1,
        sentence_text: "The centre holds.",
        source_dialect: "common" as const,
        segments: [{ start: 4, end: 10, surface: "centre" }]
      }
    };
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.inboundReferencesV3).mockResolvedValue({
      entry_id: WORD_ID,
      revision: 1,
      nodes: [
        { node_id: pos.pos_id, node_type: "pos", total: 1 },
        { node_id: base.id, node_type: "form", total: 1 },
        { node_id: variantId, node_type: "variant", total: 1 },
        { node_id: "meaning-1", node_type: "meaning", total: 1 }
      ],
      items: [reference],
      truncated: false
    });
    vi.mocked(endpoints.previewFormsImpactV3).mockResolvedValueOnce({
      schema_version: 3,
      base_revision: 1,
      requires_confirmation: false,
      affected: [],
      blocked_references: [{ ...reference, stale: true }]
    });
    vi.mocked(endpoints.saveFormsStepV3).mockImplementation(
      async (_id, input) => ({
        word: { ...current, revision: 2, forms: input.content },
        retired_stable_nodes: []
      })
    );
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints)
    );

    // 整页按角色查会逐个元素算继承样式，jsdom 里这一页会卡死；徽标的可及名就是 aria-label，按标签查。
    expect(await screen.findAllByLabelText("查看 1 处关联")).not.toHaveLength(
      0
    );
    // TASK#58：被引用不再锁英美结构开关（引用按语义坐标重解析）。
    const spelling = await openContentEditor();
    expect(screen.getByLabelText("拼写有英美区别")).not.toBeDisabled();
    await changeVoiceText(spelling, { target: { value: "center" } });
    confirmContentEditor();
    expect(screen.getByText("保存草稿").closest("button")).toBeEnabled();
    expect(
      screen.getByText("修改后的拼写与关联内容不一致，处理后才能发布")
    ).toBeVisible();
    fireEvent.click(screen.getByText("保存草稿"));
    await waitFor(() =>
      expect(endpoints.previewFormsImpactV3).toHaveBeenCalledTimes(1)
    );
    await waitFor(() =>
      expect(endpoints.saveFormsStepV3).toHaveBeenCalledTimes(1)
    );
    expect(
      vi.mocked(endpoints.saveFormsStepV3).mock.calls[0]![1]
    ).toMatchObject({
      base_revision: 1,
      intent: "save",
      content: {
        forms_format: "shared_v1",
        contents: [{ regional_variants: { common: { spelling: "center" } } }]
      }
    });
  });

  it("窗口重新聚焦时重取引用：在来源词条标签页解除引用后切回即可解锁", async () => {
    const current = word();
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    // 和线上 admin 一样带全局 staleTime：没单独设 staleTime 的查询一分钟内聚焦不会重取。
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } }
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints),
      undefined,
      undefined,
      client
    );
    await waitFor(() =>
      expect(endpoints.inboundReferencesV3).toHaveBeenCalled()
    );
    const callsBeforeFocus = vi.mocked(endpoints.inboundReferencesV3).mock.calls
      .length;
    try {
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      await waitFor(() =>
        expect(
          vi.mocked(endpoints.inboundReferencesV3).mock.calls.length
        ).toBeGreaterThan(callsBeforeFocus)
      );
    } finally {
      focusManager.setFocused(undefined);
    }
  });

  it("失效引用只在「引用已失效」里列一次，不在拼写冲突提示里重复", async () => {
    const current = word();
    const pos = current.forms.pos[0]!;
    const base = pos.forms[0]!;
    const variantId =
      base.regional_bindings.mode === "common"
        ? base.regional_bindings.common.id
        : primaryRegionalVariant(base.regional_bindings, "uk").id;
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.inboundReferencesV3).mockResolvedValue({
      entry_id: WORD_ID,
      revision: 1,
      nodes: [
        { node_id: pos.pos_id, node_type: "pos", total: 1 },
        { node_id: base.id, node_type: "form", total: 1 },
        { node_id: variantId, node_type: "variant", total: 1 }
      ],
      items: [
        {
          id: "shared_sentence:annotation-stale",
          kind: "shared_sentence" as const,
          target: {
            pos_id: pos.pos_id,
            base_form_id: base.id,
            form_id: base.id,
            variant_id: variantId,
            meaning_id: "meaning-1"
          },
          // 片段已被改成 center，和草稿里的 centre 对不上：既是失效引用，也是拼写冲突。
          stale: true,
          source: {
            sentence_id: "sentence-1",
            sentence_revision: 1,
            sentence_text: "The center holds.",
            source_dialect: "common" as const,
            segments: [{ start: 4, end: 10, surface: "center" }]
          }
        }
      ],
      truncated: false
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints)
    );

    expect(
      await screen.findByText("存在 1 处关联失效，处理后才能发布")
    ).toBeInTheDocument();
    await openContentEditor();
    // 输入框旁的即时标红照常；顶部只是不再多出一条列同一引用的红条。
    expect(
      screen.getByText(/与关联内容中的文字“center”不一致/)
    ).toBeInTheDocument();
    expect(
      screen.queryByText("修改后的拼写与关联内容不一致，处理后才能发布")
    ).toBeNull();
    expect(document.querySelectorAll(".v3-reference-item")).toHaveLength(1);
    // 草稿保存只拦本次改动破坏的引用：旧的失效引用只挡发布，保存按钮不因它禁用、不挂原因提示。
    expect(screen.getByText(/处理完这些关联后才能发布/)).toBeInTheDocument();
    expect(
      screen.getByText("保存草稿").closest(".v3-disabled-reason")
    ).toBeNull();
    // 有改动、拼写仍与失效片段对不上：旧冲突不挡，保存照样可点。
    await changeVoiceText(screen.getByLabelText("词形英美通用拼写"), {
      target: { value: "centres" }
    });
    confirmContentEditor();
    expect(screen.getByText("保存草稿").closest("button")).not.toBeDisabled();
  });

  it("引用接口不可用时给出提示但不阻塞编辑与保存", async () => {
    const current = word();
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.inboundReferencesV3).mockRejectedValue(
      new HttpError(500, "boom", [], "internal_error")
    );
    vi.mocked(endpoints.saveFormsStepV3).mockResolvedValueOnce({
      word: { ...current, revision: 2 }
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints)
    );
    expect(await screen.findByText("暂时无法查看关联信息")).toBeInTheDocument();
    await editContentSpelling("centre-edited");
    fireEvent.click(screen.getByText("保存草稿"));
    await waitFor(() =>
      expect(endpoints.saveFormsStepV3).toHaveBeenCalledTimes(1)
    );
  });

  it("不完整词形往返词义步骤保留未保存草稿且纯导航不发请求", async () => {
    const current = word({ meanings: { meaning_groups: [], pos: [] } });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints)
    );

    await editContentSpelling("center-unsaved");
    fireEvent.click(screen.getByText("进入词义与例句"));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/words/${WORD_ID}/v3/wizard/meanings`
      )
    );
    expect(await screen.findByLabelText("语义区间 1 中文")).toHaveValue("");
    const formsStep = screen
      .getAllByText("词形与发音")
      .find((item) => item.closest(".word-editor-step"));
    if (!formsStep) throw new Error("forms step navigation not found");
    fireEvent.click(formsStep);
    expect(await openContentEditor()).toHaveValue("center-unsaved");
    expect(endpoints.previewFormsImpactV3).not.toHaveBeenCalled();
    expect(endpoints.saveFormsStepV3).not.toHaveBeenCalled();
    expect(endpoints.saveMeaningsStepV3).not.toHaveBeenCalled();
  }, 20_000);

  it("max=forms 的 draft 直接刷新 meanings 仍停留并可编辑", async () => {
    const current = word({
      completed_steps: ["basics"],
      max_reachable_step: "forms"
    });
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/meanings`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] }))
    );

    expect(await screen.findByText("STEP 03")).toBeVisible();
    expect(screen.getByLabelText("语义区间 1 中文")).toBeEnabled();
    expect(router.state.location.pathname).toBe(
      `/words/${WORD_ID}/v3/wizard/meanings`
    );
  });

  it("forms 未完成时保存 meanings 草稿并保留服务端完成状态", async () => {
    const current = word({
      completed_steps: ["basics"],
      max_reachable_step: "forms"
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.saveMeaningsStepV3).mockImplementationOnce(
      async (_wordId, input) => ({
        word: {
          ...current,
          revision: 2,
          meanings: canonicalMeaningsFromWritable(input.content),
          completed_steps: ["basics"],
          max_reachable_step: "forms"
        }
      })
    );
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/meanings`,
      createV3WordRequests(endpoints)
    );

    fireEvent.change(await screen.findByLabelText("语义区间 1 中文"), {
      target: { value: "先保存的词义草稿" }
    });
    fireEvent.click(screen.getByText("保存草稿").closest("button")!);

    await waitFor(() =>
      expect(endpoints.saveMeaningsStepV3).toHaveBeenCalledWith(
        WORD_ID,
        expect.objectContaining({ base_revision: 1, intent: "save" })
      )
    );
    expect(endpoints.saveFormsStepV3).not.toHaveBeenCalled();
    expect(await screen.findByLabelText("语义区间 1 中文")).toHaveValue(
      "先保存的词义草稿"
    );
    expect(router.state.location.pathname).toBe(
      `/words/${WORD_ID}/v3/wizard/meanings`
    );
  });

  it("re-previews after a failed draft save and never reuses a token for changed forms", async () => {
    const current = word();
    const formId = current.forms.pos[0]!.forms[0]!.id;
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.previewFormsImpactV3)
      .mockResolvedValueOnce({
        schema_version: 3,
        base_revision: 1,
        requires_confirmation: true,
        affected: [
          {
            node_id: formId,
            node_type: "form",
            reason: "referenced by an existing relation"
          }
        ],
        surface_match_page: impactSurfacePage(null)
      })
      .mockResolvedValueOnce({
        schema_version: 3,
        base_revision: 1,
        requires_confirmation: false,
        affected: []
      });
    vi.mocked(endpoints.saveFormsStepV3)
      .mockRejectedValueOnce(new TypeError("network unavailable"))
      .mockResolvedValueOnce({ word: { ...current, revision: 2 } });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints)
    );

    await editContentSpelling("centre-edited");
    fireEvent.click(await screen.findByText("保存草稿"));
    await waitFor(() =>
      expect(endpoints.saveFormsStepV3).toHaveBeenCalledTimes(1)
    );
    expect(vi.mocked(endpoints.saveFormsStepV3).mock.calls[0]![1]).toEqual(
      expect.objectContaining({
        confirmed_impact_token: "impact-terminal-token",
        confirmed_surface_match_token: "surface-terminal-token"
      })
    );
    await waitFor(() =>
      expect(screen.getByText("保存草稿").closest("button")).toBeEnabled()
    );
    await editContentSpelling("center-updated");
    fireEvent.click(screen.getByText("保存草稿"));

    await waitFor(() =>
      expect(endpoints.saveFormsStepV3).toHaveBeenCalledTimes(2)
    );
    expect(endpoints.previewFormsImpactV3).toHaveBeenCalledTimes(2);
    const request = vi.mocked(endpoints.saveFormsStepV3).mock.calls[1]![1];
    const variants = expandFormContents(request.content).pos[0]!.forms[0]!
      .regional_variants;
    expect(
      variants.mode === "common" ? variants.common.spelling : undefined
    ).toBe("center-updated");
    expect(request).not.toHaveProperty("confirmed_impact_token");
    expect(request).not.toHaveProperty("confirmed_surface_match_token");
  });

  it("keeps the draft when surface loading fails and retries the full check before saving", async () => {
    const current = word();
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.previewFormsImpactV3).mockResolvedValue({
      schema_version: 3,
      base_revision: 1,
      requires_confirmation: true,
      affected: [],
      surface_match_page: impactSurfacePage("cursor-2")
    });
    vi.mocked(endpoints.surfaceMatchSnapshotPage)
      .mockRejectedValueOnce(new TypeError("network unavailable"))
      .mockResolvedValueOnce(impactSurfacePage(null));
    vi.mocked(endpoints.saveFormsStepV3).mockResolvedValueOnce({
      word: { ...current, revision: 2 }
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints)
    );
    await editContentSpelling("centre-preserved");
    fireEvent.click(await screen.findByText("保存草稿"));
    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();
    expect(endpoints.saveFormsStepV3).not.toHaveBeenCalled();
    expect(screen.getByText("centre-preserved")).toBeInTheDocument();
    fireEvent.click(screen.getByText(/^重\s*试$/u).closest("button")!);
    await waitFor(() =>
      expect(endpoints.saveFormsStepV3).toHaveBeenCalledTimes(1)
    );
    expect(endpoints.previewFormsImpactV3).toHaveBeenCalledTimes(2);
    expect(endpoints.surfaceMatchSnapshotPage).toHaveBeenCalledTimes(2);
    expect(vi.mocked(endpoints.saveFormsStepV3).mock.calls[0]![1]).toEqual(
      expect.objectContaining({
        confirmed_impact_token: "impact-terminal-token",
        confirmed_surface_match_token: "surface-terminal-token"
      })
    );
  });

  it("fails closed when get is not schema V3", async () => {
    const endpoints = source({ word: { schema_version: 2 } });
    renderPage(
      "/words/legacy-v2/v3/wizard/forms",
      createV3WordRequests(endpoints)
    );

    expect(await screen.findByText("无法打开词条")).toBeInTheDocument();
    expect(
      screen.getByText("当前前端不支持该词条数据版本，请升级后重试")
    ).toBeInTheDocument();
    expect(screen.queryByText("noun")).toBeNull();
  });

  it("maps preview to the T5B controlled controller without duplicate requests", async () => {
    const current = word({
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      capabilities: {
        publication: { mode: "native" },
        pronunciation_normalization_version: "nfkc_trim_lower_v1"
      }
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/preview`,
      createV3WordRequests(endpoints)
    );

    const prepare = await screen.findByRole("button", {
      name: "检查发布条件"
    });
    fireEvent.click(prepare);
    fireEvent.click(prepare);

    await waitFor(() => expect(endpoints.validateV3).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(endpoints.previewFormsImpactV3).toHaveBeenCalledTimes(1)
    );
  });

  it("未完成的草稿直达预览时返回词义步骤，且预览入口禁用", async () => {
    const current = word({
      completed_steps: ["basics"],
      max_reachable_step: "forms"
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/preview`,
      createV3WordRequests(endpoints)
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/words/${WORD_ID}/v3/wizard/meanings`
      )
    );
    const previewStep = (await screen.findByText("预览并生效")).closest(
      ".word-editor-step"
    )!;
    expect(previewStep).toBeDisabled();
    fireEvent.click(previewStep);
    expect(router.state.location.pathname).toBe(
      `/words/${WORD_ID}/v3/wizard/meanings`
    );
    expect(endpoints.validateV3).not.toHaveBeenCalled();
    expect(endpoints.publishV3).not.toHaveBeenCalled();
  });

  it("preserves an unsaved forms draft across steps and gates canonical preview actions", async () => {
    const current = word({
      status: "draft",
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      capabilities: {
        publication: { mode: "native" },
        pronunciation_normalization_version: "nfkc_trim_lower_v1"
      }
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    const historical = publication(current);
    vi.mocked(endpoints.listPublications).mockResolvedValue({
      publications: [historical]
    });
    vi.mocked(endpoints.getPublication).mockResolvedValue({
      publication: historical
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms?mode=edit`,
      createV3WordRequests(endpoints)
    );

    await editContentSpelling("centre-local-draft");
    fireEvent.click(screen.getByText("词义与例句"));
    expect(
      await screen.findByText("添加语义区间", { exact: true })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("词形与发音"));
    expect(await openContentEditor()).toHaveValue("centre-local-draft");
    confirmContentEditor();

    fireEvent.click(screen.getByText("预览并生效"));

    expect(await screen.findByText("请先保存未保存的草稿")).toBeInTheDocument();
    expect(
      screen.queryByText("检查发布条件", { exact: true })?.closest("button") ??
        null
    ).toBeNull();
    expect(endpoints.validateV3).not.toHaveBeenCalled();
    expect(endpoints.previewFormsImpactV3).not.toHaveBeenCalled();
    expect(endpoints.publishV3).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("查看第 1 次发布"));
    expect(
      await screen.findByText("请先保存或放弃未保存的草稿")
    ).toBeInTheDocument();
    expect(
      screen.getByText("恢复到草稿", { exact: true }).closest("button")!
    ).toBeDisabled();
    expect(endpoints.restoreDraftFromPublicationV3).not.toHaveBeenCalled();
  });

  it("preserves an unsaved meanings draft across steps and gates canonical preview actions", async () => {
    const current = word({
      status: "draft",
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      capabilities: {
        publication: { mode: "native" },
        pronunciation_normalization_version: "nfkc_trim_lower_v1"
      }
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    const historical = publication(current);
    vi.mocked(endpoints.listPublications).mockResolvedValue({
      publications: [historical]
    });
    vi.mocked(endpoints.getPublication).mockResolvedValue({
      publication: historical
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/meanings?mode=edit`,
      createV3WordRequests(endpoints)
    );

    fireEvent.click(
      (await screen.findByText("添加语义区间")).closest("button")!
    );
    const groupName = await screen.findByLabelText("语义区间 1 中文");
    fireEvent.change(groupName, { target: { value: "本地释义组" } });
    fireEvent.click(screen.getByText("词形与发音"));
    expect(await contentEditButton()).toBeInTheDocument();
    fireEvent.click(screen.getByText("词义与例句"));
    expect(await screen.findByLabelText("语义区间 1 中文")).toHaveValue(
      "本地释义组"
    );

    fireEvent.click(screen.getByText("预览并生效"));

    expect(await screen.findByText("请先保存未保存的草稿")).toBeInTheDocument();
    expect(
      screen.queryByText("检查发布条件", { exact: true })?.closest("button") ??
        null
    ).toBeNull();
    expect(endpoints.validateV3).not.toHaveBeenCalled();
    expect(endpoints.previewFormsImpactV3).not.toHaveBeenCalled();
    expect(endpoints.publishV3).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("查看第 1 次发布"));
    expect(
      await screen.findByText("请先保存或放弃未保存的草稿")
    ).toBeInTheDocument();
    expect(
      screen.getByText("恢复到草稿", { exact: true }).closest("button")!
    ).toBeDisabled();
    expect(endpoints.restoreDraftFromPublicationV3).not.toHaveBeenCalled();
  });

  it("仅词义有未保存修改时，在词形步骤也能保存并清除提示", async () => {
    const current = word({
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview"
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.saveMeaningsStepV3).mockImplementationOnce(
      async (_wordId, input) => ({
        word: {
          ...current,
          revision: 2,
          meanings: canonicalMeaningsFromWritable(input.content)
        }
      })
    );
    renderPage(
      `/words/${WORD_ID}/v3/wizard/meanings`,
      createV3WordRequests(endpoints)
    );

    fireEvent.change(await screen.findByLabelText("语义区间 1 中文"), {
      target: { value: "从词形步骤保存的词义" }
    });
    fireEvent.click(screen.getByText("词形与发音"));
    await contentEditButton();
    expect(screen.getByText("词条草稿有未保存修改")).toBeVisible();
    const save = screen.getByText("保存草稿").closest("button")!;
    expect(save).toBeEnabled();
    fireEvent.click(save);

    await waitFor(() =>
      expect(screen.queryByText("词条草稿有未保存修改")).toBeNull()
    );
    expect(save).toBeDisabled();
    expect(endpoints.saveFormsStepV3).not.toHaveBeenCalled();
    expect(endpoints.previewFormsImpactV3).not.toHaveBeenCalled();
    expect(endpoints.saveMeaningsStepV3).toHaveBeenCalledWith(
      WORD_ID,
      expect.objectContaining({
        base_revision: 1,
        intent: "save",
        content: expect.objectContaining({
          meaning_groups: [
            expect.objectContaining({ name_zh: "从词形步骤保存的词义" })
          ]
        })
      })
    );
    fireEvent.click(screen.getByText("词义与例句"));
    expect(await screen.findByLabelText("语义区间 1 中文")).toHaveValue(
      "从词形步骤保存的词义"
    );
  });

  it.each([undefined, "forms", "meanings"] as const)(
    "词形与词义都有修改时保存全部草稿，失败后可重试（%s）",
    async (failedStep) => {
      const current = word({
        completed_steps: ["basics", "forms", "meanings"],
        max_reachable_step: "preview"
      });
      const endpoints = source({ word: current, retired_stable_nodes: [] });
      if (failedStep === "forms") {
        vi.mocked(endpoints.saveFormsStepV3).mockRejectedValueOnce(
          new HttpError(500, "temporary failure", [], "internal_error")
        );
      }
      if (failedStep === "meanings") {
        vi.mocked(endpoints.saveMeaningsStepV3).mockRejectedValueOnce(
          new HttpError(500, "temporary failure", [], "internal_error")
        );
      }
      vi.mocked(endpoints.saveFormsStepV3).mockImplementationOnce(
        async (_wordId, input) => ({
          word: { ...current, revision: 2, forms: input.content }
        })
      );
      vi.mocked(endpoints.saveMeaningsStepV3).mockImplementationOnce(
        async (_wordId, input) => ({
          word: {
            ...current,
            revision: 3,
            forms: vi.mocked(endpoints.saveFormsStepV3).mock.calls[0]![1]
              .content,
            meanings: canonicalMeaningsFromWritable(input.content)
          }
        })
      );
      renderPage(
        `/words/${WORD_ID}/v3/wizard/meanings`,
        createV3WordRequests(endpoints)
      );

      fireEvent.click(
        (await screen.findByText("添加语义区间")).closest("button")!
      );
      fireEvent.change(await screen.findByLabelText("语义区间 1 中文"), {
        target: { value: "词形保存后仍保留" }
      });
      fireEvent.click(screen.getByText("词形与发音"));
      await editContentSpelling("centre-forms-saved");
      const save = screen.getByText("保存草稿").closest("button")!;
      fireEvent.click(save);
      if (failedStep) {
        await screen.findByText("服务暂时不可用");
        await waitFor(() => expect(save).toBeEnabled());
        expect(screen.getByText("词条草稿有未保存修改")).toBeVisible();
        if (failedStep === "forms") {
          expect(endpoints.saveMeaningsStepV3).not.toHaveBeenCalled();
        }
        fireEvent.click(save);
      }

      await waitFor(() =>
        expect(screen.queryByText("词条草稿有未保存修改")).toBeNull()
      );
      expect(endpoints.saveFormsStepV3).toHaveBeenCalledTimes(
        failedStep === "forms" ? 2 : 1
      );
      expect(endpoints.saveMeaningsStepV3).toHaveBeenCalledTimes(
        failedStep === "meanings" ? 2 : 1
      );
      expect(endpoints.saveMeaningsStepV3).toHaveBeenCalledWith(
        WORD_ID,
        expect.objectContaining({ base_revision: 2, intent: "save" })
      );
      expect(screen.getByText("保存草稿").closest("button")).toBeDisabled();
      fireEvent.click(screen.getByText("词义与例句"));
      expect(await screen.findByLabelText("语义区间 1 中文")).toHaveValue(
        "词形保存后仍保留"
      );
      expect(screen.queryByText("词条草稿有未保存修改")).toBeNull();
    }
  );

  it("saves meanings without confirming unrelated dirty forms and keeps the local forms draft", async () => {
    const current = word({
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview"
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.previewFormsImpactV3).mockResolvedValueOnce({
      schema_version: 3,
      base_revision: 1,
      requires_confirmation: false,
      affected: [],
      surface_match_page: impactSurfacePage(null)
    });
    vi.mocked(endpoints.saveMeaningsStepV3).mockImplementationOnce(
      async (_wordId, input) => ({
        word: {
          ...current,
          revision: 2,
          meanings: canonicalMeaningsFromWritable(input.content)
        }
      })
    );
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints)
    );

    await editContentSpelling("centre-unsaved-forms");
    fireEvent.click(screen.getByText("词义与例句"));
    fireEvent.click(
      (await screen.findByText("添加语义区间")).closest("button")!
    );
    fireEvent.change(await screen.findByLabelText("语义区间 1 中文"), {
      target: { value: "已保存释义" }
    });
    fireEvent.click(screen.getByText("保存草稿").closest("button")!);

    await waitFor(() =>
      expect(endpoints.saveMeaningsStepV3).toHaveBeenCalledTimes(1)
    );
    expect(endpoints.previewFormsImpactV3).not.toHaveBeenCalled();
    expect(endpoints.saveFormsStepV3).not.toHaveBeenCalled();
    expect(
      vi.mocked(endpoints.saveMeaningsStepV3).mock.calls[0]![1].base_revision
    ).toBe(1);
    expect(screen.queryByText("词形变更需要在上一步确认")).toBeNull();
    await waitFor(() =>
      expect(screen.getByText("保存草稿").closest("button")).toBeDisabled()
    );
    fireEvent.click(screen.getByText("词形与发音"));
    expect(await openContentEditor()).toHaveValue("centre-unsaved-forms");
    expect(screen.getByText("词条草稿有未保存修改")).toBeInTheDocument();
  });

  it("publishes an eligible draft and immediately transitions the live page to read-only", async () => {
    confirmedPublicationAudioFixture();
    const current = word({
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      capabilities: {
        publication: { mode: "native" },
        pronunciation_normalization_version: "nfkc_trim_lower_v1"
      }
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.publishV3).mockResolvedValueOnce({
      word: {
        ...current,
        status: "published",
        revision: 2,
        has_unpublished_changes: false
      }
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/preview`,
      createV3WordRequests(endpoints)
    );

    fireEvent.click(
      (await screen.findByText("检查发布条件", { exact: true })).closest(
        "button"
      )!
    );
    fireEvent.click(
      (await screen.findByText("发布词条", { exact: true })).closest("button")!
    );

    await waitFor(() => expect(endpoints.publishV3).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByText("当前词条为只读查看")).toBeInTheDocument()
    );
    expect(
      screen.queryByText("检查发布条件", { exact: true })?.closest("button") ??
        null
    ).toBeNull();
  });

  it("发布历史只在核对与发布步骤显示，返回录入步骤后卸载", async () => {
    const current = word({
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview"
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/basics`,
      createV3WordRequests(endpoints)
    );
    await screen.findByRole("button", { name: "进入词形与发音" });
    // 发布历史是 Card 标题；避免为不存在的按钮扫描整页可访问名称。
    expect(document.querySelector(".v3-publication-history")).toBeNull();
    expect(
      screen.queryByText("发布历史", { exact: true })
    ).not.toBeInTheDocument();
    for (const step of ["词形与发音", "词义与例句"]) {
      fireEvent.click(
        within(
          screen.getByRole("navigation", { name: "词条编辑步骤" })
        ).getByText(step)
      );
      expect(document.querySelector(".v3-publication-history")).toBeNull();
      expect(
        screen.queryByText("发布历史", { exact: true })
      ).not.toBeInTheDocument();
      expect(endpoints.listPublications).not.toHaveBeenCalled();
    }
    fireEvent.click(screen.getByText("预览并生效"));
    expect(await screen.findByText("暂无发布记录")).toBeInTheDocument();
    expect(screen.getByText("发布历史", { exact: true })).toBeVisible();
    expect(endpoints.listPublications).toHaveBeenCalledTimes(1);
    fireEvent.click(
      within(
        screen.getByRole("navigation", { name: "词条编辑步骤" })
      ).getByText("词形与发音")
    );
    await contentEditButton();
    expect(document.querySelector(".v3-publication-history")).toBeNull();
    expect(
      screen.queryByText("发布历史", { exact: true })
    ).not.toBeInTheDocument();
  });

  it("makes immutable publication history and detail reachable from the real preview route", async () => {
    const current = word({
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      capabilities: {
        publication: { mode: "native" },
        pronunciation_normalization_version: "nfkc_trim_lower_v1"
      }
    });
    const historical = publication(current, {
      word: {
        ...current,
        status: "published",
        has_unpublished_changes: false,
        presentation: {
          label: "immutable history detail",
          matched_surfaces: [],
          strategy_version: "surface_summary_v1"
        }
      }
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.listPublications).mockResolvedValueOnce({
      publications: [historical]
    });
    vi.mocked(endpoints.getPublication).mockResolvedValueOnce({
      publication: historical
    });

    renderPage(
      `/words/${WORD_ID}/v3/wizard/preview`,
      createV3WordRequests(endpoints)
    );

    expect(await screen.findByText("发布历史")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("查看第 1 次发布"));
    expect(
      await screen.findByText("immutable history detail")
    ).toBeInTheDocument();
    expect(endpoints.getPublication).toHaveBeenCalledWith(
      WORD_ID,
      "publication-v3-history"
    );
  });

  it("从预览并生效页恢复历史后可继续编辑草稿", async () => {
    const current = word({
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview"
    });
    const historical = publication(current);
    const canonical = { ...current, revision: 2 };
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.listPublications).mockResolvedValue({
      publications: [historical]
    });
    vi.mocked(endpoints.getPublication).mockResolvedValue({
      publication: historical
    });
    let finishRestore!: (value: { word: AdminWordV3 }) => void;
    vi.mocked(endpoints.restoreDraftFromPublicationV3).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRestore = resolve;
        })
    );
    vi.mocked(endpoints.get)
      .mockResolvedValueOnce({ word: current, retired_stable_nodes: [] })
      .mockResolvedValue({ word: canonical, retired_stable_nodes: [] });
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/preview`,
      createV3WordRequests(endpoints)
    );
    expect(router.state.location.pathname).toContain("/wizard/preview");
    fireEvent.click(await screen.findByLabelText("查看第 1 次发布"));
    const detail = within(await screen.findByTestId("publication-detail"));
    fireEvent.click(
      (await detail.findByText("恢复到草稿", { exact: true })).closest(
        "button"
      )!
    );
    fireEvent.click(
      detail.getByText("确认恢复", { exact: true }).closest("button")!
    );
    await waitFor(() =>
      expect(endpoints.restoreDraftFromPublicationV3).toHaveBeenCalledOnce()
    );
    await act(async () => finishRestore({ word: canonical }));
    await waitFor(() => expect(endpoints.get).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.queryByTestId("publication-detail")).not.toBeInTheDocument()
    );
    fireEvent.click(
      within(
        screen.getByRole("navigation", { name: "词条编辑步骤" })
      ).getByText("词形与发音")
    );
    expect(await contentEditButton()).toBeEnabled();
    expect(endpoints.validateV3).not.toHaveBeenCalled();
    expect(endpoints.publishV3).not.toHaveBeenCalled();
  });

  it.each(["forms", "meanings"])(
    "审查回归：%s 脏草稿在撤销编辑权限后仍禁止历史恢复",
    async (step) => {
      const previous = authMocks.profile;
      try {
        const current = word({
          completed_steps: ["basics", "forms", "meanings"],
          max_reachable_step: "preview"
        });
        const historical = publication(current);
        const endpoints = source({ word: current, retired_stable_nodes: [] });
        vi.mocked(endpoints.listPublications).mockResolvedValue({
          publications: [historical]
        });
        vi.mocked(endpoints.getPublication).mockResolvedValue({
          publication: historical
        });
        const client = new QueryClient({
          defaultOptions: { queries: { retry: false } }
        });
        const router = renderPage(
          `/words/${WORD_ID}/v3/wizard/${step}`,
          createV3WordRequests(endpoints),
          undefined,
          undefined,
          client
        );
        const input =
          step === "forms"
            ? await openContentEditor()
            : await screen.findByLabelText("语义区间 1 中文");
        await changeVoiceText(input, {
          target: { value: "unsaved-before-revoke" }
        });
        if (step === "forms") confirmContentEditor();
        let finishRefresh!: (value: {
          word: AdminWordV3;
          retired_stable_nodes: [];
        }) => void;
        vi.mocked(endpoints.get).mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finishRefresh = resolve;
            })
        );
        authMocks.profile = {
          id: current.created_by,
          role: "admin",
          permissions: ["words.access", "words.rollback"]
        };
        await act(() => {
          client.removeQueries({ queryKey: ["admin-words"] });
          return router.navigate(`/words/${WORD_ID}/v3/wizard/${step}`, {
            replace: true
          });
        });
        await waitFor(() => expect(endpoints.get).toHaveBeenCalledTimes(2));
        await act(async () =>
          finishRefresh({ word: current, retired_stable_nodes: [] })
        );
        fireEvent.click(await screen.findByLabelText("查看第 1 次发布"));
        await waitFor(() =>
          expect(
            screen.getByText("请先保存或放弃未保存的草稿")
          ).toBeInTheDocument()
        );
        expect(
          screen.getByRole("button", { name: "恢复到草稿" })
        ).toBeDisabled();
        expect(endpoints.restoreDraftFromPublicationV3).not.toHaveBeenCalled();
      } finally {
        authMocks.profile = previous;
      }
    }
  );

  it("审查回归：恢复 common 历史后用完整退役账本重用 split 槽位", async () => {
    // jsdom 不做布局；只跳过 textarea 自动测高，保留真实控件、恢复与保存链路。
    const getComputedStyle = window.getComputedStyle.bind(window);
    const textareaStyle = getComputedStyle(document.createElement("textarea"));
    const styleSpy = vi
      .spyOn(window, "getComputedStyle")
      .mockImplementation((element, pseudoElement) =>
        element instanceof HTMLTextAreaElement
          ? textareaStyle
          : getComputedStyle(element, pseudoElement)
      );
    onTestFinished(() => styleSpy.mockRestore());
    const current = word({
      forms: formsFixture({ forms: [ukUsFormFixture({ id: UUIDS.form })] }),
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview"
    });
    const restored = word({ revision: 2 });
    const historical = publication(restored);
    const retired = [
      {
        id: UUIDS.uk_variant,
        node_role: "uk_variant" as const,
        parent_node_id: UUIDS.form,
        retired_at: current.updated_at
      },
      {
        id: UUIDS.us_variant,
        node_role: "us_variant" as const,
        parent_node_id: UUIDS.form,
        retired_at: current.updated_at
      }
    ];
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.get)
      .mockResolvedValueOnce({ word: current, retired_stable_nodes: [] })
      .mockResolvedValue({ word: restored, retired_stable_nodes: retired });
    vi.mocked(endpoints.listPublications).mockResolvedValue({
      publications: [historical]
    });
    vi.mocked(endpoints.getPublication).mockResolvedValue({
      publication: historical
    });
    vi.mocked(endpoints.restoreDraftFromPublicationV3).mockResolvedValue({
      word: restored
    });
    vi.mocked(endpoints.previewFormsImpactV3).mockResolvedValue({
      schema_version: 3,
      base_revision: 2,
      requires_confirmation: false,
      affected: []
    });
    vi.mocked(endpoints.saveFormsStepV3).mockImplementation(
      async (_id, input) => ({
        word: { ...restored, revision: 3, forms: input.content }
      })
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/preview`,
      createV3WordRequests(endpoints),
      undefined,
      undefined,
      client
    );
    fireEvent.click(await screen.findByLabelText("查看第 1 次发布"));
    const detail = within(await screen.findByTestId("publication-detail"));
    fireEvent.click(
      (await detail.findByText("恢复到草稿", { exact: true })).closest(
        "button"
      )!
    );
    fireEvent.click(
      detail.getByText("确认恢复", { exact: true }).closest("button")!
    );
    await waitFor(() =>
      expect(
        client.getQueryData<{ word: AdminWordV3 }>([
          "admin-words",
          "detail-v3",
          WORD_ID
        ])?.word.revision
      ).toBe(2)
    );
    await waitFor(() =>
      expect(screen.queryByTestId("publication-detail")).not.toBeInTheDocument()
    );
    await waitFor(() =>
      expect(screen.getByText("词形与发音")).toBeInTheDocument()
    );
    fireEvent.click(screen.getByText("词形与发音"));
    await openContentEditor();
    fireEvent.click(screen.getByLabelText("拼写有英美区别"));
    confirmContentEditor();
    fireEvent.click(screen.getByText("保存草稿").closest("button")!);
    await waitFor(() => expect(endpoints.saveFormsStepV3).toHaveBeenCalled());
    const saved = expandFormContents(
      vi.mocked(endpoints.saveFormsStepV3).mock.calls[0]![1].content
    ).pos[0]!.forms[0]!.regional_variants;
    expect(saved).toMatchObject({
      mode: "uk_us",
      uk: { id: UUIDS.uk_variant },
      us: { id: UUIDS.us_variant }
    });
    await waitFor(() =>
      expect(screen.getByText("保存草稿").closest("button")).toBeDisabled()
    );
  });

  it("restores history into the page canonical draft and keeps it editable", async () => {
    const current = word({
      status: "draft",
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      capabilities: {
        publication: { mode: "native" },
        pronunciation_normalization_version: "nfkc_trim_lower_v1"
      }
    });
    const historical = publication(current);
    const activated = word({
      forms: formsFixture({
        forms: [commonFormFixture({ spelling: "restored-canonical" })]
      }),
      status: "draft",
      revision: 2,
      lifecycle_revision: 1,
      has_unpublished_changes: false,
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      capabilities: {
        publication: { mode: "native" },
        pronunciation_normalization_version: "nfkc_trim_lower_v1"
      },
      presentation: {
        label: "activated canonical",
        matched_surfaces: ["activated canonical"],
        strategy_version: "surface_summary_v1"
      }
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.get)
      .mockResolvedValueOnce({ word: current, retired_stable_nodes: [] })
      .mockResolvedValue({ word: activated, retired_stable_nodes: [] });
    vi.mocked(endpoints.listPublications).mockResolvedValue({
      publications: [historical]
    });
    vi.mocked(endpoints.getPublication).mockResolvedValue({
      publication: historical
    });
    vi.mocked(endpoints.restoreDraftFromPublicationV3).mockResolvedValue({
      word: activated
    });

    renderPage(
      `/words/${WORD_ID}/v3/wizard/preview`,
      createV3WordRequests(endpoints)
    );

    fireEvent.click(await screen.findByLabelText("查看第 1 次发布"));
    fireEvent.click(
      (await screen.findByText("恢复到草稿", { exact: true })).closest(
        "button"
      )!
    );
    fireEvent.click(
      screen.getByText("确认恢复", { exact: true }).closest("button")!
    );

    await waitFor(() =>
      expect(endpoints.restoreDraftFromPublicationV3).toHaveBeenCalledWith(
        WORD_ID,
        "publication-v3-history",
        expect.any(String),
        {
          schema_version: 3,
          base_revision: 1,
          base_lifecycle_revision: 1
        }
      )
    );
    expect(screen.queryByText("当前词条为只读查看")).toBeNull();
    expect(
      await screen.findByRole("button", { name: "检查发布条件" })
    ).toBeEnabled();
    expect(screen.getAllByText("activated canonical").length).toBeGreaterThan(
      0
    );
    fireEvent.click(
      screen
        .getAllByText("词形与发音")
        .find((element) => element.closest(".word-editor-step"))!
    );
    expect(await openContentEditor()).toHaveValue("restored-canonical");
  });

  it("refreshes after an activation conflict, clears preview confirmation state, and uses the latest base revisions", async () => {
    confirmedPublicationAudioFixture();
    const current = word({
      status: "draft",
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      capabilities: {
        publication: { mode: "native" },
        pronunciation_normalization_version: "nfkc_trim_lower_v1"
      }
    });
    const expired = publication(current);
    const freshWord = word({
      status: "draft",
      revision: 5,
      lifecycle_revision: 4,
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      capabilities: {
        publication: { mode: "native" },
        pronunciation_normalization_version: "nfkc_trim_lower_v1"
      }
    });
    const fresh = publication(freshWord, {
      publication_id: "publication-v3-fresh",
      publication_number: 2,
      source_revision: 5
    });
    const activated = word({
      status: "draft",
      revision: 6,
      lifecycle_revision: 4,
      has_unpublished_changes: false,
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      capabilities: {
        publication: { mode: "native" },
        pronunciation_normalization_version: "nfkc_trim_lower_v1"
      }
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.get)
      .mockResolvedValueOnce({ word: current, retired_stable_nodes: [] })
      .mockResolvedValueOnce({ word: freshWord, retired_stable_nodes: [] })
      .mockResolvedValue({ word: activated, retired_stable_nodes: [] });
    vi.mocked(endpoints.listPublications)
      .mockResolvedValueOnce({ publications: [expired] })
      .mockResolvedValue({ publications: [fresh] });
    vi.mocked(endpoints.getPublication).mockImplementation(
      async (_wordId, publicationId) => ({
        publication: publicationId === "publication-v3-fresh" ? fresh : expired
      })
    );
    vi.mocked(endpoints.restoreDraftFromPublicationV3)
      .mockRejectedValueOnce(
        new HttpError(409, "stale revision", [], "revision_conflict")
      )
      .mockResolvedValueOnce({ word: activated });

    renderPage(
      `/words/${WORD_ID}/v3/wizard/preview?mode=edit`,
      createV3WordRequests(endpoints)
    );

    fireEvent.click(
      (await screen.findByText("检查发布条件", { exact: true })).closest(
        "button"
      )!
    );
    expect(
      (await screen.findByText("发布词条", { exact: true })).closest("button")!
    ).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("查看第 1 次发布"));
    fireEvent.click(
      (await screen.findByText("恢复到草稿", { exact: true })).closest(
        "button"
      )!
    );
    fireEvent.click(
      screen.getByText("确认恢复", { exact: true }).closest("button")!
    );

    await waitFor(() => expect(endpoints.get).toHaveBeenCalledTimes(2));
    expect(
      (await screen.findByText("检查发布条件", { exact: true })).closest(
        "button"
      )!
    ).toBeInTheDocument();
    expect(
      screen.queryByText("发布词条", { exact: true })?.closest("button") ?? null
    ).toBeNull();
    expect(
      screen.queryByText("确认恢复", { exact: true })?.closest("button") ?? null
    ).toBeNull();

    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    fireEvent.click(
      (await screen.findByText("恢复到草稿", { exact: true })).closest(
        "button"
      )!
    );
    fireEvent.click(
      screen.getByText("确认恢复", { exact: true }).closest("button")!
    );

    await waitFor(() =>
      expect(endpoints.restoreDraftFromPublicationV3).toHaveBeenCalledTimes(2)
    );
    const activationCalls = vi.mocked(endpoints.restoreDraftFromPublicationV3)
      .mock.calls;
    expect(activationCalls[1]![3]).toEqual({
      schema_version: 3,
      base_revision: 5,
      base_lifecycle_revision: 4
    });
    expect(activationCalls[1]![2]).not.toBe(activationCalls[0]![2]);
  }, 20_000);

  it.each(["published", "archived"] as const)(
    "keeps the %s viewing route read-only",
    async (status) => {
      const current = word({
        status,
        has_unpublished_changes: false,
        completed_steps: ["basics", "forms", "meanings"],
        max_reachable_step: "preview",
        capabilities: {
          publication: { mode: "native" },
          pronunciation_normalization_version: "nfkc_trim_lower_v1"
        }
      });
      const endpoints = source({ word: current, retired_stable_nodes: [] });
      renderPage(
        `/words/${WORD_ID}/v3/wizard/preview`,
        createV3WordRequests(endpoints)
      );

      expect((await screen.findAllByText("centre")).length).toBeGreaterThan(0);
      expect(
        screen
          .queryByText("检查发布条件", { exact: true })
          ?.closest("button") ?? null
      ).toBeNull();
      expect(
        screen.queryByText("发布词条", { exact: true })?.closest("button") ??
          null
      ).toBeNull();
      expect(
        screen.queryByText("保存草稿", { exact: true })?.closest("button") ??
          null
      ).toBeNull();
      expect(
        screen.getAllByText("词形与发音")[0]?.closest(".word-editor-step")
      ).toBeDisabled();
      expect(endpoints.validateV3).not.toHaveBeenCalled();
      expect(endpoints.previewFormsImpactV3).not.toHaveBeenCalled();
      expect(endpoints.publishV3).not.toHaveBeenCalled();
    }
  );

  it("offers a clean published entry a direct continuation into forms edit", async () => {
    const current = word({
      status: "published",
      has_unpublished_changes: false,
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview"
    });
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/preview`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] }))
    );

    fireEvent.click(
      (await screen.findByText("继续编辑", { exact: true })).closest("button")!
    );

    await waitFor(() =>
      expect(router.state.location).toMatchObject({
        pathname: `/words/${WORD_ID}/v3/wizard/forms`,
        search: "?mode=edit"
      })
    );
    expect(
      (await screen.findByText("保存草稿", { exact: true })).closest("button")!
    ).toBeDisabled();
  });

  it("does not offer an archived entry a continuation into edit", async () => {
    const current = word({
      status: "archived",
      has_unpublished_changes: false,
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview"
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/preview`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] }))
    );

    expect((await screen.findAllByText("centre")).length).toBeGreaterThan(0);
    expect(
      screen.queryByText("继续编辑", { exact: true })?.closest("button") ?? null
    ).toBeNull();
  });

  it("renders the read-only POS groups, shared form identity, regional sides, and pronunciation styles", async () => {
    const shared = commonFormFixture({
      pronunciations: [
        pronunciationFixture({
          id: UUIDS.pronunciation,
          style: "normal",
          dict_phonetic: "sen-tre",
          actual_pron: "centre"
        }),
        pronunciationFixture({
          id: UUIDS.pronunciation_2,
          style: "strong",
          dict_phonetic: "sen-tr",
          actual_pron: "centr"
        })
      ]
    });
    const regional = ukUsFormFixture({
      uk: {
        pronunciations: [
          pronunciationFixture({
            id: uuidFromInt(904),
            style: "normal",
            dict_phonetic: "sen-tre-uk",
            actual_pron: "centre-uk"
          })
        ]
      },
      us: {
        pronunciations: [
          pronunciationFixture({
            id: UUIDS.pronunciation_3,
            style: "weak",
            dict_phonetic: "sen-ter",
            actual_pron: "center"
          })
        ]
      }
    });
    const current = word({
      status: "published",
      has_unpublished_changes: false,
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      forms: formsFixture({
        forms: [shared, regional],
        groups: [
          {
            id: UUIDS.group,
            is_regular: true,
            members: [
              { id: UUIDS.membership, form_id: shared.id },
              { id: UUIDS.membership_2, form_id: regional.id }
            ]
          },
          {
            id: UUIDS.group_2,
            is_regular: false,
            members: [{ id: UUIDS.membership_3, form_id: shared.id }]
          }
        ]
      })
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/preview`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] }))
    );

    expect(
      await screen.findByTestId(`preview-group-${UUIDS.group}`)
    ).toHaveTextContent("变化组 1");
    expect(
      screen.getByTestId(`preview-group-${UUIDS.group_2}`)
    ).toHaveTextContent("变化组 2");
    expect(
      screen.getByTestId(`preview-membership-${UUIDS.membership_3}`)
    ).toHaveTextContent("1. 原形 · centre");
    expect(screen.getAllByTestId(`preview-form-${shared.id}`)).toHaveLength(1);
    expect(screen.getByTestId(`preview-form-${regional.id}`)).toHaveTextContent(
      "英式"
    );
    expect(screen.getByTestId(`preview-form-${regional.id}`)).toHaveTextContent(
      "美式"
    );
    expect(
      screen.getByTestId(`preview-pronunciation-${UUIDS.pronunciation}`)
    ).toHaveTextContent(/sen\-tre.*语流连读.*centre/);
    expect(
      screen.getByTestId(`preview-pronunciation-${UUIDS.pronunciation_2}`)
    ).toHaveTextContent(/sen\-tr.*强读.*centr/);
    expect(
      screen.getByTestId(`preview-pronunciation-${UUIDS.pronunciation_3}`)
    ).toHaveTextContent(/sen\-ter.*弱读.*center/);
    expect(
      screen.getByTestId(`preview-pronunciation-${uuidFromInt(904)}`)
    ).toHaveTextContent(/sen\-tre\-uk.*语流连读.*centre\-uk/);
  });

  it("keeps empty read-only groups and pronunciations visible", async () => {
    const form = commonFormFixture({
      spelling: "plain-readonly",
      pronunciations: []
    });
    const current = word({
      status: "published",
      has_unpublished_changes: false,
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      forms: formsFixture({ forms: [form], groups: [] })
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/preview`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] }))
    );

    expect(await screen.findByText("暂无变化组")).toBeInTheDocument();
    expect(screen.getByTestId(`preview-form-${form.id}`)).toHaveTextContent(
      "英美通用"
    );
    expect(screen.getByTestId(`preview-form-${form.id}`)).toHaveTextContent(
      "plain-readonly"
    );
    expect(screen.getByText("暂无发音")).toBeInTheDocument();
  });

  it("keeps an explicitly editing published draft writable", async () => {
    const current = word({
      status: "published",
      has_unpublished_changes: true,
      max_reachable_step: "forms"
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms?mode=edit`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] }))
    );

    expect(await screen.findByText("保存草稿")).toBeInTheDocument();
    expect(
      screen
        .getAllByText("词形与发音")
        .find((element) => element.closest(".word-editor-step"))
        ?.closest(".word-editor-step")
    ).not.toBeDisabled();
  });

  it("keeps a typed meanings slot ready for T5C without adding a request flow", async () => {
    const current = word({ max_reachable_step: "meanings" });
    const renderer: V3MeaningsStepRenderer = vi.fn((context) => (
      <div>T5C slot revision {context.word.revision}</div>
    ));
    renderPage(
      `/words/${WORD_ID}/v3/wizard/meanings`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] })),
      renderer
    );

    expect(await screen.findByText("T5C slot revision 1")).toBeInTheDocument();
    expect(renderer).toHaveBeenCalled();
  });

  it("wires the real T5C editor to the wizard's single save flow", async () => {
    const current = word({
      status: "draft",
      meanings: { meaning_groups: [], pos: [] },
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      capabilities: {
        publication: { mode: "native" },
        pronunciation_normalization_version: "nfkc_trim_lower_v1"
      }
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    const historical = publication(current);
    vi.mocked(endpoints.listPublications).mockResolvedValue({
      publications: [historical]
    });
    vi.mocked(endpoints.getPublication).mockResolvedValue({
      publication: historical
    });
    vi.mocked(endpoints.saveMeaningsStepV3).mockImplementationOnce(
      async (_wordId, input) => ({
        word: {
          ...current,
          revision: 2,
          meanings: canonicalMeaningsFromWritable(input.content)
        }
      })
    );
    renderPage(
      `/words/${WORD_ID}/v3/wizard/meanings?mode=edit`,
      createV3WordRequests(endpoints)
    );

    fireEvent.change(await screen.findByLabelText("语义区间 1 中文"), {
      target: { value: "已保存释义组" }
    });
    expect(screen.getByText("词条草稿有未保存修改")).toBeInTheDocument();
    fireEvent.click(screen.getByText("保存草稿").closest("button")!);

    await waitFor(() =>
      expect(endpoints.saveMeaningsStepV3).toHaveBeenCalledWith(WORD_ID, {
        schema_version: 3,
        base_revision: 1,
        intent: "save",
        content: {
          meaning_groups: [
            {
              id: expect.any(String),
              name_zh: "已保存释义组",
              name_en: ""
            }
          ],
          pos: [
            expect.objectContaining({
              pos_id: current.forms.pos[0]!.pos_id,
              grammar_structures: [
                expect.objectContaining({
                  id: expect.any(String),
                  variants: [
                    expect.objectContaining({
                      id: expect.any(String),
                      dialect: "common"
                    })
                  ]
                })
              ],
              meanings: [
                expect.objectContaining({
                  id: expect.any(String),
                  level: "A1",
                  meaning_group_id: expect.any(String),
                  // 自动播种的词义按 A1 计划铺四行释义位。
                  definitions: [
                    expect.objectContaining({
                      definition_mode: "zh_definition",
                      level: "A1"
                    }),
                    expect.objectContaining({
                      definition_mode: "en_definition",
                      level: "A2"
                    }),
                    expect.objectContaining({
                      definition_mode: "zh_definition",
                      level: "A2"
                    }),
                    expect.objectContaining({
                      definition_mode: "en_definition",
                      level: "B1"
                    })
                  ],
                  sentences: [],
                  relations: []
                })
              ]
            })
          ]
        }
      })
    );
    await waitFor(() =>
      expect(screen.queryByText("词条草稿有未保存修改")).toBeNull()
    );
    expect(screen.queryByText("词条草稿有未保存修改")).toBeNull();
    fireEvent.click(screen.getByText("预览并生效"));
    expect(
      (await screen.findByText("检查发布条件", { exact: true })).closest(
        "button"
      )!
    ).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("查看第 1 次发布"));
    expect(
      (await screen.findByText("恢复到草稿", { exact: true })).closest(
        "button"
      )!
    ).toBeEnabled();
  }, 20_000);

  it("#140 completes Step 3 and enters preview only after the V3 save is accepted", async () => {
    const current = word({
      completed_steps: ["basics", "forms"],
      max_reachable_step: "meanings"
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.saveMeaningsStepV3).mockResolvedValue({
      word: {
        ...current,
        revision: 2,
        completed_steps: ["basics", "forms", "meanings"],
        max_reachable_step: "preview"
      }
    });
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/meanings`,
      createV3WordRequests(endpoints)
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "完成并进入预览" })
    );

    await waitFor(() =>
      expect(endpoints.saveMeaningsStepV3).toHaveBeenCalledWith(
        WORD_ID,
        expect.objectContaining({ base_revision: 1, intent: "complete" })
      )
    );
    expect(endpoints.saveFormsStepV3).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/words/${WORD_ID}/v3/wizard/preview`
      )
    );
  });

  it("#140 keeps Step 3 open when the complete save fails", async () => {
    const current = word({ max_reachable_step: "meanings" });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.saveMeaningsStepV3).mockRejectedValue(
      new HttpError(500, "save failed")
    );
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/meanings`,
      createV3WordRequests(endpoints)
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "完成并进入预览" })
    );

    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(
      `/words/${WORD_ID}/v3/wizard/meanings`
    );
  });

  it("完成并进入预览遇到词形 422 后在对应 Input 下显示字段错误", async () => {
    const incompleteForm = commonFormFixture({
      pronunciations: [pronunciationFixture({ dict_phonetic: "" })]
    });
    const forms = formsFixture({ forms: [incompleteForm] });
    const current = word({
      forms,
      completed_steps: ["basics"],
      max_reachable_step: "meanings"
    });
    const issue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "forms",
      node_id: UUIDS.pronunciation,
      field: "dict_phonetic",
      code: "pronunciation_required",
      message: "请完整填写读法、字典音标和实际发音",
      node_location: {
        node_role: "forms.pronunciation",
        ancestor_node_ids: [
          forms.pos[0]!.pos_id,
          incompleteForm.id,
          incompleteForm.regional_variants.common.id
        ],
        pos_id: forms.pos[0]!.pos_id,
        form_id: incompleteForm.id,
        variant_id: incompleteForm.regional_variants.common.id,
        dialect: "common",
        pronunciation_id: UUIDS.pronunciation
      }
    };
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.saveFormsStepV3).mockRejectedValue(
      new HttpError(422, "invalid", [], "validation_failed", [issue])
    );
    renderPage(
      `/words/${WORD_ID}/v3/wizard/meanings`,
      createV3WordRequests(endpoints)
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "完成并进入预览" })
    );
    expect(await screen.findByText("草稿未保存")).toBeVisible();
    fireEvent.click(screen.getByText("词形与发音"));
    await openContentEditor();

    const input = await screen.findByLabelText("第 1 条发音的字典音标");
    expect(input).toHaveAttribute("aria-invalid", "true");
    await waitFor(() =>
      expect(screen.getByText("请填写字典音标")).toBeVisible()
    );
  });

  it("retains a dirty meanings draft and save gate after a failed save", async () => {
    const current = word({
      completed_steps: ["basics", "forms", "meanings"],
      max_reachable_step: "preview",
      capabilities: {
        publication: { mode: "native" },
        pronunciation_normalization_version: "nfkc_trim_lower_v1"
      }
    });
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    vi.mocked(endpoints.saveMeaningsStepV3).mockRejectedValueOnce(
      new HttpError(500, "save failed")
    );
    renderPage(
      `/words/${WORD_ID}/v3/wizard/meanings`,
      createV3WordRequests(endpoints)
    );

    fireEvent.click(
      (await screen.findByText("添加语义区间")).closest("button")!
    );
    fireEvent.change(await screen.findByLabelText("语义区间 1 中文"), {
      target: { value: "失败后仍保留" }
    });
    fireEvent.click(screen.getByText("保存草稿").closest("button")!);

    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();
    expect(screen.getByLabelText("语义区间 1 中文")).toHaveValue(
      "失败后仍保留"
    );
    expect(screen.getByText("词条草稿有未保存修改")).toBeInTheDocument();
    fireEvent.click(screen.getByText("词形与发音"));
    fireEvent.click(screen.getByText("词义与例句"));
    expect(await screen.findByLabelText("语义区间 1 中文")).toHaveValue(
      "失败后仍保留"
    );
    fireEvent.click(screen.getByText("预览并生效"));
    expect(await screen.findByText("请先保存未保存的草稿")).toBeInTheDocument();
    expect(endpoints.validateV3).not.toHaveBeenCalled();
    expect(endpoints.previewFormsImpactV3).not.toHaveBeenCalled();
    expect(endpoints.publishV3).not.toHaveBeenCalled();
  });

  it("normalizes an unknown step to the server max reachable step", async () => {
    const current = word({ max_reachable_step: "forms" });
    const router = renderPage(
      `/words/${WORD_ID}/v3/wizard/not-a-step`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] }))
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/words/${WORD_ID}/v3/wizard/forms`
      )
    );
  });

  it("#140 renders the historical V2 Step 3 frame inside the native V3 wizard", async () => {
    const current = word({
      max_reachable_step: "meanings",
      completed_steps: ["basics", "forms"]
    });
    renderPage(
      `/words/${WORD_ID}/v3/wizard/meanings`,
      createV3WordRequests(source({ word: current, retired_stable_nodes: [] }))
    );

    expect(await screen.findByText("STEP 03")).toBeVisible();
    expect(document.querySelector(".word-step-heading h2")).toHaveTextContent(
      "词义与例句"
    );
    expect(
      document.querySelector(".v3-meanings-v2 > .word-meaning-groups-card")
    ).not.toBeNull();
    expect(
      document.querySelector(".word-pos-editor .word-meaning-groups-card")
    ).toBeNull();
    expect(screen.getByText("上一步").closest("button")).toBeVisible();
    expect(screen.getByText("保存草稿").closest("button")).toBeVisible();
    expect(screen.getByText("完成并进入预览").closest("button")).toBeVisible();
  });
});

it.each([false, true])(
  "正文保存直接走完整业务请求，首次失败=%s 时保留并重试",
  async (failFirst) => {
    voiceEditorMode.enabled = true;
    onTestFinished(() => {
      voiceEditorMode.enabled = false;
    });
    const current = word();
    const variants = current.forms.contents[0]!.regional_variants;
    if (variants.mode !== "common") throw new Error("expected common fixture");
    variants.common.spelling_speech = {
      content: { version: 2, text: variants.common.spelling, annotations: [] },
      voice_profile: {
        dubbing: {
          area: "word" as const,
          uk: { mode: "local" },
          us: { mode: "local" }
        },
        voices: [
          {
            voice_id: "sonia",
            version_id: uuidFromInt(701),
            version_name: "英式慢读",
            locale: "en-GB",
            enabled: true,
            rate_percent: -27
          },
          {
            voice_id: "jenny",
            version_id: uuidFromInt(702),
            version_name: "美式慢读",
            locale: "en-US",
            enabled: true,
            rate_percent: -20
          }
        ]
      }
    };
    const endpoints = source({ word: current, retired_stable_nodes: [] });
    const save = vi
      .mocked(endpoints.saveFormsStepV3)
      .mockImplementation(async (_id, input) => ({
        word: { ...current, revision: 2, forms: input.content }
      }));
    if (failFirst) save.mockRejectedValueOnce(new Error("保存失败请重试"));
    renderPage(
      `/words/${WORD_ID}/v3/wizard/forms`,
      createV3WordRequests(endpoints)
    );
    const field = await openContentEditor();
    fireEvent.click(
      within(
        field.closest<HTMLElement>(".v3-voice-text-field-compact")!
      ).getByLabelText("打开词形英美通用拼写编辑器")
    );
    const toolbar = await screen.findByRole(
      "toolbar",
      { name: "标注工具栏" },
      { timeout: 10_000 }
    );
    const dialog = toolbar.closest('[role="dialog"]')! as HTMLElement;
    expect(within(dialog).queryByLabelText("局部配音音色池")).toBeNull();
    fireEvent.change(within(dialog).getByLabelText("词形英美通用拼写"), {
      target: { value: "centre-saved" }
    });
    const button = within(dialog).getByLabelText("保存词形英美通用拼写修改");
    fireEvent.click(button);
    if (failFirst) {
      await screen.findByText("保存失败，全部修改已保留，请重试");
      expect(within(dialog).getByLabelText("词形英美通用拼写")).toHaveValue(
        "centre-saved"
      );
      fireEvent.click(button);
    }
    await waitFor(() => expect(save).toHaveBeenCalledTimes(failFirst ? 2 : 1));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    const payload = save.mock.calls[0]![1];
    expect(payload).toMatchObject({
      schema_version: 3,
      base_revision: 1,
      intent: "save"
    });
    if (!isSharedForms(payload.content))
      throw new Error("expected shared save");
    const stored = payload.content.contents[0]!.regional_variants;
    if (stored.mode !== "common") throw new Error("expected common save");
    expect(stored.common).toMatchObject({
      spelling: "centre-saved",
      spelling_speech: {
        content: { version: 2, text: "centre-saved" },
        voice_profile: variants.common.spelling_speech.voice_profile
      }
    });
    if (failFirst) expect(save.mock.calls[1]![1]).toEqual(payload);
    expect(endpoints.previewFormsImpactV3).toHaveBeenCalledTimes(
      failFirst ? 2 : 1
    );
  }
);
