import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { InterfaceLocale } from "@tsz/shared/i18n";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import { HttpError } from "@tsz/api-client/http";
import type {
  AdminWordV3,
  DetectLexiconSurfaceResponseV3,
  SurfaceMatchPageV3
} from "@tsz/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deferred } from "./wordCreation.test.helper";

const dialectPreference = vi.hoisted(() => ({
  value: "us" as "uk" | "us"
}));

// 默认登录者 = 冲突 fixture 里已有词条的 created_by，使「只能改自己的标注」默认放行；
// 需要验证越权时在单测里改 authMocks.profile。
const authMocks = vi.hoisted(() => ({
  profile: { id: "admin-1", role: "super_admin" } as {
    id: string;
    role: string;
  } | null
}));

// 只替 useAuthStore；dataSource 会在模块加载时读 api.words，所以补一个空壳
// （本组用例全部走注入的 requests，真实 dataSource 不参与）。
vi.mock("@/lib/auth", () => ({
  api: { words: {} },
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ profile: authMocks.profile })
}));

vi.mock("../../settings/useDialectPreference", () => ({
  useDialectPreference: () => ({
    preference: dialectPreference.value,
    savePreference: vi.fn()
  })
}));

vi.mock("../part-of-speech/api", async () => {
  const { partOfSpeechCatalogFixture } =
    await import("./partOfSpeech.test.helper");
  return {
    usePartOfSpeechCatalog: () => ({
      data: partOfSpeechCatalogFixture,
      isError: false,
      isPending: false
    })
  };
});

import {
  UnifiedCreateEntryStep,
  type UnifiedCreateRequests
} from "./UnifiedCreateEntryStep";

function v3Word(): import("@tsz/shared").ExpandedAdminWordV3 {
  return {
    schema_version: 3,
    id: "word-v3",
    language: "en",
    kind: "word",
    status: "draft",
    revision: 1,
    lifecycle_revision: 1,
    annotation: null,
    annotation_revision: 1,
    has_unpublished_changes: true,
    presentation: {
      label: "center",
      matched_surfaces: ["center"],
      strategy_version: "surface_summary_v1"
    },
    capabilities: {
      publication: { mode: "native" },
      pronunciation_normalization_version: "nfkc_trim_lower_v1"
    },
    forms: { pos: [] },
    meanings: { meaning_groups: [], pos: [] },
    completed_steps: [],
    max_reachable_step: "basics",
    created_by: "admin",
    created_at: "2026-08-26T00:00:00Z",
    updated_at: "2026-08-26T00:00:00Z"
  };
}

function v3PhraseWord(
  surface = "give up"
): import("@tsz/shared").ExpandedAdminWordV3 {
  return {
    ...v3Word(),
    id: "phrase-v3",
    kind: "phrase",
    presentation: {
      label: surface,
      matched_surfaces: [surface],
      strategy_version: "surface_summary_v1"
    }
  };
}

function v3PrefilledWord(): import("@tsz/shared").ExpandedAdminWordV3 {
  const word = v3Word();
  word.forms.pos = [
    {
      pos_id: "prefilled-pos",
      pos: "noun",
      forms: [
        {
          id: "prefilled-form",
          form_type: "base",
          regional_variants: {
            mode: "common",
            common: {
              id: "prefilled-variant",
              dialect: "common",
              spelling: "center",
              origin: "dictionary",
              pronunciations: []
            }
          }
        }
      ],
      form_groups: [
        {
          id: "prefilled-group",
          is_regular: true,
          scope: "general",
          dialect_rules: { spelling_mode: "unified", phonetic_mode: "unified" },
          members: [{ id: "prefilled-membership", form_id: "prefilled-form" }]
        }
      ]
    }
  ];
  return word;
}

function v3Detection(
  surface = "center",
  overrides: Partial<DetectLexiconSurfaceResponseV3> = {}
): DetectLexiconSurfaceResponseV3 {
  return {
    schema_version: 3,
    detection_id: "detection-v3",
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    request: { language: "en", kind: "word", surface },
    normalized_surface: surface,
    builtin_dictionary: { status: "not_found" },
    suggested_pos: [],
    matches: [],
    requires_acknowledgement: false,
    ...overrides
  };
}

function v3PhraseDetection(
  surface = "give up",
  overrides: Partial<DetectLexiconSurfaceResponseV3> = {}
): DetectLexiconSurfaceResponseV3 {
  return v3Detection(surface, {
    request: { language: "en", kind: "phrase", surface },
    ...overrides
  });
}

function terminalV3Page(): Extract<
  SurfaceMatchPageV3,
  { surface_confirmation_token: string }
> {
  return {
    schema_version: 3,
    snapshot_id: "snapshot-v3",
    items: [],
    total: 0,
    matched_entry_contexts: [],
    confirmation_reasons: ["unacknowledged_surface_matches"],
    policy_name: "surface_warning_acknowledgement",
    policy_epoch: 1,
    continuation_policy: "enabled",
    next_cursor: null,
    surface_confirmation_token: "surface-token"
  };
}

function v3BaseFormPage(): SurfaceMatchPageV3 {
  return {
    ...terminalV3Page(),
    total: 2,
    items: [
      {
        match_kind: "form_variant_v3",
        match: {
          source_schema_version: 3,
          entry_id: "existing-v3",
          entry_kind: "word",
          status: "published",
          content_scope: "current_publication",
          pos_id: "existing-pos",
          group_ids: [],
          form_id: "existing-base",
          variant_id: "existing-uk",
          form_type: "base",
          dialect: "uk",
          spelling: "centre"
        }
      },
      {
        match_kind: "form_variant_v3",
        match: {
          source_schema_version: 3,
          entry_id: "existing-v3",
          entry_kind: "word",
          status: "published",
          content_scope: "current_publication",
          pos_id: "existing-pos",
          group_ids: [],
          form_id: "existing-base",
          variant_id: "existing-us",
          form_type: "base",
          dialect: "us",
          spelling: "center"
        }
      }
    ],
    matched_entry_contexts: [
      {
        entry_id: "existing-v3",
        annotation: null,
        annotation_revision: 1,
        created_by_name: "张明",
        presentation: {
          label: "centre / center",
          matched_surfaces: ["centre", "center"],
          strategy_version: "surface_summary_v1"
        },
        pos_labels: ["noun"],
        gloss_previews: ["中心"],
        updated_at: "2026-08-26T00:00:00Z",
        inbound_relations: {
          total: 0,
          by_type: { synonym: 0, antonym: 0, derivative: 0 },
          previews: [],
          truncated: false
        }
      }
    ]
  };
}

function existingV3Word(): import("@tsz/shared").ExpandedAdminWordV3 {
  const word = v3Word();
  word.id = "existing-v3";
  word.status = "published";
  word.presentation.label = "centre / center";
  word.forms.pos = [
    {
      pos_id: "existing-pos",
      pos: "noun",
      forms: [
        {
          id: "existing-base",
          form_type: "base",
          regional_variants: {
            mode: "uk_us",
            uk: {
              id: "existing-uk",
              dialect: "uk",
              spelling: "centre",
              origin: "dictionary",
              pronunciations: []
            },
            us: {
              id: "existing-us",
              dialect: "us",
              spelling: "center",
              origin: "dictionary",
              pronunciations: []
            }
          }
        }
      ],
      form_groups: []
    }
  ];
  return word;
}

function v3SurfacePage(
  mode: "terminal" | "disabled" | "loading"
): SurfaceMatchPageV3 {
  const base = {
    schema_version: 3 as const,
    snapshot_id: `snapshot-v3-${mode}`,
    items: [],
    total: 0,
    matched_entry_contexts: [],
    confirmation_reasons: ["unacknowledged_surface_matches" as const],
    policy_name: "surface_warning_acknowledgement" as const,
    policy_epoch: 1
  };
  if (mode === "disabled") {
    return {
      ...base,
      continuation_policy: "temporarily_disabled",
      next_cursor: null,
      policy_block_code: "exact_headword_creation_temporarily_disabled"
    };
  }
  if (mode === "loading") {
    return {
      ...base,
      continuation_policy: "enabled",
      next_cursor: "next-page"
    };
  }
  return {
    ...base,
    continuation_policy: "enabled",
    next_cursor: null,
    surface_confirmation_token: "surface-token-v3"
  };
}

function matchedV3Detection(
  surface = "center"
): DetectLexiconSurfaceResponseV3 {
  return v3Detection(surface, {
    suggested_pos: ["noun", "verb"],
    builtin_dictionary: {
      status: "matched",
      provider: { name: "fixture-dictionary", version: "1" },
      suggested_pos: ["noun", "verb"],
      suggested_forms: [
        {
          pos: "noun",
          form_type: "base",
          regional_variants: {
            mode: "uk_us",
            uk: {
              dialect: "uk",
              spelling: "centre",
              pronunciations: [
                {
                  dict_phonetic: "ˈsentə",
                  actual_pron: "ˈsentə",
                  style: "normal"
                }
              ]
            },
            us: {
              dialect: "us",
              spelling: "center",
              pronunciations: [
                {
                  dict_phonetic: "ˈsentər",
                  actual_pron: "ˈsen(t)ər",
                  style: "weak"
                }
              ]
            }
          }
        },
        {
          pos: "noun",
          form_type: "plural",
          regional_variants: {
            mode: "common",
            common: {
              dialect: "common",
              spelling: "centers",
              pronunciations: [{ dict_phonetic: "ˈsentərz" }]
            }
          }
        },
        {
          pos: "verb",
          form_type: "base",
          regional_variants: {
            mode: "common",
            common: {
              dialect: "common",
              spelling: "center",
              pronunciations: [{ dict_phonetic: "ˈsentər" }]
            }
          }
        }
      ],
      coverage: {
        forms: "complete",
        pronunciations: "complete",
        meanings: "partial",
        examples: "missing",
        frequency: "partial"
      },
      provenance: {
        forms: { name: "fixture-dictionary", version: "1" },
        pronunciations: { name: "fixture-dictionary", version: "1" }
      }
    }
  });
}

function requests(): UnifiedCreateRequests {
  return {
    detectV3: vi.fn(),
    createV3: vi.fn(),
    getWord: vi.fn(),
    surfacePage: vi.fn()
  };
}

