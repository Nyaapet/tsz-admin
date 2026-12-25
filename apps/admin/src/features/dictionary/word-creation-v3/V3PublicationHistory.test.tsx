import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { InterfaceLocale } from "@tsz/shared/i18n";
import { useAuthStore } from "@/lib/auth";
import { HttpError, InvalidAdminWordResponseError } from "@tsz/api-client";
import type {
  AdminWordDraftV3Envelope,
  AdminWordPublicationV3,
  AdminWordV3,
  SurfaceMatchPageV3
} from "@tsz/types";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formsFixture, ukUsFormFixture } from "./fixtures";
import { V3PublicationHistory } from "./V3PublicationHistory";

function v3Word(
  overrides: Partial<import("@tsz/shared").ExpandedAdminWordV3> = {}
): import("@tsz/shared").ExpandedAdminWordV3 {
  return {
    schema_version: 3,
    id: "word-mixed",
    language: "en",
    kind: "word",
    status: "draft",
    revision: 9,
    lifecycle_revision: 3,
    annotation: null,
    annotation_revision: 1,
    has_unpublished_changes: false,
    presentation: {
      label: "server V3 presentation",
      matched_surfaces: ["not-the-label"],
      strategy_version: "surface_summary_v1"
    },
    capabilities: {
      publication: { mode: "native" },
      pronunciation_normalization_version: "nfkc_trim_lower_v1"
    },
    forms: formsFixture(),
    meanings: { meaning_groups: [], pos: [] },
    completed_steps: ["basics", "forms", "meanings"],
    max_reachable_step: "preview",
    created_by: "admin-1",
    created_at: "2026-08-25T00:00:00Z",
    updated_at: "2026-08-25T00:00:00Z",
    ...overrides
  };
}

/** 更早的一次发布；与当前版本同为 V3，只是 publication_number 更小。 */
function v2Publication(
  overrides: Partial<AdminWordPublicationV3> = {}
): AdminWordPublicationV3 {
  return {
    schema_version: 3,
    publication_id: "pub-earlier",
    entry_id: "word-mixed",
    publication_number: 1,
    source_revision: 3,
    published_by_admin_id: "admin-1",
    published_at: "2026-08-24T00:00:00Z",
    is_current: false,
    word: v3Word({
      status: "published",
      published_revision: 3,
      presentation: {
        label: "historical-v2",
        matched_surfaces: [],
        strategy_version: "surface_summary_v1"
      },
      revision: 3
    }),
    ...overrides
  };
}

function v3Publication(
  overrides: Partial<
    Omit<AdminWordPublicationV3, "word"> & {
      word: import("@tsz/shared").ExpandedAdminWordV3;
    }
  > = {}
): Omit<AdminWordPublicationV3, "word"> & {
  word: import("@tsz/shared").ExpandedAdminWordV3;
} {
  return {
    schema_version: 3,
    publication_id: "pub-v3",
    entry_id: "word-mixed",
    publication_number: 2,
    source_revision: 9,
    published_by_admin_id: "admin-1",
    published_at: "2026-08-25T00:30:00Z",
    is_current: false,
    word: v3Word({ status: "published", published_revision: 9 }),
    ...overrides
  };
}

/** 更早一次发布的只读快照，内容与当前版本不同，用来验证历史快照不被改写。 */
function v2PublicationWithSnapshotBody(): AdminWordPublicationV3 {
  const word = v3Word({
    presentation: {
      label: "immutable-v2-detail",
      matched_surfaces: [],
      strategy_version: "surface_summary_v1"
    }
  });
  const form = word.forms.pos[0]!.forms[0]!;
  if (form.regional_variants.mode !== "common") {
    throw new Error("expected common form fixture");
  }
  form.regional_variants.common.spelling = "historical-v2-spelling";
  form.regional_variants.common.pronunciations = [
    {
      id: "historical-v2-pronunciation",
      dict_phonetic: "historical-v2-dict",
      actual_pron: "historical-v2-actual",
      style: "weak"
    }
  ];
  word.meanings = {
    meaning_groups: [],
    pos: [
      {
        pos_id: word.forms.pos[0]!.pos_id,
        grammar_structures: [],
        meanings: [
          {
            id: "historical-v2-meaning",
            sub_pos: "N-COUNT",
            level: "B1",
            frequency: "12.50",
            depends_on_context: false,
            definitions: [
              {
                id: "historical-v2-definition",
                level: "B1",
                definition_mode: "zh_definition",
                content_id: "historical-v2-content",
                content: {
                  version: 1,
                  text: "historical-v2-meaning",
                  spans: [],
                  liaisons: []
                }
              }
            ],
            sentences: [],
            relations: []
          }
        ]
      }
    ]
  };
  return v2Publication({ word });
}

function v3PublicationWithSnapshotBody(): ReturnType<typeof v3Publication> {
  const word = v3Word({
    presentation: {
      label: "immutable-v3-detail",
      matched_surfaces: [],
      strategy_version: "surface_summary_v1"
    }
  });
  const form = word.forms.pos[0]!.forms[0]!;
  if (form.regional_variants.mode !== "common") {
    throw new Error("expected common form fixture");
  }
  form.regional_variants.common.spelling = "historical-v3-spelling";
  form.regional_variants.common.pronunciations = [
    {
      id: "historical-v3-pronunciation",
      dict_phonetic: "historical-v3-dict",
      actual_pron: "historical-v3-actual",
      style: "strong"
    }
  ];
  word.meanings = {
    meaning_groups: [],
    pos: [
      {
        pos_id: word.forms.pos[0]!.pos_id,
        grammar_structures: [],
        meanings: [
          {
            id: "historical-v3-meaning",
            sub_pos: "N-COUNT",
            level: "B1",
            frequency: "12.50",
            depends_on_context: false,
            definitions: [
              {
                id: "historical-v3-definition",
                level: "B1",
                definition_mode: "zh_definition",
                content_id: "historical-v3-content",
                content: {
                  version: 1,
                  text: "historical-v3-meaning",
                  spans: [],
                  liaisons: []
                }
              }
            ],
            sentences: [],
            relations: []
          }
        ]
      }
    ]
  };
  return v3Publication({ word });
}

function complexV3Publication(): AdminWordPublicationV3 {
  const publication = v3PublicationWithSnapshotBody();
  publication.publication_id = "pub-v3-complex";
  publication.publication_number = 22;
  publication.source_revision = 32;
  publication.published_by_admin_id = "v3-publisher-admin";
  publication.word.presentation = {
    label: "shared-snapshot",
    matched_surfaces: ["shared-snapshot"],
    strategy_version: "surface_summary_v1"
  };
  const forms = publication.word.forms.pos[0]!;
  const formId = forms.forms[0]!.id;
  const form = forms.forms[0]!;
  if (form.regional_variants.mode !== "common") {
    throw new Error("expected common form fixture");
  }
  form.regional_variants.common.spelling = "shared-summary-spelling";
  form.regional_variants.common.pronunciations = [
    {
      id: "shared-summary-pronunciation-v3",
      dict_phonetic: "shared-summary-dict",
      actual_pron: "shared-summary-actual",
      style: "normal"
    }
  ];
  forms.form_groups = [
    {
      id: "v3-form-group-first",
      is_regular: false,
      scope: "general",
      dialect_rules: { spelling_mode: "unified", phonetic_mode: "unified" },
      members: [{ id: "v3-membership-first", form_id: formId }]
    },
    {
      id: "v3-form-group-second",
      is_regular: true,
      scope: "general",
      dialect_rules: { spelling_mode: "unified", phonetic_mode: "unified" },
      members: [{ id: "v3-membership-second", form_id: formId }]
    }
  ];
  const meanings = publication.word.meanings;
  meanings.meaning_groups = [
    {
      id: "v3-meaning-group-only",
      name_zh: "V3 结构组",
      name_en: "V3 structure group"
    }
  ];
  const pos = meanings.pos[0]!;
  pos.grammar_structures = [
    {
      id: "v3-grammar-structure-only",
      variants: [
        {
          id: "v3-grammar-variant",
          dialect: "common",
          content: {
            version: 2,
            text: "V3 grammar only",
            annotations: []
          }
        }
      ]
    }
  ];
  const meaning = pos.meanings[0]!;
  meaning.meaning_group_id = "v3-meaning-group-only";
  const definition = meaning.definitions[0]!;
  if (definition.definition_mode !== "zh_definition") {
    throw new Error("expected zh definition fixture");
  }
  definition.content.text = "shared-summary-meaning";
  meaning.sentences = [
    {
      id: "v3-sentence-only",
      level: "B1",
      en_text: {
        mode: "unified",
        common: {
          id: "v3-sentence-en",
          origin: "manual",
          value: {
            version: 2,
            text: "V3 sentence only.",
            annotations: []
          }
        }
      },
      zh_text_id: "v3-sentence-zh",
      zh_text: {
        version: 2,
        text: "仅 V3 例句",
        annotations: []
      },
      links: [
        {
          word_id: publication.entry_id,
          meaning_id: meaning.id,
          role: "focus"
        }
      ],
      associations: [
        {
          id: "v3-association-only",
          association_schema_version: 3,
          source_dialect: "common",
          source_segments: [{ start: 0, end: 2, surface: "V3" }],
          target_word_id: "v3-associated-word",
          target_meaning_id: "v3-associated-meaning",
          state: "linked",
          target_component_usages: [],
          origin: "manual",
          target_headword: "v3-associated-only",
          target_gloss: "V3 association",
          resolved_pos: "noun"
        }
      ],
      associations_state: "resolved"
    }
  ];
  meaning.relations = [
    {
      id: "v3-relation-only",
      relation: "synonym",
      pending_target_headword: "v3-related-only",
      score: "88.5"
    }
  ];
  return publication;
}

