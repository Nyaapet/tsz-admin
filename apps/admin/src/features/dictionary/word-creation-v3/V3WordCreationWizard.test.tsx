import { regionalVariants } from "@tsz/shared";
import { useVoiceSave } from "./voiceSaveContext";
import { confirmedPublicationAudioFixture } from "../PublicationAudioReviewPanel.test-helper";
import { expandFormContents } from "@tsz/shared";
import { snapshotKey } from "@tsz/shared/recovery";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import { adminShellResources } from "@/i18n";
import {
  applyFormsStructure,
  contentEditorForms,
  contentFromEditor,
  replaceSharedContent
} from "./sharedFormsModel";
import { sanitizeFormsRichText } from "./operations";
import { V3FormContentOverview } from "./components/V3FormContentOverview";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import { V3FormContentModal } from "./components/V3FormContentModal";
import { PronunciationPreviewProvider } from "../word-creation/PronunciationPreview";
import { changeVoiceText } from "./components/V3VoiceTextField.test-helper";
import { useAuthStore } from "@/lib/auth";
import { env } from "@/lib/env";
import { HttpError } from "@tsz/api-client";
import type {
  AdminWordDraftV3Envelope,
  AdminWordV3,
  AdminWordV3Envelope,
  DraftMeaningsStepContentWritableV3,
  DraftValidationResponseV3,
  FormsImpactResponseV3,
  SurfaceMatchPageV3,
  V3DraftValidationIssue
} from "@tsz/types";
import {
  act,
  fireEvent,
  render,
  screen,
  within,
  waitFor
} from "@testing-library/react";
import type { ReactNode } from "react";
import { StrictMode, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

vi.mock("../relatedSuggestions", () => ({
  useRelatedSuggestions: () => ({ words: [], isFetching: false }),
  useRelatedWordMeanings: () => ({ data: undefined, isFetching: false })
}));

import type { V3WordRequests } from "./api";
import { V3FormsAndPronunciationStep } from "./components/V3FormsAndPronunciationStep";
import { toWritableMeanings } from "./meaningsModel";
import { V3MeaningsAndExamplesStep } from "./V3MeaningsAndExamplesStep";
import { partOfSpeechCatalogFixture } from "../word-creation/partOfSpeech.test.helper";
import {
  commonFormFixture,
  formsFixture,
  pronunciationFixture,
  ukUsFormFixture,
  UUIDS
} from "./fixtures";
import {
  V3PreviewAndPublishStep,
  type V3PreviewPublishController
} from "./V3PreviewAndPublishStep";
import {
  V3WordCreationWizard,
  type V3WizardSlotContext
} from "./V3WordCreationWizard";

// 步骤导航测试保留实际发音字段；独立合成面板由专用组件测试与真实联调验证。
vi.mock("./components/V3SynthesisInputs", () => ({
  V3SynthesisInputs: () => null
}));

// 定位与内容结构用例没有配音服务 fixture；默认配音保存由专用用例和真实后端验收覆盖。
function withoutSpeechService() {
  const previous = env.VOICE_PREVIEW;
  env.VOICE_PREVIEW = false;
  onTestFinished(() => {
    env.VOICE_PREVIEW = previous;
  });
}

function canonicalMeanings(posId: string): AdminWordV3["meanings"] {
  return {
    meaning_groups: [
      { id: "meaning-group-canonical", name_zh: "核心", name_en: "Core" }
    ],
    pos: [
      {
        pos_id: posId,
        grammar_structures: [
          {
            id: "grammar-canonical",
            variants: [
              {
                id: "grammar-variant-canonical",
                dialect: "common",
                content: { version: 2, text: "grammar", annotations: [] }
              }
            ]
          }
        ],
        meanings: [
          {
            id: "meaning-canonical",
            sub_pos: "countable",
            level: "A1",
            meaning_group_id: "meaning-group-canonical",
            depends_on_context: false,
            definitions: [
              {
                id: "definition-canonical",
                level: "A1",
                definition_mode: "zh_definition",
                content_id: "definition-content-canonical",
                content: { version: 2, text: "中心", annotations: [] }
              }
            ],
            sentences: [
              {
                id: "sentence-canonical",
                level: "A1",
                en_text: {
                  mode: "unified",
                  common: {
                    id: "sentence-en-canonical",
                    origin: "manual",
                    value: {
                      version: 2,
                      text: "A centre.",
                      annotations: []
                    }
                  }
                },
                zh_text_id: "sentence-zh-canonical",
                zh_text: { version: 2, text: "一个中心。", annotations: [] },
                links: [
                  {
                    word_id: "word-1",
                    meaning_id: "meaning-canonical",
                    role: "focus"
                  }
                ],
                associations: [],
                associations_state: "resolved"
              }
            ],
            relations: []
          }
        ]
      }
    ]
  };
}

function word(
  revision = 1,
  spelling = "centre"
): import("@tsz/shared").ExpandedAdminWordV3 {
  const forms = formsFixture();
  const variants = forms.pos[0]!.forms[0]!.regional_variants;
  if (variants.mode === "common") variants.common.spelling = spelling;
  return {
    schema_version: 3,
    id: "word-1",
    language: "en",
    kind: "word",
    status: "draft",
    revision,
    lifecycle_revision: 1,
    annotation: null,
    annotation_revision: 1,
    has_unpublished_changes: true,
    presentation: {
      label: spelling,
      matched_surfaces: [spelling],
      strategy_version: "v3"
    },
    capabilities: {
      publication: {
        mode: "native" as const
      },
      pronunciation_normalization_version: "nfkc_trim_lower_v1"
    },
    forms,
    meanings: canonicalMeanings(forms.pos[0]!.pos_id),
    completed_steps: ["basics"],
    max_reachable_step: "forms",
    created_by: "admin-1",
    created_at: "2026-08-25T00:00:00Z",
    updated_at: "2026-08-25T00:00:00Z"
  };
}

function envelope(revision: number, spelling: string): AdminWordV3Envelope {
  return { word: word(revision, spelling) };
}

function draftEnvelope(
  revision: number,
  spelling: string
): AdminWordDraftV3Envelope {
  return { ...envelope(revision, spelling), retired_stable_nodes: [] };
}

function requests(overrides: Partial<V3WordRequests> = {}): V3WordRequests {
  const validation: DraftValidationResponseV3 = {
    schema_version: 3,
    validated_revision: 1,
    valid: true,
    issues: []
  };
  return {
    detect: vi.fn(),
    surfacePage: vi.fn(),
    create: vi.fn(),
    get: vi.fn(async () => draftEnvelope(1, "centre")),
    impact: vi.fn(async () => ({
      schema_version: 3,
      base_revision: 1,
      requires_confirmation: false,
      affected: []
    })),
    saveForms: vi.fn(async () => envelope(2, "centre")),
    saveAudio: vi.fn(async () => envelope(2, "centre")),
    saveMeanings: vi.fn(async () => envelope(2, "centre")),
    validate: vi.fn(async () => validation),
    publish: vi.fn(async () => envelope(2, "centre")),
    ...overrides
  } as V3WordRequests;
}

function spellingOf(context: V3WizardSlotContext) {
  const variants = context.draftForms.pos[0]!.forms[0]!.regional_variants;
  return variants.mode === "common" ? variants.common.spelling : "";
}

function editedForms(context: V3WizardSlotContext) {
  const next = structuredClone(context.draftForms);
  const variants = next.pos[0]!.forms[0]!.regional_variants;
  if (variants.mode === "common") variants.common.spelling = "local edit";
  return next;
}

function editedDedicatedForms(context: V3WizardSlotContext) {
  const forms = editedForms(context);
  forms.pos[0]!.form_groups[0]!.scope = "dedicated";
  return forms;
}

function bindFirstMeaning(content: DraftMeaningsStepContentWritableV3) {
  content.pos = toWritableMeanings(canonicalMeanings(UUIDS.pos)).pos;
  content.pos[0]!.meanings[0]!.meaning_group_id = content.meaning_groups[0]!.id;
  content.pos[0]!.meanings[0]!.form_group_ids = [
    word().forms.pos[0]!.form_groups[0]!.id
  ];
  return content;
}

function Slot({ context }: { context: V3WizardSlotContext }) {
  return (
    <div>
      <output data-testid="revision">{context.word.revision}</output>
      <output data-testid="spelling">{spellingOf(context)}</output>
      <output data-testid="active-pos">{context.activePosId}</output>
      <output data-testid="dirty">{String(context.hasUnsavedChanges)}</output>
      <output data-testid="publication-issues">
        {context.issues.map((issue) => issue.code).join(",")}
      </output>
      <output data-testid="editor-issues">
        {context.editorIssues.map((issue) => issue.code).join(",")}
      </output>
      <button
        type="button"
        onClick={() => context.setDraftForms(editedForms(context))}
      >
        编辑
      </button>
      <button
        type="button"
        onClick={() => void context.actions.saveForms("save")}
      >
        保存
      </button>
      <button
        type="button"
        onClick={() => {
          void context.actions.saveForms("save");
          void context.actions.saveForms("save");
        }}
      >
        双击保存
      </button>
      <button
        type="button"
        onClick={() => {
          void context.actions.previewFormsImpact();
          void context.actions.previewFormsImpact();
        }}
      >
        双击影响预览
      </button>
      <button
        type="button"
        onClick={() => {
          void context.actions.publish();
          void context.actions.publish();
        }}
      >
        双击发布
      </button>
      <button type="button" onClick={() => void context.actions.validate()}>
        检查发布条件
      </button>
      <button
        type="button"
        disabled={!context.issues[0]}
        onClick={() =>
          context.issues[0] &&
          void context.actions.navigateIssue(context.issues[0])
        }
      >
        定位首个发布问题
      </button>
      <button type="button" onClick={() => context.setActivePosId("pos-2")}>
        切换词性
      </button>
    </div>
  );
}

function inRouter(node: ReactNode) {
  return (
    <InterfaceI18nProvider resources={adminShellResources}>
      <MemoryRouter>{node}</MemoryRouter>
    </InterfaceI18nProvider>
  );
}

function renderWizard(
  source: V3WordRequests,
  options: {
    navigationAdapter?: Parameters<
      typeof V3WordCreationWizard
    >[0]["navigationAdapter"];
    onWordChange?: (value: AdminWordV3) => void;
    initialWord?: AdminWordV3;
    initialStep?: Parameters<typeof V3WordCreationWizard>[0]["initialStep"];
    readOnly?: boolean;
    contentEditing?: boolean;
    allowPublishedEditing?: boolean;
    idempotencyKeyFactory?: () => string;
    renderStep?: (context: V3WizardSlotContext) => ReactNode;
    retiredStableNodes?: Parameters<
      typeof V3WordCreationWizard
    >[0]["retiredStableNodes"];
    prefillNewDraft?: boolean;
    partOfSpeechCatalog?: Parameters<
      typeof V3WordCreationWizard
    >[0]["partOfSpeechCatalog"];
  } = {}
) {
  return render(
    inRouter(
      <V3WordCreationWizard
        initialWord={options.initialWord ?? word()}
        prefillNewDraft={options.prefillNewDraft}
        partOfSpeechCatalog={options.partOfSpeechCatalog}
        requests={source}
        initialStep={options.initialStep}
        readOnly={options.readOnly}
        contentEditing={options.contentEditing}
        allowPublishedEditing={options.allowPublishedEditing}
        idempotencyKeyFactory={options.idempotencyKeyFactory}
        navigationAdapter={options.navigationAdapter}
        onWordChange={options.onWordChange}
        retiredStableNodes={options.retiredStableNodes}
        renderStep={
          options.renderStep ??
          ((context): ReactNode => <Slot context={context} />)
        }
      />
    )
  );
}

function validationIssue(): V3DraftValidationIssue {
  return {
    schema_version: 3,
    step: "forms",
    node_id: "pron-2",
    field: "actual_pron",
    code: "node_binding_unknown",
    message: "invalid pronunciation",
    node_location: {
      node_role: "pronunciation",
      ancestor_node_ids: ["pos-2", "group-2", "form-2", "variant-us"],
      pos_id: "pos-2",
      form_group_id: "group-2",
      form_id: "form-2",
      variant_id: "variant-us",
      pronunciation_id: "pron-2"
    }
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

describe("V3WordCreationWizard", () => {
  it("选择有效语法结构后立即清除对应警示，保留其他错误并在撤销选择后恢复", async () => {
    const initialWord = word();
    const grammarIssue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "meanings",
      node_id: "definition-canonical",
      field: "grammar_structure_id",
      code: "definition_invalid",
      message: "请选择语法结构",
      node_location: {
        node_role: "meanings.definition",
        pos_id: UUIDS.pos,
        ancestor_node_ids: [UUIDS.pos, "meaning-canonical"]
      }
    };
    const contentIssue = {
      ...grammarIssue,
      field: "content",
      message: "释义内容无效"
    };
    const source = requests({
      saveMeanings: vi
        .fn()
        .mockRejectedValue(
          new HttpError(422, "invalid", [], "validation_failed", [
            grammarIssue,
            contentIssue
          ])
        )
    });
    renderWizard(source, {
      initialWord,
      renderStep: (context) => (
        <>
          <output data-testid="grammar-issues">
            {context.issues.map((issue) => issue.message).join(",")}
          </output>
          <select
            aria-label="语法结构"
            value={
              context.draftMeanings.pos[0]!.meanings[0]!.definitions[0]!
                .grammar_structure_id ?? ""
            }
            onChange={(event) => {
              const next = structuredClone(context.draftMeanings);
              const definition = next.pos[0]!.meanings[0]!.definitions[0]!;
              if (event.target.value) {
                definition.grammar_structure_id = event.target.value;
              } else {
                delete definition.grammar_structure_id;
              }
              context.setDraftMeanings(next);
            }}
          >
            <option value="">未选择</option>
            <option value="missing-grammar">失效结构</option>
            <option value="grammar-canonical">有效结构</option>
          </select>
          <button
            onClick={() =>
              void context.actions.saveMeanings(
                context.draftMeanings,
                "complete"
              )
            }
          >
            完成词义
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("完成词义"));
    const issues = screen.getByTestId("grammar-issues");
    await waitFor(() => expect(issues).toHaveTextContent("请选择语法结构"));
    const select = screen.getByLabelText("语法结构");
    fireEvent.change(select, { target: { value: "missing-grammar" } });
    expect(issues).toHaveTextContent("请选择语法结构");
    fireEvent.change(select, { target: { value: "grammar-canonical" } });
    expect(issues).not.toHaveTextContent("请选择语法结构");
    expect(issues).toHaveTextContent("释义内容无效");
    expect(source.saveMeanings).toHaveBeenCalledTimes(1);
    fireEvent.change(select, { target: { value: "" } });
    expect(issues).toHaveTextContent("请选择语法结构");
  });

  // 这条渲染整个真实向导。实际发音改成编辑器字段后每条发音多一个组件，
  // CI 机器上会压着 5s 默认上限跑，给个明确上限而不是靠运气。
  it("短语拼写开关在真实向导中可以往返并保留成分配置", async () => {
    const initialWord = word(1, "hit the sack");
    initialWord.kind = "phrase";
    const variant = initialWord.forms.pos[0]!.forms[0]!.regional_variants;
    if (variant.mode !== "common") throw new Error("expected common form");
    variant.common.component_usages = [
      { id: UUIDS.membership_2, state: "unresolved", literal: "hit" }
    ];
    const { container } = renderWizard(requests(), {
      initialWord,
      initialStep: "forms",
      renderStep: (context) => (
        <>
          <V3FormsAndPronunciationStep
            value={context.draftForms}
            onChange={context.setDraftForms}
            issues={[]}
            stableVariantIds={context.stableVariantIds}
          />
          <output data-testid="spelling-roundtrip">
            {JSON.stringify(context.draftForms)}
          </output>
        </>
      )
    });
    const field = (label: string) =>
      container.querySelector<HTMLInputElement>(`[aria-label="${label}"]`);
    await waitFor(() => expect(field("英美拼写有区别")).not.toBeNull());
    for (let index = 0; index < 2; index += 1) {
      fireEvent.click(field("英美拼写有区别")!);
      expect(
        JSON.parse(screen.getByTestId("spelling-roundtrip").textContent!).pos[0]
          .form_groups[0].dialect_rules.spelling_mode
      ).toBe("distinguish");
      fireEvent.click(field("英美拼写无区别")!);
      const pos = JSON.parse(
        screen.getByTestId("spelling-roundtrip").textContent!
      ).pos[0];
      expect(pos.form_groups[0].dialect_rules).toEqual({
        spelling_mode: "unified",
        phonetic_mode: "distinguish"
      });
      expect(pos.forms[0].regional_variants.uk.component_usages).toMatchObject([
        { literal: "hit", state: "unresolved" }
      ]);
      expect(field("原形英式拼写")).toBeNull();
      expect(field("原形美式拼写")).toBeNull();
      expect(field("原形英美通用拼写")).toHaveValue("hit the sack");
      expect(field("英美拼写无区别")!.closest(".ui-radio-wrapper")).toHaveClass(
        "ui-radio-wrapper-checked"
      );
    }
  }, 15_000);

  it("only replaces publication issues after check and keeps them through ordinary saves", async () => {
    const checkedIssue = validationIssue();
    const validate = vi
      .fn()
      .mockResolvedValueOnce({
        schema_version: 3 as const,
        validated_revision: 1,
        valid: false,
        issues: [checkedIssue]
      })
      .mockResolvedValueOnce({
        schema_version: 3 as const,
        validated_revision: 2,
        valid: true,
        issues: []
      });
    const source = requests({ validate });
    renderWizard(source);

    fireEvent.click(screen.getByText("检查发布条件"));
    await waitFor(() =>
      expect(screen.getByTestId("publication-issues")).toHaveTextContent(
        "node_binding_unknown"
      )
    );

    expect(screen.getByTestId("editor-issues")).toHaveTextContent(
      "node_binding_unknown"
    );
    fireEvent.click(screen.getByText("编辑"));
    expect(screen.getByTestId("editor-issues")).toBeEmptyDOMElement();
    fireEvent.click(screen.getByText("保存"));
    await waitFor(() =>
      expect(screen.getByTestId("revision")).toHaveTextContent("2")
    );
    expect(screen.getByTestId("publication-issues")).toHaveTextContent(
      "node_binding_unknown"
    );
    expect(screen.getByTestId("editor-issues")).toBeEmptyDOMElement();

    fireEvent.click(screen.getByText("检查发布条件"));
    await waitFor(() =>
      expect(screen.getByTestId("publication-issues")).toBeEmptyDOMElement()
    );
  });

  it("does not turn ordinary save validation errors into publication field issues", async () => {
    const saveForms = vi.fn(async () => {
      throw new HttpError(422, "invalid", [], "validation_failed", [
        validationIssue()
      ]);
    });
    renderWizard(requests({ saveForms }));

    fireEvent.click(screen.getByText("编辑"));
    fireEvent.click(screen.getByText("保存"));

    await waitFor(() => expect(saveForms).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId("editor-issues")).toHaveTextContent(
        "node_binding_unknown"
      )
    );
    expect(screen.getByTestId("publication-issues")).toBeEmptyDOMElement();
  });
  it("initializes empty meanings once per session and preserves every generated UUID across step changes and rerenders", () => {
    const initial = word();
    initial.forms = {
      pos: [
        formsFixture({ pos_id: "pos-1" }).pos[0]!,
        formsFixture({ pos_id: "pos-2", pos: "verb" }).pos[0]!
      ]
    };
    initial.meanings = { meaning_groups: [], pos: [] };
    const source = requests();
    const renderStep = (context: V3WizardSlotContext) => {
      const nodeIds = [
        ...context.draftMeanings.meaning_groups.map((group) => group.id),
        ...context.draftMeanings.pos.flatMap((pos) => [
          ...pos.grammar_structures.flatMap((grammar) => [
            grammar.id,
            ...grammar.variants.map((variant) => variant.id)
          ]),
          ...pos.meanings.flatMap((meaning) => [
            meaning.id,
            ...meaning.definitions.flatMap((definition) => [
              definition.id,
              ...(definition.definition_mode === "zh_definition" ||
              definition.definition_mode === "zh_sentence"
                ? [definition.content_id]
                : [])
            ]),
            ...meaning.sentences.flatMap((sentence) => [
              sentence.id,
              sentence.en_text.mode === "unified"
                ? sentence.en_text.common.id
                : "",
              sentence.zh_text_id
            ])
          ])
        ])
      ];
      return (
        <div>
          <output data-testid="initialized-counts">
            {[
              context.draftMeanings.meaning_groups.length,
              context.draftMeanings.pos.length,
              context.draftMeanings.pos.reduce(
                (sum, pos) => sum + pos.grammar_structures.length,
                0
              ),
              context.draftMeanings.pos.reduce(
                (sum, pos) => sum + pos.meanings.length,
                0
              ),
              context.draftMeanings.pos.reduce(
                (sum, pos) =>
                  sum +
                  pos.meanings.reduce(
                    (meaningSum, meaning) =>
                      meaningSum + meaning.sentences.length,
                    0
                  ),
                0
              )
            ].join("/")}
          </output>
          <output data-testid="initialized-node-ids">
            {nodeIds.join(",")}
          </output>
          <output data-testid="initialized-dirty">
            {String(context.dirtySteps.meanings)}/
            {String(context.hasUnsavedChanges)}
          </output>
          <button
            type="button"
            onClick={() =>
              context.setActiveStep(
                context.activeStep === "forms" ? "meanings" : "forms"
              )
            }
          >
            切换步骤
          </button>
        </div>
      );
    };
    const wizard = (
      <V3WordCreationWizard
        initialWord={initial}
        requests={source}
        renderStep={renderStep}
      />
    );
    const view = render(inRouter(wizard));

    expect(screen.getByTestId("initialized-counts")).toHaveTextContent(
      "1/2/2/2/0"
    );
    expect(screen.getByTestId("initialized-dirty")).toHaveTextContent(
      "false/false"
    );
    const initialIds = screen.getByTestId("initialized-node-ids").textContent;
    // 空词性模板的全部节点；词义那条按 A1 计划铺四行释义位，数目随之上去。
    expect(initialIds?.split(",")).toHaveLength(19);
    expect(new Set(initialIds?.split(",")).size).toBe(19);

    fireEvent.click(screen.getByText("切换步骤"));
    fireEvent.click(screen.getByText("切换步骤"));
    expect(screen.getByTestId("initialized-node-ids")).toHaveTextContent(
      initialIds ?? ""
    );

    view.rerender(inRouter(wizard));
    expect(screen.getByTestId("initialized-node-ids")).toHaveTextContent(
      initialIds ?? ""
    );
  });

  it("returns to a clean state when generated meanings are edited and fully restored", () => {
    const initial = word();
    initial.meanings = { meaning_groups: [], pos: [] };
    let generatedBaseline: DraftMeaningsStepContentWritableV3 | undefined;

    renderWizard(requests(), {
      initialWord: initial,
      renderStep: (context) => {
        generatedBaseline ??= structuredClone(context.draftMeanings);
        return (
          <>
            <output data-testid="generated-template-dirty">
              {String(context.dirtySteps.meanings)}
            </output>
            <button
              onClick={() =>
                context.setDraftMeanings({
                  ...context.draftMeanings,
                  meaning_groups: context.draftMeanings.meaning_groups.map(
                    (group, index) =>
                      index === 0 ? { ...group, name_zh: "临时修改" } : group
                  )
                })
              }
            >
              修改模板
            </button>
            <button
              onClick={() =>
                context.setDraftMeanings(structuredClone(generatedBaseline!))
              }
            >
              还原模板
            </button>
          </>
        );
      }
    });

    expect(screen.getByTestId("generated-template-dirty")).toHaveTextContent(
      "false"
    );
    fireEvent.click(screen.getByText("修改模板"));
    expect(screen.getByTestId("generated-template-dirty")).toHaveTextContent(
      "true"
    );
    fireEvent.click(screen.getByText("还原模板"));
    expect(screen.getByTestId("generated-template-dirty")).toHaveTextContent(
      "false"
    );
  });

  it("adds one native meanings template for a newly added forms POS without rebuilding existing nodes", () => {
    const initial = word();
    initial.meanings = { meaning_groups: [], pos: [] };
    renderWizard(requests(), {
      initialWord: initial,
      renderStep: (context) => (
        <div>
          <output data-testid="pos-template-ids">
            {context.draftMeanings.pos
              .map(
                (pos) =>
                  `${pos.pos_id}:${pos.grammar_structures[0]?.id}:${pos.meanings[0]?.id}:${pos.meanings[0]?.sentences[0]?.id}`
              )
              .join("|")}
          </output>
          <output data-testid="template-dirty-steps">
            {String(context.dirtySteps.forms)}/
            {String(context.dirtySteps.meanings)}
          </output>
          <button
            type="button"
            onClick={() => {
              const next = structuredClone(context.draftForms);
              if (next.pos.length === 1) {
                next.pos.push(
                  formsFixture({ pos_id: "pos-2", pos: "verb" }).pos[0]!
                );
              } else {
                next.pos[0]!.pos = "noun";
              }
              context.setDraftForms(next);
            }}
          >
            更新词形
          </button>
        </div>
      )
    });

    const firstPosTemplate = screen.getByTestId("pos-template-ids").textContent;
    expect(firstPosTemplate).toMatch(new RegExp(`^${UUIDS.pos}:`, "u"));
    expect(screen.getByText("基本词性").parentElement).toHaveTextContent("1");
    expect(screen.getByText("词形变化").parentElement).toHaveTextContent("1");
    expect(screen.getByText("语法结构").parentElement).toHaveTextContent("1");
    expect(screen.getByText("多维词义").parentElement).toHaveTextContent("1");
    expect(screen.getByText("多维例句").parentElement).toHaveTextContent("0");

    fireEvent.click(screen.getByText("更新词形"));
    const withSecondPos = screen.getByTestId("pos-template-ids").textContent;
    expect(withSecondPos?.split("|")).toHaveLength(2);
    expect(withSecondPos?.split("|")[0]).toBe(firstPosTemplate);
    expect(screen.getByTestId("template-dirty-steps")).toHaveTextContent(
      "true/false"
    );
    expect(screen.getByText("基本词性").parentElement).toHaveTextContent("2");
    expect(screen.getByText("语法结构").parentElement).toHaveTextContent("2");
    expect(screen.getByText("多维词义").parentElement).toHaveTextContent("2");
    expect(screen.getByText("多维例句").parentElement).toHaveTextContent("0");

    fireEvent.click(screen.getByText("更新词形"));
    expect(screen.getByTestId("pos-template-ids")).toHaveTextContent(
      withSecondPos ?? ""
    );
  });

  it("initializes a newer empty canonical response once when the current meanings draft is clean", async () => {
    const initial = word();
    const newer = word(2, "newer canonical");
    newer.meanings = { meaning_groups: [], pos: [] };
    const source = requests();
    const renderStep = (context: V3WizardSlotContext) => (
      <output data-testid="newer-canonical-template">
        {context.word.revision}/{context.draftMeanings.meaning_groups.length}/
        {context.draftMeanings.pos.length}/{String(context.dirtySteps.meanings)}
      </output>
    );
    const view = render(
      inRouter(
        <V3WordCreationWizard
          initialWord={initial}
          requests={source}
          renderStep={renderStep}
        />
      )
    );

    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={newer}
          requests={source}
          renderStep={renderStep}
        />
      )
    );

    await waitFor(() =>
      expect(screen.getByTestId("newer-canonical-template")).toHaveTextContent(
        "2/1/1/false"
      )
    );
  });

  // 本地有未保存修改时，详情查询重新拉取（staleTime 0，窗口重新聚焦即触发）送来更新的
  // canonical。本地内容派生自旧版本：不能静默换基线后以新版本号覆盖别处的改动，
  // 要立即提示冲突，由录入者选择保留还是放弃本地修改。
  it("本地词形未保存时收到更新的服务端版本：立即提示冲突，选择前不发写请求", async () => {
    const newer = word(2, "other editor");
    const source = requests();
    const scrollIntoView = vi.fn();
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    onTestFinished(() => {
      Element.prototype.scrollIntoView = originalScrollIntoView;
    });
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <Slot context={context} />
        <button
          type="button"
          onClick={() => void context.actions.previewFormsSaveImpact()}
        >
          保存前影响预览
        </button>
      </>
    );
    const view = renderWizard(source, {
      initialWord: word(1, "centre"),
      renderStep
    });

    fireEvent.click(screen.getByText("编辑"));
    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={newer}
          requests={source}
          renderStep={renderStep}
        />
      )
    );

    expect(await screen.findByText("版本冲突")).toBeInTheDocument();
    expect(
      screen.getByText(
        "词条已在别处保存为第 2 版；你在「词形与发音」的修改尚未保存，本地输入仍已保留。"
      )
    ).toBeInTheDocument();
    expect(screen.getByTestId("revision")).toHaveTextContent("1");
    expect(screen.getByTestId("spelling")).toHaveTextContent("local edit");
    expect(screen.getByTestId("dirty")).toHaveTextContent("true");
    expect(screen.queryByText("有未保存的草稿")).toBeNull();

    fireEvent.click(screen.getByText("保存"));
    fireEvent.click(screen.getByText("保存前影响预览"));
    await act(async () => {});
    expect(source.saveForms).not.toHaveBeenCalled();
    expect(source.impact).not.toHaveBeenCalled();
    // 被拦下的写操作把冲突提示滚回视野。
    expect(scrollIntoView).toHaveBeenCalled();

    // 继续编辑不会让待决的冲突提示消失。
    fireEvent.click(screen.getByText("编辑"));
    expect(screen.getByText("版本冲突")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "保留本地修改" }));
    await waitFor(() =>
      expect(screen.getByTestId("revision")).toHaveTextContent("2")
    );
    fireEvent.click(screen.getByText("保存"));
    await waitFor(() => expect(source.saveForms).toHaveBeenCalledTimes(1));
    const [, savedInput] = vi.mocked(source.saveForms).mock.calls[0]!;
    expect(savedInput.base_revision).toBe(2);
    const savedVariants = expandFormContents(savedInput.content).pos[0]!
      .forms[0]!.regional_variants;
    expect(
      savedVariants.mode === "common" ? savedVariants.common.spelling : ""
    ).toBe("local edit");
  });

  it("本地词义未保存时收到更新的服务端版本：保留本地修改后才以新版本为基线保存", async () => {
    const initial = word(1, "centre");
    const newer = word(2, "centre");
    newer.meanings.meaning_groups[0]!.name_zh = "对方改的区间";
    const localMeanings = toWritableMeanings(initial.meanings);
    localMeanings.meaning_groups[0]!.name_zh = "本地改的区间";
    const source = requests({
      saveMeanings: vi.fn(async () => ({ word: { ...newer, revision: 3 } }))
    });
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <output data-testid="stale-meanings-revision">
          {context.word.revision}
        </output>
        <output data-testid="stale-meanings-local">
          {context.draftMeanings.meaning_groups[0]?.name_zh}
        </output>
        <button
          type="button"
          onClick={() => context.setDraftMeanings(localMeanings)}
        >
          编辑区间
        </button>
        <button
          type="button"
          onClick={() =>
            void context.actions.saveMeanings(context.draftMeanings, "save")
          }
        >
          保存区间
        </button>
      </>
    );
    const view = renderWizard(source, { initialWord: initial, renderStep });

    fireEvent.click(screen.getByText("编辑区间"));
    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={newer}
          requests={source}
          renderStep={renderStep}
        />
      )
    );
    expect(await screen.findByText("版本冲突")).toBeInTheDocument();
    expect(screen.getByTestId("stale-meanings-revision")).toHaveTextContent(
      "1"
    );

    fireEvent.click(screen.getByText("保存区间"));
    await act(async () => {});
    expect(source.saveMeanings).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "保留本地修改" }));
    await waitFor(() =>
      expect(screen.getByTestId("stale-meanings-revision")).toHaveTextContent(
        "2"
      )
    );
    expect(screen.queryByText("版本冲突")).toBeNull();
    expect(screen.getByTestId("stale-meanings-local")).toHaveTextContent(
      "本地改的区间"
    );

    fireEvent.click(screen.getByText("保存区间"));
    await waitFor(() => expect(source.saveMeanings).toHaveBeenCalledTimes(1));
    const [, input] = vi.mocked(source.saveMeanings).mock.calls[0]!;
    expect(input.base_revision).toBe(2);
    expect(input.content.meaning_groups[0]?.name_zh).toBe("本地改的区间");
  });

  it("放弃本地修改后改用服务端最新版本，未保存标记一并清除", async () => {
    const newer = word(2, "other editor");
    const source = requests();
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <Slot context={context} />
        <output data-testid="discard-dirty">
          {String(context.dirtySteps.forms)}
        </output>
      </>
    );
    const view = renderWizard(source, {
      initialWord: word(1, "centre"),
      renderStep
    });

    fireEvent.click(screen.getByText("编辑"));
    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={newer}
          requests={source}
          renderStep={renderStep}
        />
      )
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "放弃本地修改" })
    );
    fireEvent.click(await screen.findByRole("button", { name: "放弃修改" }));

    await waitFor(() =>
      expect(screen.getByTestId("spelling")).toHaveTextContent("other editor")
    );
    expect(screen.getByTestId("revision")).toHaveTextContent("2");
    expect(screen.getByTestId("discard-dirty")).toHaveTextContent("false");
    expect(screen.queryByText("版本冲突")).toBeNull();
    expect(source.saveForms).not.toHaveBeenCalled();
  });

  it("自己的保存在途时刷新先到：不闪冲突提示，保存完成后追平到该版本", async () => {
    let resolveSave!: (value: AdminWordV3Envelope) => void;
    const saved = word(2, "local edit");
    const source = requests({
      saveForms: vi.fn(
        () =>
          new Promise<AdminWordV3Envelope>((resolve) => {
            resolveSave = resolve;
          })
      )
    });
    const renderStep = (context: V3WizardSlotContext) => (
      <Slot context={context} />
    );
    const view = renderWizard(source, {
      initialWord: word(1, "centre"),
      renderStep
    });

    fireEvent.click(screen.getByText("编辑"));
    fireEvent.click(screen.getByText("保存"));
    await waitFor(() => expect(source.saveForms).toHaveBeenCalledTimes(1));
    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={saved}
          requests={source}
          renderStep={renderStep}
        />
      )
    );
    await act(async () => {});
    // 保存还在途：拉到的新版本先暂存，不闪冲突提示。
    expect(screen.queryByText("版本冲突")).toBeNull();
    expect(screen.getByTestId("revision")).toHaveTextContent("1");

    await act(async () => resolveSave({ word: saved }));

    await waitFor(() =>
      expect(screen.getByTestId("revision")).toHaveTextContent("2")
    );
    expect(screen.queryByText("版本冲突")).toBeNull();
    expect(source.saveForms).toHaveBeenCalledTimes(1);
  });

  it("409 刷新并比较取回服务端内容后，放弃本地修改改用该版本", async () => {
    const source = requests({
      saveForms: vi.fn(async () => {
        throw new HttpError(409, "stale", [], "revision_conflict", [], {
          current_revision: 4
        });
      }),
      get: vi.fn(async () => draftEnvelope(4, "server latest"))
    });
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <Slot context={context} />
        <output data-testid="discard-409-dirty">
          {String(context.dirtySteps.forms)}
        </output>
      </>
    );
    renderWizard(source, { renderStep });

    fireEvent.click(screen.getByText("编辑"));
    fireEvent.click(screen.getByText("保存"));
    fireEvent.click(await screen.findByRole("button", { name: "刷新并比较" }));
    await waitFor(() =>
      expect(screen.getByTestId("revision")).toHaveTextContent("4")
    );
    expect(screen.getByTestId("spelling")).toHaveTextContent("local edit");

    fireEvent.click(screen.getByRole("button", { name: "放弃本地修改" }));
    fireEvent.click(await screen.findByRole("button", { name: "放弃修改" }));

    await waitFor(() =>
      expect(screen.getByTestId("spelling")).toHaveTextContent("server latest")
    );
    expect(screen.getByTestId("discard-409-dirty")).toHaveTextContent("false");
    expect(screen.queryByText("版本冲突")).toBeNull();
    expect(source.saveForms).toHaveBeenCalledTimes(1);
  });

  it("被新输入取代的自己的保存写出新版本后，刷新拉到它不提示冲突，保留本地输入换基线", async () => {
    let resolveSave!: (value: AdminWordV3Envelope) => void;
    const ownSaved = word(2, "local edit");
    const source = requests({
      saveForms: vi.fn(
        () =>
          new Promise<AdminWordV3Envelope>((resolve) => {
            resolveSave = resolve;
          })
      )
    });
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <Slot context={context} />
        <button
          type="button"
          onClick={() => {
            const next = structuredClone(context.draftForms);
            const variants = next.pos[0]!.forms[0]!.regional_variants;
            if (variants.mode === "common") {
              variants.common.spelling = "later edit";
            }
            context.setDraftForms(next);
          }}
        >
          继续输入
        </button>
      </>
    );
    const view = renderWizard(source, {
      initialWord: word(1, "centre"),
      renderStep
    });

    fireEvent.click(screen.getByText("编辑"));
    fireEvent.click(screen.getByText("保存"));
    await waitFor(() => expect(source.saveForms).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByText("继续输入"));
    await act(async () => resolveSave({ word: ownSaved }));
    expect(screen.getByTestId("revision")).toHaveTextContent("1");

    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={ownSaved}
          requests={source}
          renderStep={renderStep}
        />
      )
    );

    await waitFor(() =>
      expect(screen.getByTestId("revision")).toHaveTextContent("2")
    );
    expect(screen.queryByText("版本冲突")).toBeNull();
    expect(screen.getByTestId("spelling")).toHaveTextContent("later edit");
    expect(screen.getByTestId("dirty")).toHaveTextContent("true");
  });

  it("待决期间撤回本地修改、已无未保存输入时直接采用新版本", async () => {
    const newer = word(2, "other editor");
    const source = requests();
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <Slot context={context} />
        <button
          type="button"
          onClick={() => {
            const next = structuredClone(context.draftForms);
            const variants = next.pos[0]!.forms[0]!.regional_variants;
            if (variants.mode === "common") variants.common.spelling = "centre";
            context.setDraftForms(next);
          }}
        >
          撤回修改
        </button>
      </>
    );
    const view = renderWizard(source, {
      initialWord: word(1, "centre"),
      renderStep
    });

    fireEvent.click(screen.getByText("编辑"));
    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={newer}
          requests={source}
          renderStep={renderStep}
        />
      )
    );
    expect(await screen.findByText("版本冲突")).toBeInTheDocument();

    fireEvent.click(screen.getByText("撤回修改"));

    await waitFor(() =>
      expect(screen.getByTestId("spelling")).toHaveTextContent("other editor")
    );
    expect(screen.getByTestId("revision")).toHaveTextContent("2");
    expect(screen.queryByText("版本冲突")).toBeNull();
    expect(source.saveForms).not.toHaveBeenCalled();
  });

  it("待决期间又拉到更新的版本：提示改为最新版本，保留后以它为基线", async () => {
    const source = requests();
    const renderStep = (context: V3WizardSlotContext) => (
      <Slot context={context} />
    );
    const view = renderWizard(source, {
      initialWord: word(1, "centre"),
      renderStep
    });
    const rerenderWith = (initialWord: AdminWordV3) =>
      view.rerender(
        inRouter(
          <V3WordCreationWizard
            initialWord={initialWord}
            requests={source}
            renderStep={renderStep}
          />
        )
      );

    fireEvent.click(screen.getByText("编辑"));
    rerenderWith(word(2, "second"));
    expect(
      await screen.findByText(/已在别处保存为第 2 版/)
    ).toBeInTheDocument();
    rerenderWith(word(3, "third"));
    expect(
      await screen.findByText(/已在别处保存为第 3 版/)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "保留本地修改" }));
    await waitFor(() =>
      expect(screen.getByTestId("revision")).toHaveTextContent("3")
    );
    expect(screen.getByTestId("spelling")).toHaveTextContent("local edit");
  });

  it("发布对账未完成时选择保留本地修改，保存后仍能再次发布", async () => {
    const publish = vi
      .fn<V3WordRequests["publish"]>()
      .mockRejectedValueOnce(
        new HttpError(409, "stale", [], "revision_conflict")
      )
      .mockResolvedValueOnce(envelope(7, "published"));
    const source = requests({
      publish,
      get: vi.fn(() => new Promise<AdminWordDraftV3Envelope>(() => {})),
      saveForms: vi.fn(async (_wordId, input) => ({
        word: { ...word(6, "local edit"), forms: input.content }
      }))
    });
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <Slot context={context} />
        <output data-testid="publish-dirty">
          {String(context.dirtySteps.forms)}
        </output>
        <button type="button" onClick={() => void context.actions.publish()}>
          发布一次
        </button>
      </>
    );
    const view = renderWizard(source, { initialWord: word(), renderStep });

    fireEvent.click(screen.getByText("发布一次"));
    await waitFor(() => expect(source.get).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByText("编辑"));
    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={word(5, "other editor")}
          requests={source}
          renderStep={renderStep}
        />
      )
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "保留本地修改" })
    );
    await waitFor(() =>
      expect(screen.getByTestId("revision")).toHaveTextContent("5")
    );

    fireEvent.click(screen.getByText("保存"));
    await waitFor(() =>
      expect(screen.getByTestId("publish-dirty")).toHaveTextContent("false")
    );
    fireEvent.click(screen.getByText("发布一次"));

    await waitFor(() => expect(publish).toHaveBeenCalledTimes(2));
  });

  it("发布对账重试时本地有未保存输入：不静默换基线，挂起对账拿到的最新版本", async () => {
    let resolveFirstGet!: (value: AdminWordDraftV3Envelope) => void;
    const get = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<AdminWordDraftV3Envelope>((resolve) => {
            resolveFirstGet = resolve;
          })
      )
      .mockResolvedValueOnce(draftEnvelope(4, "reconciled latest"));
    const publish = vi
      .fn<V3WordRequests["publish"]>()
      .mockRejectedValueOnce(
        new HttpError(409, "stale", [], "revision_conflict")
      );
    const source = requests({ get, publish });
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <Slot context={context} />
        <button type="button" onClick={() => void context.actions.publish()}>
          发布一次
        </button>
      </>
    );
    renderWizard(source, { initialWord: word(), renderStep });

    fireEvent.click(screen.getByText("发布一次"));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByText("编辑"));
    await act(async () =>
      resolveFirstGet(draftEnvelope(3, "stale reconciliation"))
    );
    fireEvent.click((await screen.findByText(/^重\s*试$/u)).closest("button")!);

    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByText(
        "词条已在别处保存为第 4 版；你在「词形与发音」的修改尚未保存，本地输入仍已保留。"
      )
    ).toBeInTheDocument();
    expect(screen.getByTestId("revision")).toHaveTextContent("1");
    expect(screen.getByTestId("spelling")).toHaveTextContent("local edit");
    expect(source.saveForms).not.toHaveBeenCalled();
  });

  it("未完成例句确认期间收到新版本：确认后不再发出词义保存", async () => {
    const initialWord = word();
    initialWord.completed_steps = ["basics", "forms"];
    initialWord.max_reachable_step = "meanings";
    const newer = word(2, "centre");
    newer.completed_steps = ["basics", "forms"];
    newer.max_reachable_step = "meanings";
    const localMeanings = toWritableMeanings(initialWord.meanings);
    localMeanings.meaning_groups[0]!.name_zh = "本地改的区间";
    let resolveGuard!: (value: boolean) => void;
    const guard = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveGuard = resolve;
        })
    );
    const source = requests();
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <button
          type="button"
          onClick={() => {
            context.setDraftMeanings(localMeanings);
            context.registerSentenceLeaveGuard?.(guard);
          }}
        >
          准备确认
        </button>
        <button
          type="button"
          onClick={() =>
            void context.actions.saveMeanings(context.draftMeanings, "complete")
          }
        >
          完成词义
        </button>
      </>
    );
    const view = renderWizard(source, {
      initialWord,
      initialStep: "meanings",
      renderStep
    });

    fireEvent.click(screen.getByText("准备确认"));
    fireEvent.click(screen.getByText("完成词义"));
    await waitFor(() => expect(guard).toHaveBeenCalledOnce());
    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={newer}
          requests={source}
          renderStep={renderStep}
        />
      )
    );
    expect(await screen.findByText("版本冲突")).toBeInTheDocument();

    await act(async () => resolveGuard(true));

    expect(source.saveMeanings).not.toHaveBeenCalled();
    expect(source.saveForms).not.toHaveBeenCalled();
  });

  it("只有词义未保存时保留本地修改，本地词义按最新词形对齐词性", async () => {
    const initial = word(1, "centre");
    const newer = word(2, "centre");
    const addedPos = formsFixture({ pos_id: "pos-added", pos: "verb" }).pos[0]!;
    newer.forms = { ...newer.forms, pos: [...newer.forms.pos, addedPos] };
    const localMeanings = toWritableMeanings(initial.meanings);
    localMeanings.meaning_groups[0]!.name_zh = "本地改的区间";
    const source = requests();
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <output data-testid="aligned-pos">
          {context.draftMeanings.pos.map((pos) => pos.pos_id).join(",")}
        </output>
        <output data-testid="aligned-group">
          {context.draftMeanings.meaning_groups[0]?.name_zh}
        </output>
        <button
          type="button"
          onClick={() => context.setDraftMeanings(localMeanings)}
        >
          编辑区间
        </button>
      </>
    );
    const view = renderWizard(source, { initialWord: initial, renderStep });

    fireEvent.click(screen.getByText("编辑区间"));
    expect(screen.getByTestId("aligned-pos")).not.toHaveTextContent(
      "pos-added"
    );
    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={newer}
          requests={source}
          renderStep={renderStep}
        />
      )
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "保留本地修改" })
    );

    await waitFor(() =>
      expect(screen.getByTestId("aligned-pos")).toHaveTextContent("pos-added")
    );
    expect(screen.getByTestId("aligned-group")).toHaveTextContent(
      "本地改的区间"
    );
  });

  it("词义保存先补存词形期间收到别处的新版本：词形存完后不再发出词义保存", async () => {
    let resolveForms!: (value: AdminWordV3Envelope) => void;
    const initial = word(1, "centre");
    const localMeanings = bindFirstMeaning(
      toWritableMeanings(initial.meanings)
    );
    localMeanings.meaning_groups[0]!.name_zh = "本地改的区间";
    const source = requests({
      saveForms: vi.fn(
        () =>
          new Promise<AdminWordV3Envelope>((resolve) => {
            resolveForms = resolve;
          })
      )
    });
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <button
          type="button"
          onClick={() => context.setDraftForms(editedDedicatedForms(context))}
        >
          编辑词形
        </button>
        <button
          type="button"
          onClick={() => context.setDraftMeanings(localMeanings)}
        >
          编辑区间
        </button>
        <button
          type="button"
          onClick={() =>
            void context.actions.saveMeanings(context.draftMeanings, "save")
          }
        >
          保存词义
        </button>
      </>
    );
    const view = renderWizard(source, { initialWord: initial, renderStep });

    fireEvent.click(screen.getByText("编辑词形"));
    fireEvent.click(screen.getByText("编辑区间"));
    fireEvent.click(screen.getByText("保存词义"));
    await waitFor(() => expect(source.saveForms).toHaveBeenCalledTimes(1));
    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={word(3, "other editor")}
          requests={source}
          renderStep={renderStep}
        />
      )
    );
    const [, formsInput] = vi.mocked(source.saveForms).mock.calls[0]!;
    await act(async () =>
      resolveForms({
        word: { ...word(2, "local edit"), forms: formsInput.content }
      })
    );

    expect(await screen.findByText("版本冲突")).toBeInTheDocument();
    expect(source.saveMeanings).not.toHaveBeenCalled();
  });

  it("完成词义时先补存词形，期间收到的新版本已整体替换会话：不再按旧会话发出词义保存", async () => {
    let resolveForms!: (value: AdminWordV3Envelope) => void;
    const source = requests({
      saveForms: vi.fn(
        () =>
          new Promise<AdminWordV3Envelope>((resolve) => {
            resolveForms = resolve;
          })
      )
    });
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <output data-testid="replaced-revision">{context.word.revision}</output>
        <button
          type="button"
          onClick={() =>
            void context.actions.saveMeanings(context.draftMeanings, "complete")
          }
        >
          完成词义
        </button>
      </>
    );
    const view = renderWizard(source, {
      initialWord: word(1, "centre"),
      renderStep
    });

    fireEvent.click(screen.getByText("完成词义"));
    await waitFor(() => expect(source.saveForms).toHaveBeenCalledTimes(1));
    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={word(3, "other editor")}
          requests={source}
          renderStep={renderStep}
        />
      )
    );
    await act(async () => resolveForms(envelope(2, "centre")));

    await waitFor(() =>
      expect(screen.getByTestId("replaced-revision")).toHaveTextContent("3")
    );
    expect(source.saveMeanings).not.toHaveBeenCalled();
  });

  it("只有生命周期变化、内容版本号不变时不提示冲突，保存沿用原基线", async () => {
    const lifecycleOnly = word(1, "centre");
    lifecycleOnly.lifecycle_revision = 2;
    const source = requests();
    const renderStep = (context: V3WizardSlotContext) => (
      <Slot context={context} />
    );
    const view = renderWizard(source, {
      initialWord: word(1, "centre"),
      renderStep
    });

    fireEvent.click(screen.getByText("编辑"));
    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={lifecycleOnly}
          requests={source}
          renderStep={renderStep}
        />
      )
    );
    await act(async () => {});
    expect(screen.queryByText("版本冲突")).toBeNull();
    expect(screen.getByTestId("spelling")).toHaveTextContent("local edit");

    fireEvent.click(screen.getByText("保存"));
    await waitFor(() => expect(source.saveForms).toHaveBeenCalledTimes(1));
    expect(vi.mocked(source.saveForms).mock.calls[0]![1].base_revision).toBe(1);
  });

  it("enters Step 3 with editable default content and none of the manual-start empty states", () => {
    const initial = word();
    initial.meanings = { meaning_groups: [], pos: [] };
    renderWizard(requests(), {
      initialWord: initial,
      initialStep: "meanings",
      renderStep: (context) => (
        <V3MeaningsAndExamplesStep
          activePosId={context.activePosId}
          forms={context.draftForms}
          issues={context.issues}
          onActivePosChange={context.setActivePosId}
          onChange={context.setDraftMeanings}
          value={context.draftMeanings}
          wordId={context.word.id}
        />
      )
    });

    expect(screen.getByLabelText("语义区间 1 中文")).toBeVisible();
    expect(
      screen
        .getByLabelText("释义 1 所属语义区间")
        .closest(".ui-select")
        ?.textContent?.trim()
    ).toBe("请选择语义区间");
    expect(screen.getAllByText("语法结构").length).toBeGreaterThan(0);
    expect(screen.getByText("多维释义")).toBeVisible();
    expect(screen.getAllByText("多维例句").length).toBeGreaterThan(0);
    expect(screen.queryByText(/暂无语义区间/u)).toBeNull();
    expect(screen.queryByText("当前词性还没有词义内容")).toBeNull();
    expect(screen.queryByText("开始录入词义")).toBeNull();
  }, 20_000);

  it("用 GET 的退役节点播种并保留 variant 身份账本", () => {
    const retiredUk = "00000000-0000-4000-8000-000000000901";
    const retiredUs = "00000000-0000-4000-8000-000000000902";
    renderWizard(requests(), {
      retiredStableNodes: [
        {
          id: retiredUk,
          node_role: "uk_variant",
          parent_node_id: UUIDS.form,
          retired_at: "2026-08-27T00:00:00Z"
        },
        {
          id: retiredUs,
          node_role: "us_variant",
          parent_node_id: UUIDS.form,
          retired_at: "2026-08-27T00:00:01Z"
        }
      ],
      renderStep: (context) => (
        <output data-testid="stable-variant-ids">
          {[
            context.stableVariantIds(UUIDS.form, "common_variant"),
            context.stableVariantIds(UUIDS.form, "uk_variant"),
            context.stableVariantIds(UUIDS.form, "us_variant")
          ].join(":")}
        </output>
      )
    });

    expect(screen.getByTestId("stable-variant-ids")).toHaveTextContent(
      `${UUIDS.common_variant}:${retiredUk}:${retiredUs}`
    );
  });

  it("publishes with a compatible idempotency key when HTTP lacks randomUUID", async () => {
    const getRandomValues = vi.fn((bytes: Uint8Array) => {
      bytes.fill(0xff);
      return bytes;
    });
    vi.stubGlobal("crypto", { getRandomValues });
    const publish = vi.fn(async () => envelope(2, "published over HTTP"));

    try {
      renderWizard(requests({ publish }), {
        renderStep: (context) => (
          <button type="button" onClick={() => void context.actions.publish()}>
            HTTP 发布
          </button>
        )
      });

      fireEvent.click(screen.getByText("HTTP 发布"));
      await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
      expect(publish).toHaveBeenCalledWith(
        "word-1",
        "ffffffff-ffff-4fff-bfff-ffffffffffff",
        {
          schema_version: 3 as const,
          base_revision: 1
        }
      );
      expect(getRandomValues).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("applies save, prepare, and publish canonicals after StrictMode replays lifecycle effects", async () => {
    const strictWord = (revision: number, spelling: string): AdminWordV3 => {
      const value = word(revision, spelling);
      value.capabilities.publication = { mode: "native" };
      value.completed_steps = ["basics", "forms", "meanings"];
      value.max_reachable_step = "preview";
      return value;
    };
    const savedWord = strictWord(2, "strict saved");
    const publishedWord = {
      ...strictWord(3, "strict published"),
      status: "published" as const,
      published_revision: 3,
      published_at: "2026-08-25T00:30:00Z",
      has_unpublished_changes: false
    };
    const saveForms = vi.fn(async () => ({ word: savedWord }));
    const validate = vi.fn(async () => ({
      schema_version: 3 as const,
      validated_revision: 2,
      valid: true,
      issues: []
    }));
    const impact = vi.fn(async () => ({
      schema_version: 3 as const,
      base_revision: 2,
      requires_confirmation: false,
      affected: []
    }));
    const publish = vi.fn(async () => ({ word: publishedWord }));
    const source = requests({ saveForms, validate, impact, publish });
    const onWordChange = vi.fn();
    render(
      inRouter(
        <StrictMode>
          <V3WordCreationWizard
            initialWord={strictWord(1, "centre")}
            requests={source}
            idempotencyKeyFactory={() => "strict-publish-key"}
            onWordChange={onWordChange}
            renderStep={(context) => (
              <>
                <output data-testid="strict-wizard-revision">
                  {context.word.revision}
                </output>
                <output data-testid="strict-wizard-spelling">
                  {spellingOf(context)}
                </output>
                <output data-testid="strict-wizard-status">
                  {context.word.status}
                </output>
                <output data-testid="strict-wizard-validation">
                  {context.validation?.validated_revision ?? "none"}
                </output>
                <output data-testid="strict-wizard-impact">
                  {context.impact?.base_revision ?? "none"}
                </output>
                <button
                  type="button"
                  onClick={() => void context.actions.saveForms("save")}
                >
                  StrictMode 保存
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void context.actions.validate().then((validation) => {
                      if (validation?.valid) {
                        return context.actions.previewFormsImpact();
                      }
                    });
                  }}
                >
                  StrictMode 检查发布条件
                </button>
                <button
                  type="button"
                  disabled={!context.validation?.valid || !context.impact}
                  onClick={() => void context.actions.publish()}
                >
                  StrictMode 发布
                </button>
              </>
            )}
          />
        </StrictMode>
      )
    );

    fireEvent.click(screen.getByText("StrictMode 保存"));
    await waitFor(() =>
      expect(screen.getByTestId("strict-wizard-revision")).toHaveTextContent(
        "2"
      )
    );
    expect(screen.getByTestId("strict-wizard-spelling")).toHaveTextContent(
      "strict saved"
    );
    expect(saveForms).toHaveBeenCalledTimes(1);
    expect(saveForms).toHaveBeenCalledWith(
      "word-1",
      expect.objectContaining({
        schema_version: 3 as const,
        base_revision: 1,
        intent: "save"
      })
    );

    fireEvent.click(screen.getByText("StrictMode 检查发布条件"));
    await waitFor(() =>
      expect(screen.getByTestId("strict-wizard-validation")).toHaveTextContent(
        "2"
      )
    );
    await waitFor(() =>
      expect(screen.getByTestId("strict-wizard-impact")).toHaveTextContent("2")
    );
    expect(validate).toHaveBeenCalledWith("word-1", {
      schema_version: 3,
      base_revision: 2
    });
    expect(impact).toHaveBeenCalledWith("word-1", {
      schema_version: 3,
      base_revision: 2,
      content: savedWord.forms
    });
    expect(impact).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByText("StrictMode 发布"));
    await waitFor(() =>
      expect(screen.getByTestId("strict-wizard-revision")).toHaveTextContent(
        "3"
      )
    );
    expect(screen.getByTestId("strict-wizard-spelling")).toHaveTextContent(
      "strict published"
    );
    expect(screen.getByTestId("strict-wizard-status")).toHaveTextContent(
      "published"
    );
    expect(publish).toHaveBeenCalledWith("word-1", "strict-publish-key", {
      schema_version: 3,
      base_revision: 2
    });
    expect(publish).toHaveBeenCalledTimes(1);
    expect(onWordChange).toHaveBeenLastCalledWith(publishedWord);
  });

  it("replaces local forms and revision with the canonical save response", async () => {
    const source = requests({
      saveForms: vi.fn(async () => envelope(7, "server normalized"))
    });
    const onWordChange = vi.fn();
    renderWizard(source, { onWordChange });
    const stableSpellingNode = screen.getByTestId("spelling");

    fireEvent.click(screen.getByText("编辑"));
    fireEvent.click(screen.getByText("保存"));

    await waitFor(() =>
      expect(screen.getByTestId("revision")).toHaveTextContent("7")
    );
    expect(screen.getByTestId("spelling")).toHaveTextContent(
      "server normalized"
    );
    expect(screen.getByTestId("spelling")).toBe(stableSpellingNode);
    expect(onWordChange).toHaveBeenCalledWith(
      expect.objectContaining({ revision: 7 })
    );
  });

  it("refreshes a 409 conflict for comparison without losing local input", async () => {
    const source = requests({
      saveForms: vi.fn(async () => {
        throw new HttpError(409, "stale", [], "revision_conflict", [], {
          current_revision: 4
        });
      }),
      get: vi.fn(async () => draftEnvelope(4, "server latest"))
    });
    renderWizard(source);

    fireEvent.click(screen.getByText("编辑"));
    expect(screen.getByTestId("dirty")).toHaveTextContent("true");
    fireEvent.click(screen.getByText("保存"));
    expect(await screen.findByText("版本冲突")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "刷新并比较" }));

    await waitFor(() =>
      expect(screen.getByTestId("revision")).toHaveTextContent("4")
    );
    expect(screen.getByTestId("spelling")).toHaveTextContent("local edit");
    expect(screen.getByTestId("revision")).toHaveTextContent("4");
    expect(screen.getByTestId("dirty")).toHaveTextContent("true");
    const comparison = screen.getByRole("region", { name: "草稿差异" });
    expect(comparison).toHaveTextContent("server latest");
    expect(comparison).toHaveTextContent("local edit");
  });

  it("词形影响预览的版本冲突可以刷新比较并保留两步草稿后重试", async () => {
    const impact = vi
      .fn<V3WordRequests["impact"]>()
      .mockRejectedValueOnce(
        new HttpError(409, "stale", [], "revision_conflict")
      )
      .mockResolvedValue({
        schema_version: 3,
        base_revision: 4,
        requires_confirmation: false,
        affected: []
      });
    const source = requests({
      impact,
      get: vi.fn(async () => draftEnvelope(4, "server latest"))
    });
    renderWizard(source, {
      renderStep: (context) => (
        <>
          <output data-testid="impact-conflict-revision">
            {context.word.revision}
          </output>
          <output data-testid="impact-conflict-form">
            {spellingOf(context)}
          </output>
          <output data-testid="impact-conflict-meaning">
            {context.draftMeanings.meaning_groups[0]?.name_zh}
          </output>
          <button
            onClick={() => {
              context.setDraftForms(editedForms(context));
              const meanings = structuredClone(context.draftMeanings);
              meanings.meaning_groups[0]!.name_zh = "本地词义";
              context.setDraftMeanings(meanings);
            }}
          >
            编辑影响预览草稿
          </button>
          <button onClick={() => void context.actions.previewFormsSaveImpact()}>
            预览保存影响
          </button>
        </>
      )
    });
    fireEvent.click(screen.getByText("编辑影响预览草稿"));
    fireEvent.click(screen.getByText("预览保存影响"));
    fireEvent.click(await screen.findByRole("button", { name: "刷新并比较" }));
    await waitFor(() =>
      expect(screen.getByTestId("impact-conflict-revision")).toHaveTextContent(
        "4"
      )
    );
    expect(screen.getByTestId("impact-conflict-form")).toHaveTextContent(
      "local edit"
    );
    expect(screen.getByTestId("impact-conflict-meaning")).toHaveTextContent(
      "本地词义"
    );
    expect(screen.getByRole("region", { name: "草稿差异" })).toHaveTextContent(
      "server latest"
    );
    fireEvent.click(screen.getByText("预览保存影响"));
    await waitFor(() => expect(impact).toHaveBeenCalledTimes(2));
    expect(impact.mock.calls.map(([, input]) => input.base_revision)).toEqual([
      1, 4
    ]);
  });

  it("比较请求在途期间的继续输入不会被旧的失败请求覆盖", async () => {
    let resolve!: (value: ReturnType<typeof draftEnvelope>) => void;
    const response = new Promise<ReturnType<typeof draftEnvelope>>((done) => {
      resolve = done;
    });
    const source = requests({
      saveForms: vi
        .fn()
        .mockRejectedValue(
          new HttpError(409, "stale", [], "revision_conflict")
        ),
      get: vi.fn(() => response)
    });
    renderWizard(source, {
      renderStep: (context) => (
        <>
          <Slot context={context} />
          <button
            onClick={() => {
              const next = editedForms(context);
              const variant = next.pos[0]!.forms[0]!.regional_variants;
              if (variant.mode === "common")
                variant.common.spelling = "newer local input";
              context.setDraftForms(next);
            }}
          >
            继续输入
          </button>
        </>
      )
    });
    fireEvent.click(screen.getByText("编辑"));
    fireEvent.click(screen.getByText("保存"));
    fireEvent.click(await screen.findByRole("button", { name: "刷新并比较" }));
    fireEvent.click(screen.getByText("继续输入"));
    await act(async () => resolve(draftEnvelope(4, "server latest")));
    expect(screen.getByTestId("spelling")).toHaveTextContent(
      "newer local input"
    );
    expect(screen.getByTestId("revision")).toHaveTextContent("1");
    expect(screen.queryByRole("region", { name: "草稿差异" })).toBeNull();
  });

  it("refreshes a meanings 409 after forms save without losing the writable meanings draft", async () => {
    const localMeanings: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [
        { id: "local-group", name_zh: "本地释义", name_en: "Local" }
      ],
      pos: []
    };
    const latest = word(4, "server latest");
    latest.meanings = {
      meaning_groups: [
        { id: "server-group", name_zh: "服务端释义", name_en: "Server" }
      ],
      pos: []
    };
    const source = requests({
      saveForms: vi.fn(async (_wordId, input) => ({
        word: { ...word(2, "local edit"), forms: input.content }
      })),
      saveMeanings: vi.fn(async () => {
        throw new HttpError(409, "stale", [], "revision_conflict", [], {
          current_revision: 4
        });
      }),
      get: vi.fn(async () => ({ word: latest, retired_stable_nodes: [] }))
    });
    renderWizard(source, {
      renderStep: (context) => (
        <>
          <output data-testid="meanings-conflict-revision">
            {context.word.revision}
          </output>
          <output data-testid="meanings-conflict-local">
            {context.draftMeanings.meaning_groups[0]?.name_zh ?? "none"}
          </output>
          <output data-testid="meanings-conflict-forms">
            {spellingOf(context)}
          </output>
          <button
            type="button"
            onClick={() => context.setDraftForms(editedDedicatedForms(context))}
          >
            同时编辑词形
          </button>
          <button
            type="button"
            onClick={() =>
              context.setDraftMeanings(bindFirstMeaning(localMeanings))
            }
          >
            编辑释义
          </button>
          <button
            type="button"
            onClick={() =>
              void context.actions.saveMeanings(context.draftMeanings, "save")
            }
          >
            保存释义
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("同时编辑词形"));
    fireEvent.click(screen.getByText("编辑释义"));
    fireEvent.click(screen.getByText("保存释义"));
    expect(await screen.findByText("版本冲突")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "刷新并比较" }));

    await waitFor(() =>
      expect(
        screen.getByTestId("meanings-conflict-revision")
      ).toHaveTextContent("4")
    );
    expect(screen.getByTestId("meanings-conflict-revision")).toHaveTextContent(
      "4"
    );
    expect(screen.getByTestId("meanings-conflict-local")).toHaveTextContent(
      "本地释义"
    );
    expect(screen.getByTestId("meanings-conflict-forms")).toHaveTextContent(
      "server latest"
    );
    expect(source.saveForms).toHaveBeenCalledTimes(1);
    expect(vi.mocked(source.saveForms).mock.calls[0]![1]).toMatchObject({
      base_revision: 1,
      intent: "save"
    });
    expect(vi.mocked(source.saveMeanings).mock.calls[0]![1].base_revision).toBe(
      2
    );
    expect(screen.getByText("词义与例句冲突")).toBeInTheDocument();
    expect(screen.queryByText(/词形与发音、词义与例句/)).toBeNull();
  });

  it("保存草稿时不把空关联词行发给后端", async () => {
    const source = requests({
      saveMeanings: vi.fn(async () => ({ word: word(2, "saved") }))
    });
    renderWizard(source, {
      initialStep: "meanings",
      renderStep: (context) => (
        <button
          type="button"
          onClick={() => {
            const next = structuredClone(context.draftMeanings);
            next.pos[0]!.meanings[0]!.relations = [
              // 点了「添加派生词」还没填：库里存不下，发出去整次保存会 422
              { id: "blank", relation: "derivative", score: "0.00" },
              {
                id: "text",
                relation: "synonym",
                score: "10.00",
                pending_target_headword: "job-huntird"
              }
            ];
            context.setDraftMeanings(next);
            void context.actions.saveMeanings(next, "save");
          }}
        >
          保存带空行的草稿
        </button>
      )
    });

    fireEvent.click(screen.getByText("保存带空行的草稿"));
    await waitFor(() => expect(source.saveMeanings).toHaveBeenCalled());
    const sent = vi.mocked(source.saveMeanings).mock.calls[0]![1].content;
    expect(
      sent.pos[0]!.meanings[0]!.relations.map((relation) => relation.id)
    ).toEqual(["text"]);
  });

  it("retries a failed meanings conflict refresh while preserving local input", async () => {
    const localMeanings: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [
        { id: "local-group", name_zh: "重试仍保留", name_en: "Retry" }
      ],
      pos: []
    };
    const get = vi
      .fn()
      .mockRejectedValueOnce(new HttpError(500, "get failed"))
      .mockResolvedValueOnce(draftEnvelope(5, "server after retry"));
    renderWizard(
      requests({
        saveMeanings: vi.fn(async () => {
          throw new HttpError(409, "stale", [], "revision_conflict");
        }),
        get
      }),
      {
        renderStep: (context) => (
          <>
            <output data-testid="meanings-retry-revision">
              {context.word.revision}
            </output>
            <output data-testid="meanings-retry-local">
              {context.draftMeanings.meaning_groups[0]?.name_zh ?? "none"}
            </output>
            <button
              type="button"
              onClick={() => context.setDraftMeanings(localMeanings)}
            >
              编辑重试释义
            </button>
            <button
              type="button"
              onClick={() =>
                void context.actions.saveMeanings(context.draftMeanings, "save")
              }
            >
              保存重试释义
            </button>
          </>
        )
      }
    );

    fireEvent.click(screen.getByText("编辑重试释义"));
    fireEvent.click(screen.getByText("保存重试释义"));
    fireEvent.click(await screen.findByRole("button", { name: "刷新并比较" }));
    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();
    expect(screen.getByTestId("meanings-retry-local")).toHaveTextContent(
      "重试仍保留"
    );
    const retryButton = screen.getByText(/^重\s*试$/u).closest("button")!;
    await waitFor(() => expect(retryButton).not.toHaveClass("ui-btn-loading"));
    fireEvent.click(retryButton);

    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    await waitFor(
      () =>
        expect(screen.getByTestId("meanings-retry-revision")).toHaveTextContent(
          "5"
        ),
      { timeout: 3000 }
    );
    expect(screen.getByTestId("meanings-retry-local")).toHaveTextContent(
      "重试仍保留"
    );
    expect(get).toHaveBeenCalledTimes(2);
  }, 15_000);

  it("ignores a meanings conflict refresh superseded by a newer local edit", async () => {
    let resolveGet!: (value: AdminWordDraftV3Envelope) => void;
    const get = vi.fn(
      () =>
        new Promise<AdminWordDraftV3Envelope>((resolve) => {
          resolveGet = resolve;
        })
    );
    const firstDraft: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [
        { id: "first-group", name_zh: "第一次编辑", name_en: "First" }
      ],
      pos: []
    };
    const latestDraft: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [
        { id: "latest-group", name_zh: "刷新中再编辑", name_en: "Latest" }
      ],
      pos: []
    };
    renderWizard(
      requests({
        saveMeanings: vi.fn(async () => {
          throw new HttpError(409, "stale", [], "revision_conflict");
        }),
        get
      }),
      {
        renderStep: (context) => (
          <>
            <output data-testid="meanings-stale-revision">
              {context.word.revision}
            </output>
            <output data-testid="meanings-stale-local">
              {context.draftMeanings.meaning_groups[0]?.name_zh ?? "none"}
            </output>
            <button
              type="button"
              onClick={() => context.setDraftMeanings(firstDraft)}
            >
              第一次编辑释义
            </button>
            <button
              type="button"
              onClick={() => context.setDraftMeanings(latestDraft)}
            >
              刷新中编辑释义
            </button>
            <button
              type="button"
              onClick={() =>
                void context.actions.saveMeanings(context.draftMeanings, "save")
              }
            >
              保存冲突释义
            </button>
          </>
        )
      }
    );

    fireEvent.click(screen.getByText("第一次编辑释义"));
    fireEvent.click(screen.getByText("保存冲突释义"));
    fireEvent.click(await screen.findByRole("button", { name: "刷新并比较" }));
    fireEvent.click(screen.getByText("刷新中编辑释义"));
    await act(async () => resolveGet(draftEnvelope(6, "stale server")));

    expect(screen.getByTestId("meanings-stale-revision")).toHaveTextContent(
      "1"
    );
    expect(screen.getByTestId("meanings-stale-local")).toHaveTextContent(
      "刷新中再编辑"
    );
    expect(screen.queryByText("版本冲突")).toBeNull();
  });

  it("routes a publication-check issue through POS, group, form, variant, pronunciation and focus", async () => {
    const issue = validationIssue();
    const calls: string[] = [];
    const navigationAdapter = {
      expandGroup: vi.fn(async () => {
        calls.push("group");
      }),
      revealForm: vi.fn(async () => {
        calls.push("form");
      }),
      revealVariant: vi.fn(async () => {
        calls.push("variant");
      }),
      revealPronunciation: vi.fn(async () => {
        calls.push("pronunciation");
      }),
      focusField: vi.fn(async () => {
        calls.push("focus");
      })
    };
    const source = requests({
      validate: vi.fn(async () => ({
        schema_version: 3 as const,
        validated_revision: 1,
        valid: false,
        issues: [issue]
      }))
    });
    renderWizard(source, { navigationAdapter });

    fireEvent.click(screen.getByText("检查发布条件"));

    await waitFor(() =>
      expect(screen.getByTestId("publication-issues")).toHaveTextContent(
        "node_binding_unknown"
      )
    );
    fireEvent.click(screen.getByText("定位首个发布问题"));
    await waitFor(() =>
      expect(calls).toEqual([
        "group",
        "form",
        "variant",
        "pronunciation",
        "focus"
      ])
    );
    expect(screen.getByTestId("active-pos")).toHaveTextContent("pos-2");
    expect(screen.getByTestId("publication-issues")).toHaveTextContent(
      "node_binding_unknown"
    );
  });

  it("activates a non-current T4 POS tab and focuses its exact pronunciation field", async () => {
    const secondForm = commonFormFixture({
      id: UUIDS.form_2,
      variant_id: UUIDS.common_variant_2,
      pronunciations: [
        pronunciationFixture({ id: UUIDS.pronunciation_3 }),
        pronunciationFixture({ id: UUIDS.pronunciation_2 })
      ]
    });
    const initialWord = word();
    initialWord.forms.pos.push(
      formsFixture({
        pos_id: UUIDS.pos_2,
        pos: "verb",
        forms: [secondForm],
        groups: [
          {
            id: UUIDS.group_2,
            is_regular: true,
            members: [{ id: UUIDS.membership_2, form_id: UUIDS.form_2 }]
          }
        ]
      }).pos[0]!
    );
    const issue: V3DraftValidationIssue = {
      ...validationIssue(),
      node_id: UUIDS.pronunciation_2,
      node_location: {
        node_role: "pronunciation",
        ancestor_node_ids: [
          UUIDS.pos_2,
          UUIDS.group_2,
          UUIDS.form_2,
          UUIDS.common_variant_2
        ],
        pos_id: UUIDS.pos_2,
        form_group_id: UUIDS.group_2,
        form_id: UUIDS.form_2,
        variant_id: UUIDS.common_variant_2,
        dialect: "common",
        pronunciation_id: UUIDS.pronunciation_2
      }
    };
    const source = requests({
      validate: vi.fn(async () => ({
        schema_version: 3 as const,
        validated_revision: 1,
        valid: false,
        issues: [issue]
      }))
    });
    const { container } = renderWizard(source, {
      initialWord,
      renderStep: (context) => (
        <>
          <V3FormsAndPronunciationStep
            activePosId={context.activePosId}
            issues={context.issues}
            onActivePosChange={context.setActivePosId}
            onChange={context.setDraftForms}
            value={context.draftForms}
          />
          <button
            type="button"
            onClick={() => void context.actions.navigateIssue(issue)}
          >
            定位 T4
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("定位 T4"));

    const target = await waitFor(() => {
      // 实际发音改成语音编辑器字段后折叠态是 textarea，别把选择器钉在 input 上。
      const element = container.querySelector<HTMLTextAreaElement>(
        `[data-v3-node-id="${UUIDS.pronunciation_2}"][data-v3-field="actual_pron"]`
      );
      expect(element).not.toBeNull();
      return element!;
    });
    await waitFor(() => {
      // 已知词性 ID，直接锁定目标 tab，避免大表单的全局可访问名称计算。
      const tab = container
        .querySelector(`[data-pos-id="${UUIDS.pos_2}"]`)
        ?.closest('[role="tab"]');
      expect(tab).toBeVisible();
      expect(tab).toHaveTextContent("动词");
      expect(tab).toHaveAttribute("aria-selected", "true");
    });
    await waitFor(() => expect(target).toHaveFocus());
  });

  it("专用组未被使用的问题定位到组卡片的通用 / 专用切换", async () => {
    const initialWord = word();
    const pos = initialWord.forms.pos[0]!;
    const group = pos.form_groups[0]!;
    group.scope = "dedicated";
    const issue: V3DraftValidationIssue = {
      ...validationIssue(),
      node_id: group.id,
      field: "scope",
      code: "dedicated_form_group_unused",
      message: "专用组还没有词义使用",
      node_location: {
        node_role: "form_group",
        ancestor_node_ids: [pos.pos_id],
        pos_id: pos.pos_id,
        form_group_id: group.id
      }
    };
    const { container } = renderWizard(requests(), {
      initialWord,
      renderStep: (context) => (
        <>
          <V3FormsAndPronunciationStep
            activePosId={context.activePosId}
            issues={context.issues}
            onActivePosChange={context.setActivePosId}
            onChange={context.setDraftForms}
            value={context.draftForms}
          />
          <button
            type="button"
            onClick={() => void context.actions.navigateIssue(issue)}
          >
            定位专用组
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("定位专用组"));

    const target = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(
        `[data-v3-node-id="${group.id}"][data-v3-field="scope"]`
      );
      expect(element).not.toBeNull();
      return element!;
    });
    await waitFor(() => expect(target).toHaveFocus());
  });

  it("词义缺少可用变化组的问题定位到只读提示，并引导返回第 2 步", async () => {
    const initialWord = word();
    const pos = initialWord.forms.pos[0]!;
    pos.form_groups[0]!.scope = "dedicated";
    const initialMeanings = toWritableMeanings(initialWord.meanings);
    const meaning = initialMeanings.pos[0]!.meanings[0]!;
    const issue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "meanings",
      node_id: meaning.id,
      field: "form_group_id",
      code: "meaning_form_group_required",
      message: "需要选择变化组",
      // 与后端 meanings_issue 同形：词义问题不带 pos_id，也没有祖先节点。
      node_location: { node_role: "meanings", ancestor_node_ids: [] }
    };

    function MeaningsSlot({ context }: { context: V3WizardSlotContext }) {
      const [content, setContent] = useState(initialMeanings);
      return (
        <>
          <V3MeaningsAndExamplesStep
            activePosId={context.activePosId}
            forms={context.draftForms}
            issues={[issue]}
            onActivePosChange={context.setActivePosId}
            onChange={setContent}
            value={content}
          />
          <button
            type="button"
            onClick={() => void context.actions.navigateIssue(issue)}
          >
            定位词形组问题
          </button>
        </>
      );
    }

    const { container } = renderWizard(requests(), {
      initialWord,
      renderStep: (context) => <MeaningsSlot context={context} />
    });

    fireEvent.click(screen.getByText("定位词形组问题"));

    await waitFor(() => {
      const anchor = container.querySelector<HTMLElement>(
        `[data-v3-field="form_group_id"][data-v3-node-id="${meaning.id}"]`
      );
      expect(anchor).not.toBeNull();
      expect(
        anchor === document.activeElement ||
          anchor!.contains(document.activeElement)
      ).toBe(true);
    });
    expect(screen.queryByLabelText("释义 1 词形与发音")).toBeNull();
    expect(
      screen.getByText("请在第 2 步「词形与发音」调整专用词义设置。")
    ).toBeVisible();
  });

  it.each(["uk", "us"] as const)(
    "UD 将 %s variant 的拼写问题映射到同一个共用拼写输入",
    async (dialect) => {
      const form = ukUsFormFixture({
        id: UUIDS.form,
        uk: { spelling: "harbor" },
        us: { spelling: "harbor" }
      });
      const initialWord = word();
      initialWord.forms = formsFixture({
        dialect_rules: {
          spelling_mode: "unified",
          phonetic_mode: "distinguish"
        },
        forms: [form],
        groups: [
          {
            id: UUIDS.group,
            is_regular: true,
            members: [{ id: UUIDS.membership, form_id: form.id }]
          }
        ]
      });
      const issues = (["uk", "us"] as const).map((issueDialect) => {
        const variant = form.regional_variants[issueDialect];
        return {
          schema_version: 3,
          step: "forms",
          node_id: variant.id,
          field: "spelling",
          code: "variant_spelling_required",
          message: `${issueDialect} 拼写待补充`,
          node_location: {
            node_role: "forms.variant",
            ancestor_node_ids: [
              initialWord.forms.pos[0]!.pos_id,
              UUIDS.group,
              form.id,
              variant.id
            ],
            pos_id: initialWord.forms.pos[0]!.pos_id,
            form_group_id: UUIDS.group,
            membership_id: UUIDS.membership,
            form_id: form.id,
            variant_id: variant.id,
            dialect: issueDialect
          }
        } satisfies V3DraftValidationIssue;
      });
      const issue = issues.find(
        (candidate) => candidate.node_location.dialect === dialect
      )!;
      renderWizard(
        requests({
          validate: vi.fn(async () => ({
            schema_version: 3 as const,
            validated_revision: 1,
            valid: false,
            issues
          }))
        }),
        {
          initialWord,
          initialStep: "forms",
          renderStep: (context) => (
            <>
              <V3FormsAndPronunciationStep
                activePosId={context.activePosId}
                issues={context.issues}
                onActivePosChange={context.setActivePosId}
                onChange={context.setDraftForms}
                value={context.draftForms}
              />
              <output data-testid="ud-spelling-issues">
                {context.issues.map((item) => item.code).join(",")}
              </output>
              <button
                type="button"
                onClick={() => void context.actions.validate()}
              >
                加载 UD 拼写问题
              </button>
              <button
                type="button"
                onClick={() => void context.actions.navigateIssue(issue)}
              >
                定位 UD 拼写问题
              </button>
            </>
          )
        }
      );

      fireEvent.click(screen.getByText("加载 UD 拼写问题"));
      await waitFor(() =>
        expect(screen.getByTestId("ud-spelling-issues")).toHaveTextContent(
          "variant_spelling_required"
        )
      );
      expect(screen.getAllByLabelText("原形英美通用拼写")).toHaveLength(1);
      const sharedInput = screen.getByLabelText("原形英美通用拼写");
      expect(sharedInput).toHaveAttribute("aria-invalid", "true");
      expect(sharedInput).toHaveClass("ui-input-status-error");
      for (const candidate of issues) {
        expect(
          document.querySelectorAll(
            `[data-v3-node-aliases~="${candidate.node_id}"][data-v3-field="spelling"]`
          )
        ).toHaveLength(1);
      }

      fireEvent.click(screen.getByText("定位 UD 拼写问题"));
      await waitFor(() => expect(sharedInput).toHaveFocus());
    }
  );

  it("focuses a shared form issue inside the exact membership group", async () => {
    const initialWord = word();
    const pos = initialWord.forms.pos[0]!;
    const sharedForm = pos.forms[0]!;
    pos.form_groups.push({
      id: UUIDS.group_2,
      is_regular: false,
      scope: "general",
      dialect_rules: { ...pos.form_groups[0]!.dialect_rules },
      members: [{ id: UUIDS.membership_2, form_id: sharedForm.id }]
    });
    const variant = sharedForm.regional_variants;
    if (variant.mode !== "common") throw new Error("expected common form");
    const pronunciation = variant.common.pronunciations[0]!;
    const issue: V3DraftValidationIssue = {
      ...validationIssue(),
      node_id: pronunciation.id,
      node_location: {
        node_role: "pronunciation",
        ancestor_node_ids: [
          pos.pos_id,
          UUIDS.group_2,
          sharedForm.id,
          variant.common.id
        ],
        pos_id: pos.pos_id,
        form_group_id: UUIDS.group_2,
        membership_id: UUIDS.membership_2,
        form_id: sharedForm.id,
        variant_id: variant.common.id,
        dialect: "common",
        pronunciation_id: pronunciation.id
      }
    };
    const ambiguousIssue: V3DraftValidationIssue = {
      ...issue,
      node_location: {
        node_role: issue.node_location.node_role,
        ancestor_node_ids: issue.node_location.ancestor_node_ids,
        pos_id: pos.pos_id,
        form_id: sharedForm.id,
        variant_id: variant.common.id,
        dialect: "common",
        pronunciation_id: pronunciation.id
      }
    };
    const { container } = renderWizard(
      requests({
        validate: vi.fn(async () => ({
          schema_version: 3 as const,
          validated_revision: 1,
          valid: false,
          issues: [issue]
        }))
      }),
      {
        initialWord,
        renderStep: (context) => (
          <>
            <V3FormsAndPronunciationStep
              activePosId={context.activePosId}
              issues={context.issues}
              onActivePosChange={context.setActivePosId}
              onChange={context.setDraftForms}
              value={context.draftForms}
            />
            <button
              type="button"
              onClick={() => void context.actions.navigateIssue(ambiguousIssue)}
            >
              定位无分组共享词形
            </button>
            <button
              type="button"
              onClick={() => void context.actions.navigateIssue(issue)}
            >
              定位共享词形
            </button>
          </>
        )
      }
    );

    const pronunciationFields = () => [
      ...container.querySelectorAll<HTMLElement>(
        `[data-v3-node-id="${pronunciation.id}"][data-v3-field="actual_pron"]:is(input, textarea)`
      )
    ];
    fireEvent.click(screen.getByLabelText("收起第 2 组词形变化"));
    expect(screen.getByLabelText("展开第 2 组词形变化")).toBeVisible();
    const ambiguousButton = screen.getByText("定位无分组共享词形");
    ambiguousButton.focus();
    fireEvent.click(ambiguousButton);
    await screen.findByLabelText("收起第 2 组词形变化");
    const ambiguousMatches = pronunciationFields();
    expect(ambiguousMatches).toHaveLength(2);
    for (const field of ambiguousMatches) {
      expect(field).toBeVisible();
      expect(field).toHaveAccessibleName("第 1 条发音的实际发音");
    }
    expect(ambiguousButton).toHaveFocus();

    fireEvent.click(screen.getByText("定位共享词形"));

    await waitFor(() => expect(pronunciationFields()).toHaveLength(2));
    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute(
        "data-v3-node-id",
        pronunciation.id
      )
    );
    expect(document.activeElement).toHaveAttribute(
      "data-v3-field",
      "actual_pron"
    );
    expect(
      document.activeElement?.closest<HTMLElement>("[data-group-id]")
    ).toHaveAttribute("data-group-id", UUIDS.group_2);
  });

  it("routes a meanings publication issue to its POS and backend text-variant locator", async () => {
    withoutSpeechService();
    const initialWord = word();
    const secondPosId = "meaning-pos-2";
    initialWord.forms.pos.push(
      formsFixture({ pos_id: secondPosId, pos: "verb" }).pos[0]!
    );
    const initialMeanings: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [],
      pos: [
        { pos_id: UUIDS.pos, grammar_structures: [], meanings: [] },
        {
          pos_id: secondPosId,
          grammar_structures: [],
          meanings: [
            {
              id: "meaning-meaning-1",
              sub_pos: "transitive",
              level: "A1",
              depends_on_context: false,
              definitions: [],
              sentences: [],
              relations: []
            },
            {
              id: "meaning-meaning-2",
              sub_pos: "transitive",
              level: "A1",
              depends_on_context: false,
              definitions: [
                {
                  id: "definition-en-2",
                  level: "A1",
                  definition_mode: "en_definition" as const,
                  content: {
                    mode: "unified" as const,
                    common: {
                      id: "meaning-text-variant-2",
                      origin: "manual" as const,
                      value: {
                        version: 2 as const,
                        text: "before",
                        annotations: []
                      }
                    }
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
    const issue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "meanings",
      node_id: "meaning-text-variant-2",
      field: "value",
      code: "definition_invalid",
      message: "第二词性的英文释义无效",
      node_location: {
        node_role: "text_variant",
        ancestor_node_ids: [
          secondPosId,
          "meaning-meaning-2",
          "definition-en-2"
        ],
        pos_id: secondPosId
      }
    };
    const source = requests({
      validate: vi.fn(async () => ({
        schema_version: 3 as const,
        validated_revision: 1,
        valid: false,
        issues: [issue]
      }))
    });

    function MeaningsSlot({ context }: { context: V3WizardSlotContext }) {
      const [content, setContent] = useState(initialMeanings);
      return (
        <>
          <V3MeaningsAndExamplesStep
            activePosId={context.activePosId}
            issues={context.issues}
            onActivePosChange={context.setActivePosId}
            onChange={setContent}
            onSave={context.actions.saveMeanings}
            value={content}
          />
          <button onClick={() => void context.actions.navigateIssue(issue)}>
            定位词义
          </button>
        </>
      );
    }

    const { container } = renderWizard(source, {
      initialWord,
      renderStep: (context) => <MeaningsSlot context={context} />
    });
    const secondTab = container.querySelector<HTMLElement>(
      `.ui-tabs-tab[data-node-key="${secondPosId}"] .ui-tabs-tab-btn`
    );
    expect(secondTab).not.toBeNull();
    fireEvent.click(secondTab!);
    const secondPanel = container.querySelector<HTMLElement>(
      `[id="${secondTab!.getAttribute("aria-controls")}"]`
    );
    expect(secondPanel).not.toBeNull();
    const secondMeaningHeader = within(secondPanel!)
      .getByText(/^2\./u)
      .closest<HTMLElement>('[role="button"]');
    expect(secondMeaningHeader).not.toBeNull();
    fireEvent.click(secondMeaningHeader!);
    const secondMeaning = secondMeaningHeader!.closest<HTMLElement>(
      '[data-v3-node-id="meaning-meaning-2"]'
    );
    expect(secondMeaning).not.toBeNull();
    const definitionInput = within(secondMeaning!).getByLabelText(
      "定义 1 英美通用内容"
    );
    await changeVoiceText(definitionInput, {
      target: { value: "local unsaved" }
    });
    const collapseDefinitions = secondMeaning?.querySelector<HTMLElement>(
      'button[aria-label="收起多维释义"]'
    );
    expect(collapseDefinitions).not.toBeNull();
    fireEvent.click(collapseDefinitions!);
    fireEvent.click(secondMeaningHeader!);
    const firstTab = container.querySelector<HTMLElement>(
      `.ui-tabs-tab[data-node-key="${UUIDS.pos}"] .ui-tabs-tab-btn`
    );
    expect(firstTab).not.toBeNull();
    fireEvent.click(firstTab!);

    fireEvent.click(screen.getByText("定位词义"));

    await waitFor(() => expect(definitionInput).toHaveFocus());
    expect(secondTab).toHaveAttribute("aria-selected", "true");
    expect(
      container.querySelector(
        '[data-v3-field="meaning"][data-v3-node-id="meaning-meaning-1"] .ui-collapse-header'
      )
    ).toHaveAttribute("aria-expanded", "false");
    expect(secondMeaningHeader).toHaveAttribute("aria-expanded", "true");
    expect(definitionInput).toHaveValue("local unsaved");
  });

  it("completes forms before meanings with the accepted canonical revision and exact live drafts", async () => {
    const initialWord = word();
    const requestOrder: string[] = [];
    let formsCanonical: AdminWordV3 | undefined;
    let expectedForms = structuredClone(initialWord.forms);
    let expectedMeanings = toWritableMeanings(initialWord.meanings);
    const saveForms = vi.fn(
      async (
        _wordId: string,
        input: Parameters<V3WordRequests["saveForms"]>[1]
      ) => {
        requestOrder.push(`forms:${input.base_revision}:${input.intent}`);
        formsCanonical = {
          ...initialWord,
          revision: 2,
          forms: input.content,
          completed_steps: ["basics", "forms"],
          max_reachable_step: "meanings"
        };
        return { word: formsCanonical };
      }
    );
    const saveMeanings = vi.fn(
      async (
        _wordId: string,
        input: Parameters<V3WordRequests["saveMeanings"]>[1]
      ) => {
        requestOrder.push(`meanings:${input.base_revision}:${input.intent}`);
        const nextWord: AdminWordV3 = {
          ...formsCanonical!,
          revision: 3,
          meanings: {
            ...initialWord.meanings,
            meaning_groups: input.content.meaning_groups
          },
          completed_steps: ["basics", "forms", "meanings"],
          max_reachable_step: "preview"
        };
        return { word: nextWord };
      }
    );
    const onWordChange = vi.fn();
    renderWizard(requests({ saveForms, saveMeanings }), {
      initialWord,
      onWordChange,
      initialStep: "meanings",
      renderStep: (context) => (
        <>
          <output data-testid="complete-step">{context.activeStep}</output>
          <output data-testid="complete-revision">
            {context.word.revision}
          </output>
          <output data-testid="complete-dirty">
            {String(context.dirtySteps.forms)}/
            {String(context.dirtySteps.meanings)}
          </output>
          <button
            type="button"
            onClick={() => {
              const forms = structuredClone(context.draftForms);
              const variants = forms.pos[0]!.forms[0]!.regional_variants;
              if (variants.mode === "common") {
                variants.common.spelling = "preview-boundary-form";
              }
              const meanings = structuredClone(context.draftMeanings);
              meanings.meaning_groups[0]!.name_zh = "预览边界词义";
              context.setDraftForms(forms);
              context.setDraftMeanings(meanings);
            }}
          >
            编辑两步完成草稿
          </button>
          <button
            type="button"
            onClick={() => {
              expectedForms = structuredClone(context.draftForms);
              expectedMeanings = structuredClone(context.draftMeanings);
              void context.actions.saveMeanings(
                context.draftMeanings,
                "complete"
              );
            }}
          >
            完成两步并预览
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("编辑两步完成草稿"));
    expect(screen.getByTestId("complete-dirty")).toHaveTextContent("true/true");
    fireEvent.click(screen.getByText("完成两步并预览"));

    await waitFor(() => expect(saveMeanings).toHaveBeenCalledTimes(1));
    expect(requestOrder).toEqual(["forms:1:complete", "meanings:2:complete"]);
    expect(saveForms.mock.calls[0]![1].content).toEqual(expectedForms);
    expect(saveMeanings.mock.calls[0]![1].content).toEqual(expectedMeanings);
    expect(screen.getByTestId("complete-revision")).toHaveTextContent("3");
    expect(screen.getByTestId("complete-dirty")).toHaveTextContent(
      "false/false"
    );
    expect(screen.getByTestId("complete-step")).toHaveTextContent("preview");
    expect(onWordChange.mock.calls.map(([next]) => next.revision)).toEqual([
      2, 3
    ]);
  });

  it("prunes removed POS meanings before sequential forms and meanings saves", async () => {
    const initialWord = word();
    const firstPosId = initialWord.forms.pos[0]!.pos_id;
    const secondPosId = "removed-pos-2";
    initialWord.forms.pos.push(
      formsFixture({ pos_id: secondPosId, pos: "verb" }).pos[0]!
    );
    initialWord.meanings.pos.push({
      pos_id: secondPosId,
      grammar_structures: [],
      meanings: []
    });
    const savedFormsWord: AdminWordV3 = {
      ...initialWord,
      revision: 2,
      forms: { pos: [initialWord.forms.pos[0]!] },
      meanings: {
        ...initialWord.meanings,
        pos: [initialWord.meanings.pos[0]!]
      }
    };
    const saveForms = vi.fn<V3WordRequests["saveForms"]>(async () => ({
      word: savedFormsWord
    }));
    const saveMeanings = vi.fn<V3WordRequests["saveMeanings"]>(async () => ({
      word: { ...savedFormsWord, revision: 3 }
    }));

    renderWizard(requests({ saveForms, saveMeanings }), {
      initialWord,
      renderStep: (context) => (
        <>
          <output data-testid="meaning-pos-ids">
            {context.draftMeanings.pos.map((pos) => pos.pos_id).join(",")}
          </output>
          <button
            onClick={() =>
              context.setDraftMeanings({
                ...context.draftMeanings,
                meaning_groups: context.draftMeanings.meaning_groups.map(
                  (group, index) =>
                    index === 0 ? { ...group, name_zh: "本地编辑" } : group
                )
              })
            }
          >
            编辑词义
          </button>
          <button
            onClick={() =>
              context.setDraftForms({ pos: [context.draftForms.pos[0]!] })
            }
          >
            删除第二词性
          </button>
          <button
            onClick={async () => {
              await context.actions.saveForms("save");
              await context.actions.saveMeanings(context.draftMeanings, "save");
            }}
          >
            顺序保存
          </button>
        </>
      )
    });

    expect(screen.getByTestId("meaning-pos-ids")).toHaveTextContent(
      `${firstPosId},${secondPosId}`
    );
    fireEvent.click(screen.getByText("编辑词义"));
    fireEvent.click(screen.getByText("删除第二词性"));
    expect(screen.getByTestId("meaning-pos-ids")).toHaveTextContent(firstPosId);
    expect(screen.getByTestId("meaning-pos-ids")).not.toHaveTextContent(
      secondPosId
    );
    fireEvent.click(screen.getByText("顺序保存"));

    await waitFor(() => expect(saveMeanings).toHaveBeenCalledTimes(1));
    expect(saveForms).toHaveBeenCalledTimes(1);
    expect(saveMeanings.mock.calls[0]![1]).toMatchObject({
      base_revision: 2,
      intent: "save",
      content: {
        pos: [expect.objectContaining({ pos_id: firstPosId })]
      }
    });
    expect(saveMeanings.mock.calls[0]![1].content.pos).toHaveLength(1);
  });

  it("keeps forms completion errors in field state without forcing navigation", async () => {
    const issue = validationIssue();
    const calls: string[] = [];
    const navigationAdapter = {
      expandGroup: vi.fn(async () => {
        calls.push("group");
      }),
      revealForm: vi.fn(async () => {
        calls.push("form");
      }),
      revealVariant: vi.fn(async () => {
        calls.push("variant");
      }),
      revealPronunciation: vi.fn(async () => {
        calls.push("pronunciation");
      }),
      focusField: vi.fn(async () => {
        calls.push("focus");
      })
    };
    const savedForms = envelope(2, "saved forms");
    savedForms.word.completed_steps = ["basics", "forms"];
    savedForms.word.max_reachable_step = "meanings";
    const saveForms = vi
      .fn<V3WordRequests["saveForms"]>()
      .mockRejectedValueOnce(
        new HttpError(422, "invalid", [], "validation_failed", [issue])
      )
      .mockResolvedValue(savedForms);
    const saveMeanings = vi.fn(async () => envelope(2, "must not save"));
    renderWizard(requests({ saveForms, saveMeanings }), {
      initialStep: "meanings",
      navigationAdapter,
      renderStep: (context) => (
        <>
          <output data-testid="forms-error-step">{context.activeStep}</output>
          <output data-testid="forms-error-dirty">
            {String(context.hasUnsavedChanges)}
          </output>
          <output data-testid="forms-error-pos">{context.activePosId}</output>
          <output data-testid="forms-error-revision">
            {context.word.revision}
          </output>
          <output data-testid="forms-error-issues">
            {context.issues.map((issue) => issue.code).join(",")}
          </output>
          <button
            type="button"
            onClick={() => {
              context.setDraftForms(editedForms(context));
              const meanings = structuredClone(context.draftMeanings);
              meanings.meaning_groups[0]!.name_zh = "仍需保留";
              context.setDraftMeanings(meanings);
            }}
          >
            编辑失败草稿
          </button>
          <button
            type="button"
            onClick={() =>
              void context.actions.saveMeanings(
                context.draftMeanings,
                "complete"
              )
            }
          >
            触发词形完成校验
          </button>
          <button
            type="button"
            onClick={() => void context.actions.saveForms("complete")}
          >
            重试词形完成
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("编辑失败草稿"));
    fireEvent.click(screen.getByText("触发词形完成校验"));

    await waitFor(() => expect(saveForms).toHaveBeenCalledTimes(1));
    expect(calls).toEqual([]);
    expect(saveForms).toHaveBeenCalledTimes(1);
    expect(saveForms.mock.calls[0]![1]).toMatchObject({
      base_revision: 1,
      intent: "complete"
    });
    expect(saveMeanings).not.toHaveBeenCalled();
    expect(screen.getByTestId("forms-error-step")).toHaveTextContent(
      "meanings"
    );
    expect(screen.getByTestId("forms-error-pos")).toHaveTextContent(UUIDS.pos);
    expect(screen.getByTestId("forms-error-revision")).toHaveTextContent("1");
    expect(screen.getByTestId("forms-error-issues")).toHaveTextContent(
      issue.code
    );
    expect(screen.getByTestId("forms-error-dirty")).toHaveTextContent("true");

    fireEvent.click(screen.getByText("重试词形完成"));
    await waitFor(() => expect(saveForms).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("forms-error-issues")).toBeEmptyDOMElement();
  });

  it("内容弹窗拒绝离开时，中止跨步骤与词性的问题导航", async () => {
    const initialWord = word();
    initialWord.completed_steps = ["basics", "forms"];
    initialWord.max_reachable_step = "meanings";
    const guard = vi.fn(async () => false);
    const focusField = vi.fn();
    renderWizard(requests(), {
      initialWord,
      initialStep: "meanings",
      navigationAdapter: { focusField },
      renderStep: (context) => (
        <>
          <output data-testid="navigation-step">{context.activeStep}</output>
          <button onClick={() => context.registerSentenceLeaveGuard?.(guard)}>
            注册内容离开保护
          </button>
          <button
            onClick={() =>
              void context.actions.navigateTarget({
                step: "forms",
                pos_id: UUIDS.pos,
                node_id: UUIDS.pos,
                field: "spelling"
              })
            }
          >
            跳转内容问题
          </button>
        </>
      )
    });
    fireEvent.click(screen.getByText("注册内容离开保护"));
    fireEvent.click(screen.getByText("跳转内容问题"));
    await waitFor(() => expect(guard).toHaveBeenCalledOnce());
    expect(focusField).not.toHaveBeenCalled();
    expect(screen.getByTestId("navigation-step")).toHaveTextContent("meanings");
  });

  it("切换步骤和词性共用待决离开确认，拒绝后保持原位置", async () => {
    const initialWord = word();
    initialWord.completed_steps = ["basics", "forms"];
    initialWord.max_reachable_step = "meanings";
    let answer!: (accepted: boolean) => void;
    const confirmation = new Promise<boolean>((resolve) => {
      answer = resolve;
    });
    const guard = vi.fn(() => confirmation);
    renderWizard(requests(), {
      initialWord,
      initialStep: "meanings",
      renderStep: (context) => (
        <>
          <output data-testid="pending-leave-position">
            {context.activeStep}:{context.activePosId}
          </output>
          <button onClick={() => context.registerSentenceLeaveGuard?.(guard)}>
            注册待决离开保护
          </button>
          <button onClick={() => context.setActiveStep("forms")}>
            切换待决步骤
          </button>
          <button onClick={() => context.setActivePosId(UUIDS.pos_2)}>
            切换待决词性
          </button>
        </>
      )
    });
    fireEvent.click(screen.getByText("注册待决离开保护"));
    fireEvent.click(screen.getByText("切换待决步骤"));
    fireEvent.click(screen.getByText("切换待决词性"));
    expect(guard).toHaveBeenCalledOnce();
    await act(async () => answer(false));
    expect(screen.getByTestId("pending-leave-position")).toHaveTextContent(
      `meanings:${UUIDS.pos}`
    );
  });

  it("未完成例句阻止离开时，不提前保存词形或词义", async () => {
    const initialWord = word();
    initialWord.completed_steps = ["basics", "forms"];
    initialWord.max_reachable_step = "meanings";
    const guard = vi.fn(async () => false);
    const saveForms = vi.fn<V3WordRequests["saveForms"]>();
    const saveMeanings = vi.fn<V3WordRequests["saveMeanings"]>();
    renderWizard(requests({ saveForms, saveMeanings }), {
      initialWord,
      initialStep: "meanings",
      renderStep: (context) => (
        <>
          <output data-testid="guarded-step">{context.activeStep}</output>
          <button
            onClick={() => {
              context.setDraftForms({ ...context.draftForms, pos: [] });
              context.registerSentenceLeaveGuard?.(guard);
            }}
          >
            准备未完成例句
          </button>
          <button
            onClick={() =>
              void context.actions.saveMeanings(
                context.draftMeanings,
                "complete"
              )
            }
          >
            完成词义
          </button>
        </>
      )
    });
    fireEvent.click(screen.getByText("准备未完成例句"));
    fireEvent.click(screen.getByText("完成词义"));
    await waitFor(() => expect(guard).toHaveBeenCalledOnce());
    expect(saveForms).not.toHaveBeenCalled();
    expect(saveMeanings).not.toHaveBeenCalled();
    expect(screen.getByTestId("guarded-step")).toHaveTextContent("meanings");
  });

  it("词义保存不提交共享例句关系，失败重试仍只保存词义内容", async () => {
    const initialWord = word();
    initialWord.completed_steps = ["basics", "forms"];
    initialWord.max_reachable_step = "meanings";
    const saveMeanings = vi
      .fn<V3WordRequests["saveMeanings"]>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockImplementationOnce(async (_id, input) => ({
        word: {
          ...initialWord,
          revision: 2,
          meanings: input.content as AdminWordV3["meanings"]
        }
      }));
    renderWizard(requests({ saveMeanings }), {
      initialWord,
      initialStep: "meanings",
      renderStep: (context) => (
        <>
          <output data-testid="sentence-free-save-problem">
            {context.problem?.kind}
          </output>
          <button
            onClick={() =>
              void context.actions.saveMeanings(context.draftMeanings, "save")
            }
          >
            保存词义
          </button>
        </>
      )
    });
    fireEvent.click(screen.getByText("保存词义"));
    await waitFor(() => expect(saveMeanings).toHaveBeenCalledOnce());
    expect(saveMeanings.mock.calls[0]![1]).not.toHaveProperty(
      "sentence_collections"
    );
    await waitFor(() =>
      expect(
        screen.getByTestId("sentence-free-save-problem")
      ).toHaveTextContent("network")
    );
    fireEvent.click(screen.getByText("保存词义"));
    await waitFor(() => expect(saveMeanings).toHaveBeenCalledTimes(2));
    expect(saveMeanings.mock.calls[1]![1]).not.toHaveProperty(
      "sentence_collections"
    );
  });

  it("keeps one forms and one meanings request under same-tick complete calls", async () => {
    const initialWord = word();
    const saveForms = vi.fn(
      async (
        _wordId: string,
        input: Parameters<V3WordRequests["saveForms"]>[1]
      ) => {
        const nextWord: AdminWordV3 = {
          ...initialWord,
          revision: 2,
          forms: input.content,
          completed_steps: ["basics", "forms"],
          max_reachable_step: "meanings"
        };
        return { word: nextWord };
      }
    );
    const saveMeanings = vi.fn(
      async (
        _wordId: string,
        _input: Parameters<V3WordRequests["saveMeanings"]>[1]
      ) => {
        const nextWord: AdminWordV3 = {
          ...initialWord,
          revision: 3,
          completed_steps: ["basics", "forms", "meanings"],
          max_reachable_step: "preview"
        };
        return { word: nextWord };
      }
    );
    renderWizard(requests({ saveForms, saveMeanings }), {
      initialWord,
      renderStep: (context) => (
        <button
          type="button"
          onClick={() => {
            void context.actions.saveMeanings(
              context.draftMeanings,
              "complete"
            );
            void context.actions.saveMeanings(
              context.draftMeanings,
              "complete"
            );
          }}
        >
          同 tick 完成两步
        </button>
      )
    });

    fireEvent.click(screen.getByText("同 tick 完成两步"));

    await waitFor(() => expect(saveMeanings).toHaveBeenCalledTimes(1));
    expect(saveForms).toHaveBeenCalledTimes(1);
    expect(saveForms.mock.calls[0]![1].base_revision).toBe(1);
    expect(saveMeanings.mock.calls[0]![1].base_revision).toBe(2);
  });

  it("stops before meanings and keeps both drafts when preview-boundary forms completion conflicts", async () => {
    const saveForms = vi.fn(
      async (
        _wordId: string,
        _input: Parameters<V3WordRequests["saveForms"]>[1]
      ) => {
        throw new HttpError(409, "stale", [], "revision_conflict");
      }
    );
    const saveMeanings = vi.fn(async () => envelope(2, "must not save"));
    renderWizard(requests({ saveForms, saveMeanings }), {
      initialStep: "meanings",
      renderStep: (context) => (
        <>
          <output data-testid="forms-conflict-step">
            {context.activeStep}
          </output>
          <output data-testid="forms-conflict-revision">
            {context.word.revision}
          </output>
          <output data-testid="forms-conflict-dirty">
            {String(context.dirtySteps.forms)}/
            {String(context.dirtySteps.meanings)}
          </output>
          <button
            type="button"
            onClick={() => {
              context.setDraftForms(editedForms(context));
              const meanings = structuredClone(context.draftMeanings);
              meanings.meaning_groups[0]!.name_zh = "冲突本地词义";
              context.setDraftMeanings(meanings);
            }}
          >
            编辑冲突草稿
          </button>
          <button
            type="button"
            onClick={() =>
              void context.actions.saveMeanings(
                context.draftMeanings,
                "complete"
              )
            }
          >
            触发词形 revision 冲突
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("编辑冲突草稿"));
    fireEvent.click(screen.getByText("触发词形 revision 冲突"));

    expect(
      await screen.findByRole("button", { name: "刷新并比较" })
    ).toBeInTheDocument();
    expect(saveForms).toHaveBeenCalledTimes(1);
    expect(saveMeanings).not.toHaveBeenCalled();
    expect(screen.getByTestId("forms-conflict-step")).toHaveTextContent(
      "meanings"
    );
    expect(screen.getByTestId("forms-conflict-revision")).toHaveTextContent(
      "1"
    );
    expect(screen.getByTestId("forms-conflict-dirty")).toHaveTextContent(
      "true/true"
    );
  });

  it("keeps the accepted forms canonical when the following meanings complete fails", async () => {
    const initialWord = word();
    const meaningsIssue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "meanings",
      node_id: "meaning-canonical",
      field: "level",
      code: "definition_invalid",
      message: "词义仍不完整",
      node_location: {
        node_role: "meaning",
        ancestor_node_ids: [UUIDS.pos],
        pos_id: UUIDS.pos
      }
    };
    const saveForms = vi.fn(
      async (
        _wordId: string,
        input: Parameters<V3WordRequests["saveForms"]>[1]
      ) => {
        const nextWord: AdminWordV3 = {
          ...initialWord,
          revision: 2,
          forms: input.content,
          completed_steps: ["basics", "forms"],
          max_reachable_step: "meanings"
        };
        return { word: nextWord };
      }
    );
    const saveMeanings = vi.fn(
      async (
        _wordId: string,
        _input: Parameters<V3WordRequests["saveMeanings"]>[1]
      ) => {
        throw new HttpError(422, "invalid", [], "validation_failed", [
          meaningsIssue
        ]);
      }
    );
    renderWizard(requests({ saveForms, saveMeanings }), {
      initialWord,
      initialStep: "meanings",
      renderStep: (context) => (
        <>
          <output data-testid="partial-complete-step">
            {context.activeStep}
          </output>
          <output data-testid="partial-complete-revision">
            {context.word.revision}
          </output>
          <output data-testid="partial-complete-dirty">
            {String(context.dirtySteps.forms)}/
            {String(context.dirtySteps.meanings)}
          </output>
          <output data-testid="partial-complete-issues">
            {context.issues.map((issue) => issue.code).join(",")}
          </output>
          <button
            type="button"
            onClick={() => {
              context.setDraftForms(editedForms(context));
              const meanings = structuredClone(context.draftMeanings);
              meanings.meaning_groups[0]!.name_zh = "待修正词义";
              context.setDraftMeanings(meanings);
            }}
          >
            编辑分步草稿
          </button>
          <button
            type="button"
            onClick={() =>
              void context.actions.saveMeanings(
                context.draftMeanings,
                "complete"
              )
            }
          >
            完成后续失败
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("编辑分步草稿"));
    fireEvent.click(screen.getByText("完成后续失败"));

    expect(await screen.findByText("草稿未保存")).toBeInTheDocument();
    expect(screen.getByTestId("partial-complete-issues").textContent).toBe(
      meaningsIssue.code
    );
    expect(saveForms).toHaveBeenCalledTimes(1);
    expect(saveMeanings).toHaveBeenCalledTimes(1);
    expect(saveMeanings.mock.calls[0]![1].base_revision).toBe(2);
    expect(screen.getByTestId("partial-complete-revision")).toHaveTextContent(
      "2"
    );
    expect(screen.getByTestId("partial-complete-dirty")).toHaveTextContent(
      "false/true"
    );
    expect(screen.getByTestId("partial-complete-step")).toHaveTextContent(
      "meanings"
    );
  });

  it("dedupes cross-step completion issues across retries and clears both steps on success", async () => {
    const initialWord = word();
    const formsIssue = validationIssue();
    const meaningsIssue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "meanings",
      node_id: "meaning-canonical",
      field: "level",
      code: "definition_invalid",
      message: "词义仍不完整",
      node_location: {
        node_role: "meaning",
        ancestor_node_ids: [UUIDS.pos],
        pos_id: UUIDS.pos
      }
    };
    const saveForms = vi.fn(
      async (
        _wordId: string,
        input: Parameters<V3WordRequests["saveForms"]>[1]
      ) => {
        const nextWord: AdminWordV3 = {
          ...initialWord,
          revision: 2,
          forms: input.content,
          completed_steps: ["basics", "forms"],
          max_reachable_step: "meanings"
        };
        return { word: nextWord };
      }
    );
    const completedEnvelope = envelope(3, "all complete");
    completedEnvelope.word.completed_steps = ["basics", "forms", "meanings"];
    completedEnvelope.word.max_reachable_step = "preview";
    const saveMeanings = vi
      .fn<V3WordRequests["saveMeanings"]>()
      .mockRejectedValueOnce(
        new HttpError(422, "invalid", [], "validation_failed", [
          formsIssue,
          meaningsIssue
        ])
      )
      .mockRejectedValueOnce(
        new HttpError(422, "invalid", [], "validation_failed", [
          formsIssue,
          meaningsIssue
        ])
      )
      .mockResolvedValue(completedEnvelope);
    renderWizard(requests({ saveForms, saveMeanings }), {
      initialWord,
      initialStep: "meanings",
      renderStep: (context) => (
        <>
          <output data-testid="cross-step-issues">
            {context.issues.map((issue) => issue.code).join(",")}
          </output>
          <button
            type="button"
            onClick={() =>
              void context.actions.saveMeanings(
                context.draftMeanings,
                "complete"
              )
            }
          >
            完成词义步
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("完成词义步"));
    await waitFor(() => expect(saveMeanings).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("cross-step-issues").textContent).toBe(
      `${formsIssue.code},${meaningsIssue.code}`
    );

    fireEvent.click(screen.getByText("完成词义步"));
    await waitFor(() => expect(saveMeanings).toHaveBeenCalledTimes(2));
    expect(saveForms).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("cross-step-issues").textContent).toBe(
      `${formsIssue.code},${meaningsIssue.code}`
    );

    fireEvent.click(screen.getByText("完成词义步"));
    await waitFor(() => expect(saveMeanings).toHaveBeenCalledTimes(3));
    expect(screen.getByTestId("cross-step-issues")).toBeEmptyDOMElement();
  });

  it("clears completion issues when a newer canonical replaces the session wholesale", async () => {
    const issue = validationIssue();
    const source = requests({
      saveForms: vi
        .fn<V3WordRequests["saveForms"]>()
        .mockRejectedValue(
          new HttpError(422, "invalid", [], "validation_failed", [issue])
        )
    });
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <output data-testid="reset-issues">
          {context.issues.map((item) => item.code).join(",")}
        </output>
        <button
          type="button"
          onClick={() => void context.actions.saveForms("complete")}
        >
          完成词形
        </button>
      </>
    );
    const view = render(
      inRouter(
        <V3WordCreationWizard
          initialWord={word()}
          requests={source}
          renderStep={renderStep}
        />
      )
    );

    fireEvent.click(screen.getByText("完成词形"));
    await waitFor(() =>
      expect(screen.getByTestId("reset-issues")).toHaveTextContent(issue.code)
    );

    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={word(5, "newer canonical")}
          requests={source}
          renderStep={renderStep}
        />
      )
    );

    await waitFor(() =>
      expect(screen.getByTestId("reset-issues")).toBeEmptyDOMElement()
    );
  });

  it("maps its live context directly to T5B and returns paged terminal tokens to the one save flow", async () => {
    confirmedPublicationAudioFixture();
    const initialWord = word();
    initialWord.capabilities.publication = { mode: "native" };
    initialWord.completed_steps = ["basics", "forms", "meanings"];
    initialWord.max_reachable_step = "preview";
    const firstPage = impactSurfacePage("cursor-2");
    const terminalPage = impactSurfacePage(null);
    const impactResponse: FormsImpactResponseV3 = {
      schema_version: 3,
      base_revision: 1,
      requires_confirmation: true,
      affected: [],
      surface_match_page: firstPage
    };
    const validate = vi.fn(async () => ({
      schema_version: 3 as const,
      validated_revision: 1,
      valid: true,
      issues: []
    }));
    const impact = vi.fn(async () => impactResponse);
    const surfacePage = vi.fn(async () => terminalPage);
    const saveForms = vi.fn(async () => envelope(2, "saved"));
    const source = requests({ validate, impact, surfacePage, saveForms });

    renderWizard(source, {
      initialWord,
      renderStep: (context) => {
        const controller = {
          ...(context.validation ? { validation: context.validation } : {}),
          ...(context.impact ? { impact: context.impact } : {}),
          impactConfirmed: context.impactConfirmed,
          issues: context.issues,
          ...(context.problem ? { problem: context.problem } : {}),
          isPending: (command) => context.isPending(command),
          actions: {
            validate: context.actions.validate,
            previewFormsImpact: context.actions.previewFormsImpact,
            publish: context.actions.publish,
            confirmImpact: context.actions.confirmImpact,
            confirmImpactSurface: context.actions.confirmImpactSurface,
            fetchSurfacePage: context.actions.fetchSurfacePage
          }
        } satisfies V3PreviewPublishController;
        const page = context.impactSurfacePage;
        return (
          <>
            <output data-testid="impact-snapshot">
              {page?.snapshot_id ?? "none"}
            </output>
            <V3PreviewAndPublishStep
              controller={controller}
              word={context.word}
            />
            <button
              type="button"
              onClick={() => {
                if (!page) return;
                const confirmation = {
                  snapshot_id: page.snapshot_id,
                  policy_name: page.policy_name,
                  policy_epoch: page.policy_epoch
                };
                void context.actions.saveForms("save", confirmation);
                void context.actions.saveForms("save", confirmation);
              }}
            >
              双击保存已确认影响
            </button>
          </>
        );
      }
    });

    const prepare = screen.getByRole("button", { name: "检查发布条件" });
    fireEvent.click(prepare);
    fireEvent.click(prepare);

    await waitFor(() => expect(validate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(impact).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("impact-snapshot")).toHaveTextContent(
      "impact-snapshot"
    );
    await waitFor(() =>
      expect(surfacePage).toHaveBeenCalledWith(
        "impact-snapshot",
        "cursor-2",
        expect.any(AbortSignal)
      )
    );

    fireEvent.click(
      await screen.findByRole("button", {
        name: "确认影响并允许发布"
      })
    );
    expect(
      await screen.findByRole("button", { name: "发布词条" })
    ).toBeEnabled();

    fireEvent.click(screen.getByText("双击保存已确认影响"));
    expect(saveForms).toHaveBeenCalledTimes(1);
    expect(saveForms).toHaveBeenCalledWith(
      "word-1",
      expect.objectContaining({
        confirmed_surface_match_token: "surface-terminal-token",
        confirmed_impact_token: "impact-terminal-token"
      })
    );
  });

  it("confirms a token-only impact through the controlled T5B mapping", async () => {
    confirmedPublicationAudioFixture();
    const initialWord = word();
    initialWord.capabilities.publication = { mode: "native" };
    initialWord.completed_steps = ["basics", "forms", "meanings"];
    initialWord.max_reachable_step = "preview";
    const impact = vi.fn(async () => ({
      schema_version: 3 as const,
      base_revision: 1,
      requires_confirmation: true,
      confirmation_token: "impact-token",
      affected: []
    }));

    renderWizard(requests({ impact }), {
      initialWord,
      renderStep: (context) => (
        <V3PreviewAndPublishStep
          word={context.word}
          controller={{
            ...(context.validation ? { validation: context.validation } : {}),
            ...(context.impact ? { impact: context.impact } : {}),
            impactConfirmed: context.impactConfirmed,
            issues: context.issues,
            isPending: (command) => context.isPending(command),
            actions: {
              validate: context.actions.validate,
              previewFormsImpact: context.actions.previewFormsImpact,
              publish: context.actions.publish,
              confirmImpact: context.actions.confirmImpact,
              confirmImpactSurface: context.actions.confirmImpactSurface,
              fetchSurfacePage: context.actions.fetchSurfacePage
            }
          }}
        />
      )
    });

    fireEvent.click(
      await screen.findByRole("button", { name: "检查发布条件" })
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "确认影响并允许发布"
      })
    );

    expect(
      await screen.findByRole("button", { name: "发布词条" })
    ).toBeEnabled();
  });

  it("invalidates prepared publication state when publish returns fresh validation issues", async () => {
    confirmedPublicationAudioFixture();
    const initialWord = word();
    initialWord.capabilities.publication = { mode: "native" };
    initialWord.completed_steps = ["basics", "forms", "meanings"];
    initialWord.max_reachable_step = "preview";
    const issue = validationIssue();
    const publish = vi
      .fn<V3WordRequests["publish"]>()
      .mockRejectedValueOnce(
        new HttpError(422, "invalid", [], "validation_failed", [issue])
      )
      .mockResolvedValueOnce({
        word: { ...initialWord, revision: 3, status: "published" }
      });
    const saveForms = vi.fn<V3WordRequests["saveForms"]>(
      async (_wordId, input) => ({
        word: { ...initialWord, revision: 2, forms: input.content }
      })
    );
    const validate = vi
      .fn<V3WordRequests["validate"]>()
      .mockResolvedValueOnce({
        schema_version: 3,
        validated_revision: 1,
        valid: true,
        issues: []
      })
      .mockResolvedValueOnce({
        schema_version: 3,
        validated_revision: 2,
        valid: true,
        issues: []
      });
    const idempotencyKeyFactory = vi
      .fn<() => string>()
      .mockReturnValueOnce("publish-key-1")
      .mockReturnValueOnce("publish-key-2");

    renderWizard(requests({ publish, saveForms, validate }), {
      initialWord,
      idempotencyKeyFactory,
      renderStep: (context) => (
        <>
          <output data-testid="publish-revision">
            {context.word.revision}
          </output>
          <V3PreviewAndPublishStep
            word={context.word}
            controller={{
              ...(context.validation ? { validation: context.validation } : {}),
              ...(context.impact ? { impact: context.impact } : {}),
              impactConfirmed: context.impactConfirmed,
              issues: context.issues,
              ...(context.problem ? { problem: context.problem } : {}),
              isPending: (command) => context.isPending(command),
              actions: {
                validate: context.actions.validate,
                previewFormsImpact: context.actions.previewFormsImpact,
                publish: context.actions.publish,
                navigateIssue: context.actions.navigateIssue,
                confirmImpact: context.actions.confirmImpact,
                confirmImpactSurface: context.actions.confirmImpactSurface,
                fetchSurfacePage: context.actions.fetchSurfacePage
              }
            }}
          />
          <button onClick={() => context.setDraftForms(editedForms(context))}>
            编辑修复
          </button>
          <button onClick={() => void context.actions.saveForms("save")}>
            保存修复
          </button>
          <button
            onClick={async () => {
              const result = await context.actions.validate();
              if (result?.valid) {
                await context.actions.previewFormsImpact();
              }
            }}
          >
            重新准备发布
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByRole("button", { name: "检查发布条件" }));
    fireEvent.click(await screen.findByRole("button", { name: "发布词条" }));

    expect(
      await screen.findByRole("heading", { name: "还有 1 项待完成" })
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "发布词条" })).toBeNull();
    expect(screen.getByText("有待完成内容")).toBeVisible();

    fireEvent.click(screen.getByText("编辑修复"));
    fireEvent.click(screen.getByText("保存修复"));
    await waitFor(() => expect(saveForms).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId("publish-revision")).toHaveTextContent("2")
    );
    fireEvent.click(screen.getByText("重新准备发布"));
    fireEvent.click(await screen.findByRole("button", { name: "发布词条" }));

    await waitFor(() => expect(publish).toHaveBeenCalledTimes(2));
    expect(publish.mock.calls.map((call) => call[1])).toEqual([
      "publish-key-1",
      "publish-key-2"
    ]);
    expect(publish.mock.calls.map((call) => call[2].base_revision)).toEqual([
      1, 2
    ]);
  }, 15_000);

  it.each([409, 410])(
    "recovers a %s publish confirmation with a new key and the shared paged surface loader",
    async (status) => {
      confirmedPublicationAudioFixture();
      const firstPage = {
        ...impactSurfacePage("publish-cursor"),
        snapshot_id: "publish-snapshot"
      };
      const terminalPage = {
        ...impactSurfacePage(null),
        snapshot_id: "publish-snapshot",
        surface_confirmation_token: "publish-surface-token"
      };
      const publish = vi
        .fn<V3WordRequests["publish"]>()
        .mockRejectedValueOnce(
          new HttpError(
            status,
            "surface changed",
            [],
            "surface_matches_changed",
            [],
            { surface_match_page: firstPage }
          )
        )
        .mockResolvedValueOnce(envelope(2, "published after confirmation"));
      const surfacePage = vi.fn(async () => terminalPage);
      renderWizard(requests({ publish, surfacePage }), {
        renderStep: (context) => {
          const controller = {
            ...(context.validation ? { validation: context.validation } : {}),
            ...(context.impact ? { impact: context.impact } : {}),
            impactConfirmed: context.impactConfirmed,
            issues: context.issues,
            ...(context.problem ? { problem: context.problem } : {}),
            isPending: (command) => context.isPending(command),
            actions: {
              validate: context.actions.validate,
              previewFormsImpact: context.actions.previewFormsImpact,
              publish: context.actions.publish,
              confirmImpactSurface: context.actions.confirmImpactSurface,
              fetchSurfacePage: context.actions.fetchSurfacePage
            }
          } satisfies V3PreviewPublishController;
          return (
            <>
              <output data-testid="publish-snapshot">
                {context.publishSurfacePage?.snapshot_id ?? "none"}
              </output>
              <button
                type="button"
                onClick={() => {
                  void context.actions.publish();
                  void context.actions.publish();
                }}
              >
                双击触发发布确认
              </button>
              <V3PreviewAndPublishStep
                controller={controller}
                word={context.word}
              />
            </>
          );
        }
      });

      fireEvent.click(screen.getByText("双击触发发布确认"));

      expect(publish).toHaveBeenCalledTimes(1);
      await waitFor(() =>
        expect(screen.getByTestId("publish-snapshot")).toHaveTextContent(
          "publish-snapshot"
        )
      );
      await waitFor(() =>
        expect(surfacePage).toHaveBeenCalledWith(
          "publish-snapshot",
          "publish-cursor",
          expect.any(AbortSignal)
        )
      );
      fireEvent.click(
        await screen.findByRole("button", {
          name: "确认同形提示并重试发布"
        })
      );
      await waitFor(() => expect(publish).toHaveBeenCalledTimes(2));
      expect(publish.mock.calls[1]![1]).not.toBe(publish.mock.calls[0]![1]);
      expect(publish.mock.calls[1]![2]).toEqual({
        schema_version: 3,
        base_revision: 1,
        confirmed_surface_match_token: "publish-surface-token"
      });
    }
  );

  it("refreshes canonical before rotating a publish idempotency key and requires a fresh controlled prepare", async () => {
    confirmedPublicationAudioFixture();
    const initialWord = word();
    initialWord.capabilities.publication = { mode: "native" };
    initialWord.completed_steps = ["basics", "forms", "meanings"];
    initialWord.max_reachable_step = "preview";
    initialWord.published_revision = 0;
    const refreshed = {
      ...initialWord,
      revision: 8,
      published_revision: 7,
      presentation: {
        ...initialWord.presentation,
        label: "refreshed wizard canonical"
      }
    };
    let resolveGet!: (value: AdminWordDraftV3Envelope) => void;
    const get = vi.fn(
      () =>
        new Promise<AdminWordDraftV3Envelope>((resolve) => {
          resolveGet = resolve;
        })
    );
    const publishPage = {
      ...impactSurfacePage("publish-cursor"),
      snapshot_id: "publish-refresh-snapshot"
    };
    const publishTerminal = {
      ...impactSurfacePage(null),
      snapshot_id: "publish-refresh-snapshot",
      surface_confirmation_token: "latest-wizard-surface-token"
    };
    const validate = vi.fn(async (_wordId, input) => ({
      schema_version: 3 as const,
      validated_revision: input.base_revision,
      valid: true,
      issues: []
    }));
    const impact = vi.fn(async (_wordId, input) => ({
      schema_version: 3 as const,
      base_revision: input.base_revision,
      requires_confirmation: false,
      affected: []
    }));
    const publish = vi
      .fn<V3WordRequests["publish"]>()
      .mockRejectedValueOnce(
        new HttpError(409, "reused", [], "idempotency_conflict")
      )
      .mockRejectedValueOnce(
        new HttpError(
          409,
          "surface changed",
          [],
          "surface_matches_changed",
          [],
          { surface_match_page: publishPage }
        )
      )
      .mockResolvedValueOnce({
        word: { ...refreshed, revision: 9, status: "published" }
      });
    renderWizard(
      requests({
        get,
        impact,
        publish,
        surfacePage: vi.fn(async () => publishTerminal),
        validate
      }),
      {
        initialWord,
        renderStep: (context) => (
          <>
            <output data-testid="publish-refresh-revision">
              {context.word.revision}
            </output>
            <V3PreviewAndPublishStep
              word={context.word}
              controller={{
                ...(context.validation
                  ? { validation: context.validation }
                  : {}),
                ...(context.impact ? { impact: context.impact } : {}),
                impactConfirmed: context.impactConfirmed,
                issues: context.issues,
                ...(context.problem ? { problem: context.problem } : {}),
                isPending: (command) => context.isPending(command),
                actions: {
                  validate: context.actions.validate,
                  previewFormsImpact: context.actions.previewFormsImpact,
                  publish: context.actions.publish,
                  confirmImpact: context.actions.confirmImpact,
                  confirmImpactSurface: context.actions.confirmImpactSurface,
                  fetchSurfacePage: context.actions.fetchSurfacePage
                }
              }}
            />
          </>
        )
      }
    );

    fireEvent.click(screen.getByText("检查发布条件").closest("button")!);
    const publishButton = (await screen.findByText("发布词条")).closest(
      "button"
    )!;
    fireEvent.click(publishButton);
    await waitFor(() => expect(get).toHaveBeenCalledWith("word-1"));
    fireEvent.click(publishButton);
    expect(publish).toHaveBeenCalledTimes(1);

    await act(async () =>
      resolveGet({ word: refreshed, retired_stable_nodes: [] })
    );
    expect(screen.getByTestId("publish-refresh-revision")).toHaveTextContent(
      "8"
    );
    expect(screen.queryByText("发布词条")).toBeNull();

    const prepareAfterRefresh = screen
      .getByText("检查发布条件")
      .closest("button")!;
    await waitFor(() => expect(prepareAfterRefresh).toBeEnabled());
    fireEvent.click(prepareAfterRefresh);
    fireEvent.click((await screen.findByText("发布词条")).closest("button")!);
    const confirmSurface = (
      await screen.findByText("确认同形提示并重试发布")
    ).closest("button")!;
    await waitFor(() => expect(confirmSurface).toBeEnabled());
    fireEvent.click(confirmSurface);
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(3));

    expect(validate.mock.calls[1]?.[1]).toEqual({
      schema_version: 3,
      base_revision: 8
    });
    expect(impact.mock.calls[1]?.[1]).toEqual(
      expect.objectContaining({ base_revision: 8 })
    );
    expect(publish.mock.calls[1]![1]).not.toBe(publish.mock.calls[0]![1]);
    expect(publish.mock.calls[1]![2]).toEqual({
      schema_version: 3,
      base_revision: 8
    });
    expect(publish.mock.calls[2]![1]).not.toBe(publish.mock.calls[1]![1]);
    expect(publish.mock.calls[2]![2]).toEqual({
      schema_version: 3,
      base_revision: 8,
      confirmed_surface_match_token: "latest-wizard-surface-token"
    });
  });

  it("reconciles a publish revision conflict before allowing a new revision and key", async () => {
    confirmedPublicationAudioFixture();
    const initialWord = word();
    initialWord.capabilities.publication = { mode: "native" };
    initialWord.completed_steps = ["basics", "forms", "meanings"];
    initialWord.max_reachable_step = "preview";
    const refreshed = {
      ...initialWord,
      revision: 9,
      presentation: {
        ...initialWord.presentation,
        label: "wizard revision reconciled"
      }
    };
    let resolveGet!: (value: AdminWordDraftV3Envelope) => void;
    const get = vi.fn(
      () =>
        new Promise<AdminWordDraftV3Envelope>((resolve) => {
          resolveGet = resolve;
        })
    );
    const validate = vi.fn(async (_wordId, input) => ({
      schema_version: 3 as const,
      validated_revision: input.base_revision,
      valid: true,
      issues: []
    }));
    const impact = vi.fn(async (_wordId, input) => ({
      schema_version: 3 as const,
      base_revision: input.base_revision,
      requires_confirmation: false,
      affected: []
    }));
    const publish = vi
      .fn<V3WordRequests["publish"]>()
      .mockRejectedValueOnce(
        new HttpError(409, "stale", [], "revision_conflict")
      )
      .mockResolvedValueOnce(envelope(10, "published latest"));
    renderWizard(requests({ get, impact, publish, validate }), {
      initialWord,
      renderStep: (context) => (
        <>
          <output data-testid="revision-conflict-revision">
            {context.word.revision}
          </output>
          <V3PreviewAndPublishStep
            word={context.word}
            controller={{
              ...(context.validation ? { validation: context.validation } : {}),
              ...(context.impact ? { impact: context.impact } : {}),
              impactConfirmed: context.impactConfirmed,
              issues: context.issues,
              ...(context.problem ? { problem: context.problem } : {}),
              isPending: (command) => context.isPending(command),
              actions: {
                validate: context.actions.validate,
                previewFormsImpact: context.actions.previewFormsImpact,
                publish: context.actions.publish,
                confirmImpact: context.actions.confirmImpact,
                confirmImpactSurface: context.actions.confirmImpactSurface,
                fetchSurfacePage: context.actions.fetchSurfacePage
              }
            }}
          />
        </>
      )
    });

    fireEvent.click(
      screen
        .getByText("检查发布条件", { selector: "button span" })
        .closest("button")!
    );
    const stalePublishButton = (
      await screen.findByText("发布词条", { selector: "button span" })
    ).closest("button")!;
    await waitFor(() => expect(stalePublishButton).toBeEnabled());
    fireEvent.click(stalePublishButton);
    await waitFor(() => expect(get).toHaveBeenCalledWith("word-1"));
    fireEvent.click(stalePublishButton);
    expect(publish).toHaveBeenCalledTimes(1);

    await act(async () =>
      resolveGet({ word: refreshed, retired_stable_nodes: [] })
    );
    expect(screen.getByTestId("revision-conflict-revision")).toHaveTextContent(
      "9"
    );
    expect(
      screen.queryByText("发布词条", { selector: "button span" })
    ).toBeNull();

    const prepareAfterRevisionRefresh = screen
      .getByText("检查发布条件")
      .closest("button")!;
    await waitFor(() => expect(prepareAfterRevisionRefresh).toBeEnabled());
    fireEvent.click(prepareAfterRevisionRefresh);
    const refreshedPublishButton = (
      await screen.findByText("发布词条", { selector: "button span" })
    ).closest("button")!;
    await waitFor(() => expect(refreshedPublishButton).toBeEnabled());
    fireEvent.click(refreshedPublishButton);
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(2));
    expect(validate.mock.calls[1]?.[1]).toEqual({
      schema_version: 3,
      base_revision: 9
    });
    expect(impact.mock.calls[1]?.[1]).toEqual(
      expect.objectContaining({ base_revision: 9 })
    );
    expect(publish.mock.calls[1]![1]).not.toBe(publish.mock.calls[0]![1]);
    expect(publish.mock.calls[1]![2]).toEqual({
      schema_version: 3,
      base_revision: 9
    });
  });

  it("offers a current-scope reconciliation retry after a pending GET is superseded", async () => {
    const getResolvers: Array<(value: AdminWordDraftV3Envelope) => void> = [];
    const get = vi.fn(
      () =>
        new Promise<AdminWordDraftV3Envelope>((resolve) => {
          getResolvers.push(resolve);
        })
    );
    const validate = vi.fn(async (_wordId, input) => ({
      schema_version: 3 as const,
      validated_revision: input.base_revision,
      valid: true,
      issues: []
    }));
    const impact = vi.fn(async (_wordId, input) => ({
      schema_version: 3 as const,
      base_revision: input.base_revision,
      requires_confirmation: false,
      affected: []
    }));
    const publish = vi
      .fn<V3WordRequests["publish"]>()
      .mockRejectedValueOnce(
        new HttpError(409, "stale", [], "revision_conflict")
      )
      .mockResolvedValueOnce(envelope(11, "published after scope retry"));
    const saveForms = vi.fn(async () => envelope(10, "local edit"));
    renderWizard(requests({ get, impact, publish, saveForms, validate }), {
      renderStep: (context) => (
        <>
          <output data-testid="superseded-reconcile-revision">
            {context.word.revision}
          </output>
          <output data-testid="superseded-reconcile-prepared">
            {context.validation?.validated_revision ?? "none"}/
            {context.impact?.base_revision ?? "none"}
          </output>
          <output data-testid="superseded-reconcile-draft">
            {spellingOf(context)}/{String(context.dirtySteps.forms)}
          </output>
          <button type="button" onClick={() => void context.actions.validate()}>
            重新验证
          </button>
          <button
            type="button"
            onClick={() => void context.actions.previewFormsImpact()}
          >
            重新预览影响
          </button>
          <button type="button" onClick={() => void context.actions.publish()}>
            scope 发布
          </button>
          <button
            type="button"
            onClick={() => context.setDraftForms(editedForms(context))}
          >
            supersede scope
          </button>
          <button
            type="button"
            onClick={() => void context.actions.saveForms("save")}
          >
            保存 superseded draft
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("重新验证"));
    await waitFor(() =>
      expect(
        screen.getByTestId("superseded-reconcile-prepared")
      ).toHaveTextContent("1/none")
    );
    fireEvent.click(screen.getByText("重新预览影响"));
    await waitFor(() =>
      expect(
        screen.getByTestId("superseded-reconcile-prepared")
      ).toHaveTextContent("1/1")
    );
    fireEvent.click(screen.getByText("scope 发布"));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByText("supersede scope"));
    await act(async () => getResolvers[0]!(draftEnvelope(8, "stale scope")));

    fireEvent.click(await screen.findByRole("button", { name: /重\s*试/ }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(publish).toHaveBeenCalledTimes(1);
    await act(async () =>
      getResolvers[1]!(draftEnvelope(9, "current scope canonical"))
    );
    // 本地仍有未保存输入：对账拿到的第 9 版先挂起提示，不静默换基线。
    expect(
      await screen.findByText(
        "词条已在别处保存为第 9 版；你在「词形与发音」的修改尚未保存，本地输入仍已保留。"
      )
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("superseded-reconcile-revision")
    ).toHaveTextContent("1");
    expect(publish).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "保留本地修改" }));
    await waitFor(() =>
      expect(
        screen.getByTestId("superseded-reconcile-revision")
      ).toHaveTextContent("9")
    );
    expect(screen.getByTestId("superseded-reconcile-draft")).toHaveTextContent(
      "local edit/true"
    );
    expect(
      screen.getByTestId("superseded-reconcile-prepared")
    ).toHaveTextContent("none/none");

    fireEvent.click(screen.getByText("保存 superseded draft"));
    await waitFor(() =>
      expect(
        screen.getByTestId("superseded-reconcile-revision")
      ).toHaveTextContent("10")
    );
    expect(screen.getByTestId("superseded-reconcile-draft")).toHaveTextContent(
      "local edit/false"
    );

    fireEvent.click(screen.getByText("重新验证"));
    await waitFor(() =>
      expect(
        screen.getByTestId("superseded-reconcile-prepared")
      ).toHaveTextContent("10/none")
    );
    fireEvent.click(screen.getByText("重新预览影响"));
    await waitFor(() =>
      expect(
        screen.getByTestId("superseded-reconcile-prepared")
      ).toHaveTextContent("10/10")
    );
    fireEvent.click(screen.getByText("scope 发布"));
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(2));
    expect(validate.mock.calls.at(-1)?.[1]).toEqual({
      schema_version: 3,
      base_revision: 10
    });
    expect(impact.mock.calls.at(-1)?.[1]).toEqual(
      expect.objectContaining({ base_revision: 10 })
    );
    expect(publish.mock.calls[1]![1]).not.toBe(publish.mock.calls[0]![1]);
    expect(publish.mock.calls[1]![2]).toEqual({
      schema_version: 3,
      base_revision: 10
    });
  });

  it("keeps wizard revision reconciliation blocked until a failed refresh is retried", async () => {
    const get = vi
      .fn<V3WordRequests["get"]>()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(draftEnvelope(9, "refreshed after conflict"));
    const publish = vi
      .fn<V3WordRequests["publish"]>()
      .mockRejectedValue(new HttpError(409, "stale", [], "revision_conflict"));
    renderWizard(requests({ get, publish }), {
      renderStep: (context) => (
        <>
          <output data-testid="revision-refresh-retry">
            {context.word.revision}
          </output>
          <button type="button" onClick={() => void context.actions.publish()}>
            发布并刷新 revision
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("发布并刷新 revision"));
    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();
    fireEvent.click(screen.getByText("发布并刷新 revision"));
    expect(publish).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /重\s*试/ }));
    await waitFor(() =>
      expect(screen.getByTestId("revision-refresh-retry")).toHaveTextContent(
        "9"
      )
    );
    expect(get).toHaveBeenCalledTimes(2);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("does not apply a late publish reconciliation after the Wizard route scope changes", async () => {
    const initialWord = word();
    const nextWord = word();
    nextWord.id = "word-2";
    nextWord.presentation = {
      ...nextWord.presentation,
      label: "next route scope"
    };
    let resolveGet!: (value: AdminWordDraftV3Envelope) => void;
    const source = requests({
      get: vi.fn(
        () =>
          new Promise<AdminWordDraftV3Envelope>((resolve) => {
            resolveGet = resolve;
          })
      ),
      publish: vi
        .fn()
        .mockRejectedValue(new HttpError(409, "stale", [], "revision_conflict"))
    });
    const onWordChange = vi.fn();
    const renderStep = (context: V3WizardSlotContext) => (
      <>
        <output data-testid="route-scope-label">
          {context.word.presentation.label}
        </output>
        <button type="button" onClick={() => void context.actions.publish()}>
          发布并切换路由
        </button>
      </>
    );
    const view = render(
      inRouter(
        <V3WordCreationWizard
          initialWord={initialWord}
          requests={source}
          onWordChange={onWordChange}
          renderStep={renderStep}
        />
      )
    );

    fireEvent.click(screen.getByText("发布并切换路由"));
    await waitFor(() => expect(source.get).toHaveBeenCalledWith("word-1"));
    view.rerender(
      inRouter(
        <V3WordCreationWizard
          initialWord={nextWord}
          requests={source}
          onWordChange={onWordChange}
          renderStep={renderStep}
        />
      )
    );
    expect(screen.getByTestId("route-scope-label")).toHaveTextContent(
      "next route scope"
    );

    await act(async () =>
      resolveGet(draftEnvelope(9, "stale route reconciliation"))
    );
    expect(screen.getByTestId("route-scope-label")).toHaveTextContent(
      "next route scope"
    );
    expect(onWordChange).not.toHaveBeenCalled();
  });

  it.each([
    ["revision", 5, 1],
    ["lifecycle revision", 1, 3]
  ])(
    "supersedes a late publish GET with a same-ID newer initialWord %s without dropping dirty drafts",
    async (_versionKind, revision, lifecycleRevision) => {
      const initialWord = word();
      const newerWord = word(revision, "newer query canonical");
      newerWord.lifecycle_revision = lifecycleRevision;
      let resolveGet!: (value: AdminWordDraftV3Envelope) => void;
      const source = requests({
        get: vi.fn(
          () =>
            new Promise<AdminWordDraftV3Envelope>((resolve) => {
              resolveGet = resolve;
            })
        ),
        publish: vi
          .fn()
          .mockRejectedValue(
            new HttpError(409, "stale", [], "revision_conflict")
          )
      });
      const onWordChange = vi.fn();
      const renderStep = (context: V3WizardSlotContext) => (
        <>
          <output data-testid="same-id-prop-revision">
            {context.word.revision}/{context.word.lifecycle_revision}
          </output>
          <output data-testid="same-id-prop-draft">
            {spellingOf(context)}
          </output>
          <output data-testid="same-id-prop-dirty">
            {String(context.dirtySteps.forms)}
          </output>
          <button type="button" onClick={() => void context.actions.publish()}>
            发布后 refetch
          </button>
          <button
            type="button"
            onClick={() => context.setDraftForms(editedForms(context))}
          >
            在 GET pending 时编辑
          </button>
        </>
      );
      const view = render(
        inRouter(
          <V3WordCreationWizard
            initialWord={initialWord}
            requests={source}
            onWordChange={onWordChange}
            renderStep={renderStep}
          />
        )
      );

      fireEvent.click(screen.getByText("发布后 refetch"));
      await waitFor(() => expect(source.get).toHaveBeenCalledTimes(1));
      fireEvent.click(screen.getByText("在 GET pending 时编辑"));
      view.rerender(
        inRouter(
          <V3WordCreationWizard
            initialWord={newerWord}
            requests={source}
            onWordChange={onWordChange}
            renderStep={renderStep}
          />
        )
      );

      // 内容版本号变了：本地未保存的输入派生自旧版本，挂起新版本并提示冲突、不换基线；
      // 只有生命周期变化时照旧同步。两种情况下迟到的发布对账 GET 都不能覆盖本地输入。
      const contentChanged = revision > initialWord.revision;
      const beforeDecision = contentChanged
        ? `${initialWord.revision}/${initialWord.lifecycle_revision}`
        : `${revision}/${lifecycleRevision}`;
      await waitFor(() =>
        expect(screen.getByTestId("same-id-prop-revision")).toHaveTextContent(
          beforeDecision
        )
      );
      if (contentChanged) {
        expect(
          screen.getByRole("button", { name: "保留本地修改" })
        ).toBeInTheDocument();
      }
      expect(screen.getByTestId("same-id-prop-draft")).toHaveTextContent(
        "local edit"
      );
      expect(screen.getByTestId("same-id-prop-dirty")).toHaveTextContent(
        "true"
      );

      await act(async () =>
        resolveGet(draftEnvelope(4, "older reconciliation response"))
      );
      expect(screen.getByTestId("same-id-prop-revision")).toHaveTextContent(
        beforeDecision
      );
      expect(screen.getByTestId("same-id-prop-draft")).toHaveTextContent(
        "local edit"
      );
      expect(screen.getByTestId("same-id-prop-dirty")).toHaveTextContent(
        "true"
      );
      expect(onWordChange).not.toHaveBeenCalled();

      if (contentChanged) {
        fireEvent.click(screen.getByRole("button", { name: "保留本地修改" }));
        await waitFor(() =>
          expect(screen.getByTestId("same-id-prop-revision")).toHaveTextContent(
            `${revision}/${lifecycleRevision}`
          )
        );
        expect(screen.getByTestId("same-id-prop-draft")).toHaveTextContent(
          "local edit"
        );
        expect(screen.getByTestId("same-id-prop-dirty")).toHaveTextContent(
          "true"
        );
      }
    }
  );

  it("blocks wizard publish after an idempotency reconciliation refresh fails", async () => {
    const latest = draftEnvelope(8, "refreshed after retry");
    const get = vi
      .fn<V3WordRequests["get"]>()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(latest);
    const publish = vi
      .fn<V3WordRequests["publish"]>()
      .mockRejectedValueOnce(
        new HttpError(409, "reused", [], "idempotency_conflict")
      )
      .mockResolvedValueOnce(envelope(9, "must not publish"));
    renderWizard(requests({ get, publish }), {
      renderStep: (context) => (
        <>
          <output data-testid="failed-refresh-revision">
            {context.word.revision}
          </output>
          <button type="button" onClick={() => void context.actions.publish()}>
            发布并对账
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("发布并对账"));
    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();
    fireEvent.click(screen.getByText("发布并对账"));
    expect(publish).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /重\s*试/ }));
    await waitFor(() =>
      expect(screen.getByTestId("failed-refresh-revision")).toHaveTextContent(
        "8"
      )
    );
    expect(get).toHaveBeenCalledTimes(2);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("keeps edits after a 500 and permits an explicit retry", async () => {
    const saveForms = vi
      .fn()
      .mockRejectedValueOnce(new HttpError(500, "boom"))
      .mockResolvedValueOnce(envelope(2, "server saved"));
    renderWizard(requests({ saveForms }));

    fireEvent.click(screen.getByText("编辑"));
    fireEvent.click(screen.getByText("保存"));
    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();
    expect(screen.getByTestId("spelling")).toHaveTextContent("local edit");
    expect(screen.getByTestId("dirty")).toHaveTextContent("true");
    expect(screen.queryByText("有未保存的草稿")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /重\s*试/ }));

    await waitFor(() =>
      expect(screen.getByTestId("revision")).toHaveTextContent("2")
    );
    expect(saveForms).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("有未保存的草稿")).toBeNull();
  });

  it("keeps read-only navigation inert and safely handles absent preview, conflict, POS, and issue POS", async () => {
    const initialWord = word();
    initialWord.status = "published";
    initialWord.forms = { pos: [] };
    const source = requests();
    const results: boolean[] = [];
    const focusField = vi.fn();
    const issueWithoutPos: V3DraftValidationIssue = {
      ...validationIssue(),
      node_id: "orphan-form",
      field: "spelling",
      node_location: {
        node_role: "concrete_form",
        ancestor_node_ids: [],
        form_id: "orphan-form"
      }
    };
    renderWizard(source, {
      initialWord,
      navigationAdapter: { focusField },
      renderStep: (context) => (
        <>
          <output data-testid="read-only">{String(context.readOnly)}</output>
          <output data-testid="active-step">{context.activeStep}</output>
          <output data-testid="optional-pos">
            {context.activePosId ?? "none"}
          </output>
          <button
            type="button"
            onClick={() => context.setActiveStep("meanings")}
          >
            只读切步
          </button>
          <button
            type="button"
            onClick={() => {
              results.push(context.actions.confirmImpact());
              results.push(
                context.actions.confirmImpactSurface(impactSurfacePage(null))
              );
              void context.actions.refreshConflict();
              void context.actions.navigateIssue(issueWithoutPos);
            }}
          >
            无状态安全操作
          </button>
        </>
      )
    });

    expect(screen.getByTestId("read-only")).toHaveTextContent("true");
    expect(screen.getByTestId("optional-pos")).toHaveTextContent("none");
    fireEvent.click(screen.getByText("只读切步"));
    fireEvent.click(screen.getByText("无状态安全操作"));

    expect(screen.getByTestId("active-step")).toHaveTextContent("forms");
    expect(results).toEqual([false, false]);
    expect(source.get).not.toHaveBeenCalled();
    await waitFor(() => expect(focusField).toHaveBeenCalledTimes(1));
  });

  it("passes a surface token to publish and turns the live session read-only", async () => {
    const published = word(2, "published");
    published.status = "published";
    const publish = vi.fn(async () => ({ word: published }));
    renderWizard(requests({ publish }), {
      renderStep: (context) => (
        <>
          <output data-testid="live-read-only">
            {String(context.readOnly)}
          </output>
          <output data-testid="live-step">{context.activeStep}</output>
          <button
            type="button"
            onClick={() => void context.actions.publish("surface-token")}
          >
            带令牌发布
          </button>
          <button
            type="button"
            onClick={() => context.setActiveStep("meanings")}
          >
            发布后切步
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("带令牌发布"));

    await waitFor(() =>
      expect(screen.getByTestId("live-read-only")).toHaveTextContent("true")
    );
    expect(publish).toHaveBeenCalledWith("word-1", expect.any(String), {
      schema_version: 3,
      base_revision: 1,
      confirmed_surface_match_token: "surface-token"
    });
    fireEvent.click(screen.getByText("发布后切步"));
    expect(screen.getByTestId("live-step")).toHaveTextContent("forms");
  });

  it("reuses one publish attempt key when the main publish entry retries an unknown outcome", async () => {
    const publish = vi
      .fn<V3WordRequests["publish"]>()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(envelope(2, "published after retry"));
    renderWizard(requests({ publish }), {
      renderStep: (context) => (
        <button type="button" onClick={() => void context.actions.publish()}>
          主发布入口
        </button>
      )
    });

    fireEvent.click(screen.getByText("主发布入口"));
    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();

    fireEvent.click(screen.getByText("主发布入口"));
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(2));

    expect(publish.mock.calls[1]![1]).toBe(publish.mock.calls[0]![1]);
  });

  it("reuses one publish attempt key when the error panel retries an unknown outcome", async () => {
    const publish = vi
      .fn<V3WordRequests["publish"]>()
      .mockRejectedValueOnce(new HttpError(500, "upstream timeout"))
      .mockResolvedValueOnce(envelope(2, "published after retry"));
    renderWizard(requests({ publish }), {
      renderStep: (context) => (
        <button type="button" onClick={() => void context.actions.publish()}>
          错误面板发布
        </button>
      )
    });

    fireEvent.click(screen.getByText("错误面板发布"));
    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /重\s*试/ }));
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(2));

    expect(publish.mock.calls[1]![1]).toBe(publish.mock.calls[0]![1]);
  });

  it("starts a new publish attempt key after a known successful response", async () => {
    const publish = vi
      .fn<V3WordRequests["publish"]>()
      .mockResolvedValueOnce(envelope(2, "first publish"))
      .mockResolvedValueOnce(envelope(3, "second publish"));
    renderWizard(requests({ publish }), {
      renderStep: (context) => (
        <>
          <output data-testid="publish-revision">
            {context.word.revision}
          </output>
          <button type="button" onClick={() => void context.actions.publish()}>
            连续发布
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("连续发布"));
    await waitFor(() =>
      expect(screen.getByTestId("publish-revision")).toHaveTextContent("2")
    );
    fireEvent.click(screen.getByText("连续发布"));
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(2));

    expect(publish.mock.calls[1]![1]).not.toBe(publish.mock.calls[0]![1]);
    expect(publish.mock.calls[1]![2].base_revision).toBe(2);
  });

  it("rejects a non-terminal impact page and accepts its matching terminal page", async () => {
    const firstPage = impactSurfacePage("cursor-2");
    const terminalPage = impactSurfacePage(null);
    const confirmations: boolean[] = [];
    renderWizard(
      requests({
        impact: vi.fn(async () => ({
          schema_version: 3 as const,
          base_revision: 1,
          requires_confirmation: true,
          affected: [],
          surface_match_page: firstPage
        }))
      }),
      {
        renderStep: (context) => (
          <>
            <output data-testid="surface-impact">
              {context.impact ? "present" : "none"}
            </output>
            <button
              type="button"
              onClick={() => void context.actions.previewFormsImpact()}
            >
              预览 surface 影响
            </button>
            <button
              type="button"
              onClick={() => {
                confirmations.push(context.actions.confirmImpact());
                confirmations.push(
                  context.actions.confirmImpactSurface(firstPage)
                );
                confirmations.push(
                  context.actions.confirmImpactSurface(terminalPage)
                );
              }}
            >
              验证 surface 终页
            </button>
          </>
        )
      }
    );

    fireEvent.click(screen.getByText("预览 surface 影响"));
    await waitFor(() =>
      expect(screen.getByTestId("surface-impact")).toHaveTextContent("present")
    );
    fireEvent.click(screen.getByText("验证 surface 终页"));

    expect(confirmations).toEqual([false, false, true]);
  });

  it("clears a no-effect impact without auto-focusing the first validation issue", async () => {
    const issue = validationIssue();
    const focusField = vi.fn();
    const validate = vi.fn(async () => ({
      schema_version: 3 as const,
      validated_revision: 1,
      valid: false,
      issues: [issue]
    }));
    renderWizard(requests({ validate }), {
      navigationAdapter: { focusField },
      renderStep: (context) => (
        <>
          <output data-testid="validation-state">
            {context.validation?.valid === false ? "invalid" : "none"}
          </output>
          <output data-testid="impact-state">
            {context.impact ? "present" : "none"}/
            {String(context.impactConfirmed)}
          </output>
          <button
            type="button"
            onClick={() => void context.actions.previewFormsImpact()}
          >
            预览无影响
          </button>
          <button type="button" onClick={() => void context.actions.validate()}>
            验证无效
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("预览无影响"));
    await waitFor(() =>
      expect(screen.getByTestId("impact-state")).toHaveTextContent(
        "present/true"
      )
    );
    fireEvent.click(screen.getByText("验证无效"));

    await waitFor(() =>
      expect(screen.getByTestId("validation-state")).toHaveTextContent(
        "invalid"
      )
    );
    expect(screen.getByTestId("impact-state")).toHaveTextContent("none/false");
    expect(focusField).not.toHaveBeenCalled();
  });

  it("drops stale validate and impact responses after a POS supersede", async () => {
    let resolveValidate!: (value: DraftValidationResponseV3) => void;
    let resolveImpact!: (value: FormsImpactResponseV3) => void;
    const validate = vi.fn(
      () =>
        new Promise<DraftValidationResponseV3>((resolve) => {
          resolveValidate = resolve;
        })
    );
    const impact = vi.fn(
      () =>
        new Promise<FormsImpactResponseV3>((resolve) => {
          resolveImpact = resolve;
        })
    );
    renderWizard(requests({ validate, impact }), {
      renderStep: (context) => (
        <>
          <output data-testid="stale-preview-state">
            {context.validation ? "validation" : "none"}/
            {context.impact ? "impact" : "none"}
          </output>
          <button type="button" onClick={() => void context.actions.validate()}>
            延迟验证
          </button>
          <button
            type="button"
            onClick={() => void context.actions.previewFormsImpact()}
          >
            延迟影响
          </button>
          <button
            type="button"
            onClick={() =>
              context.setActivePosId(
                context.activePosId === "pos-2" ? "pos-3" : "pos-2"
              )
            }
          >
            作废预览
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("延迟验证"));
    fireEvent.click(screen.getByText("作废预览"));
    await act(async () =>
      resolveValidate({
        schema_version: 3,
        validated_revision: 1,
        valid: true,
        issues: []
      })
    );
    fireEvent.click(screen.getByText("延迟影响"));
    fireEvent.click(screen.getByText("作废预览"));
    await act(async () =>
      resolveImpact({
        schema_version: 3,
        base_revision: 1,
        requires_confirmation: false,
        affected: []
      })
    );

    expect(screen.getByTestId("stale-preview-state")).toHaveTextContent(
      "none/none"
    );
  });

  it("keeps impact input through a server error and retries that exact command", async () => {
    const impact = vi
      .fn()
      .mockRejectedValueOnce(new HttpError(500, "impact failed"))
      .mockResolvedValueOnce({
        schema_version: 3 as const,
        base_revision: 1,
        requires_confirmation: false,
        affected: []
      });
    renderWizard(requests({ impact }), {
      renderStep: (context) => (
        <>
          <output data-testid="retried-impact">
            {context.impact ? "present" : "none"}
          </output>
          <button
            type="button"
            onClick={() => void context.actions.previewFormsImpact()}
          >
            预览失败后重试
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("预览失败后重试"));
    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();
    fireEvent.click(screen.getByText(/^重\s*试$/u).closest("button")!);

    await waitFor(() =>
      expect(screen.getByTestId("retried-impact")).toHaveTextContent("present")
    );
    expect(impact).toHaveBeenCalledTimes(2);
  });

  it("drops resolved and rejected stale meaning saves", async () => {
    const deferred: Array<{
      resolve: (value: AdminWordV3Envelope) => void;
      reject: (error: unknown) => void;
    }> = [];
    const saveMeanings = vi.fn(
      () =>
        new Promise<AdminWordV3Envelope>((resolve, reject) => {
          deferred.push({ resolve, reject });
        })
    );
    const content: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [],
      pos: []
    };
    renderWizard(requests({ saveMeanings }), {
      renderStep: (context) => (
        <>
          <output data-testid="stale-meaning-problem">
            {context.problem?.kind ?? "none"}
          </output>
          <output data-testid="stale-meaning-revision">
            {context.word.revision}
          </output>
          <button
            type="button"
            onClick={() => void context.actions.saveMeanings(content, "save")}
          >
            延迟保存释义
          </button>
          <button type="button" onClick={() => context.setActivePosId("pos-2")}>
            作废释义一
          </button>
          <button type="button" onClick={() => context.setActivePosId("pos-3")}>
            作废释义二
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("延迟保存释义"));
    fireEvent.click(screen.getByText("作废释义一"));
    await act(async () => deferred[0]!.resolve(envelope(2, "stale")));
    fireEvent.click(screen.getByText("延迟保存释义"));
    fireEvent.click(screen.getByText("作废释义二"));
    await act(async () => deferred[1]!.reject(new HttpError(500, "stale")));

    expect(screen.getByTestId("stale-meaning-revision")).toHaveTextContent("1");
    expect(screen.getByTestId("stale-meaning-problem")).toHaveTextContent(
      "none"
    );
  });

  it("retries a failed conflict refresh without discarding the local comparison", async () => {
    let resolveGet!: (value: AdminWordDraftV3Envelope) => void;
    const get = vi
      .fn()
      .mockRejectedValueOnce(new HttpError(500, "get failed"))
      .mockImplementationOnce(
        () =>
          new Promise<AdminWordDraftV3Envelope>((resolve) => {
            resolveGet = resolve;
          })
      );
    renderWizard(
      requests({
        saveForms: vi.fn(async () => {
          throw new HttpError(409, "stale", [], "revision_conflict");
        }),
        get
      })
    );

    fireEvent.click(screen.getByText("保存"));
    fireEvent.click(await screen.findByRole("button", { name: "刷新并比较" }));
    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();
    const retryButton = screen.getByText(/^重\s*试$/u).closest("button")!;
    await waitFor(() => expect(retryButton).not.toHaveClass("ui-btn-loading"));
    fireEvent.click(retryButton);

    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    await act(async () => resolveGet(draftEnvelope(4, "server latest")));
    expect(screen.getByTestId("revision")).toHaveTextContent("4");
  });

  it("ignores a conflict refresh superseded before its response", async () => {
    let resolveGet!: (value: AdminWordDraftV3Envelope) => void;
    const get = vi.fn(
      () =>
        new Promise<AdminWordDraftV3Envelope>((resolve) => {
          resolveGet = resolve;
        })
    );
    const onWordChange = vi.fn();
    renderWizard(
      requests({
        saveForms: vi.fn(async () => {
          throw new HttpError(409, "stale", [], "revision_conflict");
        }),
        get
      }),
      { onWordChange }
    );

    fireEvent.click(screen.getByText("保存"));
    fireEvent.click(await screen.findByRole("button", { name: "刷新并比较" }));
    fireEvent.click(screen.getByText("切换词性"));
    await act(async () => resolveGet(draftEnvelope(4, "stale server")));

    expect(screen.getByTestId("revision")).toHaveTextContent("1");
    expect(onWordChange).not.toHaveBeenCalled();
  });

  it("adopts the first canonical POS when the optional active POS is empty", async () => {
    const initialWord = word();
    initialWord.forms = { pos: [] };
    renderWizard(requests(), {
      initialWord,
      renderStep: (context) => (
        <>
          <output data-testid="canonical-pos">
            {context.activePosId ?? "none"}
          </output>
          <button
            type="button"
            onClick={() => void context.actions.saveForms("save")}
          >
            保存空词性
          </button>
        </>
      )
    });

    expect(screen.getByTestId("canonical-pos")).toHaveTextContent("none");
    fireEvent.click(screen.getByText("保存空词性"));

    await waitFor(() =>
      expect(screen.getByTestId("canonical-pos")).toHaveTextContent(UUIDS.pos)
    );
  });

  it("blocks same-tick canonical preview and publish after a live draft edit", async () => {
    const source = requests();
    renderWizard(source, {
      renderStep: (context) => (
        <>
          <output data-testid="same-tick-dirty">
            {String(context.hasUnsavedChanges)}
          </output>
          <button
            type="button"
            onClick={() => {
              context.setDraftForms(editedForms(context));
              void context.actions.validate();
              void context.actions.previewFormsImpact();
              void context.actions.publish();
            }}
          >
            同步编辑并检查
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("同步编辑并检查"));

    await waitFor(() =>
      expect(screen.getByTestId("same-tick-dirty")).toHaveTextContent("true")
    );
    expect(source.validate).not.toHaveBeenCalled();
    expect(source.impact).not.toHaveBeenCalled();
    expect(source.publish).not.toHaveBeenCalled();
  });

  it("clears live dirty state when both drafts are restored to canonical content", async () => {
    const source = requests();
    const localMeanings: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [
        { id: "local-group", name_zh: "本地释义", name_en: "Local meaning" }
      ],
      pos: []
    };
    renderWizard(source, {
      renderStep: (context) => (
        <>
          <output data-testid="restored-dirty-state">
            {String(context.dirtySteps.forms)}/
            {String(context.dirtySteps.meanings)}
          </output>
          <button
            type="button"
            onClick={() => {
              context.setDraftForms(editedForms(context));
              context.setDraftMeanings(localMeanings);
            }}
          >
            编辑再还原
          </button>
          <button
            type="button"
            onClick={() => {
              context.setDraftForms(
                structuredClone(expandFormContents(context.word.forms))
              );
              context.setDraftMeanings(
                toWritableMeanings(context.word.meanings)
              );
            }}
          >
            还原 canonical
          </button>
          <button type="button" onClick={() => void context.actions.validate()}>
            还原后校验
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("编辑再还原"));
    expect(screen.getByTestId("restored-dirty-state")).toHaveTextContent(
      "true/true"
    );
    fireEvent.click(screen.getByText("还原 canonical"));
    expect(screen.getByTestId("restored-dirty-state")).toHaveTextContent(
      "false/false"
    );
    fireEvent.click(screen.getByText("还原后校验"));
    await waitFor(() => expect(source.validate).toHaveBeenCalledTimes(1));
  });

  it("syncs canonical meanings projected by a forms save when meanings are clean", async () => {
    const initialWord = word();
    initialWord.meanings = canonicalMeanings(initialWord.forms.pos[0]!.pos_id);
    initialWord.meanings.meaning_groups[0] = {
      id: "initial-group",
      name_zh: "旧释义",
      name_en: "Old"
    };
    initialWord.meanings.pos[0]!.meanings[0]!.meaning_group_id =
      "initial-group";
    const canonical = word(2, "forms normalized");
    canonical.meanings.meaning_groups[0] = {
      id: "projected-group",
      name_zh: "服务端投影释义",
      name_en: "Projected"
    };
    canonical.meanings.pos[0]!.meanings[0]!.meaning_group_id =
      "projected-group";
    renderWizard(
      requests({ saveForms: vi.fn(async () => ({ word: canonical })) }),
      {
        initialWord,
        renderStep: (context) => (
          <>
            <output data-testid="forms-save-projected-meaning">
              {context.draftMeanings.meaning_groups[0]?.name_zh ?? "none"}
            </output>
            <output data-testid="forms-save-projected-dirty">
              {String(context.dirtySteps.forms)}/
              {String(context.dirtySteps.meanings)}
            </output>
            <output data-testid="forms-save-projected-revision">
              {context.word.revision}
            </output>
            <button
              type="button"
              onClick={() => context.setDraftForms(editedForms(context))}
            >
              编辑待保存词形
            </button>
            <button
              type="button"
              onClick={() => void context.actions.saveForms("save")}
            >
              保存并投影释义
            </button>
          </>
        )
      }
    );

    fireEvent.click(screen.getByText("编辑待保存词形"));
    fireEvent.click(screen.getByText("保存并投影释义"));

    await waitFor(() =>
      expect(
        screen.getByTestId("forms-save-projected-revision")
      ).toHaveTextContent("2")
    );
    expect(
      screen.getByTestId("forms-save-projected-meaning")
    ).toHaveTextContent("服务端投影释义");
    expect(screen.getByTestId("forms-save-projected-dirty")).toHaveTextContent(
      "false/false"
    );
  });

  it("syncs canonical forms projected by a meanings save when forms are clean", async () => {
    const localMeanings: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [
        { id: "local-group", name_zh: "待保存释义", name_en: "Local" }
      ],
      pos: []
    };
    const canonical = word(2, "服务端投影词形");
    canonical.meanings.meaning_groups[0] = {
      id: "normalized-group",
      name_zh: "服务端规范释义",
      name_en: "Normalized"
    };
    canonical.meanings.pos[0]!.meanings[0]!.meaning_group_id =
      "normalized-group";
    renderWizard(
      requests({ saveMeanings: vi.fn(async () => ({ word: canonical })) }),
      {
        renderStep: (context) => (
          <>
            <output data-testid="meanings-save-projected-form">
              {spellingOf(context)}
            </output>
            <output data-testid="meanings-save-normalized-meaning">
              {context.draftMeanings.meaning_groups[0]?.name_zh ?? "none"}
            </output>
            <output data-testid="meanings-save-projected-dirty">
              {String(context.dirtySteps.forms)}/
              {String(context.dirtySteps.meanings)}
            </output>
            <output data-testid="meanings-save-projected-revision">
              {context.word.revision}
            </output>
            <button
              type="button"
              onClick={() => context.setDraftMeanings(localMeanings)}
            >
              编辑待保存释义
            </button>
            <button
              type="button"
              onClick={() =>
                void context.actions.saveMeanings(context.draftMeanings, "save")
              }
            >
              保存并投影词形
            </button>
          </>
        )
      }
    );

    fireEvent.click(screen.getByText("编辑待保存释义"));
    fireEvent.click(screen.getByText("保存并投影词形"));

    await waitFor(() =>
      expect(
        screen.getByTestId("meanings-save-projected-revision")
      ).toHaveTextContent("2")
    );
    expect(
      screen.getByTestId("meanings-save-projected-form")
    ).toHaveTextContent("服务端投影词形");
    expect(
      screen.getByTestId("meanings-save-normalized-meaning")
    ).toHaveTextContent("服务端规范释义");
    expect(
      screen.getByTestId("meanings-save-projected-dirty")
    ).toHaveTextContent("false/false");
  });

  it("clears only the successfully saved step while retaining the other live draft", async () => {
    const localMeanings: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [
        { id: "local-group", name_zh: "本地释义", name_en: "Local meaning" }
      ],
      pos: []
    };
    const savedMeanings = word(3, "forms saved");
    savedMeanings.meanings.meaning_groups = localMeanings.meaning_groups;
    savedMeanings.meanings.pos[0]!.meanings[0]!.meaning_group_id =
      "local-group";
    const validate = vi.fn(async () => ({
      schema_version: 3 as const,
      validated_revision: 3,
      valid: true,
      issues: []
    }));
    const savedForms = word(2, "forms saved");
    savedForms.meanings = {
      meaning_groups: [
        {
          id: "projected-group",
          name_zh: "不应覆盖",
          name_en: "Must not replace"
        }
      ],
      pos: []
    };
    const source = requests({
      saveForms: vi.fn(async () => ({ word: savedForms })),
      saveMeanings: vi.fn(async () => ({ word: savedMeanings })),
      validate
    });
    renderWizard(source, {
      renderStep: (context) => (
        <>
          <output data-testid="step-dirty-state">
            {String(context.dirtySteps.forms)}/
            {String(context.dirtySteps.meanings)}
          </output>
          <output data-testid="live-meaning-name">
            {context.draftMeanings.meaning_groups[0]?.name_zh ?? "none"}
          </output>
          <output data-testid="mixed-save-revision">
            {context.word.revision}
          </output>
          <button
            type="button"
            onClick={() => {
              context.setDraftForms(editedForms(context));
              context.setDraftMeanings(localMeanings);
            }}
          >
            编辑两步
          </button>
          <button
            type="button"
            onClick={() => void context.actions.saveForms("save")}
          >
            仅保存词形
          </button>
          <button
            type="button"
            onClick={() =>
              void context.actions.saveMeanings(context.draftMeanings, "save")
            }
          >
            仅保存释义
          </button>
          <button type="button" onClick={() => void context.actions.validate()}>
            尝试校验
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("编辑两步"));
    expect(screen.getByTestId("step-dirty-state")).toHaveTextContent(
      "true/true"
    );
    fireEvent.click(screen.getByText("仅保存词形"));

    await waitFor(() =>
      expect(screen.getByTestId("mixed-save-revision")).toHaveTextContent("2")
    );
    expect(screen.getByTestId("step-dirty-state")).toHaveTextContent(
      "false/true"
    );
    expect(screen.getByTestId("live-meaning-name")).toHaveTextContent(
      "本地释义"
    );
    fireEvent.click(screen.getByText("尝试校验"));
    expect(validate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("仅保存释义"));
    await waitFor(() =>
      expect(screen.getByTestId("mixed-save-revision")).toHaveTextContent("3")
    );
    expect(screen.getByTestId("step-dirty-state")).toHaveTextContent(
      "false/false"
    );
    fireEvent.click(screen.getByText("尝试校验"));
    await waitFor(() => expect(validate).toHaveBeenCalledTimes(1));
  });

  it("收尾提交在向导管线里丢掉没填的译文录入位", async () => {
    const empty = () => ({ version: 2 as const, text: "", annotations: [] });
    const localMeanings = toWritableMeanings(word().meanings);
    const sentence = localMeanings.pos[0]!.meanings[0]!.sentences[0]!;
    // 初/中/高/高 四个录入位，只填了中阶那条。
    sentence.zh_translations = [
      { id: "translation-1", band: "word_for_word", content: empty() },
      {
        id: "translation-2",
        band: "balanced_fluency",
        content: { version: 2, text: "一个中心。", annotations: [] }
      },
      { id: "translation-3", band: "adapted_creation", content: empty() },
      { id: "translation-4", band: "adapted_creation", content: empty() }
    ];
    sentence.zh_text_id = "translation-2";
    const saveForms = vi.fn(async () => ({ word: word(2) }));
    const saveMeanings = vi.fn(
      async (
        _wordId: string,
        _input: Parameters<V3WordRequests["saveMeanings"]>[1]
      ) => ({ word: word(3) })
    );

    renderWizard(requests({ saveForms, saveMeanings }), {
      renderStep: (context) => (
        <>
          <button
            type="button"
            onClick={() => context.setDraftMeanings(localMeanings)}
          >
            摆出四个录入位
          </button>
          <button
            type="button"
            onClick={() =>
              void context.actions.saveMeanings(
                context.draftMeanings,
                "complete"
              )
            }
          >
            收尾提交
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("摆出四个录入位"));
    fireEvent.click(screen.getByText("收尾提交"));

    await waitFor(() => expect(saveMeanings).toHaveBeenCalledTimes(1));
    // 出站 payload 只保留填过的那条；清洗必须发生在 wizard 这一层，
    // 挪回步骤组件里会让「确认影响并完成」那条旁路重新漏掉。
    expect(
      saveMeanings.mock.calls[0]![1].content.pos[0]!.meanings[0]!.sentences[0]!
        .zh_translations
    ).toEqual([
      expect.objectContaining({ id: "translation-2", band: "balanced_fluency" })
    ]);
  });

  it("saves dirty forms before an ordinary meanings save and uses the accepted revision", async () => {
    const localMeanings: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [
        { id: "local-group", name_zh: "待规范释义", name_en: "Local" }
      ],
      pos: []
    };
    const initialWord = word();
    const requestOrder: string[] = [];
    let formsCanonical: AdminWordV3 | undefined;
    const saveForms = vi.fn(
      async (
        _wordId: string,
        input: Parameters<V3WordRequests["saveForms"]>[1]
      ) => {
        requestOrder.push(`forms:${input.base_revision}:${input.intent}`);
        formsCanonical = {
          ...initialWord,
          revision: 2,
          forms: input.content
        };
        return { word: formsCanonical };
      }
    );
    const canonical = word(3, "已顺序保存两步");
    canonical.meanings.meaning_groups[0] = {
      id: "normalized-group",
      name_zh: "规范后释义",
      name_en: "Normalized"
    };
    canonical.meanings.pos[0]!.meanings[0]!.meaning_group_id =
      "normalized-group";
    const saveMeanings = vi.fn(
      async (
        _wordId: string,
        input: Parameters<V3WordRequests["saveMeanings"]>[1]
      ) => {
        requestOrder.push(`meanings:${input.base_revision}:${input.intent}`);
        return { word: { ...canonical, forms: formsCanonical!.forms } };
      }
    );
    renderWizard(requests({ saveForms, saveMeanings }), {
      renderStep: (context) => (
        <>
          <output data-testid="dirty-form-after-meanings-save">
            {spellingOf(context)}
          </output>
          <output data-testid="normalized-meaning-after-save">
            {context.draftMeanings.meaning_groups[0]?.name_zh ?? "none"}
          </output>
          <output data-testid="dirty-form-after-save-state">
            {String(context.dirtySteps.forms)}/
            {String(context.dirtySteps.meanings)}
          </output>
          <output data-testid="dirty-form-save-revision">
            {context.word.revision}
          </output>
          <button
            type="button"
            onClick={() => {
              context.setDraftForms(editedDedicatedForms(context));
              context.setDraftMeanings(bindFirstMeaning(localMeanings));
            }}
          >
            编辑词形和释义
          </button>
          <button
            type="button"
            onClick={() =>
              void context.actions.saveMeanings(context.draftMeanings, "save")
            }
          >
            顺序保存词形和释义
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("编辑词形和释义"));
    fireEvent.click(screen.getByText("顺序保存词形和释义"));

    await waitFor(() =>
      expect(screen.getByTestId("dirty-form-save-revision")).toHaveTextContent(
        "3"
      )
    );
    expect(requestOrder).toEqual(["forms:1:save", "meanings:2:save"]);
    expect(saveMeanings.mock.calls[0]![1].content).toEqual(localMeanings);
    expect(
      screen.getByTestId("dirty-form-after-meanings-save")
    ).toHaveTextContent("local edit");
    expect(
      screen.getByTestId("normalized-meaning-after-save")
    ).toHaveTextContent("规范后释义");
    expect(screen.getByTestId("dirty-form-after-save-state")).toHaveTextContent(
      "false/false"
    );
  });

  it("stops an ordinary meanings save when dirty forms fail and preserves both drafts", async () => {
    const saveForms = vi.fn(
      async (
        _wordId: string,
        _input: Parameters<V3WordRequests["saveForms"]>[1]
      ) => {
        throw new HttpError(409, "stale", [], "revision_conflict");
      }
    );
    const saveMeanings = vi.fn(async () => envelope(2, "must not save"));
    renderWizard(requests({ saveForms, saveMeanings }), {
      initialStep: "meanings",
      renderStep: (context) => (
        <>
          <output data-testid="ordinary-failure-dirty">
            {String(context.dirtySteps.forms)}/
            {String(context.dirtySteps.meanings)}
          </output>
          <output data-testid="ordinary-failure-spelling">
            {spellingOf(context)}
          </output>
          <button
            type="button"
            onClick={() => {
              context.setDraftForms(editedDedicatedForms(context));
              const meanings = structuredClone(context.draftMeanings);
              meanings.meaning_groups[0]!.name_zh = "普通保存仍需保留";
              context.setDraftMeanings(bindFirstMeaning(meanings));
            }}
          >
            编辑普通保存草稿
          </button>
          <button
            type="button"
            onClick={() =>
              void context.actions.saveMeanings(context.draftMeanings, "save")
            }
          >
            普通保存失败
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("编辑普通保存草稿"));
    fireEvent.click(screen.getByText("普通保存失败"));

    expect(
      await screen.findByRole("button", { name: "刷新并比较" })
    ).toBeInTheDocument();
    expect(saveForms).toHaveBeenCalledTimes(1);
    expect(saveForms.mock.calls[0]![1].intent).toBe("save");
    expect(saveMeanings).not.toHaveBeenCalled();
    expect(screen.getByTestId("ordinary-failure-dirty")).toHaveTextContent(
      "true/true"
    );
    expect(screen.getByTestId("ordinary-failure-spelling")).toHaveTextContent(
      "local edit"
    );
  });

  it("does not apply an in-flight publish response after meanings become dirty", async () => {
    let resolvePublish!: (value: AdminWordV3Envelope) => void;
    const publish = vi.fn(
      () =>
        new Promise<AdminWordV3Envelope>((resolve) => {
          resolvePublish = resolve;
        })
    );
    const published = word(2, "published canonical");
    published.status = "published";
    const localMeanings: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [
        { id: "late-group", name_zh: "发布中编辑", name_en: "Late edit" }
      ],
      pos: []
    };
    renderWizard(requests({ publish }), {
      renderStep: (context) => (
        <>
          <output data-testid="stale-publish-status">
            {context.word.status}
          </output>
          <output data-testid="stale-publish-dirty">
            {String(context.dirtySteps.meanings)}
          </output>
          <output data-testid="stale-publish-meaning">
            {context.draftMeanings.meaning_groups[0]?.name_zh ?? "none"}
          </output>
          <button type="button" onClick={() => void context.actions.publish()}>
            延迟发布
          </button>
          <button
            type="button"
            onClick={() => context.setDraftMeanings(localMeanings)}
          >
            发布中编辑释义
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("延迟发布"));
    expect(publish).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("发布中编辑释义"));
    await act(async () => resolvePublish({ word: published }));

    expect(screen.getByTestId("stale-publish-status")).toHaveTextContent(
      "draft"
    );
    expect(screen.getByTestId("stale-publish-dirty")).toHaveTextContent("true");
    expect(screen.getByTestId("stale-publish-meaning")).toHaveTextContent(
      "发布中编辑"
    );
  });

  it("影响预览带 blocked_references 时仍可确认影响，发布步不会点了没反应", async () => {
    const impact = vi.fn(async () => ({
      schema_version: 3 as const,
      base_revision: 1,
      requires_confirmation: true,
      confirmation_token: "publish-impact-token",
      affected: [],
      blocked_references: [
        {
          id: "draft_relation:relation-1",
          kind: "draft_relation" as const,
          target: { pos_id: "pos-1", meaning_id: "meaning-1" },
          stale: true,
          source: { entry_id: "entry-source" }
        }
      ]
    }));
    const confirmations: boolean[] = [];
    renderWizard(requests({ impact }), {
      renderStep: (context) => (
        <>
          <output data-testid="blocked-impact-ready">
            {context.impact ? "ready" : "none"}
          </output>
          <output data-testid="blocked-impact-confirmed">
            {String(context.impactConfirmed)}
          </output>
          <button
            type="button"
            onClick={() => void context.actions.previewFormsImpact()}
          >
            预览发布影响
          </button>
          <button
            type="button"
            onClick={() => confirmations.push(context.actions.confirmImpact())}
          >
            确认发布影响
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("预览发布影响"));
    await waitFor(() =>
      expect(screen.getByTestId("blocked-impact-ready")).toHaveTextContent(
        "ready"
      )
    );
    expect(screen.getByTestId("blocked-impact-confirmed")).toHaveTextContent(
      "false"
    );
    fireEvent.click(screen.getByText("确认发布影响"));
    // 发布只查例句与已发布引用：草稿关联词这类 blocked_references 不能把确认卡死，
    // 真被拒时由发布的 409 列出引用。
    expect(confirmations).toEqual([true]);
    await waitFor(() =>
      expect(screen.getByTestId("blocked-impact-confirmed")).toHaveTextContent(
        "true"
      )
    );
  });

  it("invalidates a confirmed impact token after canonical save advances revision", async () => {
    const impact = vi.fn(async () => ({
      schema_version: 3 as const,
      base_revision: 1,
      requires_confirmation: true,
      confirmation_token: "one-save-only-token",
      affected: []
    }));
    const saveForms = vi
      .fn()
      .mockResolvedValueOnce(envelope(2, "first save"))
      .mockResolvedValueOnce(envelope(3, "second save"));
    renderWizard(requests({ impact, saveForms }), {
      renderStep: (context) => (
        <>
          <output data-testid="token-impact-ready">
            {context.impact ? "ready" : "none"}
          </output>
          <output data-testid="token-save-revision">
            {context.word.revision}
          </output>
          <button
            type="button"
            onClick={() => void context.actions.previewFormsImpact()}
          >
            准备一次性影响
          </button>
          <button
            type="button"
            onClick={() => {
              if (context.actions.confirmImpact()) {
                void context.actions.saveForms("save");
              }
            }}
          >
            确认并保存一次
          </button>
          <button
            type="button"
            onClick={() => void context.actions.saveForms("save")}
          >
            不预览再次保存
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("准备一次性影响"));
    await waitFor(() =>
      expect(screen.getByTestId("token-impact-ready")).toHaveTextContent(
        "ready"
      )
    );
    fireEvent.click(screen.getByText("确认并保存一次"));
    await waitFor(() =>
      expect(screen.getByTestId("token-save-revision")).toHaveTextContent("2")
    );
    fireEvent.click(screen.getByText("不预览再次保存"));
    await waitFor(() => expect(saveForms).toHaveBeenCalledTimes(2));

    expect(saveForms.mock.calls[0]![1]).toMatchObject({
      confirmed_impact_token: "one-save-only-token"
    });
    expect(saveForms.mock.calls[1]![1]).not.toHaveProperty(
      "confirmed_impact_token"
    );
    expect(saveForms.mock.calls[1]![1]).not.toHaveProperty(
      "confirmed_surface_match_token"
    );
  });

  it("invalidates prepared forms tokens after a meanings save advances canonical revision", async () => {
    const impact = vi.fn(async () => ({
      schema_version: 3 as const,
      base_revision: 1,
      requires_confirmation: true,
      confirmation_token: "pre-meanings-save-token",
      affected: []
    }));
    const saveForms = vi.fn(
      async (
        _wordId: string,
        _input: Parameters<V3WordRequests["saveForms"]>[1]
      ) => envelope(3, "forms saved later")
    );
    const localMeanings: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [
        { id: "local-group", name_zh: "推进 revision", name_en: "Advance" }
      ],
      pos: []
    };
    renderWizard(
      requests({
        impact,
        saveMeanings: vi.fn(async () => envelope(2, "meanings saved")),
        saveForms
      }),
      {
        renderStep: (context) => (
          <>
            <output data-testid="meanings-token-impact-ready">
              {context.impact ? "ready" : "none"}
            </output>
            <output data-testid="meanings-token-revision">
              {context.word.revision}
            </output>
            <button
              type="button"
              onClick={() => void context.actions.previewFormsImpact()}
            >
              准备跨步骤 token
            </button>
            <button
              type="button"
              onClick={() => context.actions.confirmImpact()}
            >
              确认跨步骤 token
            </button>
            <button
              type="button"
              onClick={() =>
                void context.actions.saveMeanings(localMeanings, "save")
              }
            >
              保存释义推进 revision
            </button>
            <button
              type="button"
              onClick={() => void context.actions.saveForms("save")}
            >
              revision 后保存词形
            </button>
          </>
        )
      }
    );

    fireEvent.click(screen.getByText("准备跨步骤 token"));
    await waitFor(() =>
      expect(
        screen.getByTestId("meanings-token-impact-ready")
      ).toHaveTextContent("ready")
    );
    fireEvent.click(screen.getByText("确认跨步骤 token"));
    fireEvent.click(screen.getByText("保存释义推进 revision"));
    await waitFor(() =>
      expect(screen.getByTestId("meanings-token-revision")).toHaveTextContent(
        "2"
      )
    );
    fireEvent.click(screen.getByText("revision 后保存词形"));
    await waitFor(() => expect(saveForms).toHaveBeenCalledTimes(1));

    expect(saveForms.mock.calls[0]![1]).toMatchObject({ base_revision: 2 });
    expect(saveForms.mock.calls[0]![1]).not.toHaveProperty(
      "confirmed_impact_token"
    );
    expect(saveForms.mock.calls[0]![1]).not.toHaveProperty(
      "confirmed_surface_match_token"
    );
  });

  it("uses the save flow synchronous lock for same-tick duplicate commands", async () => {
    let resolve!: (value: AdminWordV3Envelope) => void;
    const saveForms = vi.fn(
      () =>
        new Promise<AdminWordV3Envelope>((done) => {
          resolve = done;
        })
    );
    const impact = vi.fn(async () => ({
      schema_version: 3 as const,
      base_revision: 2,
      requires_confirmation: false,
      affected: []
    }));
    const publish = vi.fn(async () => envelope(3, "published"));
    renderWizard(requests({ saveForms, impact, publish }));

    fireEvent.click(screen.getByText("双击保存"));
    await waitFor(() => expect(saveForms).toHaveBeenCalledTimes(1));
    expect(impact).toHaveBeenCalledTimes(1);
    await act(async () => resolve(envelope(2, "saved")));
    fireEvent.click(screen.getByText("保存"));
    await waitFor(() => expect(saveForms).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByTestId("revision")).toHaveTextContent("2")
    );

    fireEvent.click(screen.getByText("双击影响预览"));
    expect(impact).toHaveBeenCalledTimes(3);
    await waitFor(() => expect(impact).toHaveBeenCalledTimes(3));

    fireEvent.click(screen.getByText("双击发布"));
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("does not submit a draft after its surface check is superseded or unmounted", async () => {
    const resolvers: Array<(page: SurfaceMatchPageV3) => void> = [];
    const source = requests({
      impact: vi.fn(async () => ({
        schema_version: 3 as const,
        base_revision: 1,
        requires_confirmation: true,
        affected: [],
        surface_match_page: impactSurfacePage("cursor-2")
      })),
      surfacePage: vi.fn(
        () =>
          new Promise<SurfaceMatchPageV3>((resolve) => resolvers.push(resolve))
      )
    });
    const onWordChange = vi.fn();
    const view = renderWizard(source, { onWordChange });
    fireEvent.click(screen.getByText("保存"));
    await waitFor(() => expect(source.surfacePage).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByText("切换词性"));
    await act(async () => resolvers[0]!(impactSurfacePage(null)));
    expect(source.saveForms).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("保存"));
    await waitFor(() => expect(source.surfacePage).toHaveBeenCalledTimes(2));
    view.unmount();
    await act(async () => resolvers[1]!(impactSurfacePage(null)));
    expect(source.saveForms).not.toHaveBeenCalled();
    expect(onWordChange).not.toHaveBeenCalled();
  });

  it("does not write a pending response after POS supersede or unmount", async () => {
    const resolvers: Array<(value: AdminWordV3Envelope) => void> = [];
    const saveForms = vi.fn(
      () =>
        new Promise<AdminWordV3Envelope>((done) => {
          resolvers.push(done);
        })
    );
    const onWordChange = vi.fn();
    const view = renderWizard(requests({ saveForms }), { onWordChange });

    fireEvent.click(screen.getByText("保存"));
    await waitFor(() => expect(saveForms).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByText("切换词性"));
    await act(async () => resolvers[0]!(envelope(2, "stale")));
    expect(screen.getByTestId("revision")).toHaveTextContent("1");
    expect(onWordChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("保存"));
    await waitFor(() => expect(saveForms).toHaveBeenCalledTimes(2));
    view.unmount();
    await act(async () => resolvers[1]!(envelope(3, "after unmount")));
    expect(onWordChange).not.toHaveBeenCalled();
  });

  it.each([
    "save_forms",
    "save_meanings",
    "impact",
    "validate",
    "publish"
  ] as const)(
    "refreshes an archived canonical after %s returns entry_archived and blocks the stale action",
    async (command) => {
      const archived = word(6, "archived canonical");
      archived.status = "archived";
      archived.archived_at = "2026-08-25T12:00:00Z";
      archived.archived_by = "admin-2";
      const rejected = vi
        .fn()
        .mockRejectedValue(
          new HttpError(409, "entry archived", [], "entry_archived")
        );
      const source = requests({
        ...(command === "save_forms" ? { saveForms: rejected } : {}),
        ...(command === "save_meanings" ? { saveMeanings: rejected } : {}),
        ...(command === "impact" ? { impact: rejected } : {}),
        ...(command === "validate" ? { validate: rejected } : {}),
        ...(command === "publish" ? { publish: rejected } : {}),
        get: vi.fn().mockResolvedValue({
          word: archived,
          retired_stable_nodes: []
        })
      });
      renderWizard(source, {
        renderStep: (context) => (
          <>
            <output data-testid="archived-command-status">
              {context.word.status}
            </output>
            <output data-testid="archived-command-readonly">
              {String(context.readOnly)}
            </output>
            <button
              type="button"
              onClick={() => {
                if (command === "save_forms") {
                  void context.actions.saveForms("save");
                } else if (command === "save_meanings") {
                  void context.actions.saveMeanings(
                    context.draftMeanings,
                    "save"
                  );
                } else if (command === "impact") {
                  void context.actions.previewFormsImpact();
                } else if (command === "validate") {
                  void context.actions.validate();
                } else {
                  void context.actions.publish();
                }
              }}
            >
              触发归档命令
            </button>
          </>
        )
      });

      fireEvent.click(screen.getByText("触发归档命令"));

      await waitFor(() =>
        expect(screen.getByTestId("archived-command-status")).toHaveTextContent(
          "archived"
        )
      );
      expect(screen.getByTestId("archived-command-readonly")).toHaveTextContent(
        "true"
      );
      expect(source.get).toHaveBeenCalledWith("word-1");
      expect(rejected).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByText("触发归档命令"));
      expect(rejected).toHaveBeenCalledTimes(1);
    }
  );

  it("restarts an archived canonical refresh after a newer dirty edit and preserves that draft", async () => {
    const archived = word(7, "archived after concurrent edit");
    archived.status = "archived";
    archived.archived_at = "2026-08-25T12:00:00Z";
    archived.archived_by = "admin-2";
    let resolveFirstGet!: (value: AdminWordDraftV3Envelope) => void;
    const get = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<AdminWordDraftV3Envelope>((resolve) => {
            resolveFirstGet = resolve;
          })
      )
      .mockResolvedValue({ word: archived, retired_stable_nodes: [] });
    const saveForms = vi
      .fn()
      .mockRejectedValue(
        new HttpError(409, "entry archived", [], "entry_archived")
      );
    renderWizard(requests({ get, saveForms }), {
      renderStep: (context) => {
        const setSpelling = (spelling: string) => {
          const next = structuredClone(context.draftForms);
          const variants = next.pos[0]!.forms[0]!.regional_variants;
          if (variants.mode === "common") variants.common.spelling = spelling;
          context.setDraftForms(next);
        };
        return (
          <>
            <output data-testid="archived-dirty-status">
              {context.word.status}/{String(context.readOnly)}
            </output>
            <output data-testid="archived-dirty-spelling">
              {spellingOf(context)}/{String(context.dirtySteps.forms)}
            </output>
            <button type="button" onClick={() => setSpelling("first edit")}>
              第一次编辑
            </button>
            <button
              type="button"
              onClick={() => void context.actions.saveForms("save")}
            >
              保存触发归档
            </button>
            <button type="button" onClick={() => setSpelling("latest edit")}>
              刷新中继续编辑
            </button>
          </>
        );
      }
    });

    fireEvent.click(screen.getByText("第一次编辑"));
    fireEvent.click(screen.getByText("保存触发归档"));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByText("刷新中继续编辑"));
    await act(async () =>
      resolveFirstGet({ word: archived, retired_stable_nodes: [] })
    );

    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByTestId("archived-dirty-status")).toHaveTextContent(
        "archived/true"
      )
    );
    expect(screen.getByTestId("archived-dirty-spelling")).toHaveTextContent(
      "latest edit/true"
    );
  });

  it("keeps archived commands fail-closed until a failed canonical GET is retried", async () => {
    const archived = word(8, "archived after retry");
    archived.status = "archived";
    archived.archived_at = "2026-08-25T12:00:00Z";
    archived.archived_by = "admin-2";
    const get = vi
      .fn()
      .mockRejectedValueOnce(new HttpError(500, "refresh failed"))
      .mockResolvedValueOnce({ word: archived, retired_stable_nodes: [] });
    const saveForms = vi
      .fn()
      .mockRejectedValue(
        new HttpError(409, "entry archived", [], "entry_archived")
      );
    renderWizard(requests({ get, saveForms }), {
      renderStep: (context) => (
        <>
          <output data-testid="archived-retry-status">
            {context.word.status}
          </output>
          <button
            type="button"
            onClick={() => void context.actions.saveForms("save")}
          >
            保存并刷新归档态
          </button>
        </>
      )
    });

    fireEvent.click(screen.getByText("保存并刷新归档态"));
    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();
    fireEvent.click(screen.getByText("保存并刷新归档态"));
    expect(saveForms).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /重\s*试/ }));
    await waitFor(() =>
      expect(screen.getByTestId("archived-retry-status")).toHaveTextContent(
        "archived"
      )
    );
    expect(get).toHaveBeenCalledTimes(2);
    expect(saveForms).toHaveBeenCalledTimes(1);
  });
});

it.each([commonFormFixture(), ukUsFormFixture()])(
  "$regional_variants.mode 共享词形编辑经保存请求与重开保留标注、音色、音频及引用身份",
  async (form) => {
    const expanded = formsFixture({ forms: [form] });
    const shared = applyFormsStructure(
      { forms_format: "shared_v1", contents: [], pos: [] },
      expanded
    );
    if (!("forms_format" in shared)) throw new Error("fixture");
    const initialWord: AdminWordV3 = { ...word(), forms: shared };
    let latest: V3WizardSlotContext;
    let savedWord: AdminWordV3 | undefined;
    let editedContent: (typeof shared.contents)[number] | undefined;
    const source = requests({
      saveForms: vi.fn(async (_id, input) => {
        savedWord = {
          ...initialWord,
          revision: 2,
          forms: structuredClone(input.content)
        };
        return { word: savedWord };
      })
    });
    const view = renderWizard(source, {
      initialWord,
      initialStep: "forms",
      renderStep: (context) => {
        latest = context;
        return (
          <>
            <button
              onClick={() => {
                const forms = context.formContents;
                if (!("forms_format" in forms)) throw new Error("fixture");
                const editor = contentEditorForms(forms.contents[0]!);
                const regions = editor.pos[0]!.forms[0]!.regional_variants;
                for (const [index, variant] of regionalVariants(
                  regions
                ).entries()) {
                  variant.spelling_rich = {
                    version: 2,
                    text: variant.spelling,
                    annotations: [{ type: "italic", start: 0, end: 2 }]
                  };
                  const speech = {
                    content: {
                      version: 2 as const,
                      text: variant.spelling,
                      annotations: [
                        { type: "pause" as const, at: 2, duration_ms: 500 }
                      ]
                    },
                    voice_profile: {
                      voices: [
                        {
                          voice_id: `voice-${index}`,
                          enabled: true,
                          rate_percent: -10
                        }
                      ]
                    }
                  };
                  variant.spelling_speech = speech;
                  const row = variant.pronunciations[0]!;
                  row.dict_phonetic_rich = {
                    version: 2,
                    text: row.dict_phonetic,
                    annotations: []
                  };
                  row.actual_pron_rich = {
                    version: 2,
                    text: row.actual_pron,
                    annotations: [{ type: "italic", start: 0, end: 2 }]
                  };
                  row.style = "citation";
                  row.voice_profile = speech.voice_profile;
                  row.audio_assets = [
                    {
                      id: `019d2c55-1f9e-7f88-a189-a2b8a07154${index}0`,
                      locale: index === 0 ? "en-GB" : "en-US",
                      gender: "female",
                      content_type: "audio/wav",
                      size_bytes: 1024,
                      duration_ms: 500,
                      original_name: "recording.wav",
                      created_at: "2026-10-25T00:00:00Z"
                    }
                  ];
                  row.synthesis = {
                    alphabet: "ipa",
                    ipa: "",
                    ups: "",
                    use_spelling: false,
                    uk: {
                      ipa: "sɛn.tə",
                      ups: "S EH N T AH",
                      ipa_speech: speech,
                      ups_speech: speech
                    },
                    us: {
                      ipa: "sɛn.tɚ",
                      ups: "S EH N T ER",
                      ipa_speech: speech,
                      ups_speech: speech
                    }
                  };
                }
                editedContent = contentFromEditor(editor);
                context.setFormContents(
                  replaceSharedContent(
                    forms,
                    editedContent,
                    context.stableVariantIds,
                    context.pronunciationReferenceIds
                  )
                );
              }}
            >
              编辑共享词形配置
            </button>
            <button onClick={() => void context.actions.saveForms("save")}>
              保存共享词形配置
            </button>
          </>
        );
      }
    });
    fireEvent.click(screen.getByText("编辑共享词形配置"));
    expect(latest!.hasUnsavedChanges).toBe(true);
    const expected = {
      ...shared,
      contents: [structuredClone(editedContent!)]
    };
    const expectedSaved = sanitizeFormsRichText(expected);
    expect(latest!.formContents).toEqual(expected);
    fireEvent.click(screen.getByText("保存共享词形配置"));
    await waitFor(() => expect(latest!.word.revision).toBe(2));
    expect(source.saveForms).toHaveBeenCalledExactlyOnceWith(initialWord.id, {
      schema_version: 3,
      base_revision: 1,
      intent: "save",
      content: expectedSaved
    });
    expect(latest!.formContents).toEqual(expectedSaved);
    expect(latest!.draftForms).toEqual(expandFormContents(expectedSaved));
    expect(latest!.hasUnsavedChanges).toBe(false);
    view.unmount();
    renderWizard(requests(), {
      initialWord: savedWord!,
      initialStep: "forms",
      renderStep: (context) => {
        latest = context;
        return null;
      }
    });
    expect(latest!.formContents).toEqual(expectedSaved);
    expect(latest!.draftForms).toEqual(expandFormContents(expectedSaved));
    expect(latest!.hasUnsavedChanges).toBe(false);
  }
);

it("未保存页面时跨两次内容弹窗地区往返保留完整引用身份", async () => {
  withoutSpeechService();
  const initialWord: AdminWordV3 = word();
  const shared = applyFormsStructure(
    { forms_format: "shared_v1", contents: [], pos: [] },
    word().forms
  );
  if (!("forms_format" in shared)) throw new Error("fixture");
  initialWord.forms = shared;
  const source = requests();
  let latest: V3WizardSlotContext;
  function ContentHost({ context }: { context: V3WizardSlotContext }) {
    const [open, setOpen] = useState(false);
    latest = context;
    if (!("forms_format" in context.formContents)) throw new Error("fixture");
    return (
      <PronunciationPreviewProvider>
        <button onClick={() => setOpen(true)}>打开内容弹窗</button>
        {open && (
          <V3FormContentModal
            forms={context.formContents}
            formId={shared.pos[0]!.forms[0]!.id}
            issues={[]}
            stableVariantIds={context.stableVariantIds}
            pronunciationReferenceIds={context.pronunciationReferenceIds}
            retiredContentSlots={[]}
            onCancel={() => setOpen(false)}
            onConfirm={(next) => {
              if (next) context.setFormContents(next);
              setOpen(false);
            }}
          />
        )}
      </PronunciationPreviewProvider>
    );
  }
  renderWizard(source, {
    initialWord,
    renderStep: (context) => <ContentHost context={context} />
  });
  fireEvent.click(screen.getByText("打开内容弹窗"));
  const splitPhonetics = screen.getByLabelText("音标有英美区别");
  expect(splitPhonetics).not.toBeChecked();
  fireEvent.click(splitPhonetics);
  expect(splitPhonetics).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "确认，应用到草稿" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  );
  fireEvent.click(screen.getByText("打开内容弹窗"));
  const mergePhonetics = screen.getByLabelText("音标有英美区别");
  expect(mergePhonetics).toBeChecked();
  fireEvent.click(mergePhonetics);
  expect(mergePhonetics).not.toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "确认，应用到草稿" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  );
  expect(latest!.formContents.pos).toEqual(shared.pos);
  expect(source.saveForms).not.toHaveBeenCalled();
});

it("词形类型问题可聚焦纯文字锚点", async () => {
  const initialWord: AdminWordV3 = word();
  const shared = applyFormsStructure(
    { forms_format: "shared_v1", contents: [], pos: [] },
    formsFixture({
      forms: [
        commonFormFixture({ pronunciations: [] }),
        commonFormFixture({
          id: UUIDS.form_2,
          form_type: "custom_disabled",
          pronunciations: []
        })
      ]
    })
  );
  if (!("forms_format" in shared)) throw new Error("fixture");
  initialWord.forms = shared;
  const pos = shared.pos[0]!;
  const binding = pos.forms[1]!;
  const member = pos.form_groups[0]!.members.find(
    (row) => row.form_id === binding.id
  )!;
  const issue: V3DraftValidationIssue = {
    ...validationIssue(),
    node_id: binding.id,
    field: "form_type",
    code: "invalid_form_type_for_part_of_speech",
    node_location: {
      node_role: "form",
      ancestor_node_ids: [pos.pos_id, pos.form_groups[0]!.id],
      pos_id: pos.pos_id,
      form_group_id: pos.form_groups[0]!.id,
      form_id: binding.id,
      membership_id: member.id
    }
  };
  const expanded = expandFormContents(shared).pos[0]!;
  renderWizard(requests(), {
    initialWord,
    renderStep: (context) => {
      return (
        <>
          <PronunciationPreviewProvider>
            <V3FormContentOverview
              rows={[
                {
                  membershipId: member.id,
                  form: expanded.forms[1]!,
                  formLabel: "custom_disabled",
                  formTypeAriaLabel: "词形类型",
                  formTypeDisabled: false,
                  formTypeOptions: ["base", "plural"],
                  membershipCount: 1
                }
              ]}
              group={expanded.form_groups[0]!}
              sharedCounts={new Map([[binding.id, 1]])}
              onEdit={() => undefined}
              onFormTypeChange={() => undefined}
              issues={[issue]}
            />
          </PronunciationPreviewProvider>
          <button onClick={() => void context.actions.navigateIssue(issue)}>
            定位词形类型问题
          </button>
        </>
      );
    }
  });
  fireEvent.click(screen.getByText("定位词形类型问题"));
  const target = document.querySelector(
    `[data-v3-node-id="${binding.id}"][data-v3-field="form_type"]`
  )!;
  await waitFor(() => expect(target).toHaveFocus());
  expect(target).toHaveTextContent("custom_disabled");
  expect(
    target.parentElement!.querySelector(
      '[aria-label="调整custom_disabled词形类型"]'
    )
  ).toBeEnabled();
});

it.each([
  ["spelling", "词形英美通用拼写"],
  ["dict_phonetic", "第 1 条发音的字典音标"]
] as const)(
  "仅带共享内容槽位的问题打开内容弹窗并定位实际控件：%s",
  async (field, label) => {
    const initialWord: AdminWordV3 = word();
    const shared = applyFormsStructure(
      { forms_format: "shared_v1", contents: [], pos: [] },
      word().forms
    );
    if (!("forms_format" in shared)) throw new Error("fixture");
    initialWord.forms = shared;
    const content = shared.contents[0]!;
    if (content.regional_variants.mode !== "common") throw new Error("fixture");
    const slotId =
      field === "spelling"
        ? content.regional_variants.common.id
        : content.regional_variants.common.pronunciations[0]!.id;
    const issue: V3DraftValidationIssue = {
      ...validationIssue(),
      node_id: slotId,
      field,
      code:
        field === "spelling"
          ? "variant_spelling_required"
          : "pronunciation_required",
      node_location: {
        node_role: "forms.content",
        ancestor_node_ids: [],
        content_id: content.id,
        content_slot_id: slotId
      }
    };
    renderWizard(requests(), {
      initialWord,
      renderStep: (context) => (
        <FeedbackApp>
          <V3FormsAndPronunciationStep
            sharedForms={shared}
            onSharedFormsChange={context.setFormContents}
            stableVariantIds={context.stableVariantIds}
            value={expandFormContents(context.draftForms)}
            activePosId={context.activePosId}
            onActivePosChange={context.setActivePosId}
            onChange={context.setDraftForms}
            issues={[issue]}
          />
          <button onClick={() => void context.actions.navigateIssue(issue)}>
            定位共享内容槽位
          </button>
        </FeedbackApp>
      )
    });
    expect(
      screen.getByText(
        field === "spelling"
          ? "有待填写项：请填写词形拼写"
          : "有待填写项：请完整填写读法、字典音标和实际发音"
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("定位共享内容槽位"));
    const input = await screen.findByLabelText(label);
    await waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveAttribute("aria-invalid", "true");
  }
);

it.each(["supersede", "unmount"] as const)(
  "共享内容定位在 %s 后不再打开过期弹窗",
  async (end) => {
    const initialWord: AdminWordV3 = word();
    const shared = applyFormsStructure(
      { forms_format: "shared_v1", contents: [], pos: [] },
      word().forms
    );
    if (!("forms_format" in shared)) throw new Error("fixture");
    initialWord.forms = shared;
    const binding = shared.pos[0]!.forms[0]!;
    const open = vi.fn();
    let actions: V3WizardSlotContext["actions"];
    const issue: V3DraftValidationIssue = {
      ...validationIssue(),
      node_id: binding.content_id,
      field: "spelling",
      node_location: {
        node_role: "forms.content",
        ancestor_node_ids: [],
        content_id: binding.content_id
      }
    };
    const view = renderWizard(requests(), {
      initialWord,
      renderStep: (context) => {
        actions = context.actions;
        return (
          <button data-v3-open-content={binding.id} onClick={open}>
            打开内容
          </button>
        );
      }
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    await act(async () => {
      await actions!.navigateIssue(issue);
    });
    if (end === "unmount") view.unmount();
    else
      await act(async () => {
        await actions!.navigateIssue({
          ...issue,
          step: "meanings",
          node_location: {
            node_role: "meanings.meaning",
            ancestor_node_ids: []
          }
        });
      });
    await act(() => vi.runAllTimersAsync());
    expect(open).not.toHaveBeenCalled();
  }
);

it("共享内容定位等待异步挂载的内容编辑按钮", async () => {
  const initialWord: AdminWordV3 = word();
  const shared = applyFormsStructure(
    { forms_format: "shared_v1", contents: [], pos: [] },
    word().forms
  );
  if (!("forms_format" in shared)) throw new Error("fixture");
  initialWord.forms = shared;
  const binding = shared.pos[0]!.forms[0]!;
  const issue: V3DraftValidationIssue = {
    ...validationIssue(),
    node_id: binding.content_id,
    field: "spelling",
    node_location: {
      node_role: "forms.content",
      ancestor_node_ids: [],
      content_id: binding.content_id
    }
  };
  const open = vi.fn();
  let actions: V3WizardSlotContext["actions"];
  let mountButton!: () => void;
  let mountedButton: HTMLButtonElement | undefined;
  onTestFinished(() => mountedButton?.remove());
  renderWizard(requests(), {
    initialWord,
    renderStep: (context) => {
      actions = context.actions;
      mountButton = () => {
        const button = document.createElement("button");
        button.dataset.v3OpenContent = binding.id;
        button.addEventListener("click", open);
        mountedButton = button;
        document.body.append(button);
      };
      return (
        <>
          <input
            data-v3-node-id={binding.id}
            data-v3-field="form_id"
            aria-label="词形定位"
          />
        </>
      );
    }
  });

  const navigation = actions!.navigateIssue(issue);
  mountButton();
  await act(async () => {
    await navigation;
  });
  expect(open).toHaveBeenCalledTimes(1);
});

it("正文关联校验失败定位到所属英文正文输入框", async () => {
  const initialWord = word();
  const en = initialWord.meanings.pos[0]!.meanings[0]!.sentences[0]!.en_text;
  if (en.mode !== "unified") throw new Error("fixture");
  const issue: V3DraftValidationIssue = {
    ...validationIssue(),
    step: "meanings",
    node_id: en.common.id,
    field: "text_links",
    code: "definition_invalid",
    node_location: { node_role: "entry", ancestor_node_ids: [] }
  };
  renderWizard(requests(), {
    initialWord,
    initialStep: "meanings",
    renderStep: (context) => (
      <>
        <textarea
          aria-label="关联出错正文"
          data-v3-node-id={en.common.id}
          data-v3-field="value"
        />
        <button onClick={() => void context.actions.navigateIssue(issue)}>
          定位关联
        </button>
      </>
    )
  });
  fireEvent.click(screen.getByText("定位关联"));
  await waitFor(() =>
    expect(screen.getByLabelText("关联出错正文")).toHaveFocus()
  );
});

describe("新草稿默认录入位", () => {
  const capture = () => {
    const seen: { context?: V3WizardSlotContext } = {};
    return {
      seen,
      renderStep: (context: V3WizardSlotContext) => {
        seen.context = context;
        return null;
      }
    };
  };

  it.each(["setDraftForms", "setFormContents"] as const)(
    "%s 首次新增词性继承已确认的主词，随后手动清空不回填",
    async (setter) => {
      const initialWord: AdminWordV3 = word();
      initialWord.id = `initial-pos-${setter}`;
      initialWord.forms = { forms_format: "shared_v1", contents: [], pos: [] };
      initialWord.meanings = { meaning_groups: [], pos: [] };
      const key = snapshotKey("admin-1", `word-v3:${initialWord.id}`);
      onTestFinished(() => sessionStorage.removeItem(key));
      const { seen, renderStep } = capture();
      const view = renderWizard(requests(), { initialWord, renderStep });
      const added = formsFixture();
      const variant = added.pos[0]!.forms[0]!.regional_variants;
      if (variant.mode !== "common") throw new Error("fixture");
      variant.common.spelling = "";
      act(() =>
        setter === "setFormContents"
          ? seen.context!.setFormContents(
              applyFormsStructure(initialWord.forms, added)
            )
          : seen.context!.setDraftForms(added)
      );
      expect(spellingOf(seen.context!)).toBe("centre");
      const cleared = structuredClone(seen.context!.formContents);
      if (!("contents" in cleared)) throw new Error("fixture");
      const clearedVariant = cleared.contents[0]!.regional_variants;
      if (clearedVariant.mode !== "common") throw new Error("fixture");
      clearedVariant.common.spelling = "";
      act(() => seen.context!.setFormContents(cleared));
      expect(spellingOf(seen.context!)).toBe("");
      view.unmount();
      const reopened = capture();
      renderWizard(requests(), {
        initialWord,
        renderStep: reopened.renderStep
      });
      fireEvent.click(screen.getByRole("button", { name: "恢复编辑" }));
      expect(reopened.seen.context!.draftForms.pos).toHaveLength(1);
      expect(spellingOf(reopened.seen.context!)).toBe("");
    }
  );

  it("词义草稿跳过自动补齐的词形，连续保存后保留词形模板和未保存状态", async () => {
    const key = snapshotKey("admin-1", "word-v3:word-1");
    const previousSnapshot = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    onTestFinished(() => {
      if (previousSnapshot === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, previousSnapshot);
    });
    const initialWord = word();
    let canonical: AdminWordV3 = initialWord;
    const saveMeanings = vi.fn<V3WordRequests["saveMeanings"]>(
      async (_wordId, input) => {
        canonical = {
          ...canonical,
          revision: canonical.revision + 1,
          meanings: {
            ...canonical.meanings,
            meaning_groups: input.content.meaning_groups
          }
        };
        return { word: canonical };
      }
    );
    const source = requests({ saveMeanings });
    const { seen, renderStep } = capture();
    const view = renderWizard(source, {
      initialWord,
      initialStep: "meanings",
      partOfSpeechCatalog: partOfSpeechCatalogFixture,
      prefillNewDraft: true,
      renderStep
    });
    await waitFor(() =>
      expect(seen.context!.draftForms.pos[0]!.forms.length).toBeGreaterThan(1)
    );
    const filledForms = structuredClone(seen.context!.draftForms);
    for (const name of ["第一版词义", "第二版词义"]) {
      act(() => {
        const content = structuredClone(seen.context!.draftMeanings);
        content.meaning_groups[0]!.name_zh = name;
        seen.context!.setDraftMeanings(content);
      });
      await act(() =>
        seen.context!.actions.saveMeanings(seen.context!.draftMeanings, "save")
      );
      expect(seen.context!.draftMeanings.meaning_groups[0]!.name_zh).toBe(name);
      expect(seen.context!.draftForms).toEqual(filledForms);
      expect(seen.context!.dirtySteps).toEqual({
        forms: true,
        meanings: false
      });
    }
    expect(source.saveForms).not.toHaveBeenCalled();
    expect(
      saveMeanings.mock.calls.map(([, input]) => input.base_revision)
    ).toEqual([1, 2]);
    view.unmount();
    const reopened = capture();
    renderWizard(source, {
      initialWord: canonical,
      initialStep: "forms",
      renderStep: reopened.renderStep
    });
    fireEvent.click(screen.getByRole("button", { name: "恢复编辑" }));
    expect(reopened.seen.context!.draftForms).toEqual(filledForms);
    expect(
      reopened.seen.context!.draftMeanings.meaning_groups[0]!.name_zh
    ).toBe("第二版词义");
  });

  it("刚创建时铺出词形模板并把语义区间摆够默认条数", async () => {
    const { seen, renderStep } = capture();
    renderWizard(requests(), {
      partOfSpeechCatalog: partOfSpeechCatalogFixture,
      prefillNewDraft: true,
      renderStep
    });

    await waitFor(() =>
      expect(seen.context!.draftMeanings.meaning_groups).toHaveLength(5)
    );
    // 新建词条摆一次该词性名下的词形类型（禅道 TASK#7），挂在别的词性下的不摆；
    // 摆完就是普通草稿数据，删掉哪行就是哪行，再进草稿不会补回来。
    const expected = [
      "base",
      ...(partOfSpeechCatalogFixture.items.find((item) => item.code === "noun")
        ?.allowed_form_types ?? [])
    ];
    expect(
      seen.context!.draftForms.pos[0]!.forms.map((form) => form.form_type)
    ).toEqual(expected);
    // 铺出来的是未保存改动，得由录入者保存才入库。
    expect(seen.context!.hasUnsavedChanges).toBe(true);
    const withoutTemplate = structuredClone(seen.context!.draftForms);
    const pos = withoutTemplate.pos[0]!;
    pos.forms = pos.forms.filter((form) => form.form_type === "base");
    pos.form_groups[0]!.members = pos.form_groups[0]!.members.filter((member) =>
      pos.forms.some((form) => form.id === member.form_id)
    );
    act(() => seen.context!.setDraftForms(withoutTemplate));
    expect(seen.context!.draftForms).toEqual(withoutTemplate);
    // 新建标记仍在，后续编辑触发重渲染也不能再铺一次。
    act(() => seen.context!.setDraftForms(structuredClone(withoutTemplate)));
    expect(seen.context!.draftForms).toEqual(withoutTemplate);
  });

  it("删除模板行后经过保存请求和 canonical 响应，重新挂载不回补", async () => {
    withoutSpeechService();
    const initialWord = word();
    let savedWord: AdminWordV3 | undefined;
    const saveForms = vi.fn<V3WordRequests["saveForms"]>(
      async (_wordId, input) => {
        savedWord = {
          ...initialWord,
          revision: 2,
          forms: structuredClone(input.content)
        };
        return { word: savedWord };
      }
    );
    const { seen, renderStep: captureStep } = capture();
    const renderStep = (context: V3WizardSlotContext) => {
      captureStep(context);
      return (
        <V3FormsAndPronunciationStep
          value={context.draftForms}
          onChange={context.setDraftForms}
          issues={[]}
          stableVariantIds={context.stableVariantIds}
        />
      );
    };
    const view = renderWizard(requests({ saveForms }), {
      initialWord,
      initialStep: "forms",
      partOfSpeechCatalog: partOfSpeechCatalogFixture,
      prefillNewDraft: true,
      renderStep
    });
    await waitFor(() =>
      expect(seen.context!.draftForms.pos[0]!.forms.length).toBeGreaterThan(1)
    );
    const deleted = seen.context!.draftForms.pos[0]!.forms[1]!;
    fireEvent.click(screen.getByLabelText("删除变化组 1 的词形 2"));
    expect(screen.queryByLabelText("删除词形及相关发音")).toBeNull();
    await waitFor(() =>
      expect(seen.context!.draftForms.pos[0]!.forms).not.toContainEqual(deleted)
    );
    const expectedForms = structuredClone(seen.context!.draftForms);
    await act(async () => {
      await seen.context!.actions.saveForms("save");
    });
    expect(saveForms).toHaveBeenCalledTimes(1);
    expect(saveForms.mock.calls[0]![1]).toMatchObject({
      base_revision: 1,
      intent: "save",
      content: expectedForms
    });
    expect(seen.context!.word.revision).toBe(2);
    expect(seen.context!.word.forms).toEqual(expectedForms);
    expect(seen.context!.draftForms).toEqual(expectedForms);
    view.unmount();

    const reopened = capture();
    renderWizard(requests(), {
      initialWord: savedWord!,
      initialStep: "forms",
      partOfSpeechCatalog: partOfSpeechCatalogFixture,
      prefillNewDraft: true,
      renderStep: reopened.renderStep
    });
    await waitFor(() => expect(reopened.seen.context).toBeDefined());
    expect(reopened.seen.context!.draftForms).toEqual(expectedForms);
    expect(reopened.seen.context!.hasUnsavedChanges).toBe(false);
    expect(
      reopened.seen.context!.draftForms.pos[0]!.forms.some(
        (form) => form.form_type === deleted.form_type
      )
    ).toBe(false);
  });

  it("草稿已经存过就不再铺，哪怕创建态的标记还在", async () => {
    const { seen, renderStep } = capture();
    // revision 一旦 >1 就说明这份草稿保存过：F5 会把创建态的 location.state 原样恢复，
    // 这时再铺一次会把用户删掉的行补回来。
    renderWizard(requests(), {
      initialWord: word(2),
      partOfSpeechCatalog: partOfSpeechCatalogFixture,
      prefillNewDraft: true,
      renderStep
    });

    await waitFor(() => expect(seen.context).toBeDefined());
    expect(
      seen.context!.draftForms.pos[0]!.forms.map((form) => form.form_type)
    ).toEqual(["base"]);
    expect(seen.context!.draftMeanings.meaning_groups).toHaveLength(1);
    expect(seen.context!.hasUnsavedChanges).toBe(false);
  });

  it("打开已有草稿时一个字段都不动", async () => {
    const { seen, renderStep } = capture();
    renderWizard(requests(), {
      partOfSpeechCatalog: partOfSpeechCatalogFixture,
      renderStep
    });

    await waitFor(() => expect(seen.context).toBeDefined());
    expect(
      seen.context!.draftForms.pos[0]!.forms.map((form) => form.form_type)
    ).toEqual(["base"]);
    expect(seen.context!.draftMeanings.meaning_groups).toHaveLength(1);
    expect(seen.context!.hasUnsavedChanges).toBe(false);
  });
});

it("词形页将专用状态与绑定一次保存；失败保留选择，成功后清除绑定脏状态", async () => {
  const initial = word();
  initial.capabilities.atomic_form_meaning_bindings = true;
  const groupId = initial.forms.pos[0]!.form_groups[0]!.id;
  const meaningId = initial.meanings.pos[0]!.meanings[0]!.id;
  let server = structuredClone(initial);
  let attempt = 0;
  const source = requests({
    saveForms: vi.fn(async (_id, input) => {
      expect(input.meaning_bindings).toEqual([
        { meaning_id: meaningId, form_group_id: groupId }
      ]);
      if (attempt++ === 0) throw new HttpError(500, "temporary failure");
      server = {
        ...server,
        revision: server.revision + 1,
        forms: input.content,
        meanings: structuredClone(server.meanings)
      };
      server.meanings.pos[0]!.meanings[0]!.form_group_id = groupId;
      return { word: server };
    })
  });
  renderWizard(source, {
    initialWord: initial,
    renderStep: (context) => (
      <>
        <button
          onClick={() => {
            const forms = structuredClone(context.draftForms);
            forms.pos[0]!.form_groups[0]!.scope = "dedicated";
            const meanings = structuredClone(context.draftMeanings);
            meanings.pos[0]!.meanings[0]!.form_group_id = groupId;
            context.setDraftForms(forms);
            context.setDraftMeanings(meanings);
          }}
        >
          配置绑定
        </button>
        <button onClick={() => void context.actions.saveForms("save")}>
          保存绑定
        </button>
        <output data-testid="binding-dirty">
          {String(context.dirtySteps.forms)}/
          {String(context.dirtySteps.meanings)}
        </output>
        <output data-testid="local-binding">
          {context.draftMeanings.pos[0]!.meanings[0]!.form_group_id}
        </output>
        <output data-testid="binding-revision">{context.word.revision}</output>
      </>
    )
  });
  fireEvent.click(screen.getByText("配置绑定"));
  fireEvent.click(screen.getByText("保存绑定"));
  await waitFor(() => expect(source.saveForms).toHaveBeenCalledTimes(1));
  expect(screen.getByTestId("binding-dirty")).toHaveTextContent("true/true");
  expect(screen.getByTestId("local-binding")).toHaveTextContent(groupId);
  await waitFor(() => expect(screen.getByText("保存绑定")).toBeEnabled());
  fireEvent.click(screen.getByText("保存绑定"));
  await waitFor(() =>
    expect(screen.getByTestId("binding-revision")).toHaveTextContent("2")
  );
  expect(screen.getByTestId("binding-dirty")).toHaveTextContent("false/false");
  expect(source.saveMeanings).not.toHaveBeenCalled();
});

it("解除专用绑定后选回原词义不应留下假脏状态，实际释义修改仍标记未保存", () => {
  const initial = word();
  const groupId = initial.forms.pos[0]!.form_groups[0]!.id;
  initial.forms.pos[0]!.form_groups[0]!.scope = "dedicated";
  initial.meanings.pos[0]!.meanings[0]!.form_group_id = groupId;
  const source = requests();
  renderWizard(source, {
    initialWord: initial,
    renderStep: (context) => {
      const setBound = (bound: boolean) => {
        const forms = structuredClone(context.draftForms);
        forms.pos[0]!.form_groups[0]!.scope = bound ? "dedicated" : "general";
        const meanings = structuredClone(context.draftMeanings);
        delete meanings.pos[0]!.meanings[0]!.form_group_id;
        meanings.pos[0]!.meanings[0]!.form_group_ids = bound ? [groupId] : [];
        context.setDraftForms(forms);
        context.setDraftMeanings(meanings);
      };
      return (
        <>
          <button onClick={() => setBound(false)}>解除专用绑定</button>
          <button onClick={() => setBound(true)}>选回原绑定</button>
          <button
            onClick={() => {
              const meanings = structuredClone(context.draftMeanings);
              const definition = meanings.pos[0]!.meanings[0]!.definitions[0]!;
              if (definition.definition_mode === "zh_definition")
                definition.content.text = "真正改过的释义";
              context.setDraftMeanings(meanings);
            }}
          >
            改释义
          </button>
          <output data-testid="restored-binding-dirty">
            {String(context.dirtySteps.forms)}/
            {String(context.dirtySteps.meanings)}/
            {String(context.hasUnsavedChanges)}
          </output>
        </>
      );
    }
  });
  fireEvent.click(screen.getByText("解除专用绑定"));
  expect(screen.getByTestId("restored-binding-dirty")).toHaveTextContent(
    "true/true/true"
  );
  fireEvent.click(screen.getByText("选回原绑定"));
  expect(screen.getByTestId("restored-binding-dirty")).toHaveTextContent(
    "false/false/false"
  );
  fireEvent.click(screen.getByText("改释义"));
  expect(screen.getByTestId("restored-binding-dirty")).toHaveTextContent(
    "false/true/true"
  );
  expect(source.saveForms).not.toHaveBeenCalled();
  expect(source.saveMeanings).not.toHaveBeenCalled();
});

beforeEach(() => {
  useAuthStore.setState({
    profile: {
      id: "admin-1",
      role: "super_admin",
      permission_version: 1,
      catalog_version: "catalog-v1",
      phone: "13800138000",
      display_name: "向导发布测试",
      permissions: [],
      preferences: { dialect: "uk" }
    }
  });
});

it("仅关联保存不自动拆分已有通用语法变体或重建节点", async () => {
  const initial = word();
  initial.forms.pos[0]!.form_groups[0]!.dialect_rules.spelling_mode =
    "distinguish";
  const variant = initial.meanings.pos[0]!.grammar_structures[0]!.variants[0]!;
  variant.form_links = [
    {
      id: "link",
      source_segments: [{ start: 0, end: 7, surface: "grammar" }],
      target_word_id: initial.id,
      target_pos_id: initial.forms.pos[0]!.pos_id,
      target_form_id: "form",
      target_variant_id: "variant",
      target_dialect: "common"
    }
  ];
  const saved = structuredClone(initial);
  saved.revision = 2;
  saved.meanings.pos[0]!.grammar_structures[0]!.variants[0]!.form_links = [];
  const saveMeanings = vi.fn<V3WordRequests["saveMeanings"]>(async () => ({
    word: saved
  }));
  renderWizard(requests({ saveMeanings }), {
    initialWord: initial,
    contentEditing: false,
    renderStep: (context) => (
      <>
        <output data-testid="association-draft">
          {JSON.stringify(context.draftMeanings)}
        </output>
        <button
          onClick={() => {
            const next = structuredClone(context.draftMeanings);
            next.pos[0]!.grammar_structures[0]!.variants[0]!.form_links = [];
            context.setDraftMeanings(next);
          }}
        >
          清除词形关联
        </button>
        <button
          onClick={() =>
            void context.actions.saveMeanings(context.draftMeanings, "save")
          }
        >
          保存关联
        </button>
      </>
    )
  });
  expect(
    JSON.parse(screen.getByTestId("association-draft").textContent!)
  ).toEqual(toWritableMeanings(initial.meanings));
  fireEvent.click(screen.getByText("清除词形关联"));
  fireEvent.click(screen.getByText("保存关联"));
  await waitFor(() => expect(saveMeanings).toHaveBeenCalledTimes(1));
  expect(saveMeanings.mock.calls[0]?.[1].content).toEqual(
    toWritableMeanings(saved.meanings)
  );
  await waitFor(() =>
    expect(
      JSON.parse(screen.getByTestId("association-draft").textContent!)
    ).toEqual(toWritableMeanings(saved.meanings))
  );
});

it("局部词义保存只发一次有 revision 的聚合请求，保留另一步词形草稿", async () => {
  const source = requests();
  function LocalSave() {
    const save = useVoiceSave();
    return (
      <button onClick={() => void save!.save("grammar")}>保存局部语法</button>
    );
  }
  renderWizard(source, {
    renderStep: (context) => (
      <>
        <Slot context={context} />
        <LocalSave />
      </>
    )
  });
  fireEvent.click(screen.getByText("编辑"));
  fireEvent.click(screen.getByText("保存局部语法"));
  await waitFor(() => expect(source.saveMeanings).toHaveBeenCalledOnce());
  await waitFor(() =>
    expect(screen.getByTestId("revision")).toHaveTextContent("2")
  );
  expect(source.saveForms).not.toHaveBeenCalled();
  expect(vi.mocked(source.saveMeanings).mock.calls[0]![1]).toMatchObject({
    base_revision: 1,
    intent: "save"
  });
  expect(screen.getByTestId("spelling")).toHaveTextContent("local edit");
});

it("后台音频保存保留非音频字段并推进 revision", async () => {
  const initialWord = word();
  const variant = regionalVariants(
    initialWord.forms.pos[0]!.forms[0]!.regional_variants
  )[0]!;
  variant.pronunciations[0]!.dict_phonetic_rich = {
    version: 2,
    text: "stale phonetic",
    annotations: []
  };
  const saveAudio = vi.fn<V3WordRequests["saveAudio"]>(async () =>
    envelope(2, "centre")
  );
  const source = requests({ saveAudio });
  function BackgroundAudioSave() {
    const save = useVoiceSave();
    return (
      <button onClick={() => void save?.saveAudio?.()}>保存后台音频</button>
    );
  }
  renderWizard(source, {
    initialWord,
    renderStep: (context) => (
      <>
        <Slot context={context} />
        <BackgroundAudioSave />
      </>
    )
  });
  fireEvent.click(screen.getByText("保存后台音频"));
  await waitFor(() => expect(saveAudio).toHaveBeenCalledOnce());
  const submitted = expandFormContents(saveAudio.mock.calls[0]![1].forms);
  const submittedVariant = regionalVariants(
    submitted.pos[0]!.forms[0]!.regional_variants
  )[0]!;
  expect(submittedVariant.pronunciations[0]!.dict_phonetic_rich).toEqual({
    version: 2,
    text: "stale phonetic",
    annotations: []
  });
  await waitFor(() =>
    expect(screen.getByTestId("revision")).toHaveTextContent("2")
  );
});

it("完整词形保存进行中时串行等待后台音频保存", async () => {
  let resolveForms!: (value: AdminWordV3Envelope) => void;
  const saveForms = vi.fn<V3WordRequests["saveForms"]>(
    () =>
      new Promise<AdminWordV3Envelope>((resolve) => {
        resolveForms = resolve;
      })
  );
  const saveAudio = vi.fn<V3WordRequests["saveAudio"]>(async () =>
    envelope(3, "centre")
  );
  const source = requests({ saveForms, saveAudio });
  function ConcurrentSaves({ context }: { context: V3WizardSlotContext }) {
    const save = useVoiceSave();
    return (
      <>
        <button onClick={() => void context.actions.saveForms("save")}>
          保存完整草稿
        </button>
        <button onClick={() => void save?.saveAudio?.()}>保存后台音频</button>
      </>
    );
  }

  renderWizard(source, {
    renderStep: (context) => (
      <>
        <Slot context={context} />
        <ConcurrentSaves context={context} />
      </>
    )
  });

  fireEvent.click(screen.getByText("保存完整草稿"));
  await waitFor(() => expect(saveForms).toHaveBeenCalledOnce());

  fireEvent.click(screen.getByText("保存后台音频"));
  await act(async () => {});
  expect(saveAudio).not.toHaveBeenCalled();

  await act(async () => resolveForms(envelope(2, "centre")));
  await waitFor(() => expect(saveAudio).toHaveBeenCalledOnce());
  expect(saveForms.mock.calls[0]![1].base_revision).toBe(1);
  expect(saveAudio.mock.calls[0]![1].base_revision).toBe(2);
});

it("作废在途保存后允许同命令的新草稿再次保存", async () => {
  const deferred: Array<(value: AdminWordV3Envelope) => void> = [];
  const saveForms = vi.fn<V3WordRequests["saveForms"]>(
    () =>
      new Promise<AdminWordV3Envelope>((resolve) => {
        deferred.push(resolve);
      })
  );
  const source = requests({ saveForms });
  renderWizard(source, {
    renderStep: (context) => (
      <>
        <Slot context={context} />
        <button onClick={() => context.setActivePosId("pos-2")}>
          作废在途保存
        </button>
      </>
    )
  });

  fireEvent.click(screen.getByText("保存"));
  await waitFor(() => expect(saveForms).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByText("作废在途保存"));
  fireEvent.click(screen.getByText("保存"));
  await act(async () => deferred[0]!(envelope(2, "stale")));

  await waitFor(() => expect(saveForms).toHaveBeenCalledTimes(2));
});

it("词形保存等待默认配音回写，再提交包含新资产的当前草稿", async () => {
  const source = requests();
  let finish!: (ready: boolean) => void;
  const generated = new Promise<boolean>((resolve) => {
    finish = resolve;
  });
  function PendingAudio({ context }: { context: V3WizardSlotContext }) {
    const save = useVoiceSave();
    useEffect(() => {
      save!.audioTasks!.set("default-audio", () => generated);
      return () => {
        save!.audioTasks!.delete("default-audio");
      };
    }, [save]);
    return (
      <>
        <Slot context={context} />
        <button
          onClick={() => {
            const next = structuredClone(context.draftForms);
            const variants = next.pos[0]!.forms[0]!.regional_variants;
            if (variants.mode !== "common")
              throw new Error("expected common fixture");
            variants.common.spelling_speech = {
              content: {
                version: 2,
                text: variants.common.spelling,
                annotations: []
              },
              voice_profile: {
                voices: [
                  {
                    voice_id: "sonia",
                    enabled: true,
                    rate_percent: 0,
                    audio_asset_id: UUIDS.pronunciation
                  }
                ]
              }
            };
            flushSync(() => context.setDraftForms(next));
            finish(true);
          }}
        >
          完成后台音频生成
        </button>
      </>
    );
  }
  renderWizard(source, {
    renderStep: (context) => <PendingAudio context={context} />
  });
  fireEvent.click(screen.getByText("保存"));
  expect(source.saveForms).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("完成后台音频生成"));
  await waitFor(() => expect(source.saveForms).toHaveBeenCalledOnce());
  expect(
    JSON.stringify(vi.mocked(source.saveForms).mock.calls[0]![1].content)
  ).toContain(`"audio_asset_id":"${UUIDS.pronunciation}"`);
});

it("实际发音局部保存跳过默认配音等待", async () => {
  const source = requests();
  let registered = false;
  const pending = new Promise<boolean>(() => {});
  function PendingAudio({ context }: { context: V3WizardSlotContext }) {
    const save = useVoiceSave();
    useEffect(() => {
      save!.audioTasks!.set("default-audio", () => pending);
      registered = true;
      return () => {
        save!.audioTasks!.delete("default-audio");
      };
    }, [save]);
    return (
      <>
        <Slot context={context} />
        <button
          onClick={() => void save!.save(undefined, { skipAudioTasks: true })}
        >
          保存实际发音
        </button>
      </>
    );
  }
  renderWizard(source, {
    renderStep: (context) => <PendingAudio context={context} />
  });
  await waitFor(() => expect(registered).toBe(true));
  fireEvent.click(screen.getByText("保存实际发音"));
  await waitFor(() => expect(source.saveForms).toHaveBeenCalledOnce());
});

function formReferenceSlot(context: V3WizardSlotContext) {
  return (
    <>
      <Slot context={context} />
      <button
        onClick={() => context.registerSentenceLeaveGuard?.(async () => false)}
      >
        打开参考浮窗
      </button>
      <button onClick={() => context.registerSentenceLeaveGuard?.(undefined)}>
        关闭参考浮窗
      </button>
      <button onClick={() => void context.actions.refreshConflict()}>
        调用冲突刷新
      </button>
    </>
  );
}

it("参考浮窗打开期间延后自动换版，关闭后才采用没有外层修改的新版本", async () => {
  const source = requests();
  const view = renderWizard(source, { renderStep: formReferenceSlot });
  fireEvent.click(screen.getByText("打开参考浮窗"));
  view.rerender(
    inRouter(
      <V3WordCreationWizard
        initialWord={word(2, "remote update")}
        requests={source}
        renderStep={formReferenceSlot}
      />
    )
  );
  expect(screen.getByTestId("revision")).toHaveTextContent("1");
  expect(screen.getByTestId("spelling")).toHaveTextContent("centre");
  expect(screen.getByRole("button", { name: "保留本地修改" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "放弃本地修改" })).toBeDisabled();
  fireEvent.click(screen.getByText("关闭参考浮窗"));
  await waitFor(() =>
    expect(screen.getByTestId("revision")).toHaveTextContent("2")
  );
  expect(screen.getByTestId("spelling")).toHaveTextContent("remote update");
});

it("参考浮窗保护在途冲突刷新及直接重试命令，关闭后才允许换基线", async () => {
  let resolveGet!: (value: AdminWordDraftV3Envelope) => void;
  const get = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<AdminWordDraftV3Envelope>((resolve) => {
          resolveGet = resolve;
        })
    )
    .mockResolvedValue(draftEnvelope(4, "remote latest"));
  const source = requests({
    get,
    saveForms: vi.fn(async () => {
      throw new HttpError(409, "stale", [], "revision_conflict");
    })
  });
  renderWizard(source, { renderStep: formReferenceSlot });
  fireEvent.click(screen.getByText("编辑"));
  fireEvent.click(screen.getByText("保存"));
  fireEvent.click(await screen.findByRole("button", { name: "刷新并比较" }));
  await waitFor(() => expect(get).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByText("打开参考浮窗"));
  await act(async () => resolveGet(draftEnvelope(3, "in-flight remote")));
  expect(screen.getByTestId("revision")).toHaveTextContent("1");
  fireEvent.click(screen.getByText("调用冲突刷新"));
  await act(async () => {});
  expect(get).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText("关闭参考浮窗"));
  fireEvent.click(screen.getByText("调用冲突刷新"));
  await waitFor(() =>
    expect(screen.getByTestId("revision")).toHaveTextContent("4")
  );
  expect(screen.getByTestId("spelling")).toHaveTextContent("local edit");
});

it("参考浮窗打开期间不能恢复备份草稿，关闭后恢复仍然可用", async () => {
  const initialWord = word();
  initialWord.id = "task184-recovery";
  const key = snapshotKey("admin-1", `word-v3:${initialWord.id}`);
  const previous = sessionStorage.getItem(key);
  sessionStorage.removeItem(key);
  onTestFinished(() => {
    if (previous === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, previous);
  });
  const source = requests();
  const first = renderWizard(source, {
    initialWord,
    renderStep: formReferenceSlot
  });
  fireEvent.click(screen.getByText("编辑"));
  first.unmount();
  renderWizard(source, { initialWord, renderStep: formReferenceSlot });
  fireEvent.click(screen.getByText("打开参考浮窗"));
  const restore = screen.getByRole("button", { name: "恢复编辑" });
  expect(restore).toBeDisabled();
  fireEvent.click(restore);
  expect(screen.getByTestId("spelling")).toHaveTextContent("centre");
  fireEvent.click(screen.getByText("关闭参考浮窗"));
  expect(restore).toBeEnabled();
  fireEvent.click(restore);
  expect(screen.getByTestId("spelling")).toHaveTextContent("local edit");
});

it("新建 shared_v1 草稿首次初始化共享默认标签，切回历史独立内容与重新挂载不重复合并", async () => {
  const catalog = structuredClone(partOfSpeechCatalogFixture);
  const noun = catalog.items.find((row) => row.code === "noun")!;
  const verb = catalog.items.find((row) => row.code === "verb")!;
  catalog.form_sharing = {
    revision: 1,
    groups: [
      {
        id: "base-sharing",
        members: [noun, verb].map((row) => ({
          part_of_speech_id: row.id,
          form_type_id: "form-type-base"
        }))
      }
    ]
  };
  const initial: AdminWordV3 = word();
  const inline = formsFixture({ forms: [commonFormFixture()] });
  const verbForms = formsFixture({
    pos_id: "new-verb",
    pos: "verb",
    forms: [commonFormFixture({ id: "verb-base" })]
  });
  inline.pos.push(verbForms.pos[0]!);
  initial.forms = applyFormsStructure(
    { forms_format: "shared_v1", contents: [], pos: [] },
    inline
  );
  let context: V3WizardSlotContext | undefined;
  const renderStep = (next: V3WizardSlotContext) => {
    context = next;
    return null;
  };
  const first = renderWizard(requests(), {
    initialWord: initial,
    partOfSpeechCatalog: catalog,
    prefillNewDraft: true,
    renderStep
  });
  await waitFor(() => {
    const forms = context!.formContents;
    if (!("contents" in forms)) throw new Error("fixture");
    expect(forms.pos[0]!.forms[0]!.content_id).toBe(
      forms.pos[1]!.forms[0]!.content_id
    );
  });
  const detached = structuredClone(initial.forms);
  if (!("contents" in detached)) throw new Error("fixture");
  expect(detached.pos[0]!.forms[0]!.content_id).not.toBe(
    detached.pos[1]!.forms[0]!.content_id
  );
  act(() => context!.setFormContents(detached));
  expect(context!.formContents).toEqual(detached);
  first.unmount();
  const reopened: AdminWordV3 = { ...initial, revision: 2, forms: detached };
  renderWizard(requests(), {
    initialWord: reopened,
    partOfSpeechCatalog: catalog,
    prefillNewDraft: true,
    renderStep
  });
  expect(context!.formContents).toEqual(detached);
});