function renderStep(supplied: UnifiedCreateRequests, onCreated = vi.fn()) {
  render(
    <FeedbackApp>
      <UnifiedCreateEntryStep requests={supplied} onCreated={onCreated} />
    </FeedbackApp>
  );
  return onCreated;
}

async function clickReadyCreate(name: string) {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

function input() {
  return screen.getByPlaceholderText("例如 center 或 give up");
}

beforeEach(() => {
  vi.clearAllMocks();
  dialectPreference.value = "us";
  authMocks.profile = { id: "admin-1", role: "super_admin" };
});

describe("UnifiedCreateEntryStep", () => {
  it("美式偏好锁定美式侧并把编辑后的英式最终值提交给 V3 create", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(matchedV3Detection());
    vi.mocked(supplied.createV3).mockResolvedValue({ word: v3PrefilledWord() });
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));

    const uk = await screen.findByLabelText("英式主词");
    const us = screen.getByLabelText("美式主词");
    expect(uk).toBeEnabled();
    expect(us).toBeDisabled();
    expect(screen.getByText(/当前锁定美式拼写/)).toBeVisible();

    fireEvent.change(uk, { target: { value: "centre-edited" } });
    fireEvent.click(screen.getByText("创建并进入词形与发音"));

    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(1));
    expect(supplied.createV3).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headwords: {
          mode: "distinguish",
          uk: "centre-edited",
          us: "center",
          source_dialect: "us"
        }
      })
    );
  });

  it("英式偏好锁定英式侧，模式往返保留确认值并提交英式 source_dialect", async () => {
    dialectPreference.value = "uk";
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(matchedV3Detection());
    vi.mocked(supplied.createV3).mockResolvedValue({ word: v3PrefilledWord() });
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));

    expect(await screen.findByLabelText("英式主词")).toBeDisabled();
    expect(screen.getByLabelText("美式主词")).toBeEnabled();
    fireEvent.click(screen.getByLabelText("区分英美拼写"));
    const common = screen.getByLabelText("英美通用主词");
    expect(common).toHaveValue("centre");
    fireEvent.change(common, { target: { value: "central" } });
    fireEvent.click(screen.getByLabelText("区分英美拼写"));
    expect(screen.getByLabelText("英式主词")).toHaveValue("central");
    expect(screen.getByLabelText("美式主词")).toHaveValue("central");
    fireEvent.change(screen.getByLabelText("美式主词"), {
      target: { value: "center-final" }
    });
    fireEvent.click(screen.getByText("创建并进入词形与发音"));

    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(1));
    expect(supplied.createV3).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headwords: {
          mode: "distinguish",
          uk: "central",
          us: "center-final",
          source_dialect: "uk"
        }
      })
    );
  });

  it("词典未命中时英美通用主词仍可编辑并作为最终创建值", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection("novel-term"));
    vi.mocked(supplied.createV3).mockResolvedValue({ word: v3Word() });
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "novel-term" } });
    fireEvent.click(screen.getByText("词典检测"));
    const common = await screen.findByLabelText("英美通用主词");
    fireEvent.change(common, { target: { value: "novel-final" } });
    fireEvent.click(screen.getByText("创建并进入词形与发音"));

    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(1));
    expect(supplied.createV3).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headwords: { mode: "unified", common: "novel-final" }
      })
    );
  });

  it("编辑后的最终主词非法时不发送创建请求", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection("novel-term"));
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "novel-term" } });
    fireEvent.click(screen.getByText("词典检测"));
    fireEvent.change(await screen.findByLabelText("英美通用主词"), {
      target: { value: "苹果" }
    });
    fireEvent.click(screen.getByText("创建并进入词形与发音"));

    expect(supplied.createV3).not.toHaveBeenCalled();
    expect(screen.getByText("请先填写合法的英文主词后再创建。")).toBeVisible();
  });

  it("统一入口复用旧版第一步结构和中文文案", () => {
    renderStep(requests());

    expect(screen.getByText("STEP 01")).toBeVisible();
    expect(screen.getByText("创建词条")).toBeVisible();
    expect(screen.getByText("录入与检测")).toBeVisible();
    expect(screen.getByText("录入词条")).toBeVisible();
    expect(screen.getByRole("button", { name: /词典检测/ })).toBeVisible();
    expect(screen.queryByText("输入要创建的英文词条")).toBeNull();
    expect(screen.queryByText("词条信息")).toBeNull();
  });

  it("单词先检测且不创建，明确进入 Step 2 后才返回 V3 canonical word", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection("can't"));
    vi.mocked(supplied.createV3).mockResolvedValue({ word: v3Word() });
    const onCreated = renderStep(supplied);

    fireEvent.change(input(), { target: { value: "  can't  " } });
    fireEvent.click(screen.getByText("词典检测"));

    await waitFor(() => expect(supplied.detectV3).toHaveBeenCalledTimes(1));
    expect(supplied.detectV3).toHaveBeenCalledWith({
      schema_version: 3,
      language: "en",
      kind: "word",
      surface: "can't"
    });
    expect(supplied.createV3).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
    await clickReadyCreate("创建并进入词形与发音");

    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(1));
    expect(onCreated).toHaveBeenCalledWith(v3Word(), {
      creationSource: "blank"
    });
    expect(screen.queryByText(/检测 V3|创建 V3|schema|revision/)).toBeNull();
  });

  it("#131 matched 但创建响应 forms 为空时不谎报词典预填", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(matchedV3Detection());
    vi.mocked(supplied.createV3).mockResolvedValue({ word: v3Word() });
    const onCreated = renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await clickReadyCreate("创建并进入词形与发音");

    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(onCreated).toHaveBeenCalledWith(v3Word(), {
      creationSource: "dictionary-empty"
    });
  });

  it.each([
    ["实际预填", v3PrefilledWord(), "dictionary"],
    ["异常空 forms", v3Word(), "dictionary-empty"]
  ])(
    "#132 重复确认后按创建响应区分 $0",
    async (_scenario, createdWord, expectedSource) => {
      const supplied = requests();
      vi.mocked(supplied.detectV3).mockResolvedValue({
        ...matchedV3Detection(),
        requires_acknowledgement: true,
        surface_match_page: terminalV3Page()
      });
      vi.mocked(supplied.createV3).mockResolvedValue({ word: createdWord });
      const onCreated = renderStep(supplied);

      fireEvent.change(input(), { target: { value: "center" } });
      fireEvent.click(screen.getByText("词典检测"));
      await clickReadyCreate("确认并创建，进入词形与发音");

      await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
      expect(onCreated).toHaveBeenCalledWith(createdWord, {
        creationSource: expectedSource
      });
    }
  );

  it("输入框按 Enter 只触发检测并停留在 Step 1", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection("center"));
    vi.mocked(supplied.createV3).mockResolvedValue({ word: v3Word() });
    const onCreated = renderStep(supplied);

    expect(
      screen.getByText("STEP 01").closest(".word-basics-workflow")
    ).not.toHaveClass("is-detected");

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.keyDown(input(), { key: "Enter", code: "Enter" });

    await waitFor(() => expect(supplied.detectV3).toHaveBeenCalledTimes(1));
    expect(supplied.createV3).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "创建并进入词形与发音" })
    ).toBeVisible();
    expect(
      screen.getByText("STEP 01").closest(".word-basics-workflow")
    ).toHaveClass("is-detected");
  });

  it("检测请求进行中重复提交只发送一次", async () => {
    const supplied = requests();
    const detection = deferred<DetectLexiconSurfaceResponseV3>();
    vi.mocked(supplied.detectV3).mockReturnValue(detection.promise);
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    fireEvent.click(screen.getByText("词典检测"));

    expect(supplied.detectV3).toHaveBeenCalledTimes(1);
    expect(supplied.createV3).not.toHaveBeenCalled();
    await act(async () => detection.resolve(v3Detection("center")));
  });

  it("短语折叠空白后通过 V3 检测与创建进入同一套 Step 2", async () => {
    const supplied = requests();
    const detection = v3PhraseDetection("give up");
    const phraseWord = v3PhraseWord("give up");
    vi.mocked(supplied.detectV3).mockResolvedValue(detection);
    vi.mocked(supplied.createV3).mockResolvedValue({ word: phraseWord });
    const onCreated = renderStep(supplied);

    fireEvent.change(input(), { target: { value: " give\t\nup " } });
    fireEvent.click(screen.getByText("词典检测"));

    await waitFor(() => expect(supplied.detectV3).toHaveBeenCalledTimes(1));
    expect(supplied.detectV3).toHaveBeenCalledWith({
      schema_version: 3,
      language: "en",
      kind: "phrase",
      surface: "give up"
    });
    expect(supplied.createV3).not.toHaveBeenCalled();
    await clickReadyCreate("创建并进入词形与发音");

    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(1));
    expect(supplied.createV3).toHaveBeenCalledWith(expect.any(String), {
      schema_version: 3,
      detection_id: detection.detection_id,
      kind: "phrase",
      headwords: { mode: "unified", common: "give up" }
    });
    expect(onCreated).toHaveBeenCalledWith(phraseWord, {
      creationSource: "blank"
    });
  });

  it("V3 matched 无数据库原形时沿用内置词典英美式并按输入判定来源方言", async () => {
    const supplied = requests();
    const creation = deferred<{ word: AdminWordV3 }>();
    const detection = matchedV3Detection("centre");
    vi.mocked(supplied.detectV3).mockResolvedValue(detection);
    vi.mocked(supplied.createV3).mockReturnValue(creation.promise);
    const onCreated = renderStep(supplied);

    fireEvent.change(input(), { target: { value: "centre" } });
    fireEvent.click(screen.getByText("词典检测"));

    expect(await screen.findByText("确认英美主词")).toBeVisible();
    expect(await screen.findByLabelText("英式主词")).toHaveValue("centre");
    expect(screen.getByLabelText("美式主词")).toHaveValue("center");
    expect(screen.getAllByText("名词").length).toBeGreaterThan(0);
    expect(screen.getAllByText("动词").length).toBeGreaterThan(0);
    expect(document.querySelector(".word-headword-source")).toHaveTextContent(
      "来源：内置词典"
    );
    expect(screen.queryByText("复数")).toBeNull();
    expect(screen.queryByText("词典音标：ˈsentə")).toBeNull();
    expect(screen.queryByText(/实际发音/)).toBeNull();
    expect(screen.queryByText("弱读")).toBeNull();
    expect(screen.queryByText("matched")).toBeNull();
    expect(screen.queryByText("fixture-dictionary")).toBeNull();
    expect(supplied.createV3).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("创建并进入词形与发音"));
    expect(supplied.createV3).toHaveBeenCalledWith(expect.any(String), {
      schema_version: 3,
      detection_id: detection.detection_id,
      kind: "word",
      headwords: {
        mode: "distinguish",
        uk: "centre",
        us: "center",
        source_dialect: "uk"
      }
    });
    const prefilled = v3PrefilledWord();
    await act(async () => creation.resolve({ word: prefilled }));
    expect(onCreated).toHaveBeenCalledWith(prefilled, {
      creationSource: "dictionary"
    });
  });

  it.each([
    ["missing", "发音：词典未提供"],
    ["partial", "发音：部分覆盖"]
  ] as const)(
    "V3 matched 将 partial/%s coverage 显示为中文产品提示",
    async (pronunciations, expectedPronunciation) => {
      const supplied = requests();
      const detection = matchedV3Detection("child");
      if (detection.builtin_dictionary.status !== "matched") {
        throw new Error("expected matched dictionary fixture");
      }
      detection.builtin_dictionary.coverage.forms = "partial";
      detection.builtin_dictionary.coverage.pronunciations = pronunciations;
      vi.mocked(supplied.detectV3).mockResolvedValue(detection);
      renderStep(supplied);

      fireEvent.change(input(), { target: { value: "child" } });
      fireEvent.click(screen.getByText("词典检测"));

      expect(await screen.findByText("词形：部分覆盖")).toBeVisible();
      expect(screen.getByText(expectedPronunciation)).toBeVisible();
      expect(screen.queryByText(/^partial$|^missing$/u)).toBeNull();
      expect(screen.queryByText(/detection-v3|fixture-dictionary/u)).toBeNull();
    }
  );

  it("内置词典提供英美式时优先于已有原形填充右侧主词", async () => {
    const supplied = requests();
    const detection = matchedV3Detection();
    vi.mocked(supplied.detectV3).mockResolvedValue({
      ...detection,
      requires_acknowledgement: true,
      surface_match_page: v3BaseFormPage()
    });
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));

    expect(await screen.findByText("确认英美主词")).toBeVisible();
    expect(await screen.findByText("区分英美拼写")).toBeVisible();
    expect(screen.getByText("英式英语 · BrE")).toBeVisible();
    expect(screen.getByText("美式英语 · AmE")).toBeVisible();
    expect(screen.getByLabelText("英式主词")).toHaveValue("centre");
    expect(screen.getByLabelText("美式主词")).toHaveValue("center");
    expect(screen.getByText("centre / center")).toBeVisible();
    expect(screen.getByText("已发布")).toBeVisible();
    expect(screen.getByText("来源：内置词典")).toBeVisible();
    expect(supplied.getWord).not.toHaveBeenCalled();
    expect(screen.queryByText("确认英美主词与词形")).toBeNull();
    expect(screen.queryByText("已找到内置词典建议")).toBeNull();
    expect(screen.queryByText("词典音标：ˈsentə")).toBeNull();
  });

  it.each(["builtin", "input"] as const)(
    "垃圾桶原形不覆盖 %s 主词，保留大小写并允许确认创建",
    async (source) => {
      const supplied = requests();
      const page = v3BaseFormPage();
      for (const item of page.items) {
        item.match.status = "archived";
        item.match.spelling = "guinea";
      }
      page.matched_entry_contexts[0]!.presentation.label = "guinea";
      const detection =
        source === "builtin"
          ? matchedV3Detection("Guinea")
          : v3Detection("Guinea");
      if (detection.builtin_dictionary.status === "matched") {
        detection.builtin_dictionary.suggested_forms[0]!.regional_variants = {
          mode: "common",
          common: { dialect: "common", spelling: "Guinea", pronunciations: [] }
        };
      }
      Object.assign(detection, {
        normalized_surface: "guinea",
        requires_acknowledgement: true,
        surface_match_page: page
      });
      vi.mocked(supplied.detectV3).mockResolvedValue(detection);
      vi.mocked(supplied.getWord).mockResolvedValue({ word: existingV3Word() });
      vi.mocked(supplied.createV3).mockResolvedValue({ word: v3Word() });
      const created = renderStep(supplied);

      fireEvent.change(input(), { target: { value: "Guinea" } });
      fireEvent.click(screen.getByText("词典检测"));

      expect(await screen.findByText("垃圾桶")).toBeVisible();
      expect(await screen.findByLabelText("英美通用主词")).toHaveValue(
        "Guinea"
      );
      expect(supplied.getWord).not.toHaveBeenCalled();
      const button = screen.getByRole("button", {
        name: "确认并创建，进入词形与发音"
      });
      await waitFor(() => expect(button).toBeEnabled());
      fireEvent.click(button);
      fireEvent.click(await screen.findByRole("button", { name: "继续创建" }));
      await waitFor(() => expect(created).toHaveBeenCalledOnce());
      expect(supplied.createV3).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headwords: { mode: "unified", common: "Guinea" },
          confirmed_surface_match_token: "surface-token"
        })
      );
    }
  );

  it("命中已有原形时先经独立词条二次确认，再由创建事务判定是否需要标注", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue({
      ...matchedV3Detection(),
      requires_acknowledgement: true,
      surface_match_page: v3BaseFormPage()
    });
    vi.mocked(supplied.getWord).mockResolvedValue({ word: existingV3Word() });
    vi.mocked(supplied.createV3).mockResolvedValue({ word: v3Word() });
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await screen.findByLabelText("英式主词");

    fireEvent.click(
      screen.getByRole("button", {
        name: "确认并创建，进入词形与发音"
      })
    );
    // 检测已摆出「已有原形」，创建前必须由管理员显式承认要另建一条。
    fireEvent.click(await screen.findByText("继续创建"));
    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(1));
  });

  it.each(["base", "plural"] as const)(
    "命中草稿词形 %s 时展示词头标注，并保留继续创建入口",
    async (formType) => {
      const supplied = requests();
      const page = v3BaseFormPage();
      page.matched_entry_contexts[0]!.annotation = "4";
      for (const item of page.items) {
        if (item.match_kind === "form_variant_v3") {
          item.match.status = "draft";
          item.match.content_scope = "draft";
          item.match.form_type = formType;
        }
      }
      vi.mocked(supplied.detectV3).mockResolvedValue({
        ...matchedV3Detection(),
        requires_acknowledgement: true,
        surface_match_page: page
      });
      const draft = existingV3Word();
      draft.status = "draft";
      vi.mocked(supplied.getWord).mockResolvedValue({ word: draft });
      renderStep(supplied);

      fireEvent.change(input(), { target: { value: "center" } });
      fireEvent.click(screen.getByText("词典检测"));

      const link = await screen.findByRole("link", { name: "继续创建" });
      expect(link).toHaveAttribute(
        "href",
        "/words/existing-v3/v3/wizard/forms"
      );
      expect(link).toHaveTextContent("继续创建");
      const annotation = screen.getByTitle("词条标注：4");
      expect(annotation.tagName).toBe("SUP");
      expect(annotation.parentElement).toHaveTextContent("centre / center4");
    }
  );

  it("首个数据库原形详情加载失败时阻断创建，重试成功后才允许继续", async () => {
    const supplied = requests();
    const detection = matchedV3Detection();
    if (detection.builtin_dictionary.status !== "matched") {
      throw new Error("expected matched dictionary fixture");
    }
    detection.builtin_dictionary.suggested_forms[0]!.regional_variants = {
      mode: "common",
      common: {
        dialect: "common",
        spelling: "center",
        pronunciations: []
      }
    };
    vi.mocked(supplied.detectV3).mockResolvedValue({
      ...detection,
      requires_acknowledgement: true,
      surface_match_page: v3BaseFormPage()
    });
    vi.mocked(supplied.getWord)
      .mockRejectedValueOnce(new Error("detail unavailable"))
      .mockResolvedValueOnce({ word: existingV3Word() });
    vi.mocked(supplied.createV3).mockResolvedValue({ word: v3Word() });
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));

    expect(await screen.findByText("原形详情加载失败")).toBeVisible();
    const create = screen.getByRole("button", {
      name: "确认并创建，进入词形与发音"
    });
    expect(create.querySelector(".lucide-plus")).not.toBeNull();
    expect(create).toBeDisabled();
    expect(supplied.createV3).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
    await waitFor(() => expect(supplied.getWord).toHaveBeenCalledTimes(2));
    expect(await screen.findByLabelText("英式主词")).toHaveValue("centre");
    expect(create).toBeEnabled();
  });

  it("V3 matched 即使建议词性没有对应词形也会独立展示", async () => {
    const supplied = requests();
    const detection = matchedV3Detection();
    if (detection.builtin_dictionary.status !== "matched") {
      throw new Error("expected matched dictionary fixture");
    }
    detection.builtin_dictionary.suggested_forms =
      detection.builtin_dictionary.suggested_forms.filter(
        (form) => form.pos === "noun"
      );
    vi.mocked(supplied.detectV3).mockResolvedValue(detection);
    vi.mocked(supplied.createV3).mockResolvedValue({ word: v3Word() });
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));

    expect(await screen.findByText("确认英美主词")).toBeVisible();
    expect(screen.getAllByText("名词").length).toBeGreaterThan(0);
    expect(screen.getAllByText("动词").length).toBeGreaterThan(0);
  });

  it("#133 只展示顶层权威合并 suggested_pos 并去重", async () => {
    const supplied = requests();
    const detection = matchedV3Detection();
    if (detection.builtin_dictionary.status !== "matched") {
      throw new Error("expected matched dictionary fixture");
    }
    Object.assign(detection, {
      suggested_pos: ["noun", "verb", "adjective", "noun"]
    });
    vi.mocked(supplied.detectV3).mockResolvedValue(detection);
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));

    const card = (await screen.findByText("检测结果")).closest(
      ".word-detection-result-card"
    );
    if (!(card instanceof HTMLElement)) throw new Error("detection card");
    expect(within(card).getByText("来源：内置词典")).toBeVisible();
    expect(within(card).queryByText("来源：智能词库")).toBeNull();
    expect(within(card).queryByText("形容词")).toBeNull();
    expect(within(card).getByText("名词")).toBeVisible();
    expect(within(card).getByText("动词")).toBeVisible();
    expect(within(card).queryByText("· 内置词典")).toBeNull();
    expect(within(card).queryByText("· 已有词条")).toBeNull();
  });

  it("V3 matched phrase 与单词共用英美主词展示和创建载荷", async () => {
    const supplied = requests();
    const detection = matchedV3Detection("in front of");
    detection.request.kind = "phrase";
    const phraseWord = v3PhraseWord("in front of");
    const creation = deferred<{ word: AdminWordV3 }>();
    vi.mocked(supplied.detectV3).mockResolvedValue(detection);
    vi.mocked(supplied.createV3).mockReturnValue(creation.promise);
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "in front of" } });
    fireEvent.click(screen.getByText("词典检测"));

    expect(await screen.findByText("确认英美主词")).toBeVisible();
    expect(await screen.findByLabelText("英式主词")).toHaveValue("centre");
    expect(screen.getByLabelText("美式主词")).toHaveValue("center");
    expect(screen.getAllByText("名词").length).toBeGreaterThan(0);
    expect(screen.queryByText("现在分词")).toBeNull();
    expect(screen.queryByText(/词典音标/)).toBeNull();
    expect(document.querySelector(".word-headword-source")).toHaveTextContent(
      "来源：内置词典"
    );
    expect(screen.getByLabelText("区分英美拼写")).toBeEnabled();
    expect(supplied.createV3).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("创建并进入词形与发音"));
    expect(supplied.createV3).toHaveBeenCalledWith(expect.any(String), {
      schema_version: 3,
      detection_id: detection.detection_id,
      kind: "phrase",
      headwords: {
        mode: "distinguish",
        uk: "centre",
        us: "center",
        source_dialect: "us"
      }
    });

    await act(async () => creation.resolve({ word: phraseWord }));
  });

  it("V3 phrase not_found 使用本次输入填充英美通用主词", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(
      v3PhraseDetection("in common")
    );
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "in common" } });
    fireEvent.click(screen.getByText("词典检测"));

    expect(await screen.findByLabelText("英美通用主词")).toHaveValue(
      "in common"
    );
    expect(screen.getByText("短语词条")).toBeVisible();
    expect(screen.getByText("来源：本次输入")).toBeVisible();
  });

  it("not_found 使用本次输入填充英美通用主词并等待确认，unavailable 则阻断", async () => {
    const notFoundRequests = requests();
    const creation = deferred<{ word: AdminWordV3 }>();
    vi.mocked(notFoundRequests.detectV3).mockResolvedValue(
      v3Detection("invented")
    );
    vi.mocked(notFoundRequests.createV3).mockReturnValue(creation.promise);
    const { unmount } = render(
      <FeedbackApp>
        <UnifiedCreateEntryStep
          requests={notFoundRequests}
          onCreated={vi.fn()}
        />
      </FeedbackApp>
    );

    fireEvent.change(input(), { target: { value: "invented" } });
    fireEvent.click(screen.getByText("词典检测"));
    expect(await screen.findByLabelText("英美通用主词")).toHaveValue(
      "invented"
    );
    expect(screen.getByText("来源：本次输入")).toBeVisible();
    expect(notFoundRequests.createV3).not.toHaveBeenCalled();
    unmount();

    const unavailableRequests = requests();
    vi.mocked(unavailableRequests.detectV3).mockResolvedValue(
      v3Detection("unavailable", {
        builtin_dictionary: { status: "unavailable", retry_after_seconds: 3 }
      })
    );
    renderStep(unavailableRequests);
    fireEvent.change(input(), { target: { value: "unavailable" } });
    fireEvent.click(screen.getByText("词典检测"));

    expect(
      await screen.findByText("内置词典暂时不可用，请稍后重试。")
    ).toBeVisible();
    expect(unavailableRequests.createV3).not.toHaveBeenCalled();
    expect(screen.queryByText("not_found")).toBeNull();
  });

  it("V3 确认要求只展示产品信息，确认后携终页 token 创建", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(
      v3Detection("center", {
        requires_acknowledgement: true,
        surface_match_page: terminalV3Page()
      })
    );
    vi.mocked(supplied.createV3).mockResolvedValue({ word: v3Word() });
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));

    await screen.findByText("确认并创建，进入词形与发音");
    expect(screen.getByRole("button", { name: "重新检测" })).toBeVisible();
    expect(screen.queryByText("发现可能重复的词条")).toBeNull();
    expect(screen.queryByText(/继续创建只会新增草稿/)).not.toBeInTheDocument();
    expect(screen.queryByText("snapshot-v3")).toBeNull();
    expect(screen.queryByText("surface-token")).toBeNull();
    await clickReadyCreate("确认并创建，进入词形与发音");

    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(1));
    expect(supplied.createV3).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        confirmed_surface_match_token: "surface-token"
      })
    );
  });

  it("创建结果未知时保留同一幂等键供原样重试", async () => {
    const supplied = requests();
    const firstDetection = v3Detection();
    const detectedAt = Date.now();
    firstDetection.expires_at = new Date(detectedAt + 60_000).toISOString();
    const changedDetection = v3Detection();
    changedDetection.detection_id = "changed-detection-v3";
    vi.mocked(supplied.detectV3)
      .mockResolvedValueOnce(firstDetection)
      .mockResolvedValueOnce(changedDetection);
    vi.mocked(supplied.createV3)
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce({ word: v3Word() });
    const onCreated = renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await clickReadyCreate("创建并进入词形与发音");
    expect(
      await screen.findByText("网络异常，创建结果未知。请原样重试。")
    ).toBeVisible();

    const frozenHeadword = screen.getByLabelText("英美通用主词");
    expect(frozenHeadword).toBeDisabled();
    expect(screen.getByRole("switch", { name: "区分英美拼写" })).toBeDisabled();
    expect(input()).toBeDisabled();

    const now = vi.spyOn(Date, "now").mockReturnValue(detectedAt + 120_000);
    fireEvent.click(screen.getByText("原样重试创建"));
    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(2));
    now.mockRestore();

    expect(supplied.detectV3).toHaveBeenCalledTimes(1);
    expect(vi.mocked(supplied.createV3).mock.calls[1]?.[0]).toBe(
      vi.mocked(supplied.createV3).mock.calls[0]?.[0]
    );
    expect(vi.mocked(supplied.createV3).mock.calls[1]?.[1]).toEqual(
      vi.mocked(supplied.createV3).mock.calls[0]?.[1]
    );
    expect(onCreated).toHaveBeenCalledWith(v3Word(), {
      creationSource: "blank"
    });
  });

  it("响应解析异常也冻结完整创建载荷并只允许同键原样重试", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
    vi.mocked(supplied.createV3)
      .mockRejectedValueOnce(new SyntaxError("invalid response payload"))
      .mockResolvedValueOnce({ word: v3Word() });
    const onCreated = renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await clickReadyCreate("创建并进入词形与发音");

    expect(
      await screen.findByText("响应异常，创建结果未知。请原样重试。")
    ).toBeVisible();
    expect(screen.getByLabelText("英美通用主词")).toBeDisabled();
    fireEvent.click(screen.getByText("原样重试创建"));
    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(2));
    expect(vi.mocked(supplied.createV3).mock.calls[1]).toEqual(
      vi.mocked(supplied.createV3).mock.calls[0]
    );
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it("V3 phrase 警告确认携带 token，禁用与分页失败状态保持阻断", async () => {
    const terminalRequests = requests();
    const terminalDetection = v3PhraseDetection("give up", {
      requires_acknowledgement: true,
      surface_match_page: v3SurfacePage("terminal")
    });
    vi.mocked(terminalRequests.detectV3).mockResolvedValue(terminalDetection);
    vi.mocked(terminalRequests.createV3).mockResolvedValue({
      word: v3PhraseWord()
    });
    const terminalView = render(
      <FeedbackApp>
        <UnifiedCreateEntryStep
          requests={terminalRequests}
          onCreated={vi.fn()}
        />
      </FeedbackApp>
    );
    fireEvent.change(input(), { target: { value: "give up" } });
    fireEvent.click(screen.getByText("词典检测"));
    await clickReadyCreate("确认并创建，进入词形与发音");
    await waitFor(() => expect(terminalRequests.createV3).toHaveBeenCalled());
    expect(terminalRequests.createV3).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        kind: "phrase",
        confirmed_surface_match_token: "surface-token-v3"
      })
    );
    terminalView.unmount();

    const disabledRequests = requests();
    const disabledDetection = v3PhraseDetection("give up", {
      requires_acknowledgement: true,
      surface_match_page: v3SurfacePage("disabled")
    });
    vi.mocked(disabledRequests.detectV3).mockResolvedValue(disabledDetection);
    const disabledView = render(
      <FeedbackApp>
        <UnifiedCreateEntryStep
          requests={disabledRequests}
          onCreated={vi.fn()}
        />
      </FeedbackApp>
    );
    fireEvent.change(input(), { target: { value: "give up" } });
    fireEvent.click(screen.getByText("词典检测"));
    expect(
      await screen.findByText("当前策略暂不允许继续创建该词条。")
    ).toBeVisible();
    expect(screen.getByText("词库检测")).toBeVisible();
    expect(screen.queryByText("重复检测")).toBeNull();
    expect(screen.queryByText("原形详情加载失败")).toBeNull();
    expect(screen.queryByRole("button", { name: "重新加载" })).toBeNull();
    expect(disabledRequests.getWord).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", {
        name: "确认并创建，进入词形与发音"
      })
    ).toBeDisabled();
    disabledView.unmount();

    const failedRequests = requests();
    const failedDetection = v3PhraseDetection("give up", {
      requires_acknowledgement: true,
      surface_match_page: v3SurfacePage("loading")
    });
    vi.mocked(failedRequests.detectV3).mockResolvedValue(failedDetection);
    vi.mocked(failedRequests.surfacePage).mockRejectedValue(
      new Error("page failed")
    );
    renderStep(failedRequests);
    fireEvent.change(input(), { target: { value: "give up" } });
    fireEvent.click(screen.getByText("词典检测"));
    expect(
      await screen.findByText("匹配结果已失效，请返回修改后重新提交。")
    ).toBeVisible();
    expect(failedRequests.createV3).not.toHaveBeenCalled();
  });

  it("创建时匹配结果变化会轮换幂等键并要求重新确认", async () => {
    const supplied = requests();
    const replacementPage = {
      ...terminalV3Page(),
      surface_confirmation_token: "fresh-token"
    };
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
    vi.mocked(supplied.createV3)
      .mockRejectedValueOnce(
        new HttpError(
          409,
          "warning",
          [],
          "surface_match_acknowledgement_required",
          [],
          { surface_match_page: replacementPage }
        )
      )
      .mockResolvedValueOnce({ word: v3Word() });
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await clickReadyCreate("创建并进入词形与发音");

    expect(
      await screen.findByText("匹配结果已更新，请重新确认后继续创建。")
    ).toBeVisible();
    const confirmButton = await screen.findByRole("button", {
      name: "确认并创建，进入词形与发音"
    });
    await waitFor(() => expect(confirmButton).toBeEnabled());
    fireEvent.click(confirmButton);
    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(2));

    const calls = vi.mocked(supplied.createV3).mock.calls;
    expect(calls[1]?.[0]).not.toBe(calls[0]?.[0]);
    expect(calls[1]?.[1]).toMatchObject({
      confirmed_surface_match_token: "fresh-token"
    });
  });

  it("输入变化后忽略旧检查响应，只使用新输入的检查结果", async () => {
    const supplied = requests();
    const oldDetection = deferred<DetectLexiconSurfaceResponseV3>();
    vi.mocked(supplied.detectV3)
      .mockReturnValueOnce(oldDetection.promise)
      .mockResolvedValueOnce(
        v3Detection("centers", { detection_id: "detection-centers" })
      );
    vi.mocked(supplied.createV3).mockResolvedValue({ word: v3Word() });
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    fireEvent.change(input(), { target: { value: "centers" } });
    await act(async () => oldDetection.resolve(v3Detection("center")));

    expect(supplied.createV3).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("词典检测"));
    await clickReadyCreate("创建并进入词形与发音");
    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(1));
    expect(supplied.createV3).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ detection_id: "detection-centers" })
    );
  });

  it("检测完成后修改输入会立即清除旧结果和创建入口", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection("center"));
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    expect(
      await screen.findByRole("button", { name: "创建并进入词形与发音" })
    ).toBeVisible();

    fireEvent.change(input(), { target: { value: "centers" } });

    expect(
      screen.queryByRole("button", { name: "创建并进入词形与发音" })
    ).toBeNull();
    expect(screen.queryByText("检测结果")).toBeNull();
    expect(supplied.createV3).not.toHaveBeenCalled();
  });

  it("检测结果在创建前过期时要求重新检测且不发送创建请求", async () => {
    const supplied = requests();
    const now = Date.parse("2026-08-26T12:00:00Z");
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(now);
    vi.mocked(supplied.detectV3).mockResolvedValue(
      v3Detection("center", {
        expires_at: new Date(now + 1_000).toISOString()
      })
    );
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    const createButton = await screen.findByRole("button", {
      name: "创建并进入词形与发音"
    });
    await waitFor(() => expect(createButton).toBeEnabled());
    nowSpy.mockReturnValue(now + 2_000);
    fireEvent.click(createButton);

    expect(
      await screen.findByText("检查结果已过期，请重新检测。")
    ).toBeVisible();
    expect(supplied.createV3).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "创建并进入词形与发音" })
    ).toBeNull();
    nowSpy.mockRestore();
  });

  it("创建请求进行中锁定输入和提交，且成功只处理一次", async () => {
    const supplied = requests();
    const creation = deferred<{ word: AdminWordV3 }>();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
    vi.mocked(supplied.createV3).mockReturnValue(creation.promise);
    const onCreated = renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    const createButton = await screen.findByRole("button", {
      name: "创建并进入词形与发音"
    });
    await waitFor(() => expect(createButton).toBeEnabled());
    fireEvent.click(createButton);
    fireEvent.click(createButton);
    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(1));

    expect(input()).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /创建并进入词形与发音/ })
    ).toBeDisabled();
    await act(async () => creation.resolve({ word: v3Word() }));
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it("卸载后丢弃尚未完成的检查和创建结果", async () => {
    const pendingDetection = deferred<DetectLexiconSurfaceResponseV3>();
    const detectRequests = requests();
    vi.mocked(detectRequests.detectV3).mockReturnValue(
      pendingDetection.promise
    );
    const detectCreated = vi.fn();
    const detectView = render(
      <FeedbackApp>
        <UnifiedCreateEntryStep
          requests={detectRequests}
          onCreated={detectCreated}
        />
      </FeedbackApp>
    );
    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    detectView.unmount();
    await act(async () => pendingDetection.resolve(v3Detection()));
    expect(detectRequests.createV3).not.toHaveBeenCalled();

    const createRequests = requests();
    const pendingCreation = deferred<{ word: AdminWordV3 }>();
    vi.mocked(createRequests.detectV3).mockResolvedValue(v3Detection());
    vi.mocked(createRequests.createV3).mockReturnValue(pendingCreation.promise);
    const createCreated = vi.fn();
    const createView = render(
      <FeedbackApp>
        <UnifiedCreateEntryStep
          requests={createRequests}
          onCreated={createCreated}
        />
      </FeedbackApp>
    );
    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await clickReadyCreate("创建并进入词形与发音");
    await waitFor(() => expect(createRequests.createV3).toHaveBeenCalled());
    createView.unmount();
    await act(async () => pendingCreation.resolve({ word: v3Word() }));
    expect(createCreated).not.toHaveBeenCalled();
  });

  it("V3 重复候选按词条归并并展示产品化详情", async () => {
    const supplied = requests();
    const page: SurfaceMatchPageV3 = {
      ...terminalV3Page(),
      total: 2,
      items: ["first", "second"].map((variant, index) => ({
        match_kind: "form_variant_v3" as const,
        match: {
          source_schema_version: 3 as const,
          entry_id: "internal-entry-id",
          entry_kind: "word" as const,
          status: "published" as const,
          content_scope: "current_publication" as const,
          pos_id: "internal-pos-id",
          group_ids: [],
          form_id: `internal-form-${index}`,
          variant_id: `internal-variant-${index}`,
          form_type: index === 0 ? ("base" as const) : ("plural" as const),
          dialect: index === 0 ? ("uk" as const) : ("us" as const),
          spelling: variant
        }
      })),
      matched_entry_contexts: [
        {
          entry_id: "internal-entry-id",
          annotation: null,
          annotation_revision: 1,
          created_by_name: "李华",
          presentation: {
            label: "existing entry",
            matched_surfaces: ["first", "second"],
            strategy_version: "surface_summary_v1"
          },
          pos_labels: ["noun"],
          gloss_previews: ["已有释义"],
          updated_at: "2026-08-26T00:00:00Z",
          inbound_relations: {
            total: 0,
            by_type: { synonym: 0, antonym: 0, derivative: 0 },
            previews: [],
            truncated: false
          }
        }
      ]
    };
    const detection = matchedV3Detection("center");
    vi.mocked(supplied.detectV3).mockResolvedValue({
      ...detection,
      requires_acknowledgement: true,
      surface_match_page: page
    });
    const existing = existingV3Word();
    existing.id = "internal-entry-id";
    existing.forms.pos[0]!.forms[0]!.id = "internal-form-0";
    existing.forms.pos[0]!.forms[0]!.regional_variants = {
      mode: "common",
      common: {
        id: "internal-common",
        dialect: "common",
        spelling: "first",
        origin: "dictionary",
        pronunciations: []
      }
    };
    vi.mocked(supplied.getWord).mockResolvedValue({ word: existing });
    vi.mocked(supplied.createV3).mockResolvedValue({ word: v3Word() });
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));

    const summaryRow = (await screen.findByText("first")).closest<HTMLElement>(
      ".word-smart-match-summary-row"
    );
    expect(summaryRow).not.toBeNull();
    expect(within(summaryRow!).getByText("名词")).toBeVisible();
    fireEvent.click(screen.getByText("查看已有原形"));
    expect(await screen.findByText("原形：first")).toBeInTheDocument();
    expect(screen.queryByText("原形：second")).toBeNull();
    expect(screen.getAllByText("名词").length).toBeGreaterThan(0);
    expect(screen.getByText("释义：已有释义")).toBeInTheDocument();
    expect(
      screen.queryByText(/internal-entry-id|internal-form|surface_summary/)
    ).toBeNull();
  });

  it("V3 phrase 原形命中时不阻断创建，并复用独立词条二次确认", async () => {
    const supplied = requests();
    const page = v3BaseFormPage();
    for (const item of page.items) {
      if (item.match_kind === "form_variant_v3") {
        item.match.entry_kind = "phrase";
      }
    }
    vi.mocked(supplied.detectV3).mockResolvedValue(
      v3PhraseDetection("in front of", {
        requires_acknowledgement: true,
        surface_match_page: page
      })
    );
    const existing = existingV3Word();
    existing.kind = "phrase";
    vi.mocked(supplied.getWord).mockResolvedValue({ word: existing });
    vi.mocked(supplied.createV3).mockResolvedValue({
      word: v3PhraseWord("in front of")
    });
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "in front of" } });
    fireEvent.click(screen.getByText("词典检测"));

    expect(await screen.findByText("确认英美主词")).toBeVisible();
    expect(screen.getByText("短语词条")).toBeVisible();
    const confirmButton = screen.getByRole("button", {
      name: "确认并创建，进入词形与发音"
    });
    // 标题会先于地区详情就绪出现；等待真实可交互状态，避免点击禁用按钮。
    await waitFor(() => expect(confirmButton).toBeEnabled());
    fireEvent.click(confirmButton);
    fireEvent.click(await screen.findByText("继续创建"));
    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(1));
    expect(supplied.createV3).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ kind: "phrase" })
    );
  }, 15_000);

  it("分类回显不一致时 fail closed", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection("give up"));
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "give up" } });
    fireEvent.click(screen.getByText("词典检测"));

    expect(
      await screen.findByText("词条检查结果不一致，请刷新后重试。")
    ).toBeInTheDocument();
    expect(supplied.createV3).not.toHaveBeenCalled();
  });

  it.each([
    ["word", "center"],
    ["phrase", "give up"]
  ] as const)(
    "%s 检查结果过期时停止创建并要求重新提交",
    async (kind, value) => {
      const supplied = requests();
      if (kind === "word") {
        vi.mocked(supplied.detectV3).mockResolvedValue(
          v3Detection(value, {
            expires_at: new Date(Date.now() - 1_000).toISOString()
          })
        );
      } else {
        vi.mocked(supplied.detectV3).mockResolvedValue(
          v3PhraseDetection(value, {
            expires_at: new Date(Date.now() - 1_000).toISOString()
          })
        );
      }
      renderStep(supplied);

      fireEvent.change(input(), { target: { value } });
      fireEvent.click(screen.getByText("词典检测"));

      expect(
        await screen.findByText("检查结果已过期，请重新提交。")
      ).toBeInTheDocument();
      expect(supplied.createV3).not.toHaveBeenCalled();
    }
  );

  it("非法输入在请求前停止", async () => {
    const supplied = requests();
    renderStep(supplied);

    fireEvent.change(input(), { target: { value: "中文" } });
    fireEvent.click(screen.getByText("词典检测"));

    expect(
      await screen.findByText(/^仅支持英文词条，只能包含/)
    ).toBeInTheDocument();
    expect(supplied.detectV3).not.toHaveBeenCalled();
  });
});