function requests() {
  return {
    get: vi.fn().mockResolvedValue({
      word: v3Word({ revision: 10 }),
      retired_stable_nodes: []
    }),
    surfacePage: vi.fn(),
    listPublications: vi.fn(),
    getPublication: vi.fn(),
    restoreDraftFromPublication: vi.fn()
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function activationSurfacePage(
  snapshotId: string,
  spelling: string,
  nextCursor: string | null,
  token?: string,
  total = nextCursor === null ? 1 : 2
): SurfaceMatchPageV3 {
  const page = {
    schema_version: 3 as const,
    snapshot_id: snapshotId,
    items: [
      {
        match_kind: "form_variant_v3" as const,
        match: {
          source_schema_version: 3 as const,
          entry_id: `entry-${spelling}`,
          entry_kind: "word" as const,
          status: "published" as const,
          content_scope: "current_publication" as const,
          pos_id: `pos-${spelling}`,
          group_ids: [],
          form_id: `form-${spelling}`,
          variant_id: `variant-${spelling}`,
          form_type: "base" as const,
          dialect: "common" as const,
          spelling
        }
      }
    ],
    total,
    matched_entry_contexts: [],
    confirmation_reasons: [
      "visibility_activation"
    ] as SurfaceMatchPageV3["confirmation_reasons"],
    policy_name: "allow_multiple_active_exact_headword_publications" as const,
    policy_epoch: 7,
    continuation_policy: "enabled" as const
  };
  if (nextCursor !== null) {
    return { ...page, next_cursor: nextCursor };
  }
  if (!token) throw new Error("terminal surface page requires a token");
  return {
    ...page,
    next_cursor: null,
    surface_confirmation_token: token
  };
}

describe("V3PublicationHistory", () => {
  it("审查回归：恢复写入待决时禁止关闭详情且保留成功回填", async () => {
    const api = requests();
    const historical = v3Publication();
    const pending = deferred<{ word: AdminWordV3 }>();
    const canonical: AdminWordDraftV3Envelope = {
      word: v3Word({ revision: 10 }),
      retired_stable_nodes: []
    };
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication.mockReturnValue(pending.promise);
    api.get.mockResolvedValue(canonical);
    const onRestored = vi.fn();
    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        requests={api}
        idempotencyKeyFactory={() => "pending-key"}
        onRestored={onRestored}
      />
    );
    fireEvent.click(await screen.findByLabelText("查看第 2 次发布"));
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
    expect(screen.getByLabelText("关闭发布详情")).toBeDisabled();
    expect(document.querySelector(".ui-modal-close")).toBeNull();
    fireEvent.click(screen.getByLabelText("关闭发布详情"));
    fireEvent.keyDown(screen.getByRole("dialog"), {
      key: "Escape",
      keyCode: 27
    });
    fireEvent.click(document.querySelector(".ui-modal-wrap")!);
    await waitFor(() =>
      expect(screen.getByTestId("publication-detail")).toBeInTheDocument()
    );
    await act(async () => pending.resolve({ word: canonical.word }));
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(canonical));
    expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(1);
  });

  it("审查回归：纯 HTTP 缺少 randomUUID 仍可生成合法幂等键", async () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => bytes.fill(255)
    });
    try {
      const api = requests();
      const historical = v3Publication();
      api.listPublications.mockResolvedValue({ publications: [historical] });
      api.getPublication.mockResolvedValue({ publication: historical });
      api.restoreDraftFromPublication.mockResolvedValue({
        word: v3Word({ revision: 10 })
      });
      api.get.mockResolvedValue({
        word: v3Word({ revision: 10 }),
        retired_stable_nodes: []
      });
      const onRestored = vi.fn();
      render(
        <V3PublicationHistory
          currentWord={v3Word()}
          requests={api}
          onRestored={onRestored}
        />
      );
      fireEvent.click(await screen.findByLabelText("查看第 2 次发布"));
      fireEvent.click(
        await screen.findByRole("button", { name: "恢复到草稿" })
      );
      fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
      await waitFor(() =>
        expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(1)
      );
      expect(api.restoreDraftFromPublication.mock.calls[0]![2]).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
      await waitFor(() => expect(onRestored).toHaveBeenCalledTimes(1));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("审查回归：同名确认分页使用注入的请求实例", async () => {
    const api = { ...requests(), surfacePage: vi.fn() };
    const historical = v3Publication();
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication.mockRejectedValue(
      new HttpError(
        409,
        "confirm",
        [],
        "surface_match_acknowledgement_required",
        [],
        {
          surface_match_page: activationSurfacePage(
            "same-source",
            "first",
            "next",
            undefined,
            2
          )
        }
      )
    );
    api.surfacePage.mockResolvedValue(
      activationSurfacePage("same-source", "last", null, "terminal", 2)
    );
    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        requests={api}
        idempotencyKeyFactory={() => "surface-key"}
        onRestored={vi.fn()}
      />
    );
    fireEvent.click(await screen.findByLabelText("查看第 2 次发布"));
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
    await waitFor(() =>
      expect(api.surfacePage).toHaveBeenCalledWith(
        "same-source",
        "next",
        expect.any(AbortSignal)
      )
    );
    expect(
      await screen.findByRole("button", { name: "确认并恢复草稿" })
    ).toBeEnabled();
  });

  it("审查回归：恢复校验展示音频问题及具体位置", async () => {
    const api = requests();
    const historical = v3Publication();
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication.mockRejectedValue(
      new HttpError(422, "invalid", [], "validation_failed", [
        {
          schema_version: 3,
          step: "forms",
          node_id: "bad-audio",
          field: "audio_asset_id",
          code: "audio_asset_invalid",
          message: "invalid audio",
          node_location: { node_role: "pronunciation", ancestor_node_ids: [] }
        }
      ])
    );
    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        requests={api}
        idempotencyKeyFactory={() => "validation-key"}
        onRestored={vi.fn()}
      />
    );
    fireEvent.click(await screen.findByLabelText("查看第 2 次发布"));
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
    await waitFor(() =>
      expect(
        screen.getByText(/音频不可用、格式错误或你没有使用权限/)
      ).toBeInTheDocument()
    );
    expect(screen.getByText(/bad-audio/)).toBeInTheDocument();
  });

  it("审查回归：恢复引用冲突展示来源与处理入口", async () => {
    const api = requests();
    const historical = v3Publication();
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication.mockRejectedValue(
      new HttpError(409, "references", [], "inbound_reference_conflict", [], {
        inbound_references: [
          {
            id: "ref-1",
            kind: "draft_relation",
            target: { meaning_id: "meaning-1" },
            stale: true,
            source: {
              entry_id: "source-entry",
              entry_headword: "dependent-word",
              entry_status: "draft"
            }
          }
        ]
      })
    );
    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        requests={api}
        idempotencyKeyFactory={() => "references-key"}
        onRestored={vi.fn()}
      />
    );
    fireEvent.click(await screen.findByLabelText("查看第 2 次发布"));
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
    await waitFor(() =>
      expect(screen.getByText("dependent-word")).toBeInTheDocument()
    );
    expect(screen.getByRole("link", { name: "打开来源词条" })).toHaveAttribute(
      "href",
      expect.stringContaining("source-entry")
    );
  });

  it("审查回归：写入已成功但完整读取失败时保留幂等键重试", async () => {
    const api = requests();
    const historical = v3Publication();
    const canonical = {
      word: v3Word({ revision: 10 }),
      retired_stable_nodes: []
    };
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication.mockResolvedValue({ word: canonical.word });
    api.get
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValue(canonical);
    const keyFactory = vi.fn(() => "read-retry-key");
    const onRestored = vi.fn();
    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        requests={api}
        idempotencyKeyFactory={keyFactory}
        onRestored={onRestored}
      />
    );
    fireEvent.click(await screen.findByLabelText("查看第 2 次发布"));
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(await screen.findByRole("button", { name: "确认恢复" }));
    await waitFor(() =>
      expect(screen.getByText(/网络异常，恢复状态未知/)).toBeInTheDocument()
    );
    expect(onRestored).not.toHaveBeenCalled();
    const retry = screen
      .getByText("确认恢复", { exact: true })
      .closest("button")!;
    await waitFor(() => expect(retry).not.toHaveClass("ui-btn-loading"));
    fireEvent.click(retry);
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(canonical));
    expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(2);
    expect(keyFactory).toHaveBeenCalledTimes(1);
    expect(
      api.restoreDraftFromPublication.mock.calls.map((call) => call[2])
    ).toEqual(["read-retry-key", "read-retry-key"]);
  });

  it("历史摘要按旧字段归属展示英式回退和新增美式候选", async () => {
    const api = requests();
    const detail = v3PublicationWithSnapshotBody();
    const form = detail.word.forms.pos[0]!.forms[0]!;
    if (form.regional_variants.mode !== "common")
      throw new Error("expected common fixture");
    form.regional_variants.common.pronunciations[0]!.synthesis = {
      alphabet: "ipa",
      use_spelling: false,
      ipa: "fɑː",
      ups: "",
      ipa_locale: "en-GB",
      us: { ipa: "fɑɹ", ups: "" }
    };
    api.listPublications.mockResolvedValue({ publications: [detail] });
    api.getPublication.mockResolvedValue({ publication: detail });
    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        onRestored={vi.fn()}
        requests={api}
      />
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    expect(
      await screen.findByTestId("publication-snapshot-body")
    ).toHaveTextContent("Azure IPA · 英式：fɑː · 美式：fɑɹ");
  });
  it("renders a successful history response after StrictMode replays lifecycle effects", async () => {
    const api = requests();
    const detail = v3PublicationWithSnapshotBody();
    api.listPublications.mockResolvedValue({
      publications: [
        v3Publication({
          word: v3Word({
            presentation: {
              label: "strict history loaded",
              matched_surfaces: [],
              strategy_version: "surface_summary_v1"
            }
          })
        })
      ]
    });
    api.getPublication.mockResolvedValue({ publication: detail });

    render(
      <StrictMode>
        <V3PublicationHistory
          currentWord={v3Word()}
          onRestored={vi.fn()}
          requests={api}
        />
      </StrictMode>
    );

    expect(
      await screen.findByText("strict history loaded")
    ).toBeInTheDocument();
    expect(api.listPublications).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "查看第 2 次发布" }));
    const detailView = await screen.findByTestId("publication-detail");
    expect(
      within(detailView).getByText("historical-v3-spelling")
    ).toBeInTheDocument();
    expect(
      within(detailView).getByText("historical-v3-dict").parentElement
    ).toHaveTextContent(
      "词典音标 historical-v3-dict · 实际发音 historical-v3-actual · 强读"
    );
    expect(
      within(detailView).getByText("historical-v3-meaning")
    ).toBeInTheDocument();
    expect(api.getPublication).toHaveBeenCalledTimes(1);
    expect(api.getPublication).toHaveBeenCalledWith("word-mixed", "pub-v3");
  });

  it("lists mixed summaries and opens immutable detail from getPublication", async () => {
    const api = requests();
    const listV2 = v2Publication();
    const listV3 = v3Publication({
      word: v3Word({
        presentation: {
          label: "list-only-label",
          matched_surfaces: [],
          strategy_version: "surface_summary_v1"
        }
      })
    });
    const detailV2 = v2PublicationWithSnapshotBody();
    const detailV3 = v3PublicationWithSnapshotBody();
    api.listPublications.mockResolvedValue({ publications: [listV2, listV3] });
    api.getPublication.mockImplementation(
      async (_wordId: string, publicationId: string) => ({
        publication: publicationId === "pub-earlier" ? detailV2 : detailV3
      })
    );

    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "activate-key"}
        onRestored={vi.fn()}
        requests={api}
      />
    );

    expect(await screen.findByText("historical-v2")).toBeInTheDocument();
    expect(screen.getByText("list-only-label")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "查看第 1 次发布" }));
    const detail = await screen.findByTestId("publication-detail");
    expect(within(detail).getByText("immutable-v2-detail")).toBeInTheDocument();
    expect(
      within(detail).getByText("historical-v2-spelling")
    ).toBeInTheDocument();
    expect(
      within(detail).getByText("historical-v2-dict").parentElement
    ).toHaveTextContent(
      "词典音标 historical-v2-dict · 实际发音 historical-v2-actual · 弱读"
    );
    expect(
      within(detail).getByText("historical-v2-meaning")
    ).toBeInTheDocument();
    expect(within(detail).queryByText("centre")).toBeNull();
    expect(within(detail).queryByText("server V3 presentation")).toBeNull();
    expect(
      within(detail).getByRole("button", { name: "恢复到草稿" })
    ).toBeEnabled();
    expect(api.getPublication).toHaveBeenCalledWith(
      "word-mixed",
      "pub-earlier"
    );

    fireEvent.click(
      within(detail).getByRole("button", { name: "查看更新版本" })
    );
    const newerDetail = await screen.findByTestId("publication-detail");
    expect(
      within(newerDetail).getByText("immutable-v3-detail")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "查看第 2 次发布" })
    ).toHaveAttribute("aria-current", "true");

    fireEvent.click(screen.getByRole("button", { name: "关闭发布详情" }));
    fireEvent.click(screen.getByRole("button", { name: "查看第 2 次发布" }));
    const v3Detail = await screen.findByTestId("publication-detail");
    expect(
      within(v3Detail).getByText("immutable-v3-detail")
    ).toBeInTheDocument();
    expect(
      within(v3Detail).getByText("historical-v3-spelling")
    ).toBeInTheDocument();
    expect(
      within(v3Detail).getByText("historical-v3-dict").parentElement
    ).toHaveTextContent(
      "词典音标 historical-v3-dict · 实际发音 historical-v3-actual · 强读"
    );
    expect(
      within(v3Detail).getByText("historical-v3-meaning")
    ).toBeInTheDocument();
    expect(within(v3Detail).queryByText("centre")).toBeNull();
    expect(within(v3Detail).queryByText("server V3 presentation")).toBeNull();
    expect(api.getPublication).toHaveBeenCalledWith("word-mixed", "pub-v3");
  });

  it("缺失词性映射、等级与关联摘要时使用只读快照回退", async () => {
    const api = requests();
    const detailV3 = complexV3Publication();
    detailV3.is_current = true;

    const v3Pos = detailV3.word.meanings.pos[0]!;
    v3Pos.pos_id = "orphan-v3-pos";
    v3Pos.meanings[0]!.sentences[0]!.level = "";
    const v3Association = v3Pos.meanings[0]!.sentences[0]!.associations[0]!;
    if (v3Association.state !== "linked")
      throw new Error("expected linked association");
    v3Association.target_gloss = "";
    const v3Relation = v3Pos.meanings[0]!.relations[0]!;
    delete v3Relation.pending_target_headword;
    v3Relation.target_gloss = "V3 待补充释义";

    api.listPublications.mockResolvedValue({ publications: [detailV3] });
    api.getPublication.mockResolvedValue({ publication: detailV3 });

    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        onRestored={vi.fn()}
        requests={api}
      />
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 22 次发布" })
    );
    const detail = within(await screen.findByTestId("publication-detail"));
    expect(detail.getByTestId("publication-metadata")).toHaveTextContent(
      "当前状态：当前线上版本"
    );
    expect(detail.getByText(/上下文关联：/)).toHaveTextContent(
      "上下文关联：v3-associated-only"
    );
    expect(detail.getByText(/V3 待补充释义/)).toHaveTextContent(
      "待补充目标词条 · V3 待补充释义"
    );
    expect(detail.getAllByText("其他词性").length).toBeGreaterThan(0);
  });

  it("renders V3 common and UK/US forms plus unified and split English definitions", async () => {
    const api = requests();
    const detail = v3PublicationWithSnapshotBody();
    detail.word.forms.pos[0]!.forms.push(
      ukUsFormFixture({
        uk: {
          spelling: "historical-v3-uk-spelling",
          pronunciations: []
        },
        us: {
          spelling: "historical-v3-us-spelling",
          pronunciations: [
            {
              id: "historical-v3-us-pronunciation",
              dict_phonetic: "historical-v3-us-dict",
              actual_pron: "historical-v3-us-actual"
            }
          ]
        }
      })
    );
    detail.word.meanings.pos[0]!.meanings[0]!.definitions.push(
      {
        id: "historical-v3-en-unified-definition",
        level: "B1",
        definition_mode: "en_definition",
        content: {
          mode: "unified",
          common: {
            id: "historical-v3-en-unified-content",
            origin: "manual",
            value: {
              version: 1,
              text: "historical-v3-unified-meaning",
              spans: [],
              liaisons: []
            }
          }
        }
      },
      {
        id: "historical-v3-en-split-definition",
        level: "B1",
        definition_mode: "en_definition",
        content: {
          mode: "distinguish",
          source_dialect: "us",
          uk: { state: "missing" },
          us: {
            state: "ready",
            variant: {
              id: "historical-v3-en-us-content",
              origin: "manual",
              value: {
                version: 1,
                text: "historical-v3-split-ready-meaning",
                spans: [],
                liaisons: []
              }
            }
          }
        }
      }
    );
    api.listPublications.mockResolvedValue({ publications: [detail] });
    api.getPublication.mockResolvedValue({ publication: detail });

    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        onRestored={vi.fn()}
        requests={api}
      />
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    const snapshot = within(
      await screen.findByTestId("publication-snapshot-body")
    );

    expect(snapshot.getByText("historical-v3-spelling")).toBeInTheDocument();
    expect(snapshot.getByText("historical-v3-uk-spelling")).toBeInTheDocument();
    expect(snapshot.getByText("historical-v3-us-spelling")).toBeInTheDocument();
    expect(snapshot.getByText("无发音")).toBeInTheDocument();
    expect(
      snapshot.getByText("historical-v3-us-dict").parentElement
    ).toHaveTextContent(
      "词典音标 historical-v3-us-dict · 实际发音 historical-v3-us-actual"
    );
    expect(
      snapshot.getByText("historical-v3-unified-meaning")
    ).toBeInTheDocument();
    expect(
      snapshot.getByText("historical-v3-split-ready-meaning")
    ).toBeInTheDocument();
  });

  it("renders explicit empty snapshot states for contract-minimum V2 and V3 bodies", async () => {
    const api = requests();
    const emptyV2 = v2Publication({
      word: v3Word({
        presentation: {
          label: "empty-earlier",
          matched_surfaces: [],
          strategy_version: "surface_summary_v1"
        },
        forms: { pos: [] },
        meanings: { meaning_groups: [], pos: [] }
      })
    });
    const emptyV3 = v3Publication({
      word: v3Word({
        presentation: {
          label: "empty-v3",
          matched_surfaces: [],
          strategy_version: "surface_summary_v1"
        },
        forms: { pos: [] },
        meanings: { meaning_groups: [], pos: [] }
      })
    });
    api.listPublications.mockResolvedValue({
      publications: [emptyV2, emptyV3]
    });
    api.getPublication.mockImplementation(
      async (_wordId: string, publicationId: string) => ({
        publication: publicationId === "pub-earlier" ? emptyV2 : emptyV3
      })
    );

    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        onRestored={vi.fn()}
        requests={api}
      />
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 1 次发布" })
    );
    let snapshot = within(
      await screen.findByTestId("publication-snapshot-body")
    );
    expect(snapshot.getByText("无词形快照")).toBeInTheDocument();
    expect(snapshot.getByText("无释义快照")).toBeInTheDocument();
    expect(snapshot.getByText("无例句快照")).toBeInTheDocument();
    expect(snapshot.getByText("无关系词快照")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "关闭发布详情" }));
    fireEvent.click(screen.getByRole("button", { name: "查看第 2 次发布" }));
    snapshot = within(await screen.findByTestId("publication-snapshot-body"));
    expect(snapshot.getByText("无词形快照")).toBeInTheDocument();
    expect(snapshot.getByText("无释义快照")).toBeInTheDocument();
    expect(snapshot.getByText("无例句快照")).toBeInTheDocument();
    expect(snapshot.getByText("无关系词快照")).toBeInTheDocument();
  });

  it("当前与历史发布均通过新版本回退命令重新发布", async () => {
    const api = requests();
    api.restoreDraftFromPublication.mockResolvedValue({
      word: v3Word({ lifecycle_revision: 4 })
    });
    const legacy = v2Publication();
    const historicalShadow = v3Publication({
      publication_id: "pub-v3-shadow",
      publication_number: 2,
      word: v3Word({
        capabilities: {
          publication: {
            mode: "native" as const
          },
          pronunciation_normalization_version: "nfkc_trim_lower_v1"
        }
      })
    });
    const current = v3Publication({
      publication_id: "pub-v3-current",
      publication_number: 3,
      is_current: true
    });
    api.listPublications.mockResolvedValue({
      publications: [legacy, historicalShadow, current]
    });
    api.getPublication.mockImplementation(
      async (_wordId: string, publicationId: string) => ({
        publication:
          publicationId === "pub-earlier"
            ? legacy
            : publicationId === "pub-v3-shadow"
              ? historicalShadow
              : current
      })
    );

    render(
      <V3PublicationHistory
        currentWord={v3Word({
          capabilities: {
            publication: { mode: "native" },
            pronunciation_normalization_version: "nfkc_trim_lower_v1"
          }
        })}
        onRestored={vi.fn()}
        requests={api}
      />
    );

    for (const publicationNumber of [1, 2]) {
      fireEvent.click(
        await screen.findByRole("button", {
          name: `查看第 ${publicationNumber} 次发布`
        })
      );
      expect(
        await screen.findByRole("button", { name: "恢复到草稿" })
      ).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: "关闭发布详情" }));
    }
    fireEvent.click(screen.getByRole("button", { name: "查看第 3 次发布" }));
    const rollback = await screen.findByRole("button", {
      name: "恢复到草稿"
    });
    expect(rollback).toBeEnabled();
    fireEvent.click(rollback);
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
    await waitFor(() =>
      expect(api.restoreDraftFromPublication).toHaveBeenCalledWith(
        "word-mixed",
        "pub-v3-current",
        expect.any(String),
        expect.objectContaining({
          schema_version: 3,
          base_revision: 9,
          base_lifecycle_revision: 3
        })
      )
    );
  });

  it.each(["archived", "published"] as const)(
    "非草稿 %s 只能查看历史，不能执行恢复",
    async (status) => {
      const api = requests();
      const legacy = v2Publication();
      const historicalV3 = v3Publication();
      const keyFactory = vi.fn(() => "must-not-be-created");
      api.listPublications.mockResolvedValue({
        publications: [legacy, historicalV3]
      });
      api.getPublication.mockImplementation(
        async (_wordId: string, publicationId: string) => ({
          publication: publicationId === "pub-earlier" ? legacy : historicalV3
        })
      );

      render(
        <V3PublicationHistory
          currentWord={v3Word({ status })}
          idempotencyKeyFactory={keyFactory}
          onRestored={vi.fn()}
          requests={api}
        />
      );

      for (const publicationNumber of [1, 2]) {
        fireEvent.click(
          await screen.findByRole("button", {
            name: `查看第 ${publicationNumber} 次发布`
          })
        );
        expect(
          await screen.findByTestId("publication-snapshot-body")
        ).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "恢复到草稿" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "关闭发布详情" }));
      }
      expect(keyFactory).not.toHaveBeenCalled();
      expect(api.restoreDraftFromPublication).not.toHaveBeenCalled();
    }
  );

  it("activates a V2 publication after loading a complete surface snapshot with a rotated key", async () => {
    const api = requests();
    const legacy = v2Publication();
    const firstPage = activationSurfacePage(
      "activation-snapshot",
      "first-source",
      "cursor-2"
    );
    const terminalPage = activationSurfacePage(
      "activation-snapshot",
      "terminal-source",
      null,
      "terminal-activation-token",
      2
    );
    const activated = v3Word({ revision: 13, lifecycle_revision: 8 });
    const fetchSurfacePage = vi.fn(async () => terminalPage);
    const keyFactory = vi
      .fn()
      .mockReturnValueOnce("initial-activation-key")
      .mockReturnValueOnce("confirmed-activation-key");
    api.listPublications.mockResolvedValue({ publications: [legacy] });
    api.getPublication.mockResolvedValue({ publication: legacy });
    api.restoreDraftFromPublication
      .mockRejectedValueOnce(
        new HttpError(
          409,
          "confirmation required",
          [],
          "surface_match_acknowledgement_required",
          [],
          { surface_match_page: firstPage }
        )
      )
      .mockResolvedValueOnce({ word: activated });
    api.get.mockResolvedValue({ word: activated, retired_stable_nodes: [] });
    const onRestored = vi.fn();

    render(
      <StrictMode>
        <V3PublicationHistory
          currentWord={v3Word({ revision: 12, lifecycle_revision: 7 })}
          fetchSurfacePage={fetchSurfacePage}
          idempotencyKeyFactory={keyFactory}
          onRestored={onRestored}
          requests={api}
        />
      </StrictMode>
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 1 次发布" })
    );
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));

    await screen.findByText("terminal-source");
    for (const detailsButton of await screen.findAllByRole("button", {
      name: "查看候选详情"
    })) {
      fireEvent.click(detailsButton);
    }
    expect(
      await screen.findByText("词形 · first-source · 原形 · 英美通用")
    ).toBeInTheDocument();
    expect(
      await screen.findByText("词形 · terminal-source · 原形 · 英美通用")
    ).toBeInTheDocument();
    expect(fetchSurfacePage).toHaveBeenCalledWith(
      "activation-snapshot",
      "cursor-2",
      expect.any(AbortSignal)
    );
    fireEvent.click(screen.getByRole("button", { name: "确认并恢复草稿" }));

    await waitFor(() =>
      expect(onRestored).toHaveBeenCalledWith({
        word: activated,
        retired_stable_nodes: []
      })
    );
    expect(api.restoreDraftFromPublication).toHaveBeenNthCalledWith(
      1,
      "word-mixed",
      "pub-earlier",
      "initial-activation-key",
      {
        schema_version: 3,
        base_revision: 12,
        base_lifecycle_revision: 7
      }
    );
    expect(api.restoreDraftFromPublication).toHaveBeenNthCalledWith(
      2,
      "word-mixed",
      "pub-earlier",
      "confirmed-activation-key",
      {
        schema_version: 3,
        base_revision: 12,
        base_lifecycle_revision: 7,
        confirmed_surface_match_token: "terminal-activation-token"
      }
    );
  });

  it("invalidates an old token when surface matches change and confirms the replacement snapshot", async () => {
    const api = requests();
    const historical = v3Publication();
    const oldPage = activationSurfacePage(
      "old-activation-snapshot",
      "old-source",
      null,
      "old-token"
    );
    const replacementPage = activationSurfacePage(
      "replacement-activation-snapshot",
      "replacement-source",
      null,
      "replacement-token"
    );
    const keys = ["initial-key", "old-confirm-key", "replacement-key"];
    const keyFactory = vi.fn(() => keys.shift()!);
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication
      .mockRejectedValueOnce(
        new HttpError(
          409,
          "confirmation required",
          [],
          "surface_match_acknowledgement_required",
          [],
          { surface_match_page: oldPage }
        )
      )
      .mockRejectedValueOnce(
        new HttpError(
          409,
          "matches changed",
          [],
          "surface_matches_changed",
          [],
          { surface_match_page: replacementPage }
        )
      )
      .mockResolvedValueOnce({ word: v3Word({ revision: 10 }) });

    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={keyFactory}
        onRestored={vi.fn()}
        requests={api}
      />
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
    const confirmOldSnapshot = await screen.findByRole("button", {
      name: "确认并恢复草稿"
    });
    await waitFor(() => expect(confirmOldSnapshot).toBeEnabled());
    fireEvent.click(confirmOldSnapshot);
    await waitFor(() =>
      expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(2)
    );

    await screen.findByText("replacement-source");
    for (const detailsButton of await screen.findAllByRole("button", {
      name: "查看候选详情"
    })) {
      fireEvent.click(detailsButton);
    }
    expect(
      await screen.findByText("词形 · replacement-source · 原形 · 英美通用")
    ).toBeInTheDocument();
    expect(
      screen.queryByText("词形 · old-source · 原形 · 英美通用")
    ).toBeNull();
    const confirmReplacement = screen.getByRole("button", {
      name: /确认并恢复草稿/
    });
    await waitFor(() => expect(confirmReplacement).toBeEnabled());
    fireEvent.click(confirmReplacement);
    await waitFor(() =>
      expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(3)
    );
    expect(
      api.restoreDraftFromPublication.mock.calls.map((call) => call[2])
    ).toEqual(["initial-key", "old-confirm-key", "replacement-key"]);
    expect(api.restoreDraftFromPublication.mock.calls[2]![3]).toMatchObject({
      confirmed_surface_match_token: "replacement-token"
    });
  });

  it.each([
    [410, "surface_match_snapshot_expired"],
    [409, "surface_policy_changed"]
  ])(
    "restarts activation without a token after paged snapshot invalidation %s/%s",
    async (status, code) => {
      const api = requests();
      const historical = v3Publication();
      const stalePage = activationSurfacePage(
        "stale-paged-snapshot",
        "stale-page-source",
        "cursor-2"
      );
      const replacementPage = activationSurfacePage(
        "fresh-terminal-snapshot",
        "fresh-page-source",
        null,
        "fresh-terminal-token"
      );
      const fetchSurfacePage = vi
        .fn()
        .mockRejectedValue(
          new HttpError(
            status as number,
            "snapshot invalid",
            [],
            code as string
          )
        );
      const keys = ["initial-key", "restart-key", "fresh-confirm-key"];
      const keyFactory = vi.fn(() => keys.shift()!);
      api.listPublications.mockResolvedValue({ publications: [historical] });
      api.getPublication.mockResolvedValue({ publication: historical });
      api.restoreDraftFromPublication
        .mockRejectedValueOnce(
          new HttpError(
            409,
            "confirmation required",
            [],
            "surface_match_acknowledgement_required",
            [],
            { surface_match_page: stalePage }
          )
        )
        .mockRejectedValueOnce(
          new HttpError(
            409,
            "confirmation required",
            [],
            "surface_match_acknowledgement_required",
            [],
            { surface_match_page: replacementPage }
          )
        )
        .mockResolvedValueOnce({ word: v3Word({ revision: 10 }) });

      render(
        <V3PublicationHistory
          currentWord={v3Word()}
          fetchSurfacePage={fetchSurfacePage}
          idempotencyKeyFactory={keyFactory}
          onRestored={vi.fn()}
          requests={api}
        />
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "查看第 2 次发布" })
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "恢复到草稿" })
      );
      fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));

      fireEvent.click(
        await screen.findByRole("button", { name: "重新检查恢复草稿条件" })
      );
      await waitFor(() =>
        expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(2)
      );
      expect(api.restoreDraftFromPublication.mock.calls[1]![2]).toBe(
        "restart-key"
      );
      expect(
        api.restoreDraftFromPublication.mock.calls[1]![3]
      ).not.toHaveProperty("confirmed_surface_match_token");
      const confirmFreshSnapshot = await screen.findByRole("button", {
        name: "确认并恢复草稿"
      });
      await waitFor(() => expect(confirmFreshSnapshot).toBeEnabled());
      fireEvent.click(confirmFreshSnapshot);
      await waitFor(() =>
        expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(3)
      );
      expect(api.restoreDraftFromPublication.mock.calls[2]![2]).toBe(
        "fresh-confirm-key"
      );
      expect(api.restoreDraftFromPublication.mock.calls[2]![3]).toMatchObject({
        confirmed_surface_match_token: "fresh-terminal-token"
      });
    }
  );

  it("aborts paged surface loading when the publication detail closes", async () => {
    const api = requests();
    const historical = v3Publication();
    const firstPage = activationSurfacePage(
      "closing-activation-snapshot",
      "visible-before-close",
      "cursor-2"
    );
    const terminalPage = deferred<SurfaceMatchPageV3>();
    let pageSignal: AbortSignal | undefined;
    const fetchSurfacePage = vi.fn(
      (_snapshotId: string, _cursor: string, signal: AbortSignal) => {
        pageSignal = signal;
        return terminalPage.promise;
      }
    );
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication.mockRejectedValueOnce(
      new HttpError(
        409,
        "confirmation required",
        [],
        "surface_match_acknowledgement_required",
        [],
        { surface_match_page: firstPage }
      )
    );

    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        fetchSurfacePage={fetchSurfacePage}
        idempotencyKeyFactory={() => "activation-key"}
        onRestored={vi.fn()}
        requests={api}
      />
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
    await waitFor(() => expect(fetchSurfacePage).toHaveBeenCalledTimes(1));
    expect(pageSignal?.aborted).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "关闭发布详情" }));
    expect(pageSignal?.aborted).toBe(true);
    await act(async () =>
      terminalPage.resolve(
        activationSurfacePage(
          "closing-activation-snapshot",
          "late-after-close",
          null,
          "late-token",
          2
        )
      )
    );

    expect(screen.queryByText(/late-after-close/)).toBeNull();
    expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      410,
      "surface_match_snapshot_expired",
      "同名词条确认已失效，请重新检查恢复条件。"
    ],
    [
      409,
      "exact_headword_creation_temporarily_disabled",
      "学习端暂不支持多个同名公开词条。"
    ],
    [
      409,
      "surface_match_acknowledgement_required",
      "恢复需要确认同名词条，但服务端未返回可确认快照。"
    ]
  ])(
    "keeps V2 detail visible when surface response %s/%s has no usable snapshot",
    async (status, code, message) => {
      const api = requests();
      const historical = v2Publication();
      api.listPublications.mockResolvedValue({ publications: [historical] });
      api.getPublication.mockResolvedValue({ publication: historical });
      api.restoreDraftFromPublication.mockRejectedValueOnce(
        new HttpError(status as number, "surface gate", [], code as string)
      );

      render(
        <V3PublicationHistory
          currentWord={v3Word()}
          idempotencyKeyFactory={() => "activation-key"}
          onRestored={vi.fn()}
          requests={api}
        />
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "查看第 1 次发布" })
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "恢复到草稿" })
      );
      fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));

      expect(await screen.findByText(message as string)).toBeInTheDocument();
      expect(
        within(screen.getByTestId("publication-detail")).getByRole("heading", {
          name: "historical-v2"
        })
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "恢复到草稿" })).toBeEnabled();
    }
  );

  it("fails closed if a dirty draft appears while surface confirmation is open", async () => {
    const api = requests();
    const historical = v3Publication();
    const terminalPage = activationSurfacePage(
      "dirty-activation-snapshot",
      "dirty-source",
      null,
      "dirty-token"
    );
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication.mockRejectedValueOnce(
      new HttpError(
        409,
        "confirmation required",
        [],
        "surface_match_acknowledgement_required",
        [],
        { surface_match_page: terminalPage }
      )
    );
    const view = render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "activation-key"}
        onRestored={vi.fn()}
        requests={api}
      />
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "查看候选详情" })
    );
    expect(
      await screen.findByText("词形 · dirty-source · 原形 · 英美通用")
    ).toBeInTheDocument();

    view.rerender(
      <V3PublicationHistory
        restoreBlockedByUnsavedChanges
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "activation-key"}
        onRestored={vi.fn()}
        requests={api}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "确认并恢复草稿" }));

    expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(1);
  });

  it("requires confirmation, single-flights activate, then refreshes canonical/history", async () => {
    const api = requests();
    const historical = v3Publication();
    const activated = v3Word({ revision: 10, lifecycle_revision: 4 });
    const pending = deferred<{ word: AdminWordV3 }>();
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication.mockReturnValue(pending.promise);
    api.get.mockResolvedValue({ word: activated, retired_stable_nodes: [] });
    const onRestored = vi.fn();
    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "activate-key"}
        onRestored={onRestored}
        requests={api}
      />
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    expect(api.restoreDraftFromPublication).not.toHaveBeenCalled();
    const confirm = screen.getByRole("button", { name: "确认恢复" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(1);
    expect(api.restoreDraftFromPublication).toHaveBeenCalledWith(
      "word-mixed",
      "pub-v3",
      "activate-key",
      {
        schema_version: 3,
        base_revision: 9,
        base_lifecycle_revision: 3
      }
    );

    await act(async () => pending.resolve({ word: activated }));
    await waitFor(() =>
      expect(onRestored).toHaveBeenCalledWith({
        word: activated,
        retired_stable_nodes: []
      })
    );
    await waitFor(() => expect(api.listPublications).toHaveBeenCalledTimes(2));
  });

  it("keeps immutable detail viewable but fails closed when unsaved drafts block activation", async () => {
    const api = requests();
    const historical = v3Publication();
    const idempotencyKeyFactory = vi.fn(() => "activate-key");
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication.mockResolvedValue({
      word: v3Word({ revision: 10, lifecycle_revision: 4 })
    });
    const view = render(
      <V3PublicationHistory
        restoreBlockedByUnsavedChanges
        currentWord={v3Word()}
        idempotencyKeyFactory={idempotencyKeyFactory}
        onRestored={vi.fn()}
        requests={api}
      />
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    expect(
      await screen.findByText("正在查看只读的历史发布快照")
    ).toBeInTheDocument();
    expect(screen.getByText("请先保存或放弃未保存的草稿")).toBeInTheDocument();
    const blocked = screen.getByRole("button", { name: "恢复到草稿" });
    expect(blocked).toBeDisabled();

    blocked.removeAttribute("disabled");
    fireEvent.click(blocked);
    const bypassedConfirmation = screen.queryByRole("button", {
      name: "确认恢复"
    });
    if (bypassedConfirmation) {
      bypassedConfirmation.removeAttribute("disabled");
      fireEvent.click(bypassedConfirmation);
    }
    expect(idempotencyKeyFactory).not.toHaveBeenCalled();
    expect(api.restoreDraftFromPublication).not.toHaveBeenCalled();

    view.rerender(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={idempotencyKeyFactory}
        onRestored={vi.fn()}
        requests={api}
      />
    );
    expect(screen.getByRole("button", { name: "恢复到草稿" })).toBeEnabled();
  });

  it("does not let a blocked activation generation trigger across canonical remounts", async () => {
    const api = requests();
    const historical = v3Publication();
    const idempotencyKeyFactory = vi.fn(() => "activate-key");
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.getPublication.mockResolvedValue({ publication: historical });
    const view = render(
      <V3PublicationHistory
        restoreBlockedByUnsavedChanges
        currentWord={v3Word()}
        idempotencyKeyFactory={idempotencyKeyFactory}
        onRestored={vi.fn()}
        requests={api}
      />
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    view.rerender(
      <V3PublicationHistory
        restoreBlockedByUnsavedChanges
        currentWord={v3Word({ revision: 10 })}
        idempotencyKeyFactory={idempotencyKeyFactory}
        onRestored={vi.fn()}
        requests={api}
      />
    );
    await waitFor(() => expect(api.listPublications).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "查看第 2 次发布" }));
    const blocked = await screen.findByRole("button", {
      name: "恢复到草稿"
    });
    blocked.removeAttribute("disabled");
    fireEvent.click(blocked);
    const bypassedConfirmation = screen.queryByRole("button", {
      name: "确认恢复"
    });
    if (bypassedConfirmation) {
      bypassedConfirmation.removeAttribute("disabled");
      fireEvent.click(bypassedConfirmation);
    }

    expect(idempotencyKeyFactory).not.toHaveBeenCalled();
    expect(api.restoreDraftFromPublication).not.toHaveBeenCalled();
  });

  it.each([
    [403, "当前账号没有恢复历史草稿的权限。"],
    [422, "恢复请求校验未通过。"],
    [500, "backend diagnostic"],
    [503, "恢复结果尚未确认，请刷新查看结果或原样重试确认。"]
  ])(
    "classifies activate HTTP %s and preserves immutable detail",
    async (status, message) => {
      const api = requests();
      const historical = v2Publication();
      api.listPublications.mockResolvedValue({ publications: [historical] });
      api.getPublication.mockResolvedValue({ publication: historical });
      api.restoreDraftFromPublication.mockRejectedValue(
        new HttpError(status as number, "backend diagnostic")
      );
      render(
        <V3PublicationHistory
          currentWord={v3Word()}
          idempotencyKeyFactory={() => "activate-key"}
          onRestored={vi.fn()}
          requests={api}
        />
      );

      fireEvent.click(
        await screen.findByRole("button", { name: "查看第 1 次发布" })
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "恢复到草稿" })
      );
      fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));

      expect(await screen.findByText(message as string)).toBeInTheDocument();
      expect(
        within(screen.getByTestId("publication-detail")).getByRole("heading", {
          name: "historical-v2"
        })
      ).toBeInTheDocument();
    }
  );

  it.each(["revision_conflict", "idempotency_conflict"])(
    "invalidates %s confirmation, refreshes canonical/history, and requires a fresh activation",
    async (code) => {
      const api = requests();
      const expired = v3Publication();
      const freshWord = v3Word({ revision: 10, lifecycle_revision: 4 });
      const fresh = v3Publication({
        publication_id: "pub-fresh",
        publication_number: 3,
        source_revision: 10,
        word: freshWord
      });
      const activated = v3Word({ revision: 11, lifecycle_revision: 5 });
      const keyFactory = vi
        .fn()
        .mockReturnValueOnce("expired-activation-key")
        .mockReturnValueOnce("fresh-activation-key");
      api.listPublications
        .mockResolvedValueOnce({ publications: [expired] })
        .mockResolvedValue({ publications: [fresh] });
      api.get
        .mockResolvedValueOnce({ word: freshWord, retired_stable_nodes: [] })
        .mockResolvedValue({ word: activated, retired_stable_nodes: [] });
      api.getPublication.mockImplementation(
        async (_wordId: string, publicationId: string) => ({
          publication: publicationId === "pub-fresh" ? fresh : expired
        })
      );
      api.restoreDraftFromPublication
        .mockRejectedValueOnce(new HttpError(409, "expired", [], code))
        .mockResolvedValueOnce({ word: activated });
      const onRestored = vi.fn();
      const view: {
        rerender?: ReturnType<typeof render>["rerender"];
      } = {};
      const onCanonicalRefreshed = vi.fn((draft: AdminWordDraftV3Envelope) => {
        view.rerender?.(
          <V3PublicationHistory
            currentWord={draft.word}
            idempotencyKeyFactory={keyFactory}
            onRestored={onRestored}
            onCanonicalRefreshed={onCanonicalRefreshed}
            requests={api}
          />
        );
      });
      view.rerender = render(
        <V3PublicationHistory
          currentWord={v3Word()}
          idempotencyKeyFactory={keyFactory}
          onRestored={onRestored}
          onCanonicalRefreshed={onCanonicalRefreshed}
          requests={api}
        />
      ).rerender;

      fireEvent.click(
        await screen.findByRole("button", { name: "查看第 2 次发布" })
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "恢复到草稿" })
      );
      const expiredConfirm = screen.getByRole("button", { name: "确认恢复" });
      fireEvent.click(expiredConfirm);

      await waitFor(() => expect(api.get).toHaveBeenCalledWith("word-mixed"));
      await waitFor(() =>
        expect(onCanonicalRefreshed).toHaveBeenCalledWith({
          word: freshWord,
          retired_stable_nodes: []
        })
      );
      expect(screen.queryByRole("button", { name: "确认恢复" })).toBeNull();
      fireEvent.click(expiredConfirm);
      expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(1);
      expect(keyFactory).toHaveBeenCalledTimes(1);

      fireEvent.click(
        await screen.findByRole("button", { name: "查看第 3 次发布" })
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "恢复到草稿" })
      );
      fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));

      await waitFor(() =>
        expect(api.restoreDraftFromPublication).toHaveBeenLastCalledWith(
          "word-mixed",
          "pub-fresh",
          "fresh-activation-key",
          {
            schema_version: 3,
            base_revision: 10,
            base_lifecycle_revision: 4
          }
        )
      );
      expect(onRestored).toHaveBeenCalledWith({
        word: activated,
        retired_stable_nodes: []
      });
      expect(keyFactory).toHaveBeenCalledTimes(2);
      expect(api.listPublications.mock.calls.length).toBeGreaterThanOrEqual(2);
    }
  );

  it("refreshes an archived canonical after activation loses the lifecycle race", async () => {
    const api = requests();
    const historical = v3Publication();
    const archived = v3Word({
      status: "archived",
      revision: 10,
      lifecycle_revision: 4
    });
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.get.mockResolvedValue({ word: archived, retired_stable_nodes: [] });
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication.mockRejectedValue(
      new HttpError(409, "entry archived", [], "entry_archived")
    );
    const onCanonicalRefreshed = vi.fn();
    const view: {
      rerender?: ReturnType<typeof render>["rerender"];
    } = {};
    onCanonicalRefreshed.mockImplementation((word: AdminWordV3) => {
      view.rerender?.(
        <V3PublicationHistory
          currentWord={word}
          idempotencyKeyFactory={() => "archived-activation-key"}
          onRestored={vi.fn()}
          onCanonicalRefreshed={onCanonicalRefreshed}
          requests={api}
        />
      );
    });
    view.rerender = render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "archived-activation-key"}
        onRestored={vi.fn()}
        onCanonicalRefreshed={onCanonicalRefreshed}
        requests={api}
      />
    ).rerender;

    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    const staleConfirm = screen.getByRole("button", { name: "确认恢复" });
    fireEvent.click(staleConfirm);

    await waitFor(() => expect(api.get).toHaveBeenCalledWith("word-mixed"));
    await waitFor(() =>
      expect(onCanonicalRefreshed).toHaveBeenCalledWith({
        word: archived,
        retired_stable_nodes: []
      })
    );
    expect(api.listPublications.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole("button", { name: "确认恢复" })).toBeNull();
    expect(screen.queryByRole("button", { name: "恢复到草稿" })).toBeNull();
    fireEvent.click(staleConfirm);
    expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(1);
  });

  it("keeps activation unavailable while a failed conflict refresh is retried", async () => {
    const api = requests();
    const expired = v3Publication();
    const freshWord = v3Word({ revision: 12, lifecycle_revision: 6 });
    const fresh = v3Publication({
      publication_id: "pub-after-refresh",
      publication_number: 4,
      source_revision: 12,
      word: freshWord
    });
    api.listPublications
      .mockResolvedValueOnce({ publications: [expired] })
      .mockResolvedValue({ publications: [fresh] });
    api.get
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce({ word: freshWord, retired_stable_nodes: [] });
    api.getPublication.mockResolvedValue({ publication: expired });
    api.restoreDraftFromPublication.mockRejectedValueOnce(
      new HttpError(409, "stale", [], "revision_conflict")
    );
    const onCanonicalRefreshed = vi.fn();
    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "expired-key"}
        onRestored={vi.fn()}
        onCanonicalRefreshed={onCanonicalRefreshed}
        requests={api}
      />
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));

    expect(
      await screen.findByText("刷新最新词条与发布历史失败")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "确认恢复" })).toBeNull();
    expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByRole("button", { name: "重新刷新词条与发布历史" })
    );

    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(onCanonicalRefreshed).toHaveBeenCalledWith({
        word: freshWord,
        retired_stable_nodes: []
      })
    );
    expect(api.listPublications).toHaveBeenCalledTimes(3);
    expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByRole("button", { name: "查看第 4 次发布" })
    ).toBeInTheDocument();
  });

  it("does not replace canonical state or reactivate when conflict refresh rejects a cross-entry GET", async () => {
    const api = requests();
    const expired = v3Publication();
    api.listPublications.mockResolvedValue({ publications: [expired] });
    api.getPublication.mockResolvedValue({ publication: expired });
    api.restoreDraftFromPublication.mockRejectedValueOnce(
      new HttpError(409, "stale", [], "revision_conflict")
    );
    api.get.mockRejectedValue(
      new InvalidAdminWordResponseError(
        "get.word.id",
        "enum_mismatch",
        "string"
      )
    );
    const onCanonicalRefreshed = vi.fn();
    const onRestored = vi.fn();
    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "expired-key"}
        onRestored={onRestored}
        onCanonicalRefreshed={onCanonicalRefreshed}
        requests={api}
      />
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));

    expect(
      await screen.findByText("刷新最新词条与发布历史失败")
    ).toBeInTheDocument();
    expect(onCanonicalRefreshed).not.toHaveBeenCalled();
    expect(onRestored).not.toHaveBeenCalled();
    expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(1);

    fireEvent.click(
      screen.getByRole("button", { name: "重新刷新词条与发布历史" })
    );
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(1);
  });

  it("does not update canonical/history after an activation identity guard rejects the response", async () => {
    const api = requests();
    const historical = v3Publication();
    api.listPublications.mockResolvedValue({ publications: [historical] });
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication.mockRejectedValue(
      new InvalidAdminWordResponseError(
        "restore_draft.word.id",
        "enum_mismatch",
        "string"
      )
    );
    const onRestored = vi.fn();
    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "activation-key"}
        onRestored={onRestored}
        requests={api}
      />
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));

    expect(
      await screen.findByText("恢复历史草稿失败，请稍后重试。")
    ).toBeInTheDocument();
    expect(onRestored).not.toHaveBeenCalled();
    expect(api.listPublications).toHaveBeenCalledTimes(1);
    expect(
      within(screen.getByTestId("publication-detail")).getByText(
        "server V3 presentation"
      )
    ).toBeInTheDocument();
  });

  it("ignores a conflict refresh that completes after unmount", async () => {
    const api = requests();
    const historical = v3Publication();
    const canonical = deferred<{
      word: AdminWordV3;
      retired_stable_nodes: [];
    }>();
    const history = deferred<{ publications: AdminWordPublicationV3[] }>();
    api.listPublications
      .mockResolvedValueOnce({ publications: [historical] })
      .mockReturnValueOnce(history.promise);
    api.get.mockReturnValue(canonical.promise);
    api.getPublication.mockResolvedValue({ publication: historical });
    api.restoreDraftFromPublication.mockRejectedValue(
      new HttpError(409, "expired", [], "revision_conflict")
    );
    const onCanonicalRefreshed = vi.fn();
    const { unmount } = render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "expired-key"}
        onRestored={vi.fn()}
        onCanonicalRefreshed={onCanonicalRefreshed}
        requests={api}
      />
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 2 次发布" })
    );
    fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    unmount();
    await act(async () => {
      canonical.resolve({
        word: v3Word({ revision: 13, lifecycle_revision: 7 }),
        retired_stable_nodes: []
      });
      history.resolve({ publications: [] });
    });

    expect(onCanonicalRefreshed).not.toHaveBeenCalled();
  });

  it("fails closed for mismatched detail identities and detail transport errors", async () => {
    const api = requests();
    const detailLabel = (label: string) =>
      v3Word({
        presentation: {
          label,
          matched_surfaces: [],
          strategy_version: "surface_summary_v1"
        }
      });
    const split = v2Publication({ word: detailLabel("centre · center") });
    api.listPublications.mockResolvedValue({ publications: [split] });
    api.getPublication
      .mockResolvedValueOnce({
        publication: {
          ...split,
          publication_id: "wrong-publication",
          word: detailLabel("wrong-publication-detail")
        }
      })
      .mockResolvedValueOnce({
        publication: {
          ...split,
          entry_id: "wrong-entry",
          word: detailLabel("wrong-entry-detail")
        }
      })
      .mockRejectedValueOnce(new HttpError(503, "unavailable"));

    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "activate-key"}
        onRestored={vi.fn()}
        requests={api}
      />
    );

    expect(await screen.findByText("centre · center")).toBeInTheDocument();

    for (const callCount of [1, 2, 3]) {
      fireEvent.click(screen.getByRole("button", { name: "查看第 1 次发布" }));
      await waitFor(() =>
        expect(api.getPublication).toHaveBeenCalledTimes(callCount)
      );
      expect(await screen.findByText("发布详情加载失败")).toBeInTheDocument();
      expect(screen.queryByText("wrong-publication-detail")).toBeNull();
      expect(screen.queryByText("wrong-entry-detail")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "关闭发布详情" }));
    }
  });

  it.each([
    [
      new TypeError("offline"),
      "网络异常，恢复状态未知，请刷新发布历史后再重试。"
    ],
    [new Error("decoder failed"), "恢复历史草稿失败，请稍后重试。"]
  ])(
    "classifies non-HTTP activation failures and retries the same operation key",
    async (error, message) => {
      const api = requests();
      const historical = v3Publication();
      const keyFactory = vi.fn(() => "stable-activation-key");
      api.listPublications.mockResolvedValue({ publications: [historical] });
      api.getPublication.mockResolvedValue({ publication: historical });
      api.restoreDraftFromPublication.mockRejectedValue(error);
      render(
        <V3PublicationHistory
          currentWord={v3Word()}
          idempotencyKeyFactory={keyFactory}
          onRestored={vi.fn()}
          requests={api}
        />
      );

      fireEvent.click(
        await screen.findByRole("button", { name: "查看第 2 次发布" })
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "恢复到草稿" })
      );
      const confirm = screen.getByRole("button", { name: "确认恢复" });
      fireEvent.click(confirm);
      expect(await screen.findByText(message)).toBeInTheDocument();
      fireEvent.click(confirm);
      await waitFor(() =>
        expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(2)
      );

      expect(keyFactory).toHaveBeenCalledTimes(1);
      expect(api.restoreDraftFromPublication.mock.calls[1]![2]).toBe(
        "stable-activation-key"
      );
      expect(
        within(screen.getByTestId("publication-detail")).getByText(
          "server V3 presentation"
        )
      ).toBeInTheDocument();
    }
  );

  it("当前词条不是草稿时，历史快照只读且无恢复入口", async () => {
    for (const status of ["published", "archived"] as const) {
      const api = requests();
      const historical = v3Publication({ word: v3Word({}) });
      api.listPublications.mockResolvedValue({ publications: [historical] });
      api.getPublication.mockResolvedValue({ publication: historical });
      const view = render(
        <V3PublicationHistory
          currentWord={v3Word({ status })}
          idempotencyKeyFactory={() => "activate-key"}
          onRestored={vi.fn()}
          requests={api}
        />
      );

      fireEvent.click(
        await screen.findByRole("button", { name: "查看第 2 次发布" })
      );
      expect(
        await screen.findByText("正在查看只读的历史发布快照")
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "恢复到草稿" })).toBeNull();
      expect(api.restoreDraftFromPublication).not.toHaveBeenCalled();
      view.unmount();
    }
  });

  it("ignores a superseded list response after the canonical revision changes", async () => {
    const api = requests();
    const stale = deferred<{ publications: AdminWordPublicationV3[] }>();
    const fresh = v3Publication({
      word: v3Word({
        presentation: {
          label: "fresh-revision-history",
          matched_surfaces: [],
          strategy_version: "surface_summary_v1"
        }
      })
    });
    api.listPublications
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce({ publications: [fresh] });
    const onRestored = vi.fn();
    const view = render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "activate-key"}
        onRestored={onRestored}
        requests={api}
      />
    );

    view.rerender(
      <V3PublicationHistory
        currentWord={v3Word({ revision: 10 })}
        idempotencyKeyFactory={() => "activate-key"}
        onRestored={onRestored}
        requests={api}
      />
    );
    expect(
      await screen.findByText("fresh-revision-history")
    ).toBeInTheDocument();
    await act(async () =>
      stale.resolve({
        publications: [
          v2Publication({
            word: v3Word({
              presentation: {
                label: "stale-revision-history",
                matched_surfaces: [],
                strategy_version: "surface_summary_v1"
              }
            })
          })
        ]
      })
    );

    expect(screen.queryByText("stale-revision-history")).toBeNull();
    expect(screen.getByText("fresh-revision-history")).toBeInTheDocument();
    expect(api.listPublications).toHaveBeenCalledTimes(2);
  });

  it("ignores stale detail and activation completions after supersede or unmount", async () => {
    const api = requests();
    const first = deferred<{ publication: AdminWordPublicationV3 }>();
    const activate = deferred<{ word: AdminWordV3 }>();
    const historicalV3 = v3Publication();
    api.listPublications.mockResolvedValue({
      publications: [v2Publication(), historicalV3]
    });
    api.getPublication
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ publication: historicalV3 });
    api.restoreDraftFromPublication.mockReturnValue(activate.promise);
    const onRestored = vi.fn();
    const { unmount } = render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "activate-key"}
        onRestored={onRestored}
        requests={api}
      />
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "查看第 1 次发布" })
    );
    fireEvent.click(screen.getByRole("button", { name: "关闭发布详情" }));
    fireEvent.click(screen.getByRole("button", { name: "查看第 2 次发布" }));
    expect(
      await screen.findByText("server V3 presentation")
    ).toBeInTheDocument();
    await act(async () =>
      first.resolve({
        publication: v2Publication({
          word: v3Word({
            presentation: {
              label: "stale-v2-detail",
              matched_surfaces: [],
              strategy_version: "surface_summary_v1"
            }
          })
        })
      })
    );
    expect(screen.queryByText("stale-v2-detail")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "恢复到草稿" }));
    fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
    unmount();
    await act(async () => activate.resolve({ word: v3Word({ revision: 10 }) }));
    expect(onRestored).not.toHaveBeenCalled();
    expect(api.listPublications).toHaveBeenCalledTimes(1);
  });

  it("shows retryable list error and preserves empty-state semantics", async () => {
    const api = requests();
    api.listPublications
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce({ publications: [] });
    render(
      <V3PublicationHistory
        currentWord={v3Word()}
        idempotencyKeyFactory={() => "activate-key"}
        onRestored={vi.fn()}
        requests={api}
      />
    );
    expect(await screen.findByText("发布历史加载失败")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重 试" }));
    expect(await screen.findByText("暂无发布记录")).toBeInTheDocument();
    expect(api.listPublications).toHaveBeenCalledTimes(2);
  });
});