describe("真实词条标注创建", () => {
  function conflict() {
    return new HttpError(
      409,
      "annotation conflict",
      [],
      "annotation_conflict",
      [],
      {
        annotation_conflict: {
          reason: "required",
          entries: v3BaseFormPage().matched_entry_contexts,
          groups: [
            {
              dialect_scope: "us",
              normalized_surface: "center",
              entry_ids: v3BaseFormPage().matched_entry_contexts.map(
                (entry) => entry.entry_id
              )
            }
          ]
        }
      }
    );
  }

  it("同名空草稿的标注冲突弹窗确认后才进入词形与发音", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(
      v3Detection("center", { existing_draft_id: "empty-draft" })
    );
    const required = conflict();
    const context = required.meta!.annotation_conflict!.entries[0]!;
    context.entry_id = "empty-draft";
    context.presentation = {
      label: "center",
      matched_surfaces: [],
      strategy_version: "short_uuid_v1"
    };
    context.pos_labels = [];
    context.gloss_previews = [];
    required.meta!.annotation_conflict!.groups[0]!.entry_ids = ["empty-draft"];
    vi.mocked(supplied.createV3)
      .mockRejectedValueOnce(required)
      .mockResolvedValueOnce({ word: v3Word() });
    const created = renderStep(supplied);
    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await clickReadyCreate("创建并进入词形与发音");
    const dialog = await screen.findByRole("dialog");
    expect(created).not.toHaveBeenCalled();
    expect(within(dialog).getByText("已有词条 1")).toBeInTheDocument();
    expect(within(dialog).getByText("张明")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("区分说明")).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("center标注"), {
      target: { value: "001" }
    });
    fireEvent.change(within(dialog).getByLabelText("新建词条标注"), {
      target: { value: "002" }
    });
    fireEvent.click(within(dialog).getByText("保存标注并创建"));
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    expect(vi.mocked(supplied.createV3).mock.calls[1]![1]).not.toHaveProperty(
      "homograph_reason"
    );
    expect(vi.mocked(supplied.createV3).mock.calls[1]![1]).toMatchObject({
      annotation: "002",
      annotation_updates: [
        {
          entry_id: "empty-draft",
          annotation: "001",
          base_annotation_revision: context.annotation_revision
        }
      ]
    });
  });

  it("服务端分组打开弹窗，原子提交旧新标注，网络失败保留原key/body重试后直接onCreated", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
    vi.mocked(supplied.createV3)
      .mockRejectedValueOnce(conflict())
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce({ word: v3Word() });
    const created = renderStep(supplied);
    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await screen.findByLabelText("英美通用主词");
    fireEvent.click(screen.getByText("创建并进入词形与发音"));
    const dialog = await screen.findByRole("dialog");
    const fields = within(dialog).getAllByPlaceholderText("例如 001");
    fireEvent.change(fields[0]!, { target: { value: " 001 " } });
    fireEvent.change(fields[1]!, { target: { value: " 002 " } });
    fireEvent.click(within(dialog).getByText("保存标注并创建"));
    await screen.findByText("网络异常，创建结果未知。请原样重试。");
    expect(fields[0]).toHaveValue(" 001 ");
    expect(fields[0]).toBeDisabled();
    const attempt = vi.mocked(supplied.createV3).mock.calls[1]!;
    expect(attempt[1]).toMatchObject({
      annotation: "002",
      annotation_updates: [
        {
          entry_id: v3BaseFormPage().matched_entry_contexts[0]!.entry_id,
          annotation: "001",
          base_annotation_revision: 1
        }
      ]
    });
    expect(attempt[0]).toBe(vi.mocked(supplied.createV3).mock.calls[0]![0]);
    fireEvent.click(within(dialog).getByText("保存标注并创建"));
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    expect(vi.mocked(supplied.createV3).mock.calls[2]).toEqual(attempt);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("取消不发送任何旧标注更新，再打开恢复服务端值", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
    vi.mocked(supplied.createV3).mockRejectedValue(conflict());
    renderStep(supplied);
    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await screen.findByLabelText("英美通用主词");
    fireEvent.click(screen.getByText("创建并进入词形与发音"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getAllByPlaceholderText("例如 001")[0]!, {
      target: { value: "999" }
    });
    fireEvent.click(within(dialog).getByText(/取\s*消/));
    expect(supplied.createV3).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("创建并进入词形与发音"));
    const reopened = await screen.findByRole("dialog");
    expect(within(reopened).getAllByPlaceholderText("例如 001")[0]).toHaveValue(
      ""
    );
    expect(vi.mocked(supplied.createV3).mock.calls[1]![1]).not.toHaveProperty(
      "annotation_updates"
    );
  });
  it("标注提交遇到surface变化后保留标注并重确认，revision变化使用最新旧值", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
    const newer = conflict();
    newer.meta!.annotation_conflict!.reason = "revision_conflict";
    newer.meta!.annotation_conflict!.entries[0]!.annotation = "003";
    newer.meta!.annotation_conflict!.entries[0]!.annotation_revision = 2;
    vi.mocked(supplied.createV3)
      .mockRejectedValueOnce(conflict())
      .mockRejectedValueOnce(
        new HttpError(
          409,
          "surface",
          [],
          "surface_match_acknowledgement_required",
          [],
          {
            surface_match_page: {
              ...terminalV3Page(),
              surface_confirmation_token: "new-token"
            }
          }
        )
      )
      .mockRejectedValueOnce(newer)
      .mockResolvedValueOnce({ word: v3Word() });
    const created = renderStep(supplied);
    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await screen.findByLabelText("英美通用主词");
    fireEvent.click(screen.getByText("创建并进入词形与发音"));
    const dialog = await screen.findByRole("dialog");
    const fields = within(dialog).getAllByPlaceholderText("例如 001");
    fireEvent.change(fields[0]!, { target: { value: "001" } });
    fireEvent.change(fields[1]!, { target: { value: "002" } });
    fireEvent.click(within(dialog).getByText("保存标注并创建"));
    await screen.findByText("匹配结果已更新，请重新确认后继续创建。");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(supplied.createV3).toHaveBeenCalledTimes(2);
    const confirmButton = screen.getByRole("button", {
      name: "确认并创建，进入词形与发音"
    });
    // 提示先于 snapshot 和地区详情就绪出现，须等待按钮真正可交互。
    await waitFor(() => {
      expect(confirmButton).toBeEnabled();
      expect(confirmButton).not.toHaveClass("ui-btn-loading");
    });
    fireEvent.click(confirmButton);
    await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(3));
    const latest = await screen.findByRole("dialog");
    expect(within(latest).getAllByPlaceholderText("例如 001")[0]).toHaveValue(
      "003"
    );
    expect(within(latest).getByLabelText("新建词条标注")).toHaveValue("002");
    const calls = vi.mocked(supplied.createV3).mock.calls;
    expect(calls[2]![0]).not.toBe(calls[1]![0]);
    expect(calls[2]![1]).toMatchObject({
      annotation: "002",
      confirmed_surface_match_token: "new-token"
    });
    fireEvent.click(within(latest).getByText("保存标注并创建"));
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    expect(supplied.createV3).toHaveBeenCalledTimes(4);
    expect(calls[3]![1].annotation_updates?.[0]).toMatchObject({
      annotation: "003",
      base_annotation_revision: 2
    });
  });
  function entryContext(entryId: string, label: string, createdBy?: string) {
    const [base] = v3BaseFormPage().matched_entry_contexts;
    return {
      ...base!,
      entry_id: entryId,
      created_by: createdBy,
      presentation: { ...base!.presentation, label }
    };
  }

  function ownershipConflict(
    entries: ReturnType<typeof entryContext>[]
  ): HttpError {
    return new HttpError(
      409,
      "annotation conflict",
      [],
      "annotation_conflict",
      [],
      {
        annotation_conflict: {
          reason: "required",
          entries,
          groups: [
            {
              dialect_scope: "us",
              normalized_surface: "center",
              entry_ids: entries.map((entry) => entry.entry_id)
            }
          ]
        }
      }
    );
  }

  async function openConflict() {
    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await screen.findByLabelText("英美通用主词");
    fireEvent.click(screen.getByText("创建并进入词形与发音"));
    const dialog = await screen.findByRole("dialog");
    return dialog;
  }

  it("普通管理员不能编辑冲突弹窗中的任何既有词条标注", async () => {
    authMocks.profile = { id: "admin-1", role: "admin" };
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
    vi.mocked(supplied.createV3)
      .mockRejectedValueOnce(
        ownershipConflict([
          entryContext("mine", "centre / center", "admin-1"),
          entryContext("theirs", "center (theirs)", "admin-2")
        ])
      )
      .mockResolvedValueOnce({ word: v3Word() });
    const created = renderStep(supplied);
    const dialog = await openConflict();

    // 别人那条灰掉并说明原因，不留一个没有解释的禁用输入框。
    const theirs = within(dialog).getByLabelText("center (theirs)标注");
    expect(theirs).toBeDisabled();
    // 理由挂在自己那一行上，不是弹窗里飘着的一句话。
    expect(
      within(theirs.closest("[data-annotation-row]")!).getByText(
        "当前账号仅有读取权限"
      )
    ).toBeInTheDocument();
    const mine = within(dialog).getByLabelText("centre / center标注");
    expect(mine).toBeDisabled();
    expect(
      within(mine.closest("[data-annotation-row]")!).getByText(
        "当前账号仅有读取权限"
      )
    ).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("新建词条标注"), {
      target: { value: "002" }
    });
    fireEvent.click(within(dialog).getByText("保存标注并创建"));
    await waitFor(() => expect(created).toHaveBeenCalledOnce());

    expect(vi.mocked(supplied.createV3).mock.calls[1]![1]).toMatchObject({
      annotation: "002",
      annotation_updates: []
    });
  });

  it("普通管理员的冲突请求不夹带既有词条的越权标注更新", async () => {
    authMocks.profile = { id: "admin-1", role: "admin" };
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
    vi.mocked(supplied.createV3)
      .mockRejectedValueOnce(
        ownershipConflict([
          entryContext("theirs", "center (theirs)", "admin-2")
        ])
      )
      .mockResolvedValueOnce({ word: v3Word() });
    const created = renderStep(supplied);
    const dialog = await openConflict();

    fireEvent.change(within(dialog).getByLabelText("新建词条标注"), {
      target: { value: "002" }
    });
    fireEvent.click(within(dialog).getByText("保存标注并创建"));
    await waitFor(() => expect(created).toHaveBeenCalledOnce());

    expect(vi.mocked(supplied.createV3).mock.calls[1]![1]).toMatchObject({
      annotation: "002",
      annotation_updates: []
    });
  });

  it("超管在冲突弹窗里可以改他人词条的标注", async () => {
    authMocks.profile = { id: "admin-9", role: "super_admin" };
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
    vi.mocked(supplied.createV3)
      .mockRejectedValueOnce(
        ownershipConflict([
          entryContext("theirs", "center (theirs)", "admin-2")
        ])
      )
      .mockResolvedValueOnce({ word: v3Word() });
    const created = renderStep(supplied);
    const dialog = await openConflict();

    const theirs = within(dialog).getByLabelText("center (theirs)标注");
    expect(theirs).toBeEnabled();
    expect(
      within(dialog).queryByText("当前账号仅有读取权限")
    ).not.toBeInTheDocument();
    fireEvent.change(theirs, { target: { value: "001" } });
    fireEvent.change(within(dialog).getByLabelText("新建词条标注"), {
      target: { value: "002" }
    });
    fireEvent.click(within(dialog).getByText("保存标注并创建"));
    await waitFor(() => expect(created).toHaveBeenCalledOnce());

    expect(
      vi.mocked(supplied.createV3).mock.calls[1]![1].annotation_updates
    ).toEqual([
      { entry_id: "theirs", annotation: "001", base_annotation_revision: 1 }
    ]);
  });

  it("创建被后端判为越权改标注时给出确切原因，而不是笼统的创建失败", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
    vi.mocked(supplied.createV3)
      .mockRejectedValueOnce(
        ownershipConflict([
          entryContext("theirs", "center (theirs)", "admin-2")
        ])
      )
      .mockRejectedValueOnce(
        new HttpError(403, "forbidden", [], "entry_annotation_forbidden")
      );
    renderStep(supplied);
    const dialog = await openConflict();
    fireEvent.change(within(dialog).getByLabelText("center (theirs)标注"), {
      target: { value: "001" }
    });
    fireEvent.change(within(dialog).getByLabelText("新建词条标注"), {
      target: { value: "002" }
    });
    fireEvent.click(within(dialog).getByText("保存标注并创建"));

    expect(
      await screen.findByText("只能修改自己创建的词条的标注。")
    ).toBeInTheDocument();
  });

  it("服务端发现旧条其他原型重复时显示通用错误并保留输入供修改", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
    const duplicate = conflict();
    duplicate.meta!.annotation_conflict!.reason = "duplicate";
    vi.mocked(supplied.createV3)
      .mockRejectedValueOnce(conflict())
      .mockRejectedValueOnce(duplicate)
      .mockResolvedValueOnce({ word: v3Word() });
    const created = renderStep(supplied);
    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await screen.findByLabelText("英美通用主词");
    fireEvent.click(screen.getByText("创建并进入词形与发音"));
    const dialog = await screen.findByRole("dialog");
    const fields = within(dialog).getAllByPlaceholderText("例如 001");
    fireEvent.change(fields[0]!, { target: { value: "001" } });
    fireEvent.change(fields[1]!, { target: { value: "002" } });
    fireEvent.click(within(dialog).getByText("保存标注并创建"));
    await screen.findByText(
      "标注与同原型词条重复，请修改；已有词条还可能关联其他原型。"
    );
    const currentFields = screen.getAllByPlaceholderText("例如 001");
    expect(currentFields[0]).toHaveValue("001");
    expect(currentFields[1]).toHaveValue("002");
    fireEvent.change(currentFields[0]!, { target: { value: "004" } });
    fireEvent.click(screen.getByText("保存标注并创建"));
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    expect(
      vi.mocked(supplied.createV3).mock.calls[2]![1].annotation_updates?.[0]
        ?.annotation
    ).toBe("004");
  });
});

describe("空草稿创建冲突", () => {
  it("duplicate_word 不显示稍后重试且不泄露不可见目标", async () => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
    vi.mocked(supplied.createV3).mockRejectedValue(
      new HttpError(409, "duplicate", [], "duplicate_word")
    );
    renderStep(supplied);
    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    await clickReadyCreate("创建并进入词形与发音");
    expect(
      await screen.findByText("创建请求被服务拒绝，请重新检测。")
    ).toBeInTheDocument();
    expect(await screen.findByText("创建并进入词形与发音")).toBeEnabled();
    expect(screen.queryByText(/稍后重试|原样重试创建/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "打开草稿" })
    ).not.toBeInTheDocument();
    expect(supplied.createV3).toHaveBeenCalledTimes(1);
  });
});

it("旧后端返回空草稿冲突时保留提示和创建入口，允许重新检测", async () => {
  const supplied = requests();
  vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection());
  vi.mocked(supplied.createV3).mockRejectedValue(
    new HttpError(409, "duplicate", [], "duplicate_word", [], {
      word_id: "existing-draft"
    })
  );
  renderStep(supplied);
  fireEvent.change(input(), { target: { value: "center" } });
  fireEvent.click(screen.getByText("词典检测"));
  await clickReadyCreate("创建并进入词形与发音");
  expect(
    await screen.findByText("继续编辑草稿，或新建词条。")
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "打开草稿" })).toHaveAttribute(
    "href",
    "/words/existing-draft/v3/wizard/forms"
  );
  expect(await screen.findByText("创建并进入词形与发音")).toBeEnabled();
  expect(screen.queryByText(/稍后重试|原样重试创建/)).not.toBeInTheDocument();
  expect(supplied.createV3).toHaveBeenCalledTimes(1);
  expect(screen.getByText("同名草稿")).toBeInTheDocument();
  expect(screen.queryByText("未发现")).not.toBeInTheDocument();
  fireEvent.change(input(), { target: { value: "other" } });
  expect(
    screen.queryByRole("link", { name: "打开草稿" })
  ).not.toBeInTheDocument();
  vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection("other"));
  fireEvent.click(screen.getByText("词典检测"));
  expect(await screen.findByText("创建并进入词形与发音")).toBeEnabled();
});