it("历史发布快照展示释义和例句的人工关联", async () => {
  const detail = complexV3Publication();
  const meaning = detail.word.meanings.pos[0]!.meanings[0]!;
  meaning.sentences[0]!.zh_translations = (
    [
      "word_for_word",
      "word_for_word",
      "balanced_fluency",
      "balanced_fluency",
      "adapted_creation",
      "adapted_creation"
    ] as const
  ).map((band, index) => ({
    id: `historical-translation-${index}`,
    band,
    content: { version: 2, text: `历史译文 ${index + 1}`, annotations: [] }
  }));
  const english = meaning.sentences[0]!.en_text;
  if (english.mode !== "unified") throw new Error("fixture");
  english.common.text_links = [
    {
      id: "historical-link",
      source_segments: [{ start: 3, end: 11, surface: "sentence" }],
      target_word_id: "target",
      target_publication_id: "pub",
      target_pos_id: "pos",
      target_base_form_id: "base",
      target_form_id: "form",
      target_variant_id: "variant",
      target_meaning_id: "meaning",
      target_headword: "sentence",
      target_gloss: "句子"
    }
  ];
  meaning.definitions.push({
    id: "english-definition",
    level: "B1",
    definition_mode: "en_sentence",
    content: structuredClone(english)
  });
  const api = requests();
  api.listPublications.mockResolvedValue({ publications: [detail] });
  api.getPublication.mockResolvedValue({ publication: detail });
  render(
    <V3PublicationHistory
      currentWord={v3Word()}
      onRestored={vi.fn()}
      requests={api}
    />
  );
  fireEvent.click(
    await screen.findByRole("button", {
      name: `查看第 ${detail.publication_number} 次发布`
    })
  );
  const body = await screen.findByTestId("publication-snapshot-body");
  for (const label of ["初", "中", "高"]) {
    expect(
      within(body).getAllByText(label, { selector: ".ui-tag" })
    ).toHaveLength(2);
  }
  expect(within(body).queryByText("低", { selector: ".ui-tag" })).toBeNull();
  const links = within(body).getAllByText(/sentence →/);
  expect(links).toHaveLength(2);
  for (const link of links)
    expect(link).toHaveTextContent("sentence → sentence · 句子");
});