it("检测到同名空草稿仍展示主词确认与独立创建操作", async () => {
  const supplied = requests();
  vi.mocked(supplied.detectV3).mockResolvedValue(
    v3Detection("center", { existing_draft_id: "empty-draft" })
  );
  renderStep(supplied);
  fireEvent.change(input(), { target: { value: "center" } });
  fireEvent.click(screen.getByText("词典检测"));
  expect(
    await screen.findByText("继续编辑草稿，或新建词条。")
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "打开草稿" })).toHaveAttribute(
    "href",
    "/words/empty-draft/v3/wizard/forms"
  );
  const resultCard = screen.getByText("检测结果").closest(".ui-card")!;
  expect(
    within(resultCard as HTMLElement).getByText("同名草稿")
  ).toBeInTheDocument();
  expect(
    within(resultCard as HTMLElement).getByText("center")
  ).toBeInTheDocument();
  expect(
    within(resultCard as HTMLElement).getByText("未完成草稿")
  ).toBeInTheDocument();
  expect(
    within(resultCard as HTMLElement).getByRole("link", { name: "打开草稿" })
  ).toHaveAttribute("href", "/words/empty-draft/v3/wizard/forms");
  expect(screen.queryByText("未发现")).not.toBeInTheDocument();
  expect(screen.queryByText("已发现")).not.toBeInTheDocument();
  expect(await screen.findByText("创建并进入词形与发音")).toBeEnabled();
  expect(screen.getByText("确认英美主词")).toBeInTheDocument();
  expect(supplied.createV3).not.toHaveBeenCalled();
  expect(supplied.getWord).not.toHaveBeenCalled();
  expect(
    within(resultCard as HTMLElement).getByText("内置词典：未匹配")
  ).toBeInTheDocument();
  fireEvent.click(screen.getByText("词典检测"));
  await waitFor(() => expect(supplied.detectV3).toHaveBeenCalledTimes(2));
  expect(screen.getAllByRole("link", { name: "打开草稿" })).toHaveLength(1);
  expect(supplied.createV3).not.toHaveBeenCalled();
  vi.mocked(supplied.createV3).mockResolvedValue({ word: v3Word() });
  await clickReadyCreate("创建并进入词形与发音");
  await waitFor(() => expect(supplied.createV3).toHaveBeenCalledTimes(1));
  expect(vi.mocked(supplied.createV3).mock.calls[0]![1].headwords).toEqual({
    mode: "unified",
    common: "center"
  });
  fireEvent.change(input(), { target: { value: "other" } });
  expect(
    screen.queryByRole("link", { name: "打开草稿" })
  ).not.toBeInTheDocument();
});

it("空草稿与已保存原形共存时仍允许确认并创建独立词条", async () => {
  const supplied = requests();
  vi.mocked(supplied.detectV3).mockResolvedValue(
    v3Detection("center", {
      existing_draft_id: "empty-draft",
      requires_acknowledgement: true,
      surface_match_page: v3BaseFormPage()
    })
  );
  vi.mocked(supplied.getWord).mockResolvedValue({ word: existingV3Word() });
  renderStep(supplied);
  fireEvent.change(input(), { target: { value: "center" } });
  fireEvent.click(screen.getByText("词典检测"));
  expect(
    await screen.findByText("继续编辑草稿，或新建词条。")
  ).toBeInTheDocument();
  expect(await screen.findByText("已发现")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "打开草稿" })).toHaveAttribute(
    "href",
    "/words/empty-draft/v3/wizard/forms"
  );
  expect(await screen.findByText("确认并创建，进入词形与发音")).toBeEnabled();
  expect(supplied.createV3).not.toHaveBeenCalled();
  expect(input()).toBeEnabled();
  fireEvent.change(input(), { target: { value: "other" } });
  expect(
    screen.queryByText("继续编辑草稿，或新建词条。")
  ).not.toBeInTheDocument();
});

it("原形确认后竞态空草稿冲突解除输入锁定，不再提交旧token", async () => {
  const supplied = requests();
  vi.mocked(supplied.detectV3).mockResolvedValue(
    v3Detection("center", {
      requires_acknowledgement: true,
      surface_match_page: terminalV3Page()
    })
  );
  vi.mocked(supplied.createV3).mockRejectedValue(
    new HttpError(409, "duplicate", [], "duplicate_word", [], {
      word_id: "empty-draft"
    })
  );
  renderStep(supplied);
  fireEvent.change(input(), { target: { value: "center" } });
  fireEvent.click(screen.getByText("词典检测"));
  const create = await screen.findByText("确认并创建，进入词形与发音");
  await waitFor(() => expect(create.closest("button")).toBeEnabled());
  fireEvent.click(create);
  expect(
    await screen.findByText("继续编辑草稿，或新建词条。")
  ).toBeInTheDocument();
  expect(input()).toBeEnabled();
  expect(
    await screen.findByRole("button", { name: "创建并进入词形与发音" })
  ).toBeEnabled();
  expect(supplied.createV3).toHaveBeenCalledTimes(1);
});