beforeEach(() => {
  useAuthStore.setState({
    profile: {
      id: "admin-1",
      role: "admin",
      permission_version: 1,
      catalog_version: "catalog-v1",
      phone: "13800138000",
      display_name: "发布测试",
      permissions: ["words.access", "words.rollback"],
      preferences: { dialect: "uk" }
    }
  });
});

it("切换语言保留历史选择、恢复确认和幂等请求，失败后可原样重试", async () => {
  const api = requests();
  const historical = v3PublicationWithSnapshotBody();
  api.listPublications.mockResolvedValue({ publications: [historical] });
  api.getPublication.mockResolvedValue({ publication: historical });
  const pending = deferred<AdminWordDraftV3Envelope>();
  api.restoreDraftFromPublication
    .mockReturnValueOnce(pending.promise)
    .mockRejectedValueOnce(new HttpError(500, "unknown backend message"));
  const restored = vi.fn();
  const word = v3Word();
  const key = vi.fn(() => "stable-restore-key");
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <V3PublicationHistory
        currentWord={word}
        requests={api}
        onRestored={restored}
        idempotencyKeyFactory={key}
      />
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  fireEvent.click(
    await screen.findByRole("button", { name: "查看第 2 次发布" })
  );
  fireEvent.click(await screen.findByRole("button", { name: "恢复到草稿" }));
  const body = screen.getByTestId("publication-snapshot-body");
  for (const locale of ["en-GB", "en-US", "zh-Hant"] as const) {
    view.rerender(content(locale));
    expect(screen.getByTestId("publication-snapshot-body")).toBe(body);
    expect(screen.getByText("historical-v3-spelling")).toBeVisible();
    expect(api.getPublication).toHaveBeenCalledTimes(1);
    expect(api.restoreDraftFromPublication).not.toHaveBeenCalled();
  }
  view.rerender(content("en-US"));
  fireEvent.click(screen.getByRole("button", { name: "Confirm restore" }));
  const payload = structuredClone(
    api.restoreDraftFromPublication.mock.calls[0]
  );
  expect(payload).toEqual([
    word.id,
    historical.publication_id,
    "stable-restore-key",
    {
      schema_version: 3,
      base_revision: word.revision,
      base_lifecycle_revision: word.lifecycle_revision
    }
  ]);
  view.rerender(content("zh-Hant"));
  expect(screen.getByRole("button", { name: "關閉發布詳情" })).toBeDisabled();
  expect(api.restoreDraftFromPublication).toHaveBeenCalledTimes(1);
  await act(async () => pending.reject(new TypeError("network")));
  expect(screen.getByText(/網路異常，恢復狀態未知/)).toBeVisible();
  view.rerender(content("en-GB"));
  expect(
    screen.getByText(/A network error left the restore result unknown/)
  ).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Confirm restore" }));
  expect(api.restoreDraftFromPublication.mock.calls[1]).toEqual(payload);
  expect(await screen.findByText("unknown backend message")).toBeVisible();
  expect(key).toHaveBeenCalledTimes(1);
  expect(restored).not.toHaveBeenCalled();
});