it.each(["unavailable", "unknown-pos"])(
  "可见空草稿续编不依赖新建准备状态：%s",
  async (condition) => {
    const supplied = requests();
    const detection = matchedV3Detection();
    detection.existing_draft_id = "empty-draft";
    if (condition === "unavailable")
      detection.builtin_dictionary = { status: "unavailable" };
    else if (detection.builtin_dictionary.status === "matched")
      detection.builtin_dictionary.suggested_pos = ["unknown-pos"];
    vi.mocked(supplied.detectV3).mockResolvedValue(detection);
    renderStep(supplied);
    fireEvent.change(input(), { target: { value: "center" } });
    fireEvent.click(screen.getByText("词典检测"));
    expect(
      await screen.findByRole("link", { name: "打开草稿" })
    ).toHaveAttribute("href", "/words/empty-draft/v3/wizard/forms");
    expect(
      await screen.findByRole("button", { name: "创建并进入词形与发音" })
    ).toBeDisabled();
    expect(
      await screen.findByText(
        condition === "unavailable"
          ? "内置词典暂时不可用，请稍后重试。"
          : "词性配置尚未就绪，暂时不能创建该单词。"
      )
    ).toBeInTheDocument();
    expect(supplied.createV3).not.toHaveBeenCalled();
  }
);

it("切换语言保留检测请求、已编辑主词和未知结果的完整重试身份", async () => {
  const supplied = requests();
  const detection = deferred<DetectLexiconSurfaceResponseV3>();
  vi.mocked(supplied.detectV3).mockReturnValue(detection.promise);
  vi.mocked(supplied.createV3)
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce({ word: v3Word() });
  const onCreated = vi.fn();
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <FeedbackApp>
        <UnifiedCreateEntryStep requests={supplied} onCreated={onCreated} />
      </FeedbackApp>
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  const field = input();
  fireEvent.change(field, { target: { value: "center" } });
  fireEvent.click(screen.getByText("词典检测"));
  view.rerender(content("en-GB"));
  expect(field).toHaveValue("center");
  expect(supplied.detectV3).toHaveBeenCalledTimes(1);
  await act(async () => detection.resolve(v3Detection()));
  view.rerender(content("zh-Hans"));
  const headword = await screen.findByLabelText("英美通用主词");
  fireEvent.change(headword, { target: { value: "Centre" } });
  for (const locale of ["en-US", "zh-Hant", "en-GB", "zh-Hans"] as const) {
    view.rerender(content(locale));
    expect(headword).toHaveValue("Centre");
    expect(supplied.detectV3).toHaveBeenCalledTimes(1);
    expect(supplied.createV3).not.toHaveBeenCalled();
    expect(supplied.getWord).not.toHaveBeenCalled();
  }
  await clickReadyCreate("创建并进入词形与发音");
  await screen.findByText("网络异常，创建结果未知。请原样重试。");
  const original = vi.mocked(supplied.createV3).mock.calls[0]!;
  view.rerender(content("en-US"));
  await screen.findByText(
    "A network error left the creation result unknown. Retry the same request."
  );
  expect(field).toBeDisabled();
  expect(headword).toBeDisabled();
  expect(supplied.createV3).toHaveBeenCalledTimes(1);
  view.rerender(content("zh-Hant"));
  view.rerender(content("zh-Hans"));
  fireEvent.click(screen.getByText("原样重试创建"));
  await waitFor(() => expect(onCreated).toHaveBeenCalled());
  expect(vi.mocked(supplied.createV3).mock.calls[1]).toEqual(original);
  expect(supplied.detectV3).toHaveBeenCalledTimes(1);
});

it("空词条检测在输入框内提示且不请求，填写后恢复检测", async () => {
  const supplied = requests();
  renderStep(supplied);
  const entry = input();
  fireEvent.click(screen.getByText("词典检测"));
  expect(entry).toHaveFocus();
  expect(entry).toHaveAttribute("aria-invalid", "true");
  expect(
    document.getElementById(entry.getAttribute("aria-describedby")!)
  ).toBeVisible();
  expect(supplied.detectV3).not.toHaveBeenCalled();
  fireEvent.change(entry, { target: { value: "novel-term" } });
  expect(entry).toHaveFocus();
  expect(entry).not.toHaveAttribute("aria-invalid", "true");
  expect(entry).not.toHaveAttribute("aria-describedby");
  fireEvent.click(screen.getByText("词典检测"));
  await waitFor(() => expect(supplied.detectV3).toHaveBeenCalledTimes(1));
});

it.each(["unified", "distinguish"])(
  "%s 主词留空时在对应框内提示，补齐后恢复",
  async (mode) => {
    const supplied = requests();
    vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection("novel-term"));
    renderStep(supplied);
    fireEvent.change(input(), { target: { value: "novel-term" } });
    fireEvent.click(screen.getByText("词典检测"));
    await screen.findByLabelText("英美通用主词");
    if (mode === "distinguish")
      fireEvent.click(screen.getByLabelText("区分英美拼写"));
    const target = screen.getByLabelText(
      mode === "unified" ? "英美通用主词" : "英式主词"
    );
    fireEvent.change(target, { target: { value: "" } });
    expect(target).toHaveFocus();
    expect(target).toHaveAttribute("aria-invalid", "true");
    expect(
      document.getElementById(target.getAttribute("aria-describedby")!)
    ).toBeVisible();
    fireEvent.change(target, { target: { value: "novel-term" } });
    expect(target).toHaveFocus();
    expect(target).not.toHaveAttribute("aria-invalid", "true");
    expect(target).not.toHaveAttribute("aria-describedby");
    expect(supplied.createV3).not.toHaveBeenCalled();
  }
);

it("组合输入保留表单标签、必填语义及非空格式错误的帮助关联", async () => {
  const supplied = requests();
  vi.mocked(supplied.detectV3).mockResolvedValue(v3Detection("novel-term"));
  renderStep(supplied);
  const entry = input();
  expect(screen.getByText("录入词条", { selector: "label" })).toHaveAttribute(
    "for",
    entry.id
  );
  fireEvent.change(entry, { target: { value: "123" } });
  fireEvent.click(screen.getByText("词典检测"));
  expect(entry).toHaveAttribute("aria-invalid", "true");
  const entryHelp = entry.getAttribute("aria-describedby");
  expect(entryHelp).toBeTruthy();
  expect(document.getElementById(entryHelp!)).toBeVisible();
  expect(supplied.detectV3).not.toHaveBeenCalled();
  fireEvent.change(entry, { target: { value: "novel-term" } });
  fireEvent.click(screen.getByText("词典检测"));
  const headword = await screen.findByLabelText("英美通用主词");
  expect(
    screen.getByText("英美通用主词", { selector: "label" })
  ).toHaveAttribute("for", headword.id);
  expect(headword).toHaveAttribute("aria-required", "true");
  fireEvent.change(headword, { target: { value: "苹果" } });
  expect(headword).toHaveAttribute("aria-invalid", "true");
  const headwordHelp = headword.getAttribute("aria-describedby");
  expect(headwordHelp).toBeTruthy();
  expect(document.getElementById(headwordHelp!)).toBeVisible();
});
