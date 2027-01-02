import { PreA1Context } from "@/features/lexicon-next/preA1";
import type { RelatedWordResultAny } from "@tsz/types";
import type { RelatedWordChoice } from "../relatedSuggestions";
import { changeVoiceText } from "./components/V3VoiceTextField.test-helper";
import { env } from "@/lib/env";
import { api, useAuthStore } from "@/lib/auth";
import { queryClient } from "@/lib/queryClient";
import {
  adminGrammarVoicePreviewAdapter,
  adminVoicePreviewAdapter
} from "@/features/dictionary/voice-editor/dataSource";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import type {
  DraftFormsStepContentV3,
  DraftMeaningsStepContentWritableV3,
  EnglishTextV3,
  PartOfSpeechCatalogResponse,
  V3DraftValidationIssue
} from "@tsz/types";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { useState } from "react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  defaultDefinitions,
  ensureV3MeaningsForForms,
  toWritableMeanings
} from "./meaningsModel";
import { meaningNeedsDeleteConfirmation } from "./definitionModel";
import { V3MeaningsAndExamplesStep } from "./V3MeaningsAndExamplesStep";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import {
  UUIDS,
  commonFormFixture,
  formsFixture,
  uuidFromInt,
  uuidSequence
} from "./fixtures";

// 正文与定位用例不提供配音服务；试听及默认配音另有真实组件回归和后端验收。
function withoutSpeechService() {
  const previous = env.VOICE_PREVIEW;
  env.VOICE_PREVIEW = false;
  onTestFinished(() => {
    env.VOICE_PREVIEW = previous;
  });
}

const sectionCss = readFileSync(
  resolve(
    import.meta.dirname,
    "../../../../../../apps/admin/node_modules/@nyaapet/ui/dist/admin/editor/EditorSection.css"
  ),
  "utf8"
);
const meaningsCss = readFileSync(
  resolve(
    process.cwd(),
    process.cwd().endsWith("/apps/admin")
      ? "src/features/dictionary/word-creation/word-creation.css"
      : "apps/admin/src/features/dictionary/word-creation/word-creation.css"
  ),
  "utf8"
);

const v3LayoutCss = readFileSync(
  resolve(
    process.cwd(),
    process.cwd().endsWith("/apps/admin")
      ? "src/features/dictionary/word-creation-v3/v3-layout.css"
      : "apps/admin/src/features/dictionary/word-creation-v3/v3-layout.css"
  ),
  "utf8"
);

const relatedSearch = vi.hoisted(() =>
  vi.fn(
    (
      _query: string,
      _kind: "word" | "phrase" | undefined,
      _open: boolean,
      _includeDrafts = false
    ) => ({
      exact: {
        data: {
          pages: [
            {
              results: [
                {
                  schema_version: 2 as const,
                  word_id: "external-word-1",
                  headword: "outside",
                  kind: "phrase" as const,
                  dialects: ["common" as const],
                  headword_variants: [],
                  pos_labels: ["名词"],
                  meanings: [
                    { meaning_id: "external-meaning-1", gloss: "外部词义一" }
                  ]
                }
              ],
              total: 1,
              next_cursor: null
            }
          ]
        },
        isFetching: false,
        isError: false,
        hasNextPage: false,
        fetchNextPage: vi.fn(),
        refetch: vi.fn()
      },
      contains: {
        data: {
          pages: [
            {
              results: [
                {
                  schema_version: 3 as const,
                  entry_id: "external-word-2",
                  kind: "word" as const,
                  presentation: {
                    label: "beyond",
                    matched_surfaces: ["beyond"],
                    strategy_version: "surface_summary_v1"
                  },
                  matches: [],
                  meanings: [
                    { meaning_id: "external-meaning-2", gloss: "外部词义二" }
                  ]
                }
              ],
              total: 1,
              next_cursor: null
            }
          ]
        },
        isFetching: false,
        isError: false,
        hasNextPage: false,
        fetchNextPage: vi.fn(),
        refetch: vi.fn()
      }
    })
  )
);

// Reuse the existing relation fixtures while mocking the new lightweight hook.
// HTTP shape, lazy reads and cancellation are tested with the real hooks separately.
function relationFixtureWords(
  result: ReturnType<typeof relatedSearch>
): RelatedWordChoice[] {
  return [
    ...(result.exact.data?.pages ?? []),
    ...(result.contains.data?.pages ?? [])
  ]
    .flatMap<RelatedWordResultAny>((page) => page.results)
    .map((raw) => {
      const item = raw as RelatedWordResultAny;
      const status =
        item.schema_version === 3 ? (item.status ?? "published") : "published";
      const headword =
        item.schema_version === 3 ? item.presentation.label : item.headword;
      return {
        word_id: item.schema_version === 3 ? item.entry_id : item.word_id,
        headword,
        matchedHeadword:
          item.schema_version === 3
            ? (item.presentation.matched_surfaces[0] ?? headword)
            : headword,
        status,
        meanings: item.meanings.map((meaning) => ({ ...meaning, status }))
      };
    });
}
const meaningRead = vi.hoisted(() => vi.fn());
vi.mock("../relatedSuggestions", () => ({
  useRelatedSuggestions: (q: string, open: boolean) => {
    const result = relatedSearch(q, q.includes(" ") ? "phrase" : "word", open);
    return {
      words: relationFixtureWords(result),
      isFetching: result.exact.isFetching || result.contains.isFetching,
      isError: result.exact.isError || result.contains.isError,
      refetch: () =>
        Promise.all([
          ...(result.exact.isError ? [result.exact.refetch()] : []),
          ...(result.contains.isError ? [result.contains.refetch()] : [])
        ])
    };
  },
  useRelatedWordMeanings: (id?: string) => {
    meaningRead(id);
    const words = relationFixtureWords(
      relatedSearch.getMockImplementation()!("", undefined, false)
    );
    return {
      data: id
        ? {
            entry_id: id,
            publication_id: "publication",
            meanings: words.find((word) => word.word_id === id)?.meanings ?? []
          }
        : undefined,
      isFetching: false,
      isError: false,
      refetch: vi.fn()
    };
  }
}));
const defaultRelatedSearchImplementation =
  relatedSearch.getMockImplementation()!;

const meaningsFixture: DraftMeaningsStepContentWritableV3 = {
  meaning_groups: [{ id: "meaning-group-1", name_zh: "核心", name_en: "Core" }],
  pos: [
    {
      pos_id: "pos-1",
      grammar_structures: [
        {
          id: "grammar-1",
          variants: [
            {
              id: "grammar-variant-1",
              dialect: "common",
              content: { version: 2, text: "used as a noun", annotations: [] }
            }
          ]
        }
      ],
      meanings: [
        {
          id: "meaning-1",
          sub_pos: "countable",
          level: "A1",
          meaning_group_id: "meaning-group-1",
          frequency: "50",
          depends_on_context: false,
          definitions: [
            {
              id: "definition-1",
              level: "A1",
              grammar_structure_id: "grammar-1",
              definition_mode: "zh_definition",
              content_id: "definition-content-1",
              content: { version: 2, text: "中心", annotations: [] }
            }
          ],
          sentences: [
            {
              id: "sentence-1",
              level: "A1",
              en_text: {
                mode: "unified",
                common: {
                  id: "sentence-en-1",
                  origin: "manual",
                  value: {
                    version: 2,
                    text: "The city center is busy.",
                    annotations: []
                  }
                }
              },
              zh_text_id: "sentence-zh-1",
              zh_text: { version: 2, text: "市中心很繁忙。", annotations: [] },
              zh_translations: [
                {
                  id: "sentence-zh-1",
                  band: "adapted_creation",
                  content: {
                    version: 2,
                    text: "市中心很繁忙。",
                    annotations: []
                  }
                }
              ],
              links: [
                { word_id: "entry-1", meaning_id: "meaning-1", role: "head" }
              ]
            }
          ],
          relations: [
            {
              id: "relation-1",
              relation: "synonym",
              target_word_id: "target-entry",
              target_meaning_id: "target-meaning",
              score: "0.8"
            }
          ]
        }
      ]
    }
  ]
};

function deleteRelationItem(label: string, index = 0) {
  fireEvent.click(screen.getAllByLabelText(`删除${label}`)[index]!);
}

function Harness({
  initial = structuredClone(meaningsFixture),
  issues = [],
  onSave = vi.fn().mockResolvedValue(undefined),
  idFactory,
  forms,
  onFormsChange,
  partOfSpeechCatalog,
  partOfSpeechCatalogError,
  partOfSpeechCatalogPending,
  wordId,
  relationSnapshots
}: {
  initial?: DraftMeaningsStepContentWritableV3;
  issues?: V3DraftValidationIssue[];
  onSave?: (
    content: DraftMeaningsStepContentWritableV3,
    intent: "save" | "complete"
  ) => Promise<void>;
  idFactory?: () => string;
  forms?: DraftFormsStepContentV3;
  onFormsChange?: (next: DraftFormsStepContentV3) => void;
  partOfSpeechCatalog?: PartOfSpeechCatalogResponse;
  partOfSpeechCatalogError?: boolean;
  partOfSpeechCatalogPending?: boolean;
  wordId?: string;
  relationSnapshots?: Readonly<
    Record<
      string,
      {
        headword?: string;
        gloss?: string;
        target_status?: "draft" | "published" | "archived";
      }
    >
  >;
}) {
  const [value, setValue] = useState(initial);
  const [formsValue, setFormsValue] = useState(forms);
  const [activePosId, setActivePosId] = useState(
    initial.pos[0]?.pos_id ?? forms?.pos[0]?.pos_id
  );
  return (
    <FeedbackApp>
      <V3MeaningsAndExamplesStep
        activePosId={activePosId}
        forms={formsValue}
        idFactory={idFactory}
        issues={issues}
        onChange={setValue}
        onActivePosChange={setActivePosId}
        onFormsChange={(next) => {
          setFormsValue(next);
          setValue((current) =>
            ensureV3MeaningsForForms(wordId ?? "word-1", next, current, () =>
              crypto.randomUUID()
            )
          );
          onFormsChange?.(next);
        }}
        onSave={onSave}
        partOfSpeechCatalog={partOfSpeechCatalog}
        partOfSpeechCatalogError={partOfSpeechCatalogError}
        partOfSpeechCatalogPending={partOfSpeechCatalogPending}
        relationDisplaySnapshots={relationSnapshots}
        value={value}
        wordId={wordId}
      />
      <output data-testid="meanings-value">{JSON.stringify(value)}</output>
      <output data-testid="forms-value">{JSON.stringify(formsValue)}</output>
    </FeedbackApp>
  );
}

function value(): DraftMeaningsStepContentWritableV3 {
  return JSON.parse(screen.getByTestId("meanings-value").textContent ?? "");
}

function formsValue(): DraftFormsStepContentV3 {
  return JSON.parse(screen.getByTestId("forms-value").textContent ?? "");
}

it("切换语言不改变语义区间、定义与节点 ID，保存仍提交原始协议和值", async () => {
  const initial = structuredClone(meaningsFixture);
  const onSave = vi.fn().mockResolvedValue(undefined);
  const content = (locale: "zh-Hans" | "en-US") => (
    <InterfaceI18nProvider locale={locale}>
      <Harness initial={initial} onSave={onSave} />
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  fireEvent.change(screen.getByRole("textbox", { name: "语义区间 1 中文" }), {
    target: { value: "原文 中文区间" }
  });
  const original = structuredClone(value());
  view.rerender(content("en-US"));
  expect(
    screen.getByRole("textbox", { name: "Meaning group 1 Chinese" })
  ).toHaveValue("原文 中文区间");
  expect(value()).toEqual(original);
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() =>
    expect(onSave).toHaveBeenCalledExactlyOnceWith(original, "save")
  );
  expect(value()).toEqual(original);
});

describe("V3MeaningsAndExamplesStep", () => {
  it.each(["common", "us"] as const)(
    "删除含 %s 词形关联的语法结构需确认，取消保留数据，确认只清除该结构的绑定",
    async (dialect) => {
      const initial = structuredClone(meaningsFixture);
      const pos = initial.pos[0]!;
      const variant = pos.grammar_structures[0]!.variants[0]!;
      variant.dialect = dialect;
      variant.form_links = [
        {
          id: "grammar-form-link",
          source_segments: [{ start: 0, end: 4, surface: "used" }],
          target_word_id: "linked-word",
          target_publication_id: "linked-publication",
          target_pos_id: "linked-pos",
          target_form_id: "linked-form",
          target_variant_id: "linked-variant",
          target_dialect: dialect
        }
      ];
      if (dialect === "us") {
        pos.grammar_structures[0]!.variants.unshift({
          ...variant,
          id: "unlinked-uk-variant",
          dialect: "uk",
          form_links: []
        });
      }
      pos.grammar_structures.push({
        id: "grammar-2",
        variants: [
          {
            id: "grammar-variant-2",
            dialect: "common",
            content: { version: 2, text: "other grammar", annotations: [] }
          }
        ]
      });
      pos.meanings[0]!.definitions.push({
        id: "definition-2",
        level: "A1",
        definition_mode: "zh_definition",
        content_id: "definition-content-2",
        grammar_structure_id: "grammar-2",
        content: { version: 2, text: "其他释义", annotations: [] }
      });
      const { container } = render(<Harness initial={initial} />);
      const deleteButton = container.querySelector<HTMLButtonElement>(
        'button[aria-label="删除语法结构 1"]'
      )!;
      const before = value();
      fireEvent.click(deleteButton);
      expect(value()).toEqual(before);
      const confirmationTitle = await screen.findByText("删除语法结构？", {
        selector: ".ui-modal-confirm-title"
      });
      const confirmation = confirmationTitle.closest(
        '[role="dialog"]'
      )! as HTMLElement;
      await waitFor(() => expect(confirmation).toBeVisible());
      fireEvent.click(
        within(confirmation).getByRole("button", { name: /^取\s*消$/ })
      );
      expect(value()).toEqual(before);
      await waitFor(() => expect(confirmationTitle).not.toBeInTheDocument());
      fireEvent.click(deleteButton);
      const nextTitle = await screen.findByText("删除语法结构？", {
        selector: ".ui-modal-confirm-title"
      });
      const nextConfirmation = nextTitle.closest(
        '[role="dialog"]'
      )! as HTMLElement;
      fireEvent.click(
        within(nextConfirmation).getByRole("button", { name: /^删\s*除$/ })
      );
      await waitFor(() =>
        expect(value().pos[0]!.grammar_structures).toEqual([
          before.pos[0]!.grammar_structures[1]
        ])
      );
      expect(value().pos[0]!.meanings[0]!.definitions[0]).not.toHaveProperty(
        "grammar_structure_id"
      );
      expect(value().pos[0]!.meanings[0]!.definitions[1]).toEqual(
        before.pos[0]!.meanings[0]!.definitions[1]
      );
      expect(value().pos[0]!.meanings[0]!.relations).toEqual(
        before.pos[0]!.meanings[0]!.relations
      );
      expect(value().pos[0]!.meanings[0]!.sentences).toEqual(
        before.pos[0]!.meanings[0]!.sentences
      );
      expect(
        container.querySelector('button[aria-label="删除语法结构 1"]')
      ).toBeDisabled();
    }
  );

  it("有内容的词义在页面顶部弹窗确认，取消保留内容和展开状态，确认后才删除", () => {
    const { container } = render(<Harness />);
    fireEvent.click(screen.getByText("添加词义"));
    const before = value();
    const expanded = document.querySelector(
      ".word-meaning-editor .ui-collapse-item"
    )?.className;
    fireEvent.click(screen.getByLabelText("删除词义 1"));
    expect(screen.getByText("确定删除该词义吗？")).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveStyle({ top: "48px" });
    expect(container).not.toContainElement(dialog);
    expect(document.querySelector(".ui-modal-mask")).toBeInTheDocument();
    expect(document.querySelector(".ui-popconfirm")).toBeNull();
    expect(dialog).toHaveTextContent("中心");
    expect(value()).toEqual(before);
    expect(
      document.querySelector(".word-meaning-editor .ui-collapse-item")
        ?.className
    ).toBe(expanded);
    fireEvent.click(
      screen.getByText(/取\s*消/u, { selector: ".ui-modal button span" })
    );
    expect(value()).toEqual(before);
    fireEvent.click(screen.getByLabelText("删除词义 1"));
    fireEvent.click(
      screen.getByText("确认删除", { selector: ".ui-modal button span" })
    );
    expect(value().pos[0]!.meanings).toHaveLength(1);
    expect(value().pos[0]!.meanings[0]!.id).toBe(
      before.pos[0]!.meanings[1]!.id
    );
    expect(screen.getByLabelText("删除词义 1")).toBeDisabled();
  });

  it("最后一条词义不可删除，新增空白词义可直接删除", () => {
    render(<Harness />);
    const before = value();
    expect(screen.getByLabelText("删除词义 1")).toBeDisabled();
    fireEvent.click(screen.getByLabelText("删除词义 1"));
    expect(value()).toEqual(before);
    expect(screen.queryByText("确定删除该词义吗？")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("添加词义"));
    expect(value().pos[0]!.meanings).toHaveLength(2);
    fireEvent.click(screen.getByLabelText("删除词义 2"));
    expect(value().pos[0]!.meanings).toHaveLength(1);
    expect(screen.getByLabelText("删除词义 1")).toBeDisabled();
    expect(screen.queryByText("确定删除该词义吗？")).not.toBeInTheDocument();
  });

  it("新增空白词义调整继承的语义区间后，取消删除保留归属", () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("添加词义"));
    const added = value().pos[0]!.meanings[1]!;
    expect(added.meaning_group_id).toBeTruthy();
    expect(meaningNeedsDeleteConfirmation(added, added.meaning_group_id)).toBe(
      false
    );
    fireEvent.click(
      document.querySelectorAll(".word-meaning-header-label")[1]!
    );
    fireEvent.mouseDown(screen.getByLabelText("释义 2 所属语义区间"));
    fireEvent.click(
      document.querySelector(
        ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
      )!
    );
    const before = value();
    expect(before.pos[0]!.meanings[1]!.meaning_group_id).toBeUndefined();
    fireEvent.click(screen.getByLabelText("删除词义 2"));
    expect(screen.getByText("确定删除该词义吗？")).toBeInTheDocument();
    fireEvent.click(
      screen.getByText(/取\s*消/u, { selector: ".ui-modal button span" })
    );
    expect(value()).toEqual(before);
  });

  it("仅配置英文释义发音也需要确认，取消后保留配置", () => {
    const initial = structuredClone(meaningsFixture);
    const meaning = initial.pos[0]!.meanings[0]!;
    Object.assign(meaning, {
      sub_pos: "",
      level: "A1",
      frequency: "0",
      depends_on_context: false,
      definitions: defaultDefinitions("A1", () => crypto.randomUUID()),
      sentences: [],
      relations: []
    });
    delete meaning.meaning_group_id;
    const english = meaning.definitions.find(
      (item) => item.definition_mode === "en_definition"
    )!.content as EnglishTextV3;
    if (english.mode !== "unified") throw new Error("expected unified default");
    expect(meaningNeedsDeleteConfirmation(meaning)).toBe(false);
    english.common.voice_profile = {
      voices: [{ voice_id: "sonia", enabled: true, rate_percent: 20 }]
    };
    expect(meaningNeedsDeleteConfirmation(meaning)).toBe(true);
    render(<Harness initial={initial} />);
    fireEvent.click(screen.getByText("添加词义"));
    const before = value();
    fireEvent.click(screen.getByLabelText("删除词义 1"));
    expect(screen.getByText("确定删除该词义吗？")).toBeInTheDocument();
    fireEvent.click(
      screen.getByText(/取\s*消/u, { selector: ".ui-modal button span" })
    );
    expect(value()).toEqual(before);
  });

  it("仅编辑配置或添加关联内容也需要删除确认", () => {
    const blank = {
      id: "blank",
      sub_pos: "",
      level: "A1",
      frequency: "0",
      depends_on_context: false,
      definitions: defaultDefinitions("A1", () => crypto.randomUUID()),
      sentences: [],
      relations: []
    };
    expect(meaningNeedsDeleteConfirmation(blank)).toBe(false);
    for (const patch of [
      { meaning_group_id: "chosen-group" },
      { sub_pos: "countable" },
      { level: "B1" },
      { frequency: "50" },
      { depends_on_context: true },
      { definitions: [] },
      { sentences: meaningsFixture.pos[0]!.meanings[0]!.sentences },
      { relations: meaningsFixture.pos[0]!.meanings[0]!.relations }
    ]) {
      expect(meaningNeedsDeleteConfirmation({ ...blank, ...patch })).toBe(true);
    }
  });
  it("基本词性徽标按本地词义草稿实时递减且不产生字段错误", () => {
    const initial = structuredClone(meaningsFixture);
    delete initial.pos[0]!.meanings[0]!.frequency;
    render(<Harness initial={initial} issues={[]} />);

    expect(screen.getByTitle("该词性未填项")).toHaveTextContent("1");
    fireEvent.change(screen.getByLabelText("释义 1 频率"), {
      target: { value: "50" }
    });
    expect(screen.queryByTitle("该词性未填项")).not.toBeInTheDocument();
    expect(
      screen.getByLabelText("释义 1 频率").closest(".ui-input-number")
    ).not.toHaveClass("ui-input-number-status-error");
  });

  beforeEach(() => {
    relatedSearch.mockImplementation(defaultRelatedSearchImplementation);
  });

  it("短语在每条释义卡内渲染成分用词区块（多维释义与拓展词之间），单词不渲染", () => {
    const forms: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "verb",
          forms: [
            {
              id: "form-base",
              form_type: "base",
              regional_variants: {
                mode: "common",
                common: {
                  id: "variant-common",
                  dialect: "common",
                  spelling: "give up",
                  origin: "manual",
                  pronunciations: []
                }
              }
            }
          ],
          form_groups: []
        }
      ]
    };
    const value = structuredClone(meaningsFixture);
    value.pos[0]!.meanings[0]!.component_usages = [
      {
        state: "resolved",
        id: "usage-1",
        literal: "give",
        target_word_id: "entry-give",
        target_publication_id: "pub-give",
        target_pos_id: "pos-give",
        target_base_form_id: "base-give",
        target_meaning_id: "meaning-give-1",
        target_form_id: "form-give",
        target_variant_id: "variant-give",
        target_dialect: "common",
        target_form_type: "base",
        target_headword: "give",
        target_gloss: "给；交给"
      },
      // 拼写改动后落在 "give up" 之外的孤儿条目：保留在数据里，但点不到也删不掉，
      // 因此不能计进区块角标（否则数字与界面对不上）。
      {
        state: "unresolved",
        id: "usage-orphan",
        literal: "away"
      }
    ];
    const { container, rerender } = render(
      <FeedbackApp>
        <V3MeaningsAndExamplesStep
          componentUsagesEnabled
          entryKind="phrase"
          forms={forms}
          onChange={vi.fn()}
          onFormsChange={vi.fn()}
          value={value}
        />
      </FeedbackApp>
    );
    // 位置：多维释义 → 成分用词 → 拓展词
    const sectionTitles = Array.from(
      container.querySelectorAll(".word-meaning-section-title")
    ).map((node) => node.textContent?.replace(/\s+/g, "") ?? "");
    expect(sectionTitles.join("|")).toMatch(/多维释义.*\|成分用词.*\|拓展词/);
    const section = container.querySelector(
      '[data-v3-field="component_usages"]'
    );
    expect(section).not.toBeNull();
    expect(section).toHaveAttribute(
      "data-v3-node-id",
      value.pos[0]!.meanings[0]!.id
    );
    // 能力开启时与其他区块一致：默认展开
    expect(
      section!.querySelector(".word-meaning-section-title")
    ).toHaveAttribute("aria-expanded", "true");
    // 计数只算当前拼写里点得到的成分（孤儿 "away" 不计）；已关联的单词回显为按下态
    expect(section!.textContent).toContain("1 条");
    expect(section!.textContent).not.toContain("2 条");
    expect(
      within(section as HTMLElement).getByRole("button", {
        name: "关联第 1 个词 give"
      })
    ).toHaveAttribute("aria-pressed", "true");
    rerender(
      <FeedbackApp>
        <V3MeaningsAndExamplesStep
          entryKind="word"
          forms={forms}
          onChange={vi.fn()}
          onFormsChange={vi.fn()}
          value={structuredClone(meaningsFixture)}
        />
      </FeedbackApp>
    );
    expect(screen.queryByText("成分用词")).toBeNull();
  });

  it("后端未声明释义级成分能力时区块只读，单词按钮禁用", () => {
    const forms: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "verb",
          forms: [
            {
              id: "form-base",
              form_type: "base",
              regional_variants: {
                mode: "common",
                common: {
                  id: "variant-common",
                  dialect: "common",
                  spelling: "give up",
                  origin: "manual",
                  pronunciations: []
                }
              }
            }
          ],
          form_groups: []
        }
      ]
    };
    const { container } = render(
      <FeedbackApp>
        <V3MeaningsAndExamplesStep
          entryKind="phrase"
          forms={forms}
          onChange={vi.fn()}
          onFormsChange={vi.fn()}
          value={structuredClone(meaningsFixture)}
        />
      </FeedbackApp>
    );
    const section = container.querySelector(
      '[data-v3-field="component_usages"]'
    )!;
    const title = section.querySelector(".word-meaning-section-title")!;
    // 整块不可编辑时默认折叠：每条释义都摊开一条同样的只读提示只会挤占版面
    expect(title).toHaveAttribute("aria-expanded", "false");
    expect(section.querySelector(".word-meaning-section-body")).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    // 折叠是默认值而非已写入的状态，第一次点击必须就能展开（不能是空操作）
    fireEvent.click(title);
    expect(title).toHaveAttribute("aria-expanded", "true");
    expect(section.querySelector(".word-meaning-section-body")).toHaveAttribute(
      "aria-hidden",
      "false"
    );
    // 展开后仍是只读，并说明原因
    expect(
      screen.getByText(/当前后端尚不支持释义级成分用词/)
    ).toBeInTheDocument();
    expect(
      within(section as HTMLElement).getByRole("button", {
        name: "关联第 1 个词 give"
      })
    ).toBeDisabled();
  });
  it("Step 3 仅列出未添加词性，并复用 forms 创建规则后切换到新 POS", () => {
    const forms: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "noun",
          forms: [],
          form_groups: []
        }
      ]
    };
    const catalog: PartOfSpeechCatalogResponse = {
      catalog_version: 1,
      items: [
        {
          id: "catalog-noun",
          kind: "word",
          code: "noun",
          name_zh: "名词",
          name_en: "Noun",
          abbreviation: "n.",
          short_name_zh: "名词",
          full_name_en: "noun",
          sort_order: 1,
          allowed_form_types: [],
          default_form_types: [],
          sub_parts_extensible: true,
          sub_parts: []
        },
        {
          id: "catalog-verb",
          kind: "word",
          code: "verb",
          name_zh: "动词",
          name_en: "Verb",
          abbreviation: "v.",
          short_name_zh: "动词",
          full_name_en: "verb",
          sort_order: 2,
          allowed_form_types: [],
          default_form_types: [],
          sub_parts_extensible: true,
          sub_parts: []
        }
      ]
    };
    const ids = Array.from({ length: 6 }, (_, index) =>
      uuidFromInt(8_000 + index)
    );
    const onFormsChange = vi.fn();
    render(
      <Harness
        forms={forms}
        idFactory={uuidSequence(...ids)}
        onFormsChange={onFormsChange}
        partOfSpeechCatalog={catalog}
      />
    );

    fireEvent.mouseDown(screen.getAllByLabelText("添加基本词性")[0]!);
    const choices = [
      ...document.querySelectorAll<HTMLElement>(
        ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
      )
    ];
    expect(choices.map((item) => item.textContent)).toEqual(["动词"]);
    fireEvent.click(choices[0]!);

    const nextForms = JSON.parse(
      screen.getByTestId("forms-value").textContent ?? ""
    ) as DraftFormsStepContentV3;
    expect(nextForms.pos.map((item) => item.pos)).toEqual(["noun", "verb"]);
    expect(nextForms.pos[1]).toMatchObject({
      pos_id: ids[0],
      pos: "verb",
      forms: [{ id: ids[2], form_type: "base" }],
      form_groups: [{ id: ids[1], members: [{ id: ids[4], form_id: ids[2] }] }]
    });
    expect(onFormsChange).toHaveBeenCalledWith(nextForms);
    expect(
      screen.getByLabelText("拖动动词").closest('[role="tab"]')
    ).toHaveAttribute("aria-selected", "true");
  });

  it("Step 3 词性目录加载或失败时禁用新增，并显示与 Step 2 一致的错误", () => {
    const { rerender } = render(
      <Harness
        forms={{ pos: [] }}
        partOfSpeechCatalogPending
        partOfSpeechCatalog={{ catalog_version: 1, items: [] }}
      />
    );
    expect(screen.getAllByLabelText("添加基本词性")[0]!).toBeDisabled();

    rerender(
      <Harness
        forms={{ pos: [] }}
        partOfSpeechCatalogError
        partOfSpeechCatalog={{ catalog_version: 1, items: [] }}
      />
    );
    expect(screen.getByText("词性目录不可用，已停止新增结构")).toBeVisible();
    expect(screen.getAllByLabelText("添加基本词性")[0]!).toBeDisabled();
  });

  it("在词义步骤从基本词性标签确认删除时，同步移除该词性内容与本词条内失效关联", async () => {
    const forms: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "noun",
          forms: [],
          form_groups: []
        },
        {
          pos_id: "pos-2",
          pos: "verb",
          forms: [],
          form_groups: []
        }
      ]
    };
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [];
    const verb = structuredClone(initial.pos[0]!);
    verb.pos_id = "pos-2";
    verb.grammar_structures[0]!.id = "grammar-2";
    verb.grammar_structures[0]!.variants[0]!.id = "grammar-variant-2";
    verb.meanings[0]!.id = "meaning-2";
    verb.meanings[0]!.meaning_group_id = "meaning-group-2";
    verb.meanings[0]!.relations = [
      {
        id: "relation-to-removed-meaning",
        relation: "synonym",
        target_word_id: "entry-1",
        target_meaning_id: "meaning-1",
        score: "0.8"
      }
    ];
    initial.meaning_groups.push({
      id: "meaning-group-2",
      name_zh: "动作",
      name_en: "Action"
    });
    initial.pos.push(verb);

    render(<Harness forms={forms} initial={initial} wordId="entry-1" />);
    const removePos = screen.getByLabelText("删除名词");
    expect(removePos).toHaveClass(
      "ui-btn-text",
      "ui-btn-sm",
      "ui-btn-dangerous"
    );
    expect(removePos.querySelector(".lucide-circle-minus")).not.toBeNull();
    expect(removePos.querySelector(".lucide-trash-2")).toBeNull();
    fireEvent.click(removePos);
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: /^删\s*除$/
      })
    );

    expect(formsValue().pos.map((pos) => pos.pos_id)).toEqual(["pos-2"]);
    expect(value().pos.map((pos) => pos.pos_id)).toEqual(["pos-2"]);
    expect(value().meaning_groups.map((group) => group.id)).toEqual([
      "meaning-group-1",
      "meaning-group-2"
    ]);
    expect(value().pos[0]!.meanings[0]!.relations).toEqual([]);
    expect(
      value().pos[0]!.meanings[0]!.sentences.flatMap(
        (sentence) => sentence.links
      )
    ).not.toContainEqual(expect.objectContaining({ meaning_id: "meaning-1" }));
  });

  it("词义步骤仅有一个基本词性时不提供删除入口", () => {
    const forms: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "noun",
          forms: [],
          form_groups: []
        }
      ]
    };
    render(<Harness forms={forms} wordId="entry-1" />);
    expect(screen.queryByLabelText("删除名词")).toBeNull();
  });

  it("原生默认模板直接可编辑，并继续支持新增各类词义节点", () => {
    const forms: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "noun",
          forms: [],
          form_groups: []
        }
      ]
    };
    let initialId = 0;
    const initial = ensureV3MeaningsForForms(
      "entry-new",
      forms,
      { meaning_groups: [], pos: [] },
      () => `initial-${++initialId}`
    );
    const ids = [
      "grammar-new",
      "grammar-variant-new",
      "definition-new",
      "definition-content-new",
      "relation-new",
      "meaning-new",
      // 新词义按 A1 计划铺四行释义位：中文行各 2 个 id、英文行各 2 个，共 8 个。
      ...Array.from({ length: 8 }, (_, index) => `meaning-definition-${index}`)
    ];
    render(
      <Harness
        forms={forms}
        idFactory={() => ids.shift()!}
        initial={initial}
        wordId="entry-new"
      />
    );

    const clickButton = (label: string) => {
      const button = screen.getByText(label).closest("button");
      expect(button).not.toBeNull();
      fireEvent.click(button!);
    };
    expect(value().meaning_groups).toHaveLength(1);
    expect(value().pos[0]!.grammar_structures).toHaveLength(1);
    // 自动播种的词义按 A1 计划铺好四行释义位；主线已不再播种例句。
    expect(value().pos[0]!.meanings[0]!.definitions).toHaveLength(4);
    expect(value().pos[0]!.meanings[0]!.sentences).toHaveLength(0);
    expect(value().pos[0]!.meanings[0]!.relations).toEqual([]);
    expect(screen.queryByText(/暂无语义区间/u)).toBeNull();
    expect(screen.queryByText("当前词性还没有词义内容")).toBeNull();
    expect(screen.queryByText("开始录入词义")).toBeNull();
    expect(
      screen.getByText(/每个词义都需填写本语言释义，每条例句都需关联单词/u)
    ).toBeVisible();
    expect(
      document.querySelector(".word-meaning-editor .lucide-chevron-up")
    ).not.toBeNull();

    clickButton("添加语法结构");
    clickButton("添加释义");
    clickButton("添加近义词");
    clickButton("添加词义");

    const result = value().pos[0]!;
    expect(result.grammar_structures[1]).toMatchObject({
      id: "grammar-new",
      variants: [{ id: "grammar-variant-new", dialect: "common" }]
    });
    expect(result.meanings[0]!.definitions[4]).toMatchObject({
      id: "definition-new",
      content_id: "definition-content-new"
    });
    expect(result.meanings[0]!.relations).toEqual([
      expect.objectContaining({ id: "relation-new" })
    ]);
    expect(result.meanings[1]).toMatchObject({
      id: "meaning-new",
      relations: []
    });
  });

  it("新增词义按默认等级铺好该等级的释义语句行", () => {
    render(<Harness initial={structuredClone(meaningsFixture)} />);
    fireEvent.click(screen.getByText("添加词义"));

    const created = value().pos[0]!.meanings[1]!;
    expect(created.level).toBe("A1");
    // A1 词义的默认释义取自「词义难度 × 释义难度」矩阵：中文本级起，英文高一级。
    expect(
      created.definitions.map((definition) => [
        definition.definition_mode,
        definition.level
      ])
    ).toEqual([
      ["zh_definition", "A1"],
      ["en_definition", "A2"],
      ["zh_definition", "A2"],
      ["en_definition", "B1"]
    ]);
    // 英文行的正文得是 unified 的 EnglishTextV3，否则草稿保存会被后端判为非法结构。
    expect(created.definitions[1]).toMatchObject({
      content: { mode: "unified", common: { origin: "manual" } }
    });
    expect(created.definitions[0]).toHaveProperty("content_id");
  });

  it("语法结构能从下拉里一次套用到本条及后面每条释义", () => {
    const initial = structuredClone(meaningsFixture);
    const pos = initial.pos[0]!;
    pos.grammar_structures.push({
      id: "grammar-2",
      variants: [
        {
          id: "grammar-variant-2",
          dialect: "common",
          content: { version: 2, text: "used as a verb", annotations: [] }
        }
      ]
    });
    const meaning = pos.meanings[0]!;
    meaning.definitions.push(
      {
        id: "definition-2",
        level: "A2",
        grammar_structure_id: "grammar-1",
        definition_mode: "zh_definition",
        content_id: "definition-content-2",
        content: { version: 2, text: "中段", annotations: [] }
      },
      {
        id: "definition-3",
        level: "A2",
        definition_mode: "zh_definition",
        content_id: "definition-content-3",
        content: { version: 2, text: "末段", annotations: [] }
      }
    );
    pos.meanings.push({
      id: "meaning-2",
      sub_pos: "countable",
      level: "A1",
      depends_on_context: false,
      definitions: [
        {
          id: "definition-4",
          level: "A1",
          grammar_structure_id: "grammar-2",
          definition_mode: "zh_definition",
          content_id: "definition-content-4",
          content: { version: 2, text: "另一条词义", annotations: [] }
        }
      ],
      sentences: [],
      relations: []
    });
    render(<Harness initial={initial} />);

    const structureIds = () =>
      value().pos[0]!.meanings.map((item) =>
        item.definitions.map((definition) => definition.grammar_structure_id)
      );

    // 从第二条选起：第一条不受影响，第三条原本没选也被填上，别的词义一律不动。
    fireEvent.mouseDown(screen.getByLabelText("定义 2 语法结构"));
    fireEvent.click(
      screen.getByLabelText("把「② used as a verb」套用到定义 2 及后面每条释义")
    );
    expect(structureIds()).toEqual([
      ["grammar-1", "grammar-2", "grammar-2"],
      ["grammar-2"]
    ]);

    // 末条没有「后面」，下拉里就不摆这颗按钮。
    fireEvent.mouseDown(screen.getByLabelText("定义 3 语法结构"));
    expect(
      screen.queryByLabelText(
        "把「② used as a verb」套用到定义 3 及后面每条释义"
      )
    ).toBeNull();
  });

  describe("改词义等级", () => {
    const blankZh = (id: string, level: string) => ({
      id,
      level,
      definition_mode: "zh_definition" as const,
      content_id: `${id}-content`,
      content: { version: 2 as const, text: "", annotations: [] }
    });
    const blankEn = (id: string, level: string) => ({
      id,
      level,
      definition_mode: "en_definition" as const,
      content: {
        mode: "unified" as const,
        common: {
          id: `${id}-content`,
          origin: "manual" as const,
          value: { version: 2 as const, text: "", annotations: [] }
        }
      }
    });
    const defaultA1 = () => [
      blankZh("definition-a", "A1"),
      blankEn("definition-b", "A2"),
      blankZh("definition-c", "A2"),
      blankEn("definition-d", "B1")
    ];
    const chooseMeaningLevel = (level: string) => {
      fireEvent.mouseDown(screen.getByLabelText("释义 1 等级"));
      const choice = [
        ...document.querySelectorAll<HTMLElement>(
          ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
        )
      ].find((item) => item.textContent === level);
      fireEvent.click(choice!);
    };
    const languages = () =>
      value().pos[0]!.meanings[0]!.definitions.map((definition) => [
        definition.definition_mode,
        definition.level
      ]);

    // 保留连续切换链路，另两种独立草稿场景各自挂载/清理，不共用一次超时预算。
    it("默认铺排随 A1 → C1 → C2 → A1 连续切换", () => {
      const untouched = structuredClone(meaningsFixture);
      untouched.pos[0]!.meanings[0]!.definitions = defaultA1();
      render(<Harness initial={untouched} />);
      chooseMeaningLevel("C1");
      expect(languages()).toEqual([
        ["zh_definition", "C1"],
        ["en_sentence", "C1"],
        ["zh_sentence", "C2"]
      ]);
      chooseMeaningLevel("C2");
      expect(languages()).toEqual([
        ["zh_definition", "C1"],
        ["zh_sentence", "C2"],
        ["en_sentence", "C2"]
      ]);
      chooseMeaningLevel("A1");
      expect(languages()).toEqual([
        ["zh_definition", "A1"],
        ["en_definition", "A2"],
        ["zh_definition", "A2"],
        ["en_definition", "B1"]
      ]);
    });

    it("只改过一行语言、正文仍空时不覆盖已有铺排", () => {
      const edited = structuredClone(meaningsFixture);
      edited.pos[0]!.meanings[0]!.definitions = defaultA1();
      edited.pos[0]!.meanings[0]!.definitions[1] = blankZh(
        "definition-b",
        "A2"
      );
      render(<Harness initial={edited} />);
      chooseMeaningLevel("C1");
      expect(languages()).toEqual([
        ["zh_definition", "A1"],
        ["zh_definition", "A2"],
        ["zh_definition", "A2"],
        ["en_definition", "B1"]
      ]);
    });

    it("释义被删光的草稿不因改等级重新长出默认行", () => {
      const emptied = structuredClone(meaningsFixture);
      emptied.pos[0]!.meanings[0]!.definitions = [];
      render(<Harness initial={emptied} />);
      chooseMeaningLevel("C1");
      expect(value().pos[0]!.meanings[0]!.definitions).toEqual([]);
    });
  });

  it("语义区间英文使用普通输入，保存重开保持文本且不残留旧标注", async () => {
    const initial = structuredClone(meaningsFixture);
    initial.meaning_groups[0]!.name_en_rich = {
      version: 2,
      text: "Core",
      annotations: [{ type: "emphasis", start: 0, end: 4, level: "core" }]
    };
    const onSave = vi.fn().mockResolvedValue(undefined);
    const mounted = render(<Harness initial={initial} onSave={onSave} />);
    const input = screen.getByLabelText("语义区间 1 英文");
    expect(input.tagName).toBe("INPUT");
    expect(input).toHaveValue("Core");
    expect(screen.queryByLabelText("语义区间 1 英文 播放语音")).toBeNull();
    expect(screen.queryByLabelText("打开语义区间 1 英文编辑器")).toBeNull();
    fireEvent.change(input, { target: { value: "Work and career" } });
    const saved = value();
    expect(saved.meaning_groups[0]).toMatchObject({
      name_en: "Work and career",
      name_en_rich: { version: 2, text: "Work and career", annotations: [] }
    });
    fireEvent.click(screen.getByText("保存草稿").closest("button")!);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(saved, "save"));
    mounted.unmount();
    render(<Harness initial={saved} />);
    expect(screen.getByLabelText("语义区间 1 英文")).toHaveValue(
      "Work and career"
    );
  });

  // 覆盖率环境下还需加载编辑器并清空正文，沿用相邻编辑器交互测试的单项上限。
  // changeVoiceText 对异步编辑器的等待上限为 10 秒，不能被默认的 5 秒整项超时截断。
  it("语法结构和英文释义在输入框前提供整段试听", async () => {
    const previous = env.VOICE_PREVIEW;
    Object.assign(env, { VOICE_PREVIEW: true });
    const voices = vi
      .spyOn(adminGrammarVoicePreviewAdapter, "listVoices")
      .mockResolvedValue([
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
    const synthesize = vi
      .spyOn(adminGrammarVoicePreviewAdapter, "synthesize")
      .mockRejectedValue(new Error("试听测试"));
    const definitionVoices = vi
      .spyOn(adminVoicePreviewAdapter, "listVoices")
      .mockImplementation((input) => voices(input));
    const synthesizeDefinition = vi
      .spyOn(adminVoicePreviewAdapter, "synthesize")
      .mockRejectedValue(new Error("试听测试"));
    const resolving = vi.spyOn(api.speech, "resolve").mockResolvedValue({
      source: { kind: "catalog" },
      voices: [
        {
          voice_id: "sonia",
          version_id: UUIDS.pronunciation,
          locale: "en-GB",
          enabled: true,
          rate_percent: -10
        }
      ]
    });
    try {
      const initial = structuredClone(meaningsFixture);
      initial.pos[0]!.meanings[0]!.definitions[0] = {
        id: "definition-1",
        level: "A1",
        grammar_structure_id: "grammar-1",
        definition_mode: "en_definition",
        content: {
          mode: "unified",
          common: {
            id: "definition-en-1",
            origin: "manual",
            value: { version: 2, text: "A central place.", annotations: [] }
          }
        }
      };
      render(<Harness initial={initial} />);
      for (const [label, audition] of [
        ["语法结构 1 英美通用内容", synthesize],
        ["定义 1 英美通用内容", synthesizeDefinition]
      ] as const) {
        const input = screen.getByLabelText(label);
        const button = screen.getByLabelText(`${label} 播放语音`);
        expect(
          button.compareDocumentPosition(input) &
            Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        await waitFor(() =>
          expect(audition).toHaveBeenCalledWith(
            expect.objectContaining({
              content: expect.objectContaining({
                text: (input as HTMLTextAreaElement).value
              }),
              ratePercent: -10
            }),
            expect.anything()
          )
        );
      }
      await changeVoiceText(screen.getByLabelText("语法结构 1 英美通用内容"), {
        target: { value: "" }
      });
      expect(
        screen.getByLabelText("语法结构 1 英美通用内容 播放语音")
      ).toBeDisabled();
    } finally {
      voices.mockRestore();
      synthesize.mockRestore();
      definitionVoices.mockRestore();
      synthesizeDefinition.mockRestore();
      resolving.mockRestore();
      // 试听返回的固定音色不能作为后续编辑器的继承配置。
      queryClient.removeQueries({ queryKey: ["admin-speech-resolution"] });
      Object.assign(env, { VOICE_PREVIEW: previous });
    }
  }, 15_000);

  it("语法结构挂上语音编辑器，完成后回写标注且不丢正文", async () => {
    withoutSpeechService();
    // 关联编辑器共存时，语法结构仍使用原来的标注工具。
    render(<Harness initial={meaningsFixture} />);

    await changeVoiceText(screen.getByLabelText("语法结构 1 英美通用内容"), {
      target: { value: "a centre of the city" }
    });
    fireEvent.click(screen.getByLabelText("打开语法结构 1 英美通用内容编辑器"));
    // 等的是按需加载的编辑器分块，给足超时：默认 1 秒在负载高的 CI runner 上不够
    const editor = await screen.findByLabelText(
      "标注工具栏",
      {},
      { timeout: 10_000 }
    );
    expect(editor).toBeInTheDocument();

    const input = screen.getByLabelText("语法结构 1 英美通用内容");
    // 错误定位靠 focus() + activeElement 校验，属性必须落在输入框本身
    expect(input).toHaveAttribute("data-v3-field", "content");
    expect(input.tagName).toBe("TEXTAREA");

    expect(input).not.toHaveAttribute("readonly");
    expect(
      value().pos[0]!.grammar_structures[0]!.variants[0]!.content.text
    ).toBe("a centre of the city");

    // 选区标注保留在编辑器本地草稿内，完成之前不影响外层。
    input.focus();
    (input as HTMLTextAreaElement).setSelectionRange(2, 8);
    fireEvent.mouseUp(input);
    fireEvent.select(input);
    // 选区操作通过 Portal 渲染，只查询当前标注工具栏关联的浮层。
    const tools = document.getElementById(editor.getAttribute("aria-owns")!);
    expect(tools).toBeInTheDocument();
    const core = within(tools!).getByLabelText("标记为固定核心词");
    expect(core).toBeEnabled();
    fireEvent.click(core);

    const before = value().pos[0]!.grammar_structures[0]!.variants[0]!.content;
    expect(before.version === 2 ? before.annotations : []).toEqual([]);
    fireEvent.click(screen.getByLabelText("完成语法结构 1 英美通用内容编辑"));
    const content = value().pos[0]!.grammar_structures[0]!.variants[0]!.content;
    expect(content.text).toBe("a centre of the city");
    expect(content.version).toBe(2);
    expect(content.version === 2 ? content.annotations : []).toEqual([
      { type: "emphasis", start: 2, end: 8, level: "core" }
    ]);
    expect(
      document.querySelector('.v3-grammar-preview strong[data-level="core"]')
    ).toHaveTextContent("centre");
    expect(value().pos[0]!.grammar_structures[0]!.variants[0]!.content).toEqual(
      content
    );
  }, 15_000);

  it("语法结构变体上已有的 audio_assets 列在音频面板里，移除后从草稿去掉引用", async () => {
    // 正向生成场景显式提供授权身份，目录读取不触发无关鉴权请求。
    const previousProfile = useAuthStore.getState().profile;
    useAuthStore.setState({
      profile: {
        id: "audio-assets-fixture",
        role: "admin",
        phone: "test-phone",
        display_name: "配音测试",
        permission_version: 1,
        catalog_version: "test",
        preferences: { dialect: "uk" },
        permissions: ["words.access", "words.edit", "speech.generate"]
      }
    });
    const groups = vi
      .spyOn(api.speech, "groupsV3")
      .mockResolvedValue({ groups: [], revision: 0, order_revision: 0 });
    const resolving = vi
      .spyOn(api.speech, "resolve")
      .mockImplementation(async ({ profile, accent }) => ({
        source: { kind: "local" as const },
        voices: profile.voices.filter(
          (setting) => setting.locale === (accent === "gb" ? "en-GB" : "en-US")
        )
      }));
    const generating = vi.spyOn(api.speech, "generateAudio").mockResolvedValue({
      asset: {
        id: "formal-grammar-audio",
        locale: "en-GB",
        gender: "female",
        content_type: "audio/mpeg",
        size_bytes: 3,
        original_name: "generated.mp3",
        created_at: "2026-11-03T00:00:00Z"
      }
    });
    const listing = vi
      .spyOn(adminGrammarVoicePreviewAdapter, "listVoices")
      .mockResolvedValue([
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
    try {
      const initial = structuredClone(meaningsFixture);
      // 此用例只验证语法音频回写，避免无关释义/例句扩大 DOM 和可及名查询成本。
      initial.pos[0]!.meanings = [];
      initial.pos[0]!.grammar_structures[0]!.variants[0]!.audio_assets = [
        {
          id: "asset-1",
          locale: "en-GB",
          gender: "female",
          content_type: "audio/mpeg",
          size_bytes: 3,
          original_name: "old.mp3",
          created_at: "2026-09-06T00:00:00Z"
        }
      ];
      render(<Harness initial={initial} />);
      fireEvent.click(
        screen.getByLabelText("打开语法结构 1 英美通用内容编辑器")
      );
      await screen.findByLabelText("标注工具栏", {}, { timeout: 10_000 });
      const editor = screen
        .getByLabelText("标注工具栏")
        .closest('[role="dialog"]') as HTMLElement;
      fireEvent.click(await within(editor).findByLabelText("选用 Sonia"));
      expect(generating).not.toHaveBeenCalled();
      const editVoice = await within(editor).findByLabelText("修改 Sonia");
      await waitFor(() => expect(editVoice).toBeEnabled());
      fireEvent.click(editVoice);
      expect(screen.getByLabelText("试听 old.mp3")).toBeInTheDocument();

      fireEvent.click(screen.getByLabelText("移除 old.mp3"));
      // Popconfirm 的确认键：这一页 DOM 很大，findByRole 逐个算可及名在 CI 上会拖到超时，按类名定位
      const confirm = await waitFor(() => {
        const found = document.querySelector<HTMLButtonElement>(
          ".ui-popconfirm-buttons .ui-btn-primary"
        );
        expect(found).not.toBeNull();
        return found!;
      });
      fireEvent.click(confirm);
      expect(
        value().pos[0]!.grammar_structures[0]!.variants[0]!.audio_assets
      ).toEqual(
        initial.pos[0]!.grammar_structures[0]!.variants[0]!.audio_assets
      );
      const detail = screen
        .getByLabelText("当前音色语速")
        .closest('[role="dialog"]') as HTMLElement;
      fireEvent.click(
        within(detail).getByRole("button", { name: "保存配音设置" })
      );
      const complete = screen.getByLabelText("完成语法结构 1 英美通用内容编辑");
      await waitFor(() => expect(complete).toBeEnabled());
      fireEvent.click(complete);
      await waitFor(() => expect(generating).toHaveBeenCalledOnce());
      await waitFor(() => expect(editor).not.toBeInTheDocument());
      expect(
        value().pos[0]!.grammar_structures[0]!.variants[0]!.audio_assets
      ).toEqual([]);
      expect(
        value().pos[0]!.grammar_structures[0]!.variants[0]!.voice_profile!
          .voices[0]!.audio_asset_id
      ).toBe("formal-grammar-audio");
    } finally {
      useAuthStore.setState({ profile: previousProfile });
      groups.mockRestore();
      listing.mockRestore();
      resolving.mockRestore();
      generating.mockRestore();
    }
  }, 30_000);

  it("音色与语速落到语法结构变体的 voice_profile 上，重复单选保持启用", async () => {
    const previous = env.VOICE_PREVIEW;
    Object.assign(env, { VOICE_PREVIEW: true });
    const listing = vi
      .spyOn(adminGrammarVoicePreviewAdapter, "listVoices")
      .mockResolvedValue([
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
    try {
      render(<Harness initial={meaningsFixture} />);
      fireEvent.click(
        screen.getByLabelText("打开语法结构 1 英美通用内容编辑器")
      );
      await screen.findByRole(
        "toolbar",
        { name: "标注工具栏" },
        { timeout: 10_000 }
      );

      const variant = () => value().pos[0]!.grammar_structures[0]!.variants[0]!;
      // 没动过之前不该凭空写出一份配置
      expect(variant().voice_profile).toBeUndefined();

      const editor = screen
        .getByLabelText("标注工具栏")
        .closest('[role="dialog"]') as HTMLElement;
      fireEvent.click(
        within(editor).getByRole("radio", { name: "完整音色目录" })
      );
      const checkbox = await within(editor).findByRole("checkbox", {
        name: "选用 Sonia"
      });
      if (checkbox.getAttribute("aria-checked") !== "true")
        fireEvent.click(checkbox);
      fireEvent.click(await within(editor).findByLabelText("修改 Sonia"));
      const rate = await screen.findByLabelText("当前音色语速");
      fireEvent.change(rate, { target: { value: "1.20" } });
      expect(variant().voice_profile).toBeUndefined();
      const detail = screen
        .getByLabelText("当前音色语速")
        .closest('[role="dialog"]') as HTMLElement;
      await waitFor(() =>
        expect(
          within(detail).getByRole("button", { name: "保存配音设置" })
        ).toBeEnabled()
      );
      fireEvent.click(
        within(detail).getByRole("button", { name: "保存配音设置" })
      );
      const selectedVoice = within(editor).getByRole("checkbox", {
        name: "选用 Sonia"
      });
      if (selectedVoice.getAttribute("aria-checked") !== "true")
        fireEvent.click(selectedVoice);
      expect(
        within(editor).getByRole("checkbox", { name: "选用 Sonia" })
      ).toBeChecked();
      const complete = screen.getByLabelText("完成语法结构 1 英美通用内容编辑");
      await waitFor(() => expect(complete).toBeEnabled());
      fireEvent.click(complete);
      expect(variant().voice_profile).toEqual({
        dubbing: {
          area: "grammar",
          uk: { mode: "local" },
          us: { mode: "inherit" }
        },
        voices: [
          {
            voice_id: expect.any(String),
            enabled: true,
            rate_percent: 20,
            version_id: expect.any(String),
            version_name: "Sonia",
            locale: "en-GB"
          }
        ]
      });
    } finally {
      Object.assign(env, { VOICE_PREVIEW: previous });
      listing.mockRestore();
    }
  }, 15_000);

  it("语法结构复用 V2 单栏文本区且不显示地区下拉", () => {
    const { container } = render(<Harness initial={meaningsFixture} />);

    const grammarPanel = container.querySelector(".word-grammar-panel");
    expect(grammarPanel).not.toBeNull();
    expect(
      within(grammarPanel as HTMLElement).queryByLabelText("语法结构 1 地区 1")
    ).toBeNull();
    const content = within(grammarPanel as HTMLElement).getByLabelText(
      "语法结构 1 英美通用内容"
    );
    expect(content.tagName).toBe("TEXTAREA");
    expect(content).toHaveAttribute(
      "placeholder",
      "例如 a centre / the centre"
    );
    expect(meaningsCss).toMatch(
      /\.word-grammar-panel\s+\.word-pronunciation-phonetic-input\s*\{[^}]*width:\s*100%;/su
    );
    expect(v3LayoutCss).toMatch(
      /\.v3-meanings-v2\s+\.word-grammar-panel\s*\{[^}]*display:\s*block;/su
    );
    expect(v3LayoutCss).not.toMatch(
      /\.v3-meanings-v2\s+\.word-grammar-panel\s*\{[^}]*grid-template-columns:\s*104px/su
    );
    const addGrammar = within(
      container.querySelector(".word-grammar-card") as HTMLElement
    ).getByRole("button", { name: "添加语法结构" });
    expect(addGrammar.closest(".ui-card-extra")).toBeNull();
    expect(addGrammar).toHaveClass(
      "word-section-add-button",
      "ui-btn-dashed",
      "ui-btn-block"
    );
    expect(addGrammar.closest(".ui-card-body")?.lastElementChild).toBe(
      addGrammar
    );
    expect(container.querySelector(".word-grammar-add")).toBeNull();
  });

  it.each(["uk", "us"] as const)(
    "不同英美语法复用原面板选择 %s，取消保留原值，确认只采用所选侧",
    (side) => {
      withoutSpeechService();
      const initial = structuredClone(meaningsFixture);
      initial.pos[0]!.grammar_structures[0]!.variants = (
        ["uk", "us"] as const
      ).map((dialect) => ({
        id: `grammar-${dialect}`,
        dialect,
        content: {
          version: 2,
          text: dialect === "uk" ? "a centre" : "a center",
          annotations: []
        },
        voice_profile: {
          voices: [{ voice_id: dialect, enabled: true, rate_percent: 0 }]
        }
      }));
      const before = structuredClone(initial);
      render(
        <Harness
          initial={initial}
          forms={formsFixture({ pos_id: "pos-1" })}
          idFactory={() => "new-common-variant"}
        />
      );
      const start = () =>
        fireEvent.click(
          screen.getByRole("button", { name: "统一语法结构 1 的英美内容" })
        );
      const choose = () =>
        fireEvent.click(
          screen.getByRole("button", {
            name: side === "uk" ? "采用英式内容" : "采用美式内容"
          })
        );
      start();
      expect(screen.getByRole("button", { name: "确认选择" })).toBeDisabled();
      choose();
      fireEvent.click(
        screen.getByRole("button", { name: "取消统一语法结构 1" })
      );
      expect(value()).toEqual(before);
      expect(
        screen.queryByRole("button", { name: "采用英式内容" })
      ).not.toBeInTheDocument();
      start();
      choose();
      fireEvent.click(
        screen.getByRole("button", {
          name: side === "uk" ? "使用英式语法内容" : "使用美式语法内容"
        })
      );
      expect(screen.getByLabelText("语法结构 1 英美通用内容")).toHaveValue(
        side === "uk" ? "a centre" : "a center"
      );
      expect(value().pos[0]!.grammar_structures[0]!.variants).toEqual([
        {
          ...before.pos[0]!.grammar_structures[0]!.variants.find(
            (row) => row.dialect === side
          )!,
          id: "new-common-variant",
          dialect: "common"
        }
      ]);
      expect(initial).toEqual(before);
    }
  );

  it("区分英美式词性的语法结构提供英式美式双栏，新增也按方言建双条", async () => {
    withoutSpeechService();
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.grammar_structures[0]!.variants = [
      {
        id: "grammar-variant-uk",
        dialect: "uk",
        content: { version: 2, text: "a centre", annotations: [] }
      },
      {
        id: "grammar-variant-us",
        dialect: "us",
        content: { version: 2, text: "a center", annotations: [] }
      }
    ];
    const forms: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "noun",
          forms: [],
          form_groups: [
            {
              id: "group-1",
              is_regular: true,
              scope: "general",
              dialect_rules: {
                spelling_mode: "distinguish",
                phonetic_mode: "distinguish"
              },
              members: []
            }
          ]
        }
      ]
    };
    const ids = [
      "grammar-new",
      "grammar-variant-new-uk",
      "grammar-variant-new-us"
    ];
    render(
      <Harness
        forms={forms}
        idFactory={() => ids.shift()!}
        initial={initial}
        wordId="entry-1"
      />
    );

    const uk = screen.getByLabelText("语法结构 1 英式内容");
    const us = screen.getByLabelText("语法结构 1 美式内容");
    expect(uk).toHaveValue("a centre");
    expect(us).toHaveValue("a center");
    expect(uk).toHaveAttribute("placeholder", "例如 a centre / the centre");
    expect(us).toHaveAttribute("placeholder", "例如 a center / the center");
    expect(screen.queryByText("英式")).toBeNull();
    expect(screen.queryByText("美式")).toBeNull();

    await changeVoiceText(us, { target: { value: "the center" } });
    expect(value().pos[0]!.grammar_structures[0]!.variants[1]).toMatchObject({
      dialect: "us",
      content: { text: "the center" }
    });

    fireEvent.click(screen.getByText("添加语法结构").closest("button")!);
    const structures = value().pos[0]!.grammar_structures;
    expect(structures).toHaveLength(2);
    expect(structures[1]!.variants.map((variant) => variant.dialect)).toEqual([
      "uk",
      "us"
    ]);
  });

  it("语义区间下拉只显示至少一个有效名称的区间，保留不归入选项", () => {
    const initial = structuredClone(meaningsFixture);
    initial.meaning_groups = [
      { id: "meaning-group-1", name_zh: "", name_en: "" },
      { id: "blank", name_zh: "  ", name_en: "\t" },
      { id: "zh", name_zh: " 中文 ", name_en: "" },
      { id: "en", name_zh: "  ", name_en: " English " },
      { id: "both", name_zh: "双语", name_en: "Bilingual" }
    ];
    render(<Harness initial={initial} />);
    const select = screen.getByLabelText("释义 1 所属语义区间");
    expect(select.closest(".ui-select")?.textContent?.trim()).toBe(
      "请选择语义区间"
    );
    expect(select.closest(".ui-select")).not.toHaveTextContent(
      "meaning-group-1"
    );
    fireEvent.mouseDown(select);
    const options = Array.from(
      document.querySelectorAll(
        ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
      )
    );
    expect(options.map((option) => option.textContent)).toEqual([
      "不归入语义区间",
      "中文",
      "English",
      "双语"
    ]);
    expect(value()).toEqual(initial);
    fireEvent.click(options[2]!);
    expect(value().pos[0]!.meanings[0]!.meaning_group_id).toBe("en");
    expect(select.closest(".ui-select")).toHaveTextContent("English");
    fireEvent.change(screen.getByLabelText("语义区间 4 英文"), {
      target: { value: "  " }
    });
    expect(select.closest(".ui-select")?.textContent?.trim()).toBe(
      "请选择语义区间"
    );
    expect(value().pos[0]!.meanings[0]!.meaning_group_id).toBe("en");
    fireEvent.mouseDown(select);
    fireEvent.click(
      document.querySelector(
        ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
      )!
    );
    expect(value().pos[0]!.meanings[0]!.meaning_group_id).toBeUndefined();
    expect(value().meaning_groups).toHaveLength(5);
  });

  it("没写内容的语法结构不进下拉，未被选中时下拉为空并说明去哪填", () => {
    const dropdownOptions = () =>
      [
        ...document.querySelectorAll<HTMLElement>(
          ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
        )
      ].map((option) => option.textContent);

    // 填了内容：序号对齐上方卡片编号，后面跟内容预览
    const { unmount } = render(<Harness />);
    fireEvent.mouseDown(screen.getByLabelText("定义 1 语法结构"));
    expect(dropdownOptions()).toEqual(["① used as a noun"]);
    unmount();

    // 新建词性默认带的空结构：没被选中就不该出现在下拉里
    const blank = structuredClone(meaningsFixture);
    blank.pos[0]!.grammar_structures[0]!.variants[0]!.content.text = "   ";
    delete blank.pos[0]!.meanings[0]!.definitions[0]!.grammar_structure_id;
    render(<Harness initial={blank} />);
    fireEvent.mouseDown(screen.getByLabelText("定义 1 语法结构"));
    expect(dropdownOptions()).toEqual([]);
    expect(screen.getByText("请先在上方填写语法结构")).toBeInTheDocument();
  });

  it("空的语法结构一旦被选中仍保留在下拉里，避免选中值显示成空白", () => {
    // fixture 的定义绑着 grammar-1；把它清空后这条仍要可见，否则 Select 显示空白
    const blank = structuredClone(meaningsFixture);
    blank.pos[0]!.grammar_structures[0]!.variants[0]!.content.text = "";
    render(<Harness initial={blank} />);

    fireEvent.mouseDown(screen.getByLabelText("定义 1 语法结构"));
    expect(
      [
        ...document.querySelectorAll<HTMLElement>(
          ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
        )
      ].map((option) => option.textContent)
    ).toEqual(["① "]);
  });

  it("语法引用及选项保留颜色粗体和连读，按码点裁剪且不改变草稿", () => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.grammar_structures[0]!.variants[0]!.content = {
      version: 2,
      text: `  😀${"a".repeat(25)}  `,
      annotations: [
        { type: "emphasis", start: 2, end: 28, level: "core" },
        { type: "liaison", start: 3, end: 6 }
      ]
    };
    render(<Harness initial={initial} />);
    const select = screen.getByLabelText("定义 1 语法结构");
    const selected = select.closest(".ui-select")!;
    expect(
      [...selected.querySelectorAll('strong[data-level="core"]')]
        .map((node) => node.textContent)
        .join("")
    ).toBe(`😀${"a".repeat(23)}`);
    expect(selected).toHaveTextContent(`① 😀${"a".repeat(23)}…`);
    expect(selected.querySelectorAll('[data-liaison="1:4:1:1"]')).toHaveLength(
      2
    );
    fireEvent.mouseDown(select);
    const option = document.querySelector(
      ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
    )!;
    expect(
      [...option.querySelectorAll('strong[data-level="core"]')]
        .map((node) => node.textContent)
        .join("")
    ).toBe(`😀${"a".repeat(23)}`);
    expect(option.querySelectorAll('[data-liaison="1:4:1:1"]')).toHaveLength(2);
    expect(option.querySelector(".is-invalid")).toBeNull();
    expect(option.querySelector(".word-grammar-reference")).not.toBeNull();
    expect(v3LayoutCss).toMatch(
      /\.word-grammar-reference-label\s*\{[^}]*align-items:\s*baseline;/su
    );
    expect(v3LayoutCss).toMatch(
      /\.word-grammar-reference-text\s*\{[^}]*overflow:\s*hidden;/su
    );
    expect(v3LayoutCss).toMatch(
      /\.word-grammar-reference-text:has\(\.has-liaison\)\s*\{[^}]*padding-top:\s*calc\(0\.5em \+ 2px\);/su
    );
    expect(value()).toEqual(initial);
  });

  it.each([
    { start: 22, end: 26, start_len: 2, end_len: 2, kept: true },
    { start: 22, end: 27, start_len: 2, end_len: 2, kept: false },
    { start: 0, end: 4, start_len: 2, end_len: 1, kept: false },
    { start: 27, end: 29, start_len: 1, end_len: 1, kept: false },
    { text: "  ab  ", start: 3, end: 5, kept: false }
  ])(
    "连读仅在两端完整落入预览时保留：%j",
    ({ kept, text = `  😀${"a".repeat(25)}  `, ...range }) => {
      const initial = structuredClone(meaningsFixture);
      initial.pos[0]!.grammar_structures[0]!.variants[0]!.content = {
        version: 2,
        text,
        annotations: [{ type: "liaison", ...range }]
      };
      render(<Harness initial={initial} />);
      const select = screen.getByLabelText("定义 1 语法结构");
      fireEvent.mouseDown(select);
      const option = document.querySelector(
        ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
      )!;
      for (const preview of [select.closest(".ui-select")!, option]) {
        expect(preview).toHaveTextContent(
          text.trim() === "ab" ? "① ab" : `① 😀${"a".repeat(23)}…`
        );
        expect(preview.querySelector(".is-invalid")).toBeNull();
        const anchors = preview.querySelectorAll(".tsz-ve-liaison-anchor");
        expect(anchors).toHaveLength(kept ? 2 : 0);
        if (kept) {
          expect(anchors[0]).toHaveAttribute("data-liaison", "20:24:2:2");
          expect(anchors[1]).toHaveAttribute("data-liaison", "20:24:2:2");
          expect(anchors[0]).toHaveTextContent("aa");
          expect(anchors[1]).toHaveTextContent("aa");
        }
      }
      expect(value()).toEqual(initial);
    }
  );

  it("过长的语法结构预览截断到 24 字并留省略号", () => {
    const long = structuredClone(meaningsFixture);
    long.pos[0]!.grammar_structures[0]!.variants[0]!.content.text = "a".repeat(
      25
    );
    render(<Harness initial={long} />);

    fireEvent.mouseDown(screen.getByLabelText("定义 1 语法结构"));
    expect(
      [
        ...document.querySelectorAll<HTMLElement>(
          ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
        )
      ].map((option) => option.textContent)
    ).toEqual([`① ${"a".repeat(24)}…`]);
  });

  it("语法结构保持必填，但仅在发布校验返回对应 issue 后显示红色", () => {
    const initial = structuredClone(meaningsFixture);
    delete initial.pos[0]!.meanings[0]!.definitions[0]!.grammar_structure_id;
    const issue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "meanings",
      node_id: "definition-1",
      field: "grammar_structure_id",
      code: "definition_invalid",
      message: "请选择语法结构",
      node_location: {
        node_role: "meanings.definition",
        ancestor_node_ids: ["pos-1", "meaning-1"],
        pos_id: "pos-1"
      }
    };
    const { container, rerender } = render(<Harness initial={initial} />);

    const header = container.querySelector(
      ".word-definition-list-header"
    ) as HTMLElement;
    expect([...header.children].map((item) => item.textContent)).toEqual([
      "",
      "释义语句",
      "语法结构",
      ""
    ]);
    const row = container.querySelector(".word-definition-row") as HTMLElement;
    expect(row).not.toBeNull();
    const columns = [...row.children] as HTMLElement[];
    expect(columns).toHaveLength(4);
    const meta = columns[0]!;
    expect(meta).toHaveClass("word-definition-meta");
    const [level, language, style] = [
      ...meta.querySelectorAll<HTMLElement>(".word-definition-text-select")
    ];
    const body = columns[1]!;
    const grammarCell = columns[2]!;
    const actions = columns[3]!;
    expect(meta.querySelector(".word-number-cell")).not.toBeNull();
    expect(meta.querySelector(".word-definition-index")).toBeNull();
    expect(within(level!).getByLabelText("定义 1 等级")).toBeVisible();
    expect(within(language!).getByLabelText("定义 1 语言")).toBeVisible();
    expect(within(style!).getByLabelText("定义 1 释义方式")).toBeVisible();
    const content = within(body).getByLabelText("定义 1 内容");
    const grammar = within(grammarCell).getByLabelText("定义 1 语法结构");
    expect(content.tagName).toBe("TEXTAREA");
    expect(grammar).toHaveAttribute("aria-required", "true");
    expect(grammar.closest(".ui-select")).not.toHaveClass(
      "ui-select-status-error"
    );

    rerender(<Harness initial={initial} issues={[issue]} />);
    expect(
      screen.getByLabelText("定义 1 语法结构").closest(".ui-select")
    ).toHaveClass("ui-select-status-error");
    expect(screen.getByText("请完整填写释义并选择语法结构")).toBeVisible();
    expect(actions).toHaveClass("word-sort-actions", "ui-space-horizontal");
    expect(v3LayoutCss).toMatch(
      /\.v3-meanings-v2 \.word-meaning-section\s*\{[^}]*--word-ops-col:\s*56px;/u
    );
    expect(v3LayoutCss).toMatch(
      /\.v3-meanings-v2 \.word-definition-row > \.word-sort-actions,\s*\.v3-meanings-v2 \.word-sentence-row > \.word-sort-actions\s*\{[^}]*min-height:\s*32px;/u
    );
    expect(v3LayoutCss).toMatch(
      /\.v3-meanings-v2 \.word-definition-row \.word-number-cell,\s*\.v3-meanings-v2 \.word-sentence-row \.word-number-cell\s*\{[^}]*line-height:\s*32px;/u
    );
    expect(meaningsCss).toContain(".word-table-row.word-definition-row {");
  });

  it("释义文字选择器保留选择、Escape 和外部点击关闭，语法结构不受影响", async () => {
    render(<Harness />);
    expect(document.querySelector(".word-definition-meta-divider")).toBeNull();
    const level = screen.getByLabelText("定义 1 等级");
    const language = screen.getByLabelText("定义 1 语言");
    const style = screen.getByLabelText("定义 1 释义方式");
    for (const input of [level, language, style]) {
      expect(input.closest(".ui-select")).toHaveClass(
        "word-definition-text-select",
        "ui-select-borderless"
      );
      expect(
        input.closest(".ui-select")!.querySelector(".ui-select-arrow")
      ).toBeNull();
    }
    expect(
      screen.getByLabelText("定义 1 语法结构").closest(".ui-select")
    ).not.toHaveClass("word-definition-text-select");

    fireEvent.mouseDown(level);
    expect(level).toHaveAttribute("aria-expanded", "true");
    const option = [
      ...document.querySelectorAll<HTMLElement>(
        ".word-definition-text-options .ui-select-item-option-content"
      )
    ].find((item) => item.textContent === "B2")!;
    fireEvent.click(option);
    expect(value().pos[0]!.meanings[0]!.definitions[0]!.level).toBe("B2");
    await waitFor(() =>
      expect(level).toHaveAttribute("aria-expanded", "false")
    );

    const beforeDismiss = value();
    fireEvent.mouseDown(language);
    expect(language).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(language, { key: "Escape", keyCode: 27 });
    await waitFor(() =>
      expect(language).toHaveAttribute("aria-expanded", "false")
    );

    fireEvent.mouseDown(style);
    expect(style).toHaveAttribute("aria-expanded", "true");
    fireEvent.mouseDown(document.body);
    await waitFor(() =>
      expect(style).toHaveAttribute("aria-expanded", "false")
    );
    expect(value()).toEqual(beforeDismiss);
  });

  it("仅在传入发布问题后把词频和必选项映射到字段，输入时不主动清除", () => {
    const issues: V3DraftValidationIssue[] = [
      {
        schema_version: 3,
        step: "meanings",
        node_id: "meaning-1",
        field: "sub_pos",
        code: "sub_pos_required",
        message: "请选择细分词性",
        node_location: {
          node_role: "meanings.meaning",
          ancestor_node_ids: ["pos-1"],
          pos_id: "pos-1"
        }
      },
      {
        schema_version: 3,
        step: "meanings",
        node_id: "meaning-1",
        field: "frequency",
        code: "frequency_invalid",
        message: "词义词频必须是 0–100 且最多两位小数",
        node_location: {
          node_role: "meanings.meaning",
          ancestor_node_ids: ["pos-1"],
          pos_id: "pos-1"
        }
      }
    ];
    const view = render(<Harness initial={meaningsFixture} />);

    expect(
      screen.getByLabelText("释义 1 子词性").closest(".ui-select")
    ).not.toHaveClass("ui-select-status-error");
    expect(
      screen.getByLabelText("释义 1 频率").closest(".ui-input-number")
    ).not.toHaveClass("ui-input-number-status-error");

    view.rerender(<Harness initial={meaningsFixture} issues={issues} />);
    expect(
      screen.getByLabelText("释义 1 子词性").closest(".ui-select")
    ).toHaveClass("ui-select-status-error");
    expect(
      screen.getByLabelText("释义 1 频率").closest(".ui-input-number")
    ).toHaveClass("ui-input-number-status-error");
    expect(screen.getByText("请选择细分词性")).toBeVisible();
    expect(
      screen.getByText("请填写词频，取值 0–100 且最多两位小数")
    ).toBeVisible();

    fireEvent.change(screen.getByLabelText("释义 1 频率"), {
      target: { value: "25" }
    });
    expect(
      screen.getByText("请填写词频，取值 0–100 且最多两位小数")
    ).toBeVisible();

    view.rerender(<Harness initial={meaningsFixture} issues={[]} />);
    expect(
      screen.queryByText("请填写词频，取值 0–100 且最多两位小数")
    ).toBeNull();
  });

  it("多维释义与拓展词可独立收起展开且不修改草稿", () => {
    const { container } = render(<Harness initial={meaningsFixture} />);
    const initial = value();
    const definitions = container.querySelector(
      '[data-v3-field="definitions"]'
    ) as HTMLElement;
    const relations = screen.getByText("拓展词").closest("section")!;
    const sectionButton = (section: HTMLElement, label: string) =>
      section.querySelector<HTMLButtonElement>(
        `button[aria-label="${label}"]`
      )!;
    const sectionTitle = (section: HTMLElement, label: string) =>
      within(section).getByRole("button", { name: `切换${label}` });
    const sectionBody = (section: HTMLElement) =>
      section.querySelector<HTMLElement>(".word-meaning-section-body")!;

    const definitionsTitle = sectionTitle(definitions, "多维释义");
    expect(definitionsTitle).toHaveClass("is-interactive");
    expect(definitionsTitle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(definitionsTitle);
    expect(definitions).toHaveClass("is-collapsed");
    expect(sectionBody(definitions)).toHaveClass("is-collapsed");
    expect(sectionBody(definitions)).toHaveAttribute("aria-hidden", "true");
    expect(
      sectionButton(definitions, "展开多维释义").querySelector(
        ".lucide-chevron-down"
      )
    ).not.toBeNull();

    fireEvent.keyDown(definitionsTitle, { key: "Enter" });
    expect(sectionBody(definitions)).not.toHaveClass("is-collapsed");
    expect(sectionBody(definitions)).toHaveAttribute("aria-hidden", "false");
    expect(within(definitions).getByLabelText("定义 1 内容")).toBeVisible();

    const relationsTitle = sectionTitle(relations, "拓展词");
    fireEvent.click(relationsTitle);
    expect(relations).toHaveClass("is-collapsed");
    expect(sectionBody(relations)).toHaveClass("is-collapsed");
    expect(sectionBody(relations)).toHaveAttribute("aria-hidden", "true");
    expect(
      sectionButton(relations, "展开拓展词").querySelector(
        ".lucide-chevron-down"
      )
    ).not.toBeNull();
    fireEvent.click(sectionButton(relations, "展开拓展词"));
    expect(relations).not.toHaveClass("is-collapsed");
    expect(sectionBody(relations)).not.toHaveClass("is-collapsed");
    expect(relations.querySelector(".word-relations-grid")).not.toBeNull();
    expect(sectionButton(relations, "收起拓展词")).toBeVisible();
    fireEvent.keyDown(relationsTitle, { key: " " });
    expect(relations).toHaveClass("is-collapsed");
    fireEvent.keyDown(relationsTitle, { key: "Enter" });
    expect(relations).not.toHaveClass("is-collapsed");
    expect(within(definitions).getByLabelText("定义 1 内容")).toBeVisible();
    expect(meaningsCss).toContain(
      ".word-meaning-section-bar.is-interactive:hover"
    );
    expect(sectionCss).toContain(
      ".word-meaning-section-title.is-interactive:focus-visible"
    );
    expect(
      readFileSync(
        resolve(
          import.meta.dirname,
          "../../../../../../apps/admin/node_modules/@nyaapet/ui/dist/admin/controls/disclosure.css"
        ),
        "utf8"
      )
    ).toContain("grid-template-rows 220ms ease");
    expect(value()).toEqual(initial);
  });

  it("释义卡片最多展开一张，切换和全部收起不丢失输入", () => {
    const initial = structuredClone(meaningsFixture);
    const first = initial.pos[0]!.meanings[0]!;
    initial.pos[0]!.meanings.push({
      ...structuredClone(first),
      id: "meaning-second",
      definitions: [],
      sentences: [],
      relations: []
    });
    const { container } = render(<Harness initial={initial} />);
    const cards = [...container.querySelectorAll('[data-v3-field="meaning"]')];
    const headers = cards.map((card) =>
      card.querySelector<HTMLElement>(".ui-collapse-header")!
    );
    expect(
      headers.map((header) => header.getAttribute("aria-expanded"))
    ).toEqual(["true", "false"]);
    fireEvent.click(headers[1]!);
    expect(
      headers.map((header) => header.getAttribute("aria-expanded"))
    ).toEqual(["false", "true"]);
    fireEvent.change(screen.getByLabelText("释义 2 频率"), {
      target: { value: "25" }
    });
    fireEvent.click(headers[0]!);
    expect(
      headers.map((header) => header.getAttribute("aria-expanded"))
    ).toEqual(["true", "false"]);
    fireEvent.click(headers[1]!);
    expect(screen.getByLabelText("释义 2 频率")).toHaveValue("25.00");
    fireEvent.click(headers[1]!);
    expect(
      headers.map((header) => header.getAttribute("aria-expanded"))
    ).toEqual(["false", "false"]);
    expect(value().pos[0]!.meanings[1]!.frequency).toBe("25");
  });

  it("关联词卡片整个头部可展开收起，按钮只切换一次且不修改内容", () => {
    const { container } = render(<Harness initial={meaningsFixture} />);
    const before = value();
    const cards = [
      ...container.querySelectorAll<HTMLElement>(".word-relation-card")
    ];
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      const header = card.querySelector<HTMLElement>(".ui-card-head")!;
      const title = header.querySelector<HTMLElement>(".ui-card-head-title")!;
      fireEvent.click(title);
      expect(card).toHaveClass("is-collapsed");
      fireEvent.click(header);
      expect(card).not.toHaveClass("is-collapsed");
      const toggle = card.querySelector<HTMLElement>(
        ".word-relation-collapse"
      )!;
      fireEvent.click(toggle);
      expect(card).toHaveClass("is-collapsed");
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(toggle);
      expect(card).not.toHaveClass("is-collapsed");
      fireEvent.click(card.querySelector<HTMLElement>(".ui-card-body")!);
      expect(card).not.toHaveClass("is-collapsed");
    }
    expect(value()).toEqual(before);
  });

  it("关联词三类卡片在新增前后保持固定顺序", () => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [];
    const { container } = render(<Harness initial={initial} />);
    const grid = container.querySelector(".word-relations-grid") as HTMLElement;
    const titles = () =>
      [
        ...grid.querySelectorAll(
          ":scope > .word-relation-card > .ui-card-head .ui-card-head-title"
        )
      ].map((title) => title.textContent);

    expect(titles()).toEqual(["派生词", "近义词", "反义词"]);
    fireEvent.click(within(grid).getByText("添加近义词").closest("button")!);
    expect(titles()).toEqual(["派生词", "近义词", "反义词"]);
    expect(grid.querySelectorAll(":scope > .word-relation-card")).toHaveLength(
      3
    );

    const synonymCard = grid.querySelector(
      ':scope > .word-relation-card[data-relation-type="synonym"]'
    ) as HTMLElement;
    expect(within(synonymCard).queryByLabelText("关联 1 类型")).toBeNull();
    fireEvent.click(
      within(synonymCard).getByText("添加近义词").closest("button")!
    );
    expect(titles()).toEqual(["派生词", "近义词", "反义词"]);
    expect(synonymCard.querySelectorAll(".word-relation-row")).toHaveLength(2);
  });

  it("关联词完整搜索、显式匹配词义、纯文本与折叠交互", () => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [];
    const { container } = render(<Harness initial={initial} />);
    const grid = container.querySelector(".word-relations-grid") as HTMLElement;
    const synonymCard = grid.querySelector(
      ':scope > .word-relation-card[data-relation-type="synonym"]'
    ) as HTMLElement;

    fireEvent.click(
      within(synonymCard).getByText("添加近义词").closest("button")!
    );
    expect(within(synonymCard).getByText("相似度")).toBeVisible();
    expect(within(synonymCard).getByText("匹配词义")).toBeVisible();
    expect(within(synonymCard).queryByLabelText("关联 1 类型")).toBeNull();
    expect(
      within(synonymCard).getByLabelText("相似度").closest(".ui-input-number")
    ).not.toBeNull();

    const target = within(synonymCard).getByLabelText("近义词目标词条");
    fireEvent.change(target, { target: { value: "outside" } });
    const relationId = value().pos[0]!.meanings[0]!.relations[0]!.id;
    expect(within(synonymCard).queryByLabelText("近义词预定义词义")).toBeNull();
    expect(
      within(synonymCard).getByLabelText("近义词待关联词义")
    ).toBeEnabled();
    expect(value().pos[0]!.meanings[0]!.relations[0]).toEqual({
      id: relationId,
      relation: "synonym",
      score: "0",
      pending_target_headword: "outside"
    });
    expect(relatedSearch).toHaveBeenLastCalledWith("outside", "word", true);
    expect(
      screen.queryByRole("switch", { name: "显示关联词草稿候选" })
    ).toBeNull();
    fireEvent.click(screen.getAllByText("outside").at(-1)!);
    expect(value().pos[0]!.meanings[0]!.relations[0]).toMatchObject({
      target_word_id: "external-word-1"
    });
    expect(value().pos[0]!.meanings[0]!.relations[0]).not.toHaveProperty(
      "pending_target_headword"
    );
    expect(value().pos[0]!.meanings[0]!.relations[0]).not.toHaveProperty(
      "pending_target_gloss"
    );
    expect(value().pos[0]!.meanings[0]!.relations[0]!.id).toBe(relationId);

    fireEvent.mouseDown(within(synonymCard).getByLabelText("近义词目标词义"));
    fireEvent.click(screen.getAllByText("外部词义一").at(-1)!);
    expect(value().pos[0]!.meanings[0]!.relations[0]).toMatchObject({
      target_word_id: "external-word-1",
      target_meaning_id: "external-meaning-1"
    });

    fireEvent.click(
      within(synonymCard).getByText("添加近义词").closest("button")!
    );
    fireEvent.change(
      within(synonymCard).getAllByLabelText("近义词目标词条").at(-1)!,
      { target: { value: "freshword" } }
    );
    expect(value().pos[0]!.meanings[0]!.relations[1]).toMatchObject({
      pending_target_headword: "freshword"
    });
    fireEvent.click(
      within(synonymCard).getByText("添加近义词").closest("button")!
    );
    fireEvent.change(
      within(synonymCard).getAllByLabelText("近义词目标词条").at(-1)!,
      { target: { value: "newword" } }
    );
    expect(value().pos[0]!.meanings[0]!.relations[2]).toMatchObject({
      pending_target_headword: "newword"
    });
    expect(within(synonymCard).queryByLabelText("近义词待建条提示")).toBeNull();
    expect(
      within(synonymCard).queryByText(/发布时会自动匹配同名词条或建条/u)
    ).toBeNull();

    const pendingTarget = within(synonymCard)
      .getAllByLabelText("近义词目标词条")
      .at(-1)!;
    fireEvent.change(pendingTarget, { target: { value: "苹果" } });
    expect(within(synonymCard).getByText(/仅支持英文词条/u)).toBeVisible();
    expect(relatedSearch).not.toHaveBeenCalledWith("苹果", "word", true);
    expect(value().pos[0]!.meanings[0]!.relations[2]).not.toHaveProperty(
      "pending_target_headword"
    );

    fireEvent.change(pendingTarget, { target: { value: "  give   up  " } });
    expect(relatedSearch).toHaveBeenCalledWith("give up", "phrase", true);
    expect(value().pos[0]!.meanings[0]!.relations[2]).toMatchObject({
      pending_target_headword: "give up"
    });

    fireEvent.click(within(synonymCard).getByText("收起").closest("button")!);
    expect(synonymCard).toHaveClass("is-collapsed");
    expect(synonymCard.querySelector(".lucide-chevron-down")).not.toBeNull();
    expect(meaningsCss).toMatch(
      /\.word-relations-grid\s*\{[^}]*align-items:\s*start;/su
    );
  });

  it("拓展词控件共享高度边框和操作列", () => {
    const lexiconCss = readFileSync(
      resolve(
        process.cwd(),
        process.cwd().endsWith("/apps/admin")
          ? "src/pages/lexicon-next.css"
          : "apps/admin/src/pages/lexicon-next.css"
      ),
      "utf8"
    );
    const relationGrid = readFileSync(
      resolve(
        process.cwd(),
        process.cwd().endsWith("/apps/admin")
          ? "src/features/dictionary/word-creation-v3/components/V3RelationsGrid.tsx"
          : "apps/admin/src/features/dictionary/word-creation-v3/components/V3RelationsGrid.tsx"
      ),
      "utf8"
    );
    const sortableIndex = readFileSync(
      resolve(
        process.cwd(),
        process.cwd().endsWith("/apps/admin")
          ? "src/features/dictionary/word-creation-v3/components/V3SortableRowIndex.tsx"
          : "apps/admin/src/features/dictionary/word-creation-v3/components/V3SortableRowIndex.tsx"
      ),
      "utf8"
    );
    expect(lexiconCss).toMatch(
      /\.lexicon-next-meanings\s+:where\(\s*\.word-relations-grid-stacked\s+\.word-relation-list\s*>\s*:is\([^}]*word-relation-row[^}]*\)\s*\)\s*\{[^}]*grid-template-columns:[^}]*50px[^}]*112px[^}]*minmax\(0, 1fr\)[^}]*minmax\(0, 2fr\)[^}]*var\(\s*--ui-control-height\s*\);/su
    );
    for (const selector of [
      ".ui-input-number",
      ".word-relation-autocomplete",
      ".word-relation-meaning > .ui-input",
      ".word-relation-tags"
    ]) {
      expect(lexiconCss).toContain(selector);
    }
    expect(lexiconCss).toMatch(
      /\.word-relation-row\s+:is\([\s\S]*?\.ui-input-number[\s\S]*?\.word-relation-tags[\s\S]*?\)\s*\{[\s\S]*?min-height:\s*var\(--ui-control-height\);[\s\S]*?border-radius:\s*var\(--ui-border-radius\);/su
    );
    expect(lexiconCss).toMatch(
      /\.word-relation-row\s+\.word-relation-autocomplete[\s\S]*?\.ui-input-affix-wrapper[\s\S]*?background:\s*var\(--ui-color-bg-container\);[\s\S]*?border-color:\s*var\(--ui-color-border\);/su
    );
    expect(lexiconCss).toMatch(
      /\.word-relation-row\s+\.ui-input-number[\s\S]*?width:\s*100%;[\s\S]*?min-width:\s*0;/su
    );
    expect(lexiconCss).toMatch(
      /\.lexicon-next-meaning-delete\.ui-btn[\s\S]*?position:\s*static;[\s\S]*?inset:\s*auto;/su
    );
    expect(lexiconCss).toMatch(
      /\.word-relation-list\.has-tags[\s\S]*?var\(--ui-control-height\);/su
    );
    expect(relationGrid).toContain("gap={2}");
    expect(sortableIndex).toContain(
      'className="word-sort-leading lexicon-next-sort-leading"'
    );
  });

  it("拓展词控件窄屏换行和状态不改变尺寸", () => {
    const lexiconCss = readFileSync(
      resolve(
        process.cwd(),
        process.cwd().endsWith("/apps/admin")
          ? "src/pages/lexicon-next.css"
          : "apps/admin/src/pages/lexicon-next.css"
      ),
      "utf8"
    );
    expect(lexiconCss).toMatch(
      /@container word-creation-content \(max-width: 700px\)[\s\S]*?\.word-relation-row\s*\{[\s\S]*?grid-template-columns:[\s\S]*?var\(--ui-control-height\);/su
    );
    expect(lexiconCss).toMatch(
      /@container word-creation-content \(max-width: 700px\)[\s\S]*?\.word-relation-row[\s\S]*?\.word-relation-search[\s\S]*?\.word-relation-meaning[\s\S]*?\.word-relation-tags[\s\S]*?grid-column:\s*1\s*\/\s*-1;/su
    );
    const formsCss = readFileSync(
      resolve(
        process.cwd(),
        process.cwd().endsWith("/apps/admin")
          ? "node_modules/@nyaapet/ui/dist/admin/forms/forms.css"
          : "apps/admin/node_modules/@nyaapet/ui/dist/admin/forms/forms.css"
      ),
      "utf8"
    );
    expect(formsCss).toMatch(
      /\.ui-input-number:focus-within,[\s\S]*?\.ui-select-focused,[\s\S]*?outline:\s*var\(--ui-focus-ring\);/su
    );
    expect(lexiconCss).not.toMatch(
      /\.word-relation-row[\s\S]*?focus-within[\s\S]*?outline:\s*var\(--ui-focus-ring\);/su
    );
    expect(lexiconCss).not.toMatch(
      /\.word-relation-row\s*>\s*\.ui-btn-dangerous\s*\{[\s\S]*?position:\s*absolute;/su
    );
  });

  it.each(["近义词", "反义词", "派生词"])(
    "%s可以选择零词义草稿，词面与词义仅保存文本",
    (label) => {
      relatedSearch.mockImplementation(
        (
          _query: string,
          _kind: "word" | "phrase" | undefined,
          _open: boolean,
          _includeDrafts?: boolean
        ) =>
          ({
            exact: {
              data: {
                pages: [
                  {
                    results: [
                      {
                        schema_version: 3 as const,
                        entry_id: "draft-target-entry",
                        kind: "word" as const,
                        status: "draft" as const,
                        presentation: {
                          label: "reliability",
                          matched_surfaces: [
                            _query === "reliable" ? "reliable" : "reliability"
                          ],
                          strategy_version: "surface_summary_v1"
                        },
                        matches: [],
                        meanings: []
                      }
                    ],
                    total: 1,
                    next_cursor: null
                  }
                ]
              },
              isFetching: false,
              isError: false,
              hasNextPage: false,
              fetchNextPage: vi.fn(),
              refetch: vi.fn()
            },
            contains: {
              data: { pages: [] },
              isFetching: false,
              isError: false,
              hasNextPage: false,
              fetchNextPage: vi.fn(),
              refetch: vi.fn()
            }
          }) as never
      );
      const initial = structuredClone(meaningsFixture);
      initial.pos[0]!.meanings[0]!.relations = [];
      const onSave = vi.fn().mockResolvedValue(undefined);
      render(<Harness initial={initial} onSave={onSave} />);
      fireEvent.click(screen.getByText(`添加${label}`).closest("button")!);
      fireEvent.change(screen.getByLabelText(`${label}目标词条`), {
        target: { value: "reli" }
      });
      const emptyDraftOption = screen
        .getByText("reliability")
        .closest(".ui-select-item-option")!;
      expect(emptyDraftOption).not.toHaveClass(
        "ui-select-item-option-disabled"
      );
      // 零词义草稿仍可选，但选项要说明选中只会记文本，别让人误以为绑上了词义。
      expect(
        within(emptyDraftOption as HTMLElement).getByText(
          "暂无词义，选中仅记文本"
        )
      ).toBeInTheDocument();
      expect(
        screen
          .getByLabelText(`${label}目标词条`)
          .closest(".ui-input-affix-wrapper")
      ).toContainElement(screen.getByLabelText(`待关联的${label}`));
      fireEvent.click(screen.getAllByText("reliability").at(-1)!);
      const relation = value().pos[0]!.meanings[0]!.relations[0]!;
      expect(relation).toMatchObject({
        pending_target_headword: "reliability"
      });
      expect(relation).not.toHaveProperty("prebound_target_word_id");
      expect(relation).not.toHaveProperty("target_word_id");
      fireEvent.click(screen.getByText(`添加${label}`).closest("button")!);
      fireEvent.change(screen.getAllByLabelText(`${label}目标词条`).at(-1)!, {
        target: { value: "reliable" }
      });
      expect(
        screen
          .getAllByText("reliability")
          .at(-1)!
          .closest(".ui-select-item-option")
      ).toHaveClass("ui-select-item-option-disabled");
      deleteRelationItem(label, 1);

      expect(screen.queryByLabelText(`${label}预定义词义`)).toBeNull();
      const glossInput = screen.getByLabelText(`${label}待关联词义`);
      const glossWrapper = glossInput.closest(".ui-input-affix-wrapper")!;
      expect(glossWrapper).toHaveClass("ui-input-status-warning");
      expect(
        within(glossWrapper as HTMLElement).getByLabelText(`待关联的${label}`)
      ).toBeInTheDocument();
      expect(
        screen
          .getByLabelText(`${label}目标词条`)
          .closest(".ui-input-affix-wrapper")
      ).not.toContainElement(screen.getByLabelText(`待关联的${label}`));
      fireEvent.change(glossInput, { target: { value: "可靠性" } });
      expect(value().pos[0]!.meanings[0]!.relations[0]).toMatchObject({
        pending_target_headword: "reliability",
        pending_target_gloss: "可靠性"
      });
      fireEvent.click(screen.getByText("保存草稿"));
      expect(onSave).toHaveBeenCalledWith(value(), "save");
      expect(relatedSearch).toHaveBeenCalledWith("reli", "word", true);
      let targetInput = screen.getByLabelText(`${label}目标词条`);
      let metricInput = screen.getByLabelText(
        label === "近义词" ? "相似度" : label === "反义词" ? "差异度" : "关联度"
      );
      expect(
        metricInput.closest(".ui-input-number-status-warning")
      ).not.toBeNull();
      expect(
        targetInput
          .closest(".ui-input-affix-wrapper")
          ?.querySelector("[data-relation-search]")
      ).toBeInTheDocument();
      expect(
        targetInput
          .closest(".ui-input-affix-wrapper")
          ?.querySelector(".lucide-volume-2")
      ).toBeNull();
      expect(targetInput.closest(".ui-input-status-warning")).not.toBeNull();
      expect(screen.getByLabelText(`待关联的${label}`)).toHaveClass(
        "lucide-info"
      );
      fireEvent.change(targetInput, { target: { value: "苹果" } });
      expect(targetInput.closest(".ui-input-status-error")).not.toBeNull();
      expect(metricInput.closest(".ui-input-number-status-warning")).toBeNull();
      expect(targetInput.closest(".ui-input-status-warning")).toBeNull();
      expect(screen.queryByLabelText(`待关联的${label}`)).toBeNull();
      fireEvent.change(targetInput, { target: { value: " " } });
      expect(targetInput.closest(".ui-input-status-warning")).toBeNull();
      expect(screen.queryByLabelText(`待关联的${label}`)).toBeNull();
      expect(value().pos[0]!.meanings[0]!.relations[0]).not.toHaveProperty(
        "pending_target_gloss"
      );
      relatedSearch.mockImplementation(defaultRelatedSearchImplementation);
      fireEvent.change(targetInput, { target: { value: "outside" } });
      expect(screen.getByLabelText(`待关联的${label}`)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(`${label}待关联词义`), {
        target: { value: "外部" }
      });
      fireEvent.click(screen.getAllByText("outside").at(-1)!);
      targetInput = screen.getByLabelText(`${label}目标词条`);
      metricInput = screen.getByLabelText(
        label === "近义词" ? "相似度" : label === "反义词" ? "差异度" : "关联度"
      );
      expect(screen.queryByLabelText(`${label}待关联词义`)).toBeNull();
      expect(screen.getByLabelText(`${label}目标词义`)).toBeEnabled();
      expect(metricInput.closest(".ui-input-number-status-warning")).toBeNull();
      expect(
        targetInput
          .closest(".ui-input-affix-wrapper")
          ?.querySelector(".lucide-volume-2")
      ).not.toHaveAttribute("aria-disabled");
      expect(value().pos[0]!.meanings[0]!.relations[0]).not.toHaveProperty(
        "pending_target_gloss"
      );
      expect(value().pos[0]!.meanings[0]!.relations[0]).not.toHaveProperty(
        "pending_target_headword"
      );
      expect(targetInput.closest(".ui-input-status-warning")).toBeNull();
      expect(screen.queryByLabelText(`待关联的${label}`)).toBeNull();
      expect(value().pos[0]!.meanings[0]!.relations[0]).toHaveProperty(
        "target_word_id",
        "external-word-1"
      );
    }
  );

  it.each([
    ["synonym", "近义词"],
    ["antonym", "反义词"]
  ])("%s 没有添加词义入口，同词面的两条也各成一行", (type, label) => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [
      {
        id: "manual-1",
        relation: type,
        pending_target_headword: "outside",
        pending_target_gloss: "词义一",
        score: "60"
      },
      {
        id: "manual-2",
        relation: type,
        pending_target_headword: "outside",
        pending_target_gloss: "词义二",
        score: "60"
      }
    ];
    render(<Harness initial={initial} />);
    expect(screen.queryByLabelText(`添加${label}词义`)).toBeNull();
    // 恒为一条词义，词义级的拖动手柄没有意义，不该渲染出来占位。
    expect(screen.queryByLabelText(`拖动${label}词义 1`)).toBeNull();
    // 同一个词面写两次也不合组，两条各自带一个词面输入框。
    expect(screen.getAllByLabelText(`${label}目标词条`)).toHaveLength(2);
    // 后出现的那条当场标红说明撞车，并按既有规则收起词义框：词面没定下来就别填词义。
    expect(
      screen.getByText("同类关联里已有这个词面，一个词面只配一条词义")
    ).toBeInTheDocument();
    expect(screen.getAllByLabelText(`${label}待关联词义`)).toHaveLength(1);
    // 改掉撞车的词面，提示消失，词义框回来。
    fireEvent.change(screen.getAllByLabelText(`${label}目标词条`).at(-1)!, {
      target: { value: "elsewhere" }
    });
    expect(
      screen.queryByText("同类关联里已有这个词面，一个词面只配一条词义")
    ).toBeNull();
    expect(screen.getAllByLabelText(`${label}待关联词义`)).toHaveLength(2);
  });
  it.each([["derivative", "派生词"]])(
    "手动 %s 支持多个词义、序号与分割线，保存重开后可删除",
    async (relationType, label) => {
      const initial = structuredClone(meaningsFixture);
      initial.pos[0]!.meanings[0]!.relations = [
        {
          id: "manual-derivative",
          relation: relationType,
          pending_target_headword: "outside",
          pending_target_gloss: "词义一",
          score: "60"
        }
      ];
      const onSave = vi.fn().mockResolvedValue(undefined);
      const mounted = render(<Harness initial={initial} onSave={onSave} />);
      fireEvent.click(screen.getByLabelText(`添加${label}词义`));
      fireEvent.change(screen.getByLabelText(`${label}待关联词义 2`), {
        target: { value: "词义二" }
      });
      expect(screen.getAllByLabelText(`${label}目标词条`)).toHaveLength(1);
      fireEvent.change(screen.getByLabelText(`${label}目标词条`), {
        target: { value: "" }
      });
      expect(screen.getByLabelText(`${label}待关联词义 1`)).toHaveValue(
        "词义一"
      );
      expect(screen.getByLabelText(`${label}待关联词义 2`)).toHaveValue(
        "词义二"
      );
      expect(value().pos[0]!.meanings[0]!.relations).toHaveLength(2);
      fireEvent.change(screen.getByLabelText(`${label}目标词条`), {
        target: { value: "outsider" }
      });
      expect(
        [...document.querySelectorAll(".word-relation-index")].map(
          (item) => item.textContent
        )
      ).toEqual(["1"]);
      expect(
        document.querySelectorAll(".word-relation-row + .word-relation-row")
      ).toHaveLength(0);
      const saved = value();
      expect(
        saved.pos[0]!.meanings[0]!.relations.map((item) => [
          item.pending_target_headword,
          item.pending_target_gloss
        ])
      ).toEqual([
        ["outsider", "词义一"],
        ["outsider", "词义二"]
      ]);
      fireEvent.click(screen.getByText("保存草稿").closest("button")!);
      await waitFor(() => expect(onSave).toHaveBeenCalledWith(saved, "save"));
      mounted.unmount();
      render(<Harness initial={saved} />);
      expect(screen.getAllByLabelText(`${label}目标词条`)).toHaveLength(1);
      expect(screen.getByLabelText(`${label}待关联词义 1`)).toHaveValue(
        "词义一"
      );
      expect(screen.getByLabelText(`${label}待关联词义 2`)).toHaveValue(
        "词义二"
      );
      deleteRelationItem(`${label}词义 1`);
      expect(screen.getByLabelText(`${label}待关联词义`)).toHaveValue("词义二");
      expect(
        [...document.querySelectorAll(".word-relation-index")].map(
          (item) => item.textContent
        )
      ).toEqual(["1"]);
      expect(value().pos[0]!.meanings[0]!.relations).toEqual([
        saved.pos[0]!.meanings[0]!.relations[1]
      ]);
    }
  );

  it.each([["derivative", "派生词"]])(
    "%s 的序号与分割线按词条显示，多词义不重复编号",
    (type, label) => {
      const initial = structuredClone(meaningsFixture);
      initial.pos[0]!.meanings[0]!.relations = [
        {
          id: "r1",
          relation: type,
          pending_target_headword: "first",
          pending_target_gloss: "一",
          score: "0"
        },
        {
          id: "r2",
          relation: type,
          pending_target_headword: "first",
          pending_target_gloss: "二",
          score: "0"
        },
        {
          id: "r3",
          relation: type,
          pending_target_headword: "second",
          pending_target_gloss: "三",
          score: "0"
        }
      ];
      const { container } = render(<Harness initial={initial} />);
      expect(
        [...container.querySelectorAll(".word-relation-index")].map(
          (node) => node.textContent
        )
      ).toEqual(["1", "2"]);
      expect(
        container.querySelectorAll(".word-relation-row + .word-relation-row")
      ).toHaveLength(1);
      expect(
        container.querySelectorAll(
          ".word-relation-row .word-relation-meaning > .word-relation-glosses-connected"
        )
      ).toHaveLength(type === "derivative" ? 1 : 0);
      if (type === "derivative") {
        expect(
          container.querySelectorAll(".word-relation-glosses-connected input")
        ).toHaveLength(2);
        expect(
          container.querySelector(".word-relation-list-connected")
        ).toBeNull();
      }
      deleteRelationItem(label);
      expect(
        container.querySelector(".word-relation-glosses-connected")
      ).toBeNull();
      expect(
        [...container.querySelectorAll(".word-relation-index")].map(
          (node) => node.textContent
        )
      ).toEqual(["1"]);
      expect(screen.getByLabelText(`${label}待关联词义`)).toHaveValue("三");
    }
  );

  it.each([["derivative", "派生词"]])(
    "%s 的词条和手动词义可分别排序，整组保存且不影响其他类别",
    async (type, label) => {
      const initial = structuredClone(meaningsFixture);
      const other = {
        id: "other",
        relation: type === "synonym" ? "antonym" : "synonym",
        pending_target_headword: "other",
        pending_target_gloss: "其他",
        score: "30"
      };
      initial.pos[0]!.meanings[0]!.relations = [
        {
          id: "r1",
          relation: type,
          pending_target_headword: "first",
          pending_target_gloss: "一",
          score: "60"
        },
        other,
        {
          id: "r2",
          relation: type,
          pending_target_headword: "first",
          pending_target_gloss: "二",
          score: "60"
        },
        {
          id: "r3",
          relation: type,
          pending_target_headword: "second",
          pending_target_gloss: "三",
          score: "70"
        }
      ];
      const onSave = vi.fn().mockResolvedValue(undefined);
      const mounted = render(<Harness initial={initial} onSave={onSave} />);
      expect(
        document.querySelectorAll(
          ".word-relation-row > .ui-btn-dangerous, .word-relation-gloss-row > .ui-btn-dangerous"
        )
      ).toHaveLength(5);
      fireEvent.keyDown(screen.getByLabelText(`拖动${label}词义 2`), {
        key: "ArrowUp"
      });
      expect(
        value()
          .pos[0]!.meanings[0]!.relations.filter(
            (item) => item.relation === type
          )
          .map((item) => item.id)
      ).toEqual(["r2", "r1", "r3"]);
      const first = screen.getByLabelText(`拖动${label} 1`);
      const second = screen
        .getByLabelText(`拖动${label} 2`)
        .closest(".word-relation-row")!;
      const store = new Map<string, string>();
      const dataTransfer = {
        types: ["application/x-tsz-v3-relations"],
        effectAllowed: "none",
        dropEffect: "none",
        setData: (key: string, data: string) => store.set(key, data),
        getData: (key: string) => store.get(key) ?? "",
        setDragImage: vi.fn()
      };
      fireEvent.dragStart(first, { dataTransfer });
      fireEvent.dragOver(second, { dataTransfer });
      expect(second).toHaveClass("is-drag-over-after");
      expect(
        second.querySelector(":scope > .word-relation-drop-line")
      ).not.toBeNull();
      fireEvent.drop(second, { dataTransfer });
      const saved = value();
      expect(
        saved.pos[0]!.meanings[0]!.relations.filter(
          (item) => item.relation === type
        ).map((item) => item.id)
      ).toEqual(["r3", "r2", "r1"]);
      expect(
        saved.pos[0]!.meanings[0]!.relations.find((item) => item.id === "other")
      ).toEqual(other);
      fireEvent.click(screen.getByText("保存草稿").closest("button")!);
      await waitFor(() => expect(onSave).toHaveBeenCalledWith(saved, "save"));
      mounted.unmount();
      render(<Harness initial={saved} />);
      expect(
        screen
          .getAllByLabelText(`${label}目标词条`)
          .map((input) => (input as HTMLInputElement).value)
      ).toEqual(["second", "first"]);
      expect(screen.getByLabelText(`${label}待关联词义 1`)).toHaveValue("二");
      expect(screen.getByLabelText(`${label}待关联词义 2`)).toHaveValue("一");
    }
  );

  it.each([["derivative", "派生词"]])(
    "%s 改词面、排序或删除后继续添加词义仍在同一条目",
    (type, label) => {
      const initial = structuredClone(meaningsFixture);
      initial.pos[0]!.meanings[0]!.relations = [
        {
          id: "r1",
          relation: type,
          pending_target_headword: "first",
          pending_target_gloss: "一",
          score: "60"
        },
        {
          id: "r2",
          relation: type,
          pending_target_headword: "first",
          pending_target_gloss: "二",
          score: "60"
        }
      ];
      render(<Harness initial={initial} />);
      fireEvent.change(screen.getByLabelText(`${label}目标词条`), {
        target: { value: "changed" }
      });
      fireEvent.click(screen.getByLabelText(`添加${label}词义`));
      expect(screen.getAllByLabelText(`${label}目标词条`)).toHaveLength(1);
      expect(screen.getByLabelText(`${label}待关联词义 3`)).toBeInTheDocument();
      fireEvent.keyDown(screen.getByLabelText(`拖动${label}词义 2`), {
        key: "ArrowUp"
      });
      fireEvent.click(screen.getByLabelText(`添加${label}词义`));
      expect(screen.getAllByLabelText(`${label}目标词条`)).toHaveLength(1);
      expect(screen.getByLabelText(`${label}待关联词义 4`)).toBeInTheDocument();
      deleteRelationItem(`${label}词义 1`);
      fireEvent.click(screen.getByLabelText(`添加${label}词义`));
      expect(screen.getAllByLabelText(`${label}目标词条`)).toHaveLength(1);
      expect(screen.getByLabelText(`${label}待关联词义 4`)).toBeInTheDocument();
      expect(value().pos[0]!.meanings[0]!.relations).toHaveLength(4);
    }
  );

  it("派生词的多条词义纵向逐条排，可拖动排序也可单条删除", () => {
    relatedSearch.mockImplementation((...args) => {
      const result = defaultRelatedSearchImplementation(...args);
      result.exact.data.pages[0]!.results[0]!.meanings = [
        { meaning_id: "external-meaning-1", gloss: "外部词义一" },
        { meaning_id: "external-meaning-2", gloss: "外部词义二" }
      ];
      return result;
    });
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [];
    const { container } = render(<Harness initial={initial} />);
    fireEvent.click(screen.getByText("添加派生词").closest("button")!);
    fireEvent.change(screen.getByLabelText("派生词目标词条"), {
      target: { value: "outside" }
    });
    fireEvent.click(screen.getAllByText("outside").at(-1)!);
    fireEvent.mouseDown(screen.getByLabelText("派生词目标词义"));
    fireEvent.click(screen.getAllByText("外部词义一").at(-1)!);
    fireEvent.click(screen.getAllByText("外部词义二").at(-1)!);
    fireEvent.keyDown(screen.getByLabelText("派生词目标词义"), {
      key: "Escape",
      code: "Escape"
    });
    const glosses = () =>
      [...container.querySelectorAll(".word-relation-bound-gloss")].map(
        (item) => item.textContent
      );
    expect(glosses()).toEqual(["外部词义一", "外部词义二"]);
    expect(screen.getByTitle("已选 2 条词义")).toBeInTheDocument();

    // 逐条排开就要能排序，顺序落到 relations 上。
    fireEvent.keyDown(screen.getByLabelText("拖动派生词词义 1"), {
      key: "ArrowDown"
    });
    expect(glosses()).toEqual(["外部词义二", "外部词义一"]);
    expect(
      value().pos[0]!.meanings[0]!.relations.map(
        (item) => item.target_meaning_id
      )
    ).toEqual(["external-meaning-2", "external-meaning-1"]);

    // 每条词义能单独删掉，选择器的计数跟着走。
    deleteRelationItem("派生词词义 1");
    expect(glosses()).toEqual(["外部词义一"]);
    expect(screen.getByTitle("已选 1 条词义")).toBeInTheDocument();
    expect(
      value().pos[0]!.meanings[0]!.relations.map(
        (item) => item.target_meaning_id
      )
    ).toEqual(["external-meaning-1"]);
  });

  it.each([
    ["synonym", "近义词"],
    ["antonym", "反义词"]
  ])("%s 收成一词面一词义后，词条行本身仍可排序", (type, label) => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [
      {
        id: "row-1",
        relation: type,
        pending_target_headword: "alpha",
        pending_target_gloss: "甲",
        score: "60"
      },
      {
        id: "row-2",
        relation: type,
        pending_target_headword: "beta",
        pending_target_gloss: "乙",
        score: "60"
      }
    ];
    render(<Harness initial={initial} />);
    const headwords = () =>
      screen
        .getAllByLabelText(`${label}目标词条`)
        .map((item) => (item as HTMLInputElement).value);
    expect(headwords()).toEqual(["alpha", "beta"]);

    // 收掉的是词义级排序，词条行之间的排序与关系类型无关，不该跟着没了。
    fireEvent.keyDown(screen.getByLabelText(`拖动${label} 1`), {
      key: "ArrowDown"
    });
    expect(headwords()).toEqual(["beta", "alpha"]);
    expect(
      value().pos[0]!.meanings[0]!.relations.map(
        (item) => item.pending_target_headword
      )
    ).toEqual(["beta", "alpha"]);
  });

  it("清空派生词的词义会删掉整条关联，不留半绑定形状", () => {
    relatedSearch.mockImplementation((...args) => {
      const result = defaultRelatedSearchImplementation(...args);
      result.exact.data.pages[0]!.results[0]!.meanings = [
        { meaning_id: "external-meaning-1", gloss: "外部词义一" }
      ];
      return result;
    });
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [];
    render(<Harness initial={initial} />);
    fireEvent.click(screen.getByText("添加派生词").closest("button")!);
    fireEvent.change(screen.getByLabelText("派生词目标词条"), {
      target: { value: "outside" }
    });
    fireEvent.click(screen.getAllByText("outside").at(-1)!);
    fireEvent.mouseDown(screen.getByLabelText("派生词目标词义"));
    fireEvent.click(screen.getAllByText("外部词义一").at(-1)!);
    expect(value().pos[0]!.meanings[0]!.relations[0]).toMatchObject({
      target_word_id: "external-word-1",
      target_meaning_id: "external-meaning-1"
    });

    // 再点一次取消勾选，词义清空。
    fireEvent.click(screen.getAllByText("外部词义一").at(-1)!);
    // 一条词义都不剩的关联没有意义，整条删掉。只删 target_meaning_id 会留下
    // 「有词条没词义」的半绑定，那个形状存不进库、后端兜底成 500；退回待关联文本
    // 也不可行，这一层只拿得到展示用的拼接词面（英美双拼写会是「color / colour」）。
    expect(value().pos[0]!.meanings[0]!.relations).toHaveLength(0);
  });

  it("置灰文案按优先级排：禁用理由先于选中后会发生什么", () => {
    relatedSearch.mockImplementation((...args) => {
      const result = defaultRelatedSearchImplementation(...args);
      // 0 词义的草稿：本身可选，选中只记文本。
      Object.assign(result.contains.data.pages[0]!.results[0]!, {
        status: "draft",
        meanings: []
      });
      // 0 词义的已发布词条：无从绑定词义，这本身就是禁用理由。
      result.exact.data.pages[0]!.results[0]!.meanings = [];
      return result;
    });
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [
      {
        id: "text-1",
        relation: "synonym",
        pending_target_headword: "beyond",
        pending_target_gloss: "甲",
        score: "60"
      }
    ];
    render(<Harness initial={initial} />);
    // 用近义词构造：派生词同词面会合组，组首接管渲染，搜索上下文对不上这一行。
    fireEvent.click(screen.getByText("添加近义词").closest("button")!);
    fireEvent.change(screen.getAllByLabelText("近义词目标词条").at(-1)!, {
      target: { value: "beyond" }
    });

    const optionFor = (text: string) =>
      screen
        .getAllByText(text)
        .map((item) => item.closest(".ui-select-item-option"))
        .find((item): item is HTMLElement => item !== null)!;

    // 草稿 + 0 词义 + 已被上面那行按词面关联：灰着，要说禁用理由，
    // 不能显示「选中仅记文本」去邀请一个点不动的操作。
    const draftOption = optionFor("beyond");
    expect(draftOption).toHaveClass("ui-select-item-option-disabled");
    expect(
      within(draftOption).getByText("已被同类型的另一行关联")
    ).toBeInTheDocument();
    expect(
      within(draftOption).queryByText("暂无词义，选中仅记文本")
    ).toBeNull();

    // 已发布 + 0 词义：禁用理由是没词义可绑，这条最该先说。
    const publishedOption = optionFor("outside");
    expect(publishedOption).toHaveClass("ui-select-item-option-disabled");
    expect(
      within(publishedOption).getByText("暂无词义，请先添加词义")
    ).toBeInTheDocument();
  });

  it("已被同类型另一行关联的词条，置灰时要说明原因", () => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [
      {
        id: "bound-1",
        relation: "derivative",
        target_word_id: "external-word-1",
        target_meaning_id: "external-meaning-1",
        score: "60"
      }
    ];
    render(
      <Harness
        initial={initial}
        relationSnapshots={{
          "bound-1": { headword: "outside", gloss: "外部词义一" }
        }}
      />
    );
    fireEvent.click(screen.getByText("添加派生词").closest("button")!);
    fireEvent.change(screen.getAllByLabelText("派生词目标词条").at(-1)!, {
      target: { value: "outside" }
    });
    const option = screen
      .getAllByText("outside")
      .map((item) => item.closest(".ui-select-item-option"))
      .find((item): item is HTMLElement => item !== null)!;
    expect(option).toHaveClass("ui-select-item-option-disabled");
    // 置灰但不给原因，用户只会以为坏了。
    expect(
      within(option).getByText("已被同类型的另一行关联")
    ).toBeInTheDocument();
  });

  it("改选目标后词义文案跟着新目标走，不留上一次保存的快照", () => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [
      {
        id: "bound-1",
        relation: "derivative",
        target_word_id: "external-word-1",
        target_meaning_id: "external-meaning-1",
        score: "60"
      }
    ];
    const { container } = render(
      <Harness
        initial={initial}
        relationSnapshots={{
          "bound-1": { headword: "outside", gloss: "上次保存的外部词义一" }
        }}
      />
    );
    const glosses = () =>
      [...container.querySelectorAll(".word-relation-bound-gloss")].map(
        (item) => item.textContent
      );
    // 快照只是兜底：活数据能按 (词条, 词义) 命中时必须以它为准。
    // 注：生产里刚重开草稿、没有活动搜索时两个活数据源都是空的，首屏显示的就是
    // 快照文案；这里 relatedSearch 的 mock 无视 enabled 永远有结果，所以这条
    // 断言钉的是优先级，真正在生产里承重的是下面"改选后不留旧快照"那半段。
    expect(glosses()).toEqual(["外部词义一"]);

    // 改选到另一个词条的另一条词义。快照按 relation.id 存且不带 meaning_id，
    // 而 selectDerivativeMeanings 会复用原 id，所以快照若优先就会残留在新绑定上。
    fireEvent.change(screen.getByLabelText("派生词目标词条"), {
      target: { value: "beyond" }
    });
    fireEvent.click(screen.getAllByText("beyond").at(-1)!);
    fireEvent.mouseDown(screen.getByLabelText("派生词目标词义"));
    fireEvent.click(screen.getAllByText("外部词义二").at(-1)!);
    expect(value().pos[0]!.meanings[0]!.relations[0]).toMatchObject({
      id: "bound-1",
      target_word_id: "external-word-2",
      target_meaning_id: "external-meaning-2"
    });
    expect(glosses()).toEqual(["外部词义二"]);
  });

  it("已保存草稿重开后，词义排序不重建整行，方向键能连按", () => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [
      {
        id: "bound-1",
        relation: "derivative",
        target_word_id: "external-word-1",
        target_meaning_id: "external-meaning-1",
        score: "60"
      },
      {
        id: "bound-2",
        relation: "derivative",
        target_word_id: "external-word-1",
        target_meaning_id: "external-meaning-9",
        score: "60"
      }
    ];
    const { container } = render(
      <Harness
        initial={initial}
        relationSnapshots={{
          "bound-1": { headword: "outside", gloss: "词义甲" },
          "bound-2": { headword: "outside", gloss: "词义乙" }
        }}
      />
    );
    const row = () =>
      container.querySelector(
        '.word-relation-card[data-relation-type="derivative"] .word-relation-row'
      );
    const meanings = () =>
      value().pos[0]!.meanings[0]!.relations.map(
        (item) => item.target_meaning_id
      );
    const glosses = () =>
      [...container.querySelectorAll(".word-relation-bound-gloss")].map(
        (item) => item.textContent
      );
    const before = row();

    // external-meaning-9 不在搜索结果里，这一条走的是快照兜底。
    expect(glosses()).toEqual(["外部词义一", "词义乙"]);

    fireEvent.keyDown(screen.getByLabelText("拖动派生词词义 1"), {
      key: "ArrowDown"
    });
    expect(meanings()).toEqual(["external-meaning-9", "external-meaning-1"]);
    expect(glosses()).toEqual(["词义乙", "外部词义一"]);
    // 行的 React key 取自组首那条关系的 rowKey。排序换了组首却不同步 rowKey，
    // 整行就会卸载重建，真实浏览器里焦点随之丢到 body，第二次方向键便失效。
    expect(row()).toBe(before);

    fireEvent.keyDown(screen.getByLabelText("拖动派生词词义 1"), {
      key: "ArrowDown"
    });
    expect(meanings()).toEqual(["external-meaning-1", "external-meaning-9"]);
    expect(row()).toBe(before);
  });

  it("派生词多选保存后合为一行，重开可取消和新增词义，改选清理整组", () => {
    relatedSearch.mockImplementation((...args) => {
      const result = defaultRelatedSearchImplementation(...args);
      result.exact.data.pages[0]!.results[0]!.meanings = [
        { meaning_id: "external-meaning-1", gloss: "外部词义一" },
        { meaning_id: "external-meaning-2", gloss: "外部词义二" },
        { meaning_id: "external-meaning-3", gloss: "外部词义三" }
      ];
      return result;
    });
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [];
    const onSave = vi.fn();
    const mounted = render(<Harness initial={initial} onSave={onSave} />);
    fireEvent.click(screen.getByText("添加派生词").closest("button")!);
    fireEvent.change(screen.getByLabelText("派生词目标词条"), {
      target: { value: "outside" }
    });
    fireEvent.click(screen.getAllByText("outside").at(-1)!);
    fireEvent.mouseDown(screen.getByLabelText("派生词目标词义"));
    fireEvent.click(screen.getAllByText("外部词义一").at(-1)!);
    fireEvent.click(screen.getAllByText("外部词义二").at(-1)!);
    expect(screen.getAllByLabelText("派生词目标词条")).toHaveLength(1);
    const selected = structuredClone(value());
    const relations = selected.pos[0]!.meanings[0]!.relations;
    expect(relations.map((item) => item.target_meaning_id)).toEqual([
      "external-meaning-1",
      "external-meaning-2"
    ]);
    expect(new Set(relations.map((item) => item.id)).size).toBe(2);
    fireEvent.click(screen.getByText("保存草稿"));
    expect(onSave).toHaveBeenCalledWith(selected, "save");
    mounted.unmount();
    render(
      <Harness
        initial={selected}
        relationSnapshots={Object.fromEntries(
          relations.map((item, index) => [
            item.id,
            {
              headword: "outside",
              gloss: index === 0 ? "外部词义一" : "外部词义二"
            }
          ])
        )}
      />
    );
    expect(screen.getAllByLabelText("派生词目标词条")).toHaveLength(1);
    expect(screen.getByText("外部词义一")).toBeVisible();
    expect(screen.getByText("外部词义二")).toBeVisible();
    fireEvent.mouseDown(screen.getByLabelText("派生词目标词义"));
    fireEvent.click(screen.getAllByText("外部词义一").at(-1)!);
    expect(value().pos[0]!.meanings[0]!.relations).toEqual([relations[1]]);
    fireEvent.click(screen.getAllByText("外部词义三").at(-1)!);
    expect(
      value().pos[0]!.meanings[0]!.relations.map(
        (item) => item.target_meaning_id
      )
    ).toEqual(["external-meaning-2", "external-meaning-3"]);
    fireEvent.keyDown(screen.getByLabelText("派生词目标词义"), {
      key: "Escape",
      code: "Escape"
    });
    expect(screen.queryByText("已匹配词义")).toBeNull();
    expect(screen.getByLabelText("派生词目标词条")).toHaveValue("outside");
    fireEvent.change(screen.getByLabelText("关联度"), {
      target: { value: "45" }
    });
    expect(
      value().pos[0]!.meanings[0]!.relations.map((item) => item.score)
    ).toEqual(["45", "45"]);
    fireEvent.change(screen.getByLabelText("派生词目标词条"), {
      target: { value: "beyond" }
    });
    expect(value().pos[0]!.meanings[0]!.relations).toHaveLength(1);
    expect(value().pos[0]!.meanings[0]!.relations[0]).toMatchObject({
      pending_target_headword: "beyond"
    });
    expect(value().pos[0]!.meanings[0]!.relations[0]).not.toHaveProperty(
      "target_meaning_id"
    );
  });

  it.each(["bound", "text"])(
    "%s关联在同分类其他行置灰，删除后恢复可选",
    (mode) => {
      const initial = structuredClone(meaningsFixture);
      initial.pos[0]!.meanings[0]!.relations = [
        {
          id: "already-selected",
          relation: "synonym",
          score: "0",
          ...(mode === "bound"
            ? {
                target_word_id: "external-word-1",
                target_meaning_id: "external-meaning-1"
              }
            : {
                pending_target_headword: "outside",
                pending_target_gloss: "外部"
              })
        }
      ];
      render(<Harness initial={initial} />);
      fireEvent.click(screen.getByText("添加近义词").closest("button")!);
      fireEvent.change(screen.getAllByLabelText("近义词目标词条").at(-1)!, {
        target: { value: "outs" }
      });
      expect(
        screen.getAllByText("outside").at(-1)!.closest(".ui-select-item-option")
      ).toHaveClass("ui-select-item-option-disabled");
      deleteRelationItem("近义词");
      expect(
        screen.getAllByText("outside").at(-1)!.closest(".ui-select-item-option")
      ).not.toHaveClass("ui-select-item-option-disabled");
      fireEvent.click(screen.getAllByText("outside").at(-1)!);
      expect(value().pos[0]!.meanings[0]!.relations[0]).toHaveProperty(
        "target_word_id",
        "external-word-1"
      );
      for (const label of ["反义词", "派生词"]) {
        fireEvent.click(screen.getByText(`添加${label}`).closest("button")!);
        fireEvent.change(screen.getAllByLabelText(`${label}目标词条`).at(-1)!, {
          target: { value: "outs" }
        });
        const option = screen.getAllByText("outside").at(-1)!;
        expect(option.closest(".ui-select-item-option")).not.toHaveClass(
          "ui-select-item-option-disabled"
        );
        fireEvent.click(option);
        expect(value().pos[0]!.meanings[0]!.relations.at(-1)).toHaveProperty(
          "target_word_id",
          "external-word-1"
        );
      }
    }
  );

  it.each(["近义词", "反义词", "派生词"])(
    "%s候选里排除当前词条自身",
    (label) => {
      const searchResult = (entryId: string, headword: string) => ({
        schema_version: 3 as const,
        entry_id: entryId,
        kind: "word" as const,
        status: "published" as const,
        presentation: {
          label: headword,
          matched_surfaces: [headword],
          strategy_version: "surface_summary_v1"
        },
        matches: [],
        meanings: [
          { meaning_id: `${entryId}-meaning`, gloss: `${headword} 的词义` }
        ]
      });
      relatedSearch.mockImplementation(
        () =>
          ({
            exact: {
              data: {
                pages: [
                  {
                    // 自身与他人同时命中，只有他人应留在候选里。
                    results: [
                      searchResult("entry-1", "selfword"),
                      searchResult("other-entry", "otherword")
                    ],
                    total: 2,
                    next_cursor: null
                  }
                ]
              },
              isFetching: false,
              isError: false,
              hasNextPage: false,
              fetchNextPage: vi.fn(),
              refetch: vi.fn()
            },
            contains: {
              data: { pages: [] },
              isFetching: false,
              isError: false,
              hasNextPage: false,
              fetchNextPage: vi.fn(),
              refetch: vi.fn()
            }
          }) as never
      );
      const initial = structuredClone(meaningsFixture);
      initial.pos[0]!.meanings[0]!.relations = [];
      render(<Harness initial={initial} wordId="entry-1" />);
      fireEvent.click(screen.getByText(`添加${label}`).closest("button")!);
      fireEvent.change(screen.getByLabelText(`${label}目标词条`), {
        target: { value: "word" }
      });

      const options = [
        ...document.querySelectorAll<HTMLElement>(
          ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
        )
      ].map((option) => option.textContent);
      expect(options.some((text) => text?.includes("otherword"))).toBe(true);
      expect(options.some((text) => text?.includes("selfword"))).toBe(false);
    }
  );

  it("关联词只查询已发布候选，不提供草稿候选开关", () => {
    relatedSearch.mockImplementation((query, kind, open, includeDrafts) => {
      const result = defaultRelatedSearchImplementation(query, kind, open);
      const published = result.contains.data.pages[0]!.results[0]!;
      Object.assign(published, { status: "published" });
      if (includeDrafts) {
        result.contains.data.pages.push({
          results: [
            {
              ...published,
              status: "draft",
              meanings: [
                { meaning_id: "new-draft-meaning", gloss: "新增草稿义" }
              ]
            } as never
          ],
          total: 2,
          next_cursor: null
        });
      }
      return result;
    });
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [];
    render(<Harness initial={initial} />);
    fireEvent.click(screen.getByText("添加近义词").closest("button")!);
    fireEvent.change(screen.getByLabelText("近义词目标词条"), {
      target: { value: "beyond" }
    });
    expect(
      screen.queryByRole("switch", { name: "显示关联词草稿候选" })
    ).toBeNull();
    expect(relatedSearch).toHaveBeenLastCalledWith("beyond", "word", true);
    fireEvent.click(screen.getAllByText("beyond").at(-1)!);
    fireEvent.mouseDown(screen.getByLabelText("近义词目标词义"));
    expect(screen.queryByText("新增草稿义")).toBeNull();
    expect(screen.queryByText("未发布词义")).toBeNull();
    fireEvent.click(screen.getAllByText("外部词义二").at(-1)!);
    expect(value().pos[0]!.meanings[0]!.relations[0]).toMatchObject({
      target_word_id: "external-word-2",
      target_meaning_id: "external-meaning-2"
    });
  });

  it("刷新后无需展开草稿也显示已保存关联的未发布词义状态", () => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [
      {
        id: "saved-draft-relation",
        relation: "synonym",
        score: "80",
        target_word_id: "published-word-with-new-meaning",
        target_meaning_id: "new-meaning"
      }
    ];
    render(
      <Harness
        initial={initial}
        relationSnapshots={{
          "saved-draft-relation": {
            headword: "harbour",
            gloss: "新增词义",
            target_status: "draft"
          }
        }}
      />
    );
    expect(screen.getByText("未发布词义")).toBeVisible();
    expect(
      screen.queryByRole("switch", { name: "显示关联词草稿候选" })
    ).toBeNull();
    expect(value()).toEqual(initial);
  });

  it("有词义的草稿仍可显式选择词条和词义", () => {
    relatedSearch.mockImplementation((query, kind, open) => {
      const result = defaultRelatedSearchImplementation(query, kind, open);
      Object.assign(result.contains.data.pages[0]!.results[0]!, {
        status: "draft"
      });
      return result;
    });
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [];
    render(<Harness initial={initial} />);
    fireEvent.click(screen.getByText("添加近义词").closest("button")!);
    fireEvent.change(screen.getByLabelText("近义词目标词条"), {
      target: { value: "beyond" }
    });
    fireEvent.click(screen.getAllByText("beyond").at(-1)!);
    fireEvent.mouseDown(screen.getByLabelText("近义词目标词义"));
    fireEvent.click(screen.getAllByText("外部词义二").at(-1)!);
    expect(value().pos[0]!.meanings[0]!.relations[0]).toMatchObject({
      target_word_id: "external-word-2",
      target_meaning_id: "external-meaning-2"
    });
    expect(value().pos[0]!.meanings[0]!.relations[0]).not.toHaveProperty(
      "pending_target_headword"
    );
  });

  it("关联词联想不再提供分页加载入口", () => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [];
    render(<Harness initial={initial} />);
    fireEvent.click(screen.getByText("添加近义词").closest("button")!);
    fireEvent.change(screen.getByLabelText("近义词目标词条"), {
      target: { value: "out" }
    });
    expect(screen.queryByLabelText("加载更多关联词结果")).toBeNull();
    fireEvent.click(screen.getAllByText("outside").at(-1)!);
    expect(value().pos[0]!.meanings[0]!.relations[0]?.target_word_id).toBe(
      "external-word-1"
    );
  });

  it("关联词搜索失败显示错误和重试，不伪装成未找到", () => {
    const retryExact = vi.fn().mockResolvedValue(undefined);
    relatedSearch.mockImplementation((query, kind, open) =>
      query === "networkfail"
        ? ({
            exact: {
              data: { pages: [] },
              isFetching: false,
              isError: true,
              hasNextPage: false,
              fetchNextPage: vi.fn(),
              refetch: retryExact
            },
            contains: {
              data: { pages: [] },
              isFetching: false,
              isError: false,
              hasNextPage: false,
              fetchNextPage: vi.fn(),
              refetch: vi.fn()
            }
          } as never)
        : defaultRelatedSearchImplementation(query, kind, open)
    );
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [];
    render(<Harness initial={initial} />);
    fireEvent.click(screen.getByText("添加近义词").closest("button")!);
    fireEvent.change(screen.getByLabelText("近义词目标词条"), {
      target: { value: "networkfail" }
    });

    expect(screen.queryByText("未找到匹配词条")).toBeNull();
    const retry = screen.getByLabelText("重试关联词搜索");
    expect(retry).toHaveTextContent("搜索失败，重试");
    fireEvent.click(retry);
    expect(retryExact).toHaveBeenCalledTimes(1);
  });

  it("候选查询失败时重试失败请求", () => {
    const retryExact = vi.fn().mockResolvedValue(undefined);
    const retryContains = vi.fn().mockResolvedValue(undefined);
    relatedSearch.mockImplementation((query, kind, open) =>
      query === "containsfail"
        ? ({
            exact: {
              data: { pages: [] },
              isFetching: false,
              isError: false,
              hasNextPage: false,
              fetchNextPage: vi.fn(),
              refetch: retryExact
            },
            contains: {
              data: { pages: [] },
              isFetching: false,
              isError: true,
              hasNextPage: false,
              fetchNextPage: vi.fn(),
              refetch: retryContains
            }
          } as never)
        : defaultRelatedSearchImplementation(query, kind, open)
    );
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.relations = [];
    render(<Harness initial={initial} />);
    fireEvent.click(screen.getByText("添加近义词").closest("button")!);
    fireEvent.change(screen.getByLabelText("近义词目标词条"), {
      target: { value: "containsfail" }
    });

    const retry = screen.getByLabelText("重试关联词搜索");
    expect(fireEvent.mouseDown(retry)).toBe(false);
    fireEvent.click(retry);
    expect(retryExact).not.toHaveBeenCalled();
    expect(retryContains).toHaveBeenCalledTimes(1);
  });

  it("canonical 已绑定关系进入 Step 3 时显示真实目标词面和词义快照", () => {
    const canonical = structuredClone(
      meaningsFixture
    ) as unknown as import("@tsz/types").DraftMeaningsStepContentV3;
    const relation = canonical.pos[0]!.meanings[0]!.relations[0]!;
    relation.target_headword = "outside";
    relation.target_gloss = "外部词义一";
    const writable = toWritableMeanings(canonical);
    render(
      <Harness
        initial={writable}
        relationSnapshots={{
          [relation.id]: {
            headword: relation.target_headword,
            gloss: relation.target_gloss
          }
        }}
      />
    );

    expect(screen.getByLabelText("近义词目标词条")).toHaveValue("outside");
    expect(screen.getByText("外部词义一")).toBeVisible();
    expect(writable.pos[0]!.meanings[0]!.relations[0]).not.toHaveProperty(
      "target_headword"
    );
    expect(writable.pos[0]!.meanings[0]!.relations[0]).not.toHaveProperty(
      "target_gloss"
    );
  });

  it("各 meanings 列表可重排并删除，删除释义组会解除 meaning 引用", () => {
    const initial = structuredClone(meaningsFixture);
    initial.meaning_groups.push({
      id: "meaning-group-2",
      name_zh: "次要",
      name_en: "Secondary"
    });
    const pos = initial.pos[0]!;
    pos.grammar_structures.push({
      id: "grammar-2",
      variants: [
        {
          id: "grammar-variant-2",
          dialect: "common",
          content: { version: 2, text: "second grammar", annotations: [] }
        }
      ]
    });
    const meaning = pos.meanings[0]!;
    const definition = structuredClone(meaning.definitions[0]!);
    definition.id = "definition-2";
    if (
      definition.definition_mode === "zh_definition" ||
      definition.definition_mode === "zh_sentence"
    ) {
      definition.content_id = "definition-content-2";
    }
    meaning.definitions.push(definition);
    const sentence = structuredClone(meaning.sentences[0]!);
    sentence.id = "sentence-2";
    sentence.zh_text_id = "sentence-zh-2";
    if (sentence.en_text.mode === "unified") {
      sentence.en_text.common.id = "sentence-en-2";
    }
    meaning.sentences.push(sentence);
    meaning.relations.push({
      id: "relation-2",
      relation: "antonym",
      score: "0.5"
    });
    pos.meanings.push({
      id: "meaning-2",
      sub_pos: "uncountable",
      level: "A2",
      depends_on_context: false,
      definitions: [],
      sentences: [],
      relations: []
    });
    const { container } = render(<Harness initial={initial} />);

    const clickAction = (name: string) => {
      const button = container.querySelector<HTMLButtonElement>(
        `button[aria-label="${name}"]`
      );
      expect(button).not.toBeNull();
      fireEvent.click(button!);
    };

    fireEvent.keyDown(screen.getByLabelText("拖动语义区间 1"), {
      key: "ArrowDown"
    });
    fireEvent.keyDown(screen.getByLabelText("拖动语法结构 1"), {
      key: "ArrowDown"
    });
    fireEvent.keyDown(screen.getByLabelText("拖动定义 1"), {
      key: "ArrowDown"
    });
    fireEvent.keyDown(screen.getByLabelText("拖动词义 1"), {
      key: "ArrowDown"
    });
    expect(value()).toMatchObject({
      meaning_groups: [{ id: "meaning-group-2" }, { id: "meaning-group-1" }],
      pos: [
        {
          grammar_structures: [{ id: "grammar-2" }, { id: "grammar-1" }],
          meanings: [{ id: "meaning-2" }, { id: "meaning-1" }]
        }
      ]
    });
    const movedMeaning = value().pos[0]!.meanings[1]!;
    expect(movedMeaning.definitions.map((item) => item.id)).toEqual([
      "definition-2",
      "definition-1"
    ]);
    expect(movedMeaning.sentences).toEqual(meaning.sentences);
    expect(movedMeaning.relations.map((item) => item.id)).toEqual([
      "relation-1",
      "relation-2"
    ]);

    for (const name of ["删除定义 2"]) {
      clickAction(name);
    }
    deleteRelationItem("近义词");
    const reducedMeaning = value().pos[0]!.meanings[1]!;
    expect(reducedMeaning.definitions.map((item) => item.id)).toEqual([
      "definition-2"
    ]);
    expect(reducedMeaning.sentences).toEqual(meaning.sentences);
    expect(reducedMeaning.relations.map((item) => item.id)).toEqual([
      "relation-2"
    ]);

    clickAction("删除语义区间 2");
    expect(value().pos[0]!.meanings[1]).not.toHaveProperty("meaning_group_id");
    clickAction("删除语法结构 2");
    expect(value().pos[0]!.meanings[1]!.definitions[0]).not.toHaveProperty(
      "grammar_structure_id"
    );
    fireEvent.click(screen.getByLabelText("删除词义 2"));
    fireEvent.click(
      screen.getByText("确认删除", { selector: ".ui-modal button span" })
    );
    expect(value().meaning_groups.map((item) => item.id)).toEqual([
      "meaning-group-2"
    ]);
    expect(value().pos[0]!.grammar_structures.map((item) => item.id)).toEqual([
      "grammar-2"
    ]);
    expect(value().pos[0]!.meanings.map((item) => item.id)).toEqual([
      "meaning-2"
    ]);
  }, 15_000);

  it("语义区间和语法结构恢复可访问拖拽并保持全部 V3 身份与引用", () => {
    const initial = structuredClone(meaningsFixture);
    initial.meaning_groups.push({
      id: "meaning-group-2",
      name_zh: "次要",
      name_en: "Secondary"
    });
    initial.pos[0]!.grammar_structures.push({
      id: "grammar-2",
      variants: [
        {
          id: "grammar-variant-2",
          dialect: "common",
          content: { version: 2, text: "second grammar", annotations: [] }
        }
      ]
    });
    render(<Harness initial={initial} wordId="entry-drag" />);

    const originalIds = {
      groups: initial.meaning_groups.map((group) => group.id).sort(),
      grammars: initial.pos[0]!.grammar_structures.map(
        (grammar) => grammar.id
      ).sort(),
      variants: initial.pos[0]!.grammar_structures.flatMap((grammar) =>
        grammar.variants.map((variant) => variant.id)
      ).sort(),
      meaning: initial.pos[0]!.meanings[0]!.id,
      definition: initial.pos[0]!.meanings[0]!.definitions[0]!.id
    };

    expect(
      screen
        .getByLabelText("拖动语义区间 1")
        .querySelector(".lucide-grip-vertical")
    ).not.toBeNull();
    expect(
      screen
        .getByLabelText("拖动语法结构 1")
        .querySelector(".lucide-grip-vertical")
    ).not.toBeNull();
    expect(screen.queryByLabelText("上移语义区间 1")).toBeNull();
    expect(screen.queryByLabelText("下移语法结构 1")).toBeNull();

    fireEvent.keyDown(screen.getByLabelText("拖动语义区间 2"), {
      key: "ArrowUp"
    });
    fireEvent.keyDown(screen.getByLabelText("拖动语法结构 2"), {
      key: "ArrowUp"
    });

    const reordered = value();
    expect(reordered.meaning_groups.map((group) => group.id)).toEqual([
      "meaning-group-2",
      "meaning-group-1"
    ]);
    expect(
      reordered.pos[0]!.grammar_structures.map((grammar) => grammar.id)
    ).toEqual(["grammar-2", "grammar-1"]);
    expect(reordered.meaning_groups.map((group) => group.id).sort()).toEqual(
      originalIds.groups
    );
    expect(
      reordered.pos[0]!.grammar_structures.map((grammar) => grammar.id).sort()
    ).toEqual(originalIds.grammars);
    expect(
      reordered.pos[0]!.grammar_structures.flatMap((grammar) =>
        grammar.variants.map((variant) => variant.id)
      ).sort()
    ).toEqual(originalIds.variants);
    expect(reordered.pos[0]!.meanings[0]).toMatchObject({
      id: originalIds.meaning,
      meaning_group_id: "meaning-group-1",
      definitions: [
        expect.objectContaining({
          id: originalIds.definition,
          grammar_structure_id: "grammar-1"
        })
      ]
    });
  });

  it("语义区间卡片位于步骤顶部、词性 Tabs 之外，并展示全部区间", () => {
    const initial = structuredClone(meaningsFixture);
    initial.meaning_groups.push({
      id: "meaning-group-2",
      name_zh: "动作区间",
      name_en: "Action range"
    });
    const verb = structuredClone(initial.pos[0]!);
    verb.pos_id = "pos-2";
    verb.meanings[0]!.id = "meaning-2";
    verb.meanings[0]!.meaning_group_id = "meaning-group-2";
    initial.pos.push(verb);
    const forms: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "noun",
          forms: [],
          form_groups: []
        },
        {
          pos_id: "pos-2",
          pos: "verb",
          forms: [],
          form_groups: []
        }
      ]
    };
    const { container } = render(
      <Harness forms={forms} initial={initial} wordId="entry-pos-groups" />
    );

    const globalCard = container.querySelector<HTMLElement>(
      ".v3-meanings-v2 > .word-meaning-groups-card"
    );
    expect(globalCard).not.toBeNull();
    const tabs = container.querySelector(".word-pos-tabs")!;
    expect(
      globalCard!.compareDocumentPosition(tabs) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).not.toBe(0);
    expect(tabs.querySelector(".word-meaning-groups-card")).toBeNull();
    expect(within(globalCard!).getByLabelText("语义区间 1 中文")).toHaveValue(
      "核心"
    );
    expect(within(globalCard!).getByLabelText("语义区间 2 中文")).toHaveValue(
      "动作区间"
    );
  });

  it("新增语义区间只追加词条级区间，不改动任何词义归属", () => {
    const ids = ["meaning-group-new"];
    const { container } = render(
      <Harness idFactory={() => ids.shift()!} wordId="entry-add-group" />
    );
    // 覆盖率环境里全页角色查询会遍历大量编辑器按钮；只在所属卡片内查找添加入口。
    const groupCard = container.querySelector<HTMLElement>(
      ".word-meaning-groups-card"
    )!;
    fireEvent.click(
      within(groupCard).getByRole("button", { name: "添加语义区间" })
    );
    expect(value().meaning_groups.map((group) => group.id)).toEqual([
      "meaning-group-1",
      "meaning-group-new"
    ]);
    expect(value().pos[0]!.meanings).toHaveLength(1);
    expect(value().pos[0]!.meanings[0]!.meaning_group_id).toBe(
      "meaning-group-1"
    );
  }, 15_000);

  it("原生拖放隔离语义区间、语法结构和 POS scope，并清理拖动态", () => {
    const initial = structuredClone(meaningsFixture);
    initial.meaning_groups.push({
      id: "meaning-group-2",
      name_zh: "次要",
      name_en: "Secondary"
    });
    initial.pos[0]!.grammar_structures.push({
      id: "grammar-2",
      variants: [
        {
          id: "grammar-variant-2",
          dialect: "common",
          content: { version: 2, text: "second grammar", annotations: [] }
        }
      ]
    });
    const { unmount } = render(
      <Harness initial={initial} wordId="entry-drag" />
    );
    const data = new Map<string, string>();
    const types: string[] = [];
    const dataTransfer = {
      effectAllowed: "none",
      dropEffect: "none",
      types,
      setData: vi.fn((type: string, payload: string) => {
        data.set(type, payload);
        if (!types.includes(type)) types.push(type);
      }),
      getData: vi.fn((type: string) => data.get(type) ?? "")
    };
    const source = screen.getByLabelText("拖动语义区间 2");
    const target = screen
      .getByLabelText("拖动语义区间 1")
      .closest(".word-meaning-group-item")!;

    fireEvent.dragStart(source, { dataTransfer });
    expect(source.closest(".word-meaning-group-item")).toHaveClass(
      "is-dragging"
    );
    fireEvent.dragOver(target, { dataTransfer });
    expect(target).toHaveClass("is-drag-over");
    expect(target).toHaveClass("is-drag-over-before");
    fireEvent.drop(target, { dataTransfer });
    expect(value().meaning_groups.map((group) => group.id)).toEqual([
      "meaning-group-2",
      "meaning-group-1"
    ]);
    expect(target).not.toHaveClass("is-drag-over");

    const meaningType = "application/x-tsz-v3-meaning-group";
    for (const raw of [
      "",
      "not-json",
      JSON.stringify({ scopeId: "entry-drag:pos-1", index: "1" }),
      JSON.stringify({ scopeId: "entry-drag:pos-1", index: -1 }),
      JSON.stringify({ scopeId: "entry-drag:pos-1", index: 99 }),
      JSON.stringify({ scopeId: "entry-drag:pos-1", index: 1 })
    ]) {
      fireEvent.drop(target, {
        dataTransfer: {
          effectAllowed: "none",
          dropEffect: "none",
          types: [meaningType],
          setData: vi.fn(),
          getData: vi.fn(() => raw)
        }
      });
    }
    expect(value().meaning_groups.map((group) => group.id)).toEqual([
      "meaning-group-2",
      "meaning-group-1"
    ]);

    const grammarTarget = screen
      .getByLabelText("拖动语法结构 1")
      .closest(".word-grammar-row")!;
    fireEvent.drop(grammarTarget, { dataTransfer });
    expect(
      value().pos[0]!.grammar_structures.map((grammar) => grammar.id)
    ).toEqual(["grammar-1", "grammar-2"]);

    const foreignGrammar = {
      effectAllowed: "none",
      dropEffect: "none",
      types: ["application/x-tsz-v3-grammar-structure"],
      setData: vi.fn(),
      getData: vi.fn(() => JSON.stringify({ scopeId: "other-pos", index: 1 }))
    };
    fireEvent.dragOver(grammarTarget, { dataTransfer: foreignGrammar });
    fireEvent.drop(grammarTarget, { dataTransfer: foreignGrammar });
    expect(
      value().pos[0]!.grammar_structures.map((grammar) => grammar.id)
    ).toEqual(["grammar-1", "grammar-2"]);
    fireEvent.dragEnd(source, { dataTransfer });

    unmount();
    render(<Harness wordId="entry-single" />);
    const singleGroupHandle = screen.getByLabelText("拖动语义区间 1");
    expect(singleGroupHandle).toBeDisabled();
    expect(screen.getByLabelText("拖动语法结构 1")).toBeDisabled();
    const singleGroupRow = singleGroupHandle.closest(
      ".word-meaning-group-item"
    )!;
    fireEvent.dragOver(singleGroupRow, {
      dataTransfer: {
        effectAllowed: "none",
        dropEffect: "none",
        types: ["application/x-tsz-v3-meaning-group"],
        setData: vi.fn(),
        getData: vi.fn()
      }
    });
    expect(singleGroupRow).not.toHaveClass("is-drag-over");
  });

  it("多维释义复用统一抓手、插入反馈并保持定义身份与引用", () => {
    const initial = structuredClone(meaningsFixture);
    const first = initial.pos[0]!.meanings[0]!.definitions[0]!;
    const second = structuredClone(first);
    if (
      second.definition_mode !== "zh_definition" &&
      second.definition_mode !== "zh_sentence"
    ) {
      throw new Error("expected Chinese definition fixture");
    }
    second.id = "definition-2";
    second.content_id = "definition-content-2";
    second.content = { version: 2, text: "次要释义", annotations: [] };
    initial.pos[0]!.meanings[0]!.definitions.push(second);
    render(<Harness initial={initial} wordId="entry-definition-drag" />);

    const handles = [
      screen.getByLabelText("拖动定义 1"),
      screen.getByLabelText("拖动定义 2")
    ];
    expect(handles[0]!.querySelector(".lucide-grip-vertical")).not.toBeNull();
    expect(screen.queryByLabelText("上移定义 1")).toBeNull();
    expect(screen.queryByLabelText("下移定义 2")).toBeNull();

    const data = new Map<string, string>();
    const types: string[] = [];
    const dataTransfer = {
      effectAllowed: "none",
      dropEffect: "none",
      types,
      setData: (type: string, payload: string) => {
        data.set(type, payload);
        if (!types.includes(type)) types.push(type);
      },
      getData: (type: string) => data.get(type) ?? ""
    };
    const target = handles[0]!.closest(".word-definition-row")!;
    fireEvent.dragStart(handles[1]!, { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });
    expect(target).toHaveClass("is-drag-over-before");
    fireEvent.drop(target, { dataTransfer });

    const definitions = value().pos[0]!.meanings[0]!.definitions;
    expect(definitions.map((definition) => definition.id)).toEqual([
      "definition-2",
      "definition-1"
    ]);
    expect(
      definitions.map((definition) => {
        if (
          definition.definition_mode !== "zh_definition" &&
          definition.definition_mode !== "zh_sentence"
        ) {
          throw new Error("expected Chinese definition fixture");
        }
        return definition.content.text;
      })
    ).toEqual(["次要释义", "中心"]);
    expect(
      definitions.map((definition) => definition.grammar_structure_id)
    ).toEqual(["grammar-1", "grammar-1"]);
  });

  it("连续新增释义时保留同一批快速点击的每次变更", () => {
    render(<Harness />);
    const addDefinition = () =>
      screen.getByRole("button", { name: "添加释义" });

    act(() => {
      fireEvent.click(addDefinition());
      fireEvent.click(addDefinition());
    });

    expect(value().pos[0]!.meanings[0]!.definitions).toHaveLength(3);
  });

  it("使用后端 node/field 规范暴露 rich-text 与 grammar locators", () => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.definitions.push({
      id: "definition-en-1",
      level: "A1",
      definition_mode: "en_definition",
      content: {
        mode: "unified",
        common: {
          id: "definition-en-variant-1",
          origin: "manual",
          value: { version: 2, text: "centre", annotations: [] }
        }
      }
    });
    const { container } = render(<Harness initial={initial} />);

    for (const selector of [
      '[data-v3-node-id="grammar-1"][data-v3-field="variants"]',
      '[data-v3-node-id="definition-en-variant-1"][data-v3-field="value"]'
    ]) {
      expect(container.querySelector(selector)).not.toBeNull();
    }
  });

  it("controlled 编辑 frequency/grammar/definition/relation 且外层例句保持只读", async () => {
    withoutSpeechService();
    render(<Harness />);

    fireEvent.change(screen.getByLabelText("释义 1 频率"), {
      target: { value: "42.5" }
    });
    await changeVoiceText(screen.getByLabelText("语法结构 1 英美通用内容"), {
      target: { value: "updated grammar" }
    });
    fireEvent.change(screen.getByLabelText("定义 1 内容"), {
      target: { value: "更新后的中心" }
    });
    fireEvent.change(screen.getByLabelText("相似度"), {
      target: { value: "0.9" }
    });

    const draft = value();
    const pos = draft.pos[0]!;
    const meaning = pos.meanings[0]!;
    expect(pos.grammar_structures[0]!.variants[0]).toMatchObject({
      id: "grammar-variant-1",
      content: { text: "updated grammar" }
    });
    expect(meaning).toMatchObject({
      id: "meaning-1",
      frequency: "42.5",
      definitions: [{ id: "definition-1", content: { text: "更新后的中心" } }],
      sentences: [
        {
          id: "sentence-1",
          en_text: {
            common: {
              id: "sentence-en-1",
              value: { text: "The city center is busy." }
            }
          },
          zh_text: { text: "市中心很繁忙。" }
        }
      ],
      relations: [{ id: "relation-1", score: "0.9" }]
    });
  });

  it("词频标题位于输入框上方，并使用 0-100 两位小数与百分号后缀", () => {
    render(<Harness />);
    const frequency = screen.getByLabelText("释义 1 频率");
    expect(frequency).toHaveAttribute("role", "spinbutton");
    expect(frequency.closest(".ui-input-number")).toHaveTextContent("%");
    expect(meaningsCss).toMatch(
      /\.word-meaning-field-frequency\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;/su
    );

    fireEvent.change(frequency, { target: { value: "99.99" } });
    expect(value().pos[0]!.meanings[0]!.frequency).toBe("99.99");
    fireEvent.change(frequency, { target: { value: "" } });
    expect(value().pos[0]!.meanings[0]).not.toHaveProperty("frequency");
  });

  it("切换释义语言或方式时更新释义和正文节点 ID，保留正文", () => {
    const ids = [
      "en-definition",
      "english-text-variant",
      "en-sentence",
      "english-sentence-text",
      "zh-sentence",
      "chinese-content"
    ];
    // jsdom 里点过的下拉不会被标成 hidden，按选项内容认准是哪一个下拉。
    const optionsIn = (marker: string) => {
      const dropdown = [
        ...document.querySelectorAll<HTMLElement>(
          ".ui-select-dropdown:not(.ui-select-dropdown-hidden)"
        )
      ].find((item) => item.textContent?.includes(marker))!;
      return [
        ...dropdown.querySelectorAll<HTMLElement>(
          ".ui-select-item-option-content"
        )
      ];
    };
    render(<Harness idFactory={() => ids.shift()!} />);

    // 语言与释义方式各自独立选，四个组合都要能走到。
    fireEvent.mouseDown(screen.getByLabelText("定义 1 语言"));
    expect(optionsIn("英文").map((option) => option.textContent)).toEqual([
      "中文",
      "英文"
    ]);
    fireEvent.click(optionsIn("英文")[1]!);
    expect(value().pos[0]!.meanings[0]!.definitions[0]).toMatchObject({
      id: "en-definition",
      definition_mode: "en_definition",
      content: {
        mode: "unified",
        common: {
          id: "english-text-variant",
          value: { text: "中心" }
        }
      }
    });

    fireEvent.mouseDown(screen.getByLabelText("定义 1 释义方式"));
    expect(optionsIn("整句释义").map((option) => option.textContent)).toEqual([
      "分析释义",
      "整句释义"
    ]);
    fireEvent.click(optionsIn("整句释义")[1]!);
    // 方式改变也会更换节点角色，正文随新的父节点一起换 ID。
    expect(value().pos[0]!.meanings[0]!.definitions[0]).toMatchObject({
      id: "en-sentence",
      definition_mode: "en_sentence",
      content: {
        mode: "unified",
        common: {
          id: "english-sentence-text",
          value: { text: "中心" }
        }
      }
    });

    fireEvent.mouseDown(screen.getByLabelText("定义 1 语言"));
    fireEvent.click(optionsIn("英文")[0]!);
    expect(value().pos[0]!.meanings[0]!.definitions[0]).toMatchObject({
      id: "zh-sentence",
      definition_mode: "zh_sentence",
      content_id: "chinese-content",
      content: { text: "中心" }
    });
  });

  it.each(["Enter", " "])(
    "#150 %s toggles the focused context dependency switch",
    (key) => {
      render(<Harness />);
      const contextSwitch = screen.getByRole("switch", {
        name: "释义 1 是否依赖语境"
      });

      fireEvent.keyDown(contextSwitch, { key });

      expect(value().pos[0]!.meanings[0]!.depends_on_context).toBe(true);
      expect(value().pos[0]!.meanings[0]!.id).toBe("meaning-1");
    }
  );

  it("enables Pre-A1 in the meaning editor after capability negotiation", () => {
    render(
      <PreA1Context.Provider value={{ pre_a1_editing: true }}>
        <Harness initial={structuredClone(meaningsFixture)} wordId="entry-1" />
      </PreA1Context.Provider>
    );
    fireEvent.mouseDown(screen.getByLabelText("释义 1 等级"));
    fireEvent.click(
      screen.getByText("Pre-A1", { selector: ".ui-select-item-option-content" })
    );
    expect(value().pos[0]!.meanings[0]!.level).toBe("Pre-A1");
  });

  it("#179-#180 restores fixed CEFR Selects and reads back existing levels", () => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.level = "A2";
    initial.pos[0]!.meanings[0]!.definitions[0]!.level = "B1";
    initial.pos[0]!.meanings[0]!.sentences[0]!.level = "C1";
    render(<Harness initial={initial} wordId="entry-1" />);

    const fields = [
      {
        label: "释义 1 等级",
        initialLevel: "A2"
      },
      {
        label: "定义 1 等级",
        initialLevel: "B1"
      }
    ];

    expect(value()).toEqual(initial);
    for (const field of fields) {
      const control = screen.getByLabelText(field.label);
      expect(control).toHaveAttribute("role", "combobox");
      expect(control.closest(".ui-select")).toHaveTextContent(
        field.initialLevel
      );
    }

    fireEvent.mouseDown(screen.getByLabelText("释义 1 等级"));
    expect(
      [
        ...document.querySelectorAll<HTMLElement>(
          ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
        )
      ].map((option) => option.textContent)
    ).toEqual(["A1", "A2", "B1", "B2", "C1", "C2"]);
  });

  it.each([
    {
      label: "释义 1 等级",
      nextLevel: "B2",
      update: (draft: DraftMeaningsStepContentWritableV3) => {
        draft.pos[0]!.meanings[0]!.level = "B2";
      }
    },
    {
      label: "定义 1 等级",
      nextLevel: "C1",
      update: (draft: DraftMeaningsStepContentWritableV3) => {
        draft.pos[0]!.meanings[0]!.definitions[0]!.level = "C1";
      }
    }
  ])(
    "#181 $label changes only its target level string",
    ({ label, nextLevel, update }) => {
      render(<Harness wordId="entry-1" />);
      const before = structuredClone(value());
      const expected = structuredClone(before);
      update(expected);

      fireEvent.mouseDown(screen.getByLabelText(label));
      const choice = [
        ...document.querySelectorAll<HTMLElement>(
          ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
        )
      ].find((option) => option.textContent === nextLevel);
      expect(choice).toBeDefined();
      fireEvent.click(choice!);

      expect(value()).toEqual(expected);
    }
  );

  it("#182 preserves unknown historical CEFR strings until a valid option is selected", () => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.level = "legacy-meaning";
    initial.pos[0]!.meanings[0]!.definitions[0]!.level = "legacy-definition";
    initial.pos[0]!.meanings[0]!.sentences[0]!.level = "legacy-sentence";
    render(<Harness initial={initial} wordId="entry-1" />);

    expect(value()).toEqual(initial);
    for (const [label, historicalLevel] of [
      ["释义 1 等级", "legacy-meaning"],
      ["定义 1 等级", "legacy-definition"]
    ] as const) {
      const control = screen.getByLabelText(label);
      expect(control).toHaveAttribute("role", "combobox");
      expect(control.closest(".ui-select")).toHaveTextContent(historicalLevel);
    }

    fireEvent.mouseDown(screen.getByLabelText("释义 1 等级"));
    expect(
      [
        ...document.querySelectorAll<HTMLElement>(
          ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
        )
      ].map((option) => option.textContent)
    ).toEqual(["A1", "A2", "B1", "B2", "C1", "C2"]);
    fireEvent.click(screen.getAllByText("B2").at(-1)!);

    const expected = structuredClone(initial);
    expected.pos[0]!.meanings[0]!.level = "B2";
    expect(value()).toEqual(expected);
  });

  it("可选字段可清空再恢复，语法结构保持必选并维护基础字段", () => {
    const initial = structuredClone(meaningsFixture);
    initial.meaning_groups.push({
      id: "meaning-group-2",
      name_zh: "次要",
      name_en: "Secondary"
    });
    initial.pos[0]!.grammar_structures.push({
      id: "grammar-2",
      variants: [
        {
          id: "grammar-variant-2",
          dialect: "common",
          content: { version: 2, text: "used as a verb", annotations: [] }
        }
      ]
    });
    initial.pos[0]!.meanings.push({
      id: "meaning-2",
      sub_pos: "countable",
      level: "A2",
      depends_on_context: false,
      definitions: [],
      sentences: [],
      relations: []
    });
    initial.pos[0]!.meanings.push({
      id: "meaning-3",
      sub_pos: "countable",
      level: "B1",
      depends_on_context: false,
      definitions: [],
      sentences: [],
      relations: []
    });
    const { container } = render(
      <Harness initial={initial} wordId="entry-1" />
    );
    const change = (label: string, nextValue: string) => {
      const input = container.querySelector<
        HTMLInputElement | HTMLTextAreaElement
      >(`[aria-label="${label}"]`);
      expect(input).not.toBeNull();
      fireEvent.change(input!, { target: { value: nextValue } });
    };
    const select = (label: string, option: string) => {
      fireEvent.mouseDown(screen.getByLabelText(label));
      fireEvent.click(screen.getAllByText(option).at(-1)!);
    };

    select("释义 1 所属语义区间", "不归入语义区间");
    change("释义 1 频率", "");
    expect(value().pos[0]!.meanings[0]).not.toHaveProperty("meaning_group_id");
    expect(value().pos[0]!.meanings[0]).not.toHaveProperty("frequency");
    expect(screen.getByLabelText("近义词目标词条")).toHaveValue("已选择关联词");

    select("释义 1 所属语义区间", "次要");
    change("释义 1 频率", "37.25");
    select("定义 1 语法结构", "used as a verb");
    select("释义 1 等级", "B1");
    select("定义 1 等级", "B2");
    fireEvent.click(
      screen.getByRole("switch", { name: "释义 1 是否依赖语境" })
    );

    const meaning = value().pos[0]!.meanings[0]!;
    expect(meaning).toMatchObject({
      sub_pos: "countable",
      level: "B1",
      meaning_group_id: "meaning-group-2",
      frequency: "37.25",
      depends_on_context: true,
      definitions: [
        expect.objectContaining({
          level: "B2",
          grammar_structure_id: "grammar-2"
        })
      ],
      sentences: [
        expect.objectContaining({
          level: "A1",
          links: initial.pos[0]!.meanings[0]!.sentences[0]!.links
        })
      ],
      relations: [expect.objectContaining({ relation: "synonym" })]
    });
    expect(value().pos[0]!.meanings[0]!.sentences[0]!.links).toEqual(
      initial.pos[0]!.meanings[0]!.sentences[0]!.links
    );
  });

  it("用中文业务标签呈现词性和引用选择，不暴露内部代码或 ID", () => {
    const forms: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "noun",
          forms: [],
          form_groups: []
        }
      ]
    };
    const partOfSpeechCatalog: PartOfSpeechCatalogResponse = {
      catalog_version: 1,
      items: [
        {
          id: "catalog-noun",
          kind: "word",
          code: "noun",
          name_zh: "名词",
          name_en: "Noun",
          abbreviation: "n.",
          short_name_zh: "名词",
          full_name_en: "noun",
          sort_order: 1,
          allowed_form_types: [],
          default_form_types: [],
          sub_parts_extensible: true,
          sub_parts: [
            {
              id: "catalog-countable",
              code: "countable",
              name_zh: "可数名词",
              name_en: "Countable noun",
              short_name_zh: "可数名词",
              abbreviation: "n.",
              full_name_en: "countable noun",
              sort_order: 1
            }
          ]
        }
      ]
    };
    render(<Harness forms={forms} partOfSpeechCatalog={partOfSpeechCatalog} />);
    const editor = screen.getByTestId("meanings-value").previousElementSibling;

    expect(
      screen.getByLabelText("拖动名词").closest('[role="tab"]')
    ).toBeInTheDocument();
    expect(screen.getByText("可数名词")).toBeVisible();
    expect(screen.getByText("Countable noun 可数名词")).toBeVisible();
    expect(screen.queryByText("n. 可数名词")).not.toBeInTheDocument();
    expect(screen.getByText("核心")).toBeInTheDocument();
    expect(
      screen.getByLabelText("定义 1 语法结构").closest(".ui-select")
    ).toHaveTextContent("① used as a noun");
    expect(editor).not.toHaveTextContent("pos-1");
    expect(editor).not.toHaveTextContent("meaning-group-1");
    expect(editor).not.toHaveTextContent("grammar-1");
    expect(editor).not.toHaveTextContent("countable");
  });

  it("目录把词性标记为不可扩展时不提供子词性选择，历史子词性只读回显", () => {
    const forms: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "noun",
          forms: [],
          form_groups: []
        }
      ]
    };
    const partOfSpeechCatalog: PartOfSpeechCatalogResponse = {
      catalog_version: 1,
      items: [
        {
          id: "catalog-noun",
          kind: "word",
          code: "noun",
          name_zh: "名词",
          name_en: "Noun",
          abbreviation: "n.",
          short_name_zh: "名词",
          full_name_en: "noun",
          sort_order: 1,
          allowed_form_types: [],
          default_form_types: [],
          sub_parts_extensible: false,
          sub_parts: [
            {
              id: "catalog-countable",
              code: "countable",
              name_zh: "可数名词",
              name_en: "Countable noun",
              short_name_zh: "可数名词",
              abbreviation: "n.",
              full_name_en: "countable noun",
              sort_order: 1
            }
          ]
        }
      ]
    };
    render(<Harness forms={forms} partOfSpeechCatalog={partOfSpeechCatalog} />);
    const editor = screen.getByTestId("meanings-value").previousElementSibling;

    // 后端现在恒为可扩展，这里守的是降级路径：一旦标记为不可扩展，没有子词性下拉，
    // 但历史 sub_pos 仍以中文名只读展示，且保留定位锚点。
    expect(screen.queryByLabelText("释义 1 子词性")).toBeNull();
    const readonly = editor?.querySelector('[data-v3-field="sub_pos"]');
    expect(readonly).not.toBeNull();
    expect(readonly).toHaveTextContent("可数名词");
    expect(readonly).toHaveAttribute("data-v3-node-id", "meaning-1");
    expect(editor).not.toHaveTextContent("countable");
  });

  it("zh_sentence 与 distinguish EnglishText 暴露各自 locator 并保持方言 UUID", async () => {
    withoutSpeechService();
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.definitions[0] = {
      id: "definition-zh-sentence",
      level: "A2",
      definition_mode: "zh_sentence",
      content_id: "definition-zh-content",
      content: { version: 2, text: "中文句意", annotations: [] }
    };
    initial.pos[0]!.meanings[0]!.definitions.push({
      id: "definition-en-sentence",
      level: "B1",
      definition_mode: "en_sentence",
      content: {
        mode: "distinguish",
        source_dialect: "uk",
        uk: {
          state: "ready",
          variant: {
            id: "definition-uk",
            origin: "manual",
            value: { version: 2, text: "UK meaning", annotations: [] }
          }
        },
        us: { state: "missing" }
      }
    });
    initial.pos[0]!.meanings[0]!.sentences[0]!.en_text = {
      mode: "distinguish",
      source_dialect: "us",
      uk: { state: "missing" },
      us: {
        state: "ready",
        variant: {
          id: "sentence-us",
          origin: "manual",
          value: { version: 2, text: "US example", annotations: [] }
        }
      }
    };
    const { container } = render(<Harness initial={initial} />);

    const zh = container.querySelector<HTMLTextAreaElement>(
      '[data-v3-node-id="definition-zh-sentence"][data-v3-field="content"]'
    );
    const uk = container.querySelector<HTMLTextAreaElement>(
      '[data-v3-node-id="definition-uk"][data-v3-field="value"]'
    );
    expect(zh).not.toBeNull();
    expect(uk).not.toBeNull();
    fireEvent.change(zh!, { target: { value: "更新中文句意" } });
    await changeVoiceText(uk!, { target: { value: "Updated UK meaning" } });

    const meaning = value().pos[0]!.meanings[0]!;
    expect(meaning.definitions).toEqual([
      expect.objectContaining({
        id: "definition-zh-sentence",
        content: expect.objectContaining({ text: "更新中文句意" })
      }),
      expect.objectContaining({
        id: "definition-en-sentence",
        content: expect.objectContaining({
          uk: expect.objectContaining({
            variant: expect.objectContaining({
              id: "definition-uk",
              value: expect.objectContaining({ text: "Updated UK meaning" })
            })
          }),
          us: { state: "missing" }
        })
      })
    ]);
  });

  it("单项列表移动入口禁用，词义管理收进菜单，保存态禁用提交", () => {
    const { container, unmount } = render(<Harness />);
    for (const label of ["拖动语义区间 1", "拖动语法结构 1", "拖动定义 1"]) {
      expect(
        container.querySelector<HTMLButtonElement>(
          `button[aria-label="${label}"]`
        )
      ).toBeDisabled();
    }
    expect(screen.queryByLabelText("上移定义 1")).toBeNull();
    expect(screen.queryByLabelText("下移定义 1")).toBeNull();
    expect(screen.queryByLabelText("上移例句 1")).toBeNull();
    expect(screen.queryByLabelText("下移例句 1")).toBeNull();
    expect(screen.getByLabelText("删除词义 1")).toBeDisabled();
    unmount();
    const { container: savingContainer, unmount: unmountSaving } = render(
      <FeedbackApp>
        <V3MeaningsAndExamplesStep
          onChange={() => undefined}
          onSave={vi.fn().mockResolvedValue(undefined)}
          saving
          value={meaningsFixture}
        />
      </FeedbackApp>
    );
    const saveButtons = Array.from(
      savingContainer.querySelectorAll<HTMLButtonElement>("button")
    ).filter((button) =>
      ["保存草稿", "完成并进入预览"].includes(button.textContent ?? "")
    );
    expect(saveButtons).toHaveLength(2);
    expect(saveButtons.every((button) => button.disabled)).toBe(true);

    unmountSaving();
    const { container: noSaveContainer } = render(
      <FeedbackApp>
        <V3MeaningsAndExamplesStep
          onChange={() => undefined}
          value={{ meaning_groups: [], pos: [] }}
        />
      </FeedbackApp>
    );
    expect(
      Array.from(noSaveContainer.querySelectorAll("button")).some((button) =>
        ["保存草稿", "完成并进入预览"].includes(button.textContent ?? "")
      )
    ).toBe(false);
  });

  it("无语义区间时新增 meaning 不产生缺失引用；词性 Tab 仍由 forms 驱动", () => {
    const emptyNested: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [],
      pos: [{ pos_id: "pos-1", grammar_structures: [], meanings: [] }]
    };
    const { container } = render(
      <Harness
        idFactory={() => "meaning-without-group"}
        initial={emptyNested}
      />
    );
    fireEvent.click(screen.getByText("添加词义"));
    expect(value().pos[0]!.meanings[0]).toMatchObject({
      id: "meaning-without-group",
      sentences: [],
      relations: []
    });
    expect(value().pos[0]!.meanings[0]).not.toHaveProperty("meaning_group_id");
    expect(container.querySelector('[aria-label^="上移定义"]')).toBeNull();
    expect(container.querySelector('[aria-label^="上移例句"]')).toBeNull();
    expect(container.querySelector('[aria-label^="上移关联"]')).toBeNull();

    const twoPos = structuredClone(meaningsFixture);
    twoPos.pos.push({ pos_id: "pos-2", grammar_structures: [], meanings: [] });
    const onActivePosChange = vi.fn();
    const { container: twoPosContainer } = render(
      <FeedbackApp>
        <V3MeaningsAndExamplesStep
          activePosId="pos-1"
          onActivePosChange={onActivePosChange}
          onChange={() => undefined}
          value={twoPos}
        />
      </FeedbackApp>
    );
    expect(twoPosContainer.querySelector('[role="tablist"]')).not.toBeNull();
    expect(onActivePosChange).not.toHaveBeenCalled();
  });

  it.each(["save", "complete"] as const)(
    "%s 只把当前 writable draft 交给 T5A action",
    async (intent) => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      render(<Harness onSave={onSave} />);
      fireEvent.change(screen.getByLabelText("释义 1 频率"), {
        target: { value: "12.5" }
      });

      fireEvent.click(
        screen
          .getByText(intent === "save" ? "保存草稿" : "完成并进入预览")
          .closest("button")!
      );

      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          pos: [
            expect.objectContaining({
              meanings: [expect.objectContaining({ frequency: "12.5" })]
            })
          ]
        }),
        intent
      );
    }
  );

  it("save 失败保留本地输入；controlled canonical rerender 精确替换", async () => {
    const failed = vi.fn().mockRejectedValue(new Error("network"));
    const initial = structuredClone(meaningsFixture);
    const { rerender } = render(<Harness initial={initial} onSave={failed} />);
    fireEvent.change(screen.getByLabelText("释义 1 频率"), {
      target: { value: "12.5" }
    });
    fireEvent.click(screen.getByText("保存草稿").closest("button")!);
    expect(screen.getByLabelText("释义 1 频率")).toHaveValue("12.50");

    const canonical = structuredClone(initial);
    canonical.pos[0]!.meanings[0]!.frequency = "64.25";
    rerender(
      <FeedbackApp>
        <V3MeaningsAndExamplesStep
          onChange={() => undefined}
          onSave={vi.fn().mockResolvedValue(undefined)}
          value={canonical}
        />
      </FeedbackApp>
    );
    expect(screen.getByLabelText("释义 1 频率")).toHaveValue("64.25");
  });

  it("deep 422 issue 激活非当前 POS 并暴露精确 node/field focus locator", () => {
    const base = structuredClone(meaningsFixture);
    const second = structuredClone(base.pos[0]!);
    second.pos_id = "pos-2";
    second.meanings[0]!.id = "meaning-2";
    second.meanings[0]!.definitions[0]!.id = "definition-2";
    const content = { ...base, pos: [base.pos[0]!, second] };
    const issue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "meanings",
      node_id: "definition-2",
      field: "content",
      code: "definition_invalid",
      message: "第二词性的释义无效",
      node_location: {
        node_role: "meanings.definition",
        ancestor_node_ids: ["pos-2", "meaning-2"],
        pos_id: "pos-2"
      }
    };

    function DeepHarness() {
      const [activePosId, setActivePosId] = useState("pos-1");
      return (
        <FeedbackApp>
          <button onClick={() => setActivePosId("pos-2")}>
            定位 meanings issue
          </button>
          <V3MeaningsAndExamplesStep
            activePosId={activePosId}
            issues={[issue]}
            onActivePosChange={setActivePosId}
            onChange={() => undefined}
            value={content}
          />
        </FeedbackApp>
      );
    }
    const { container } = render(<DeepHarness />);
    fireEvent.click(screen.getByText("定位 meanings issue"));
    const target = container.querySelector<HTMLElement>(
      '[data-v3-node-id="definition-2"][data-v3-field="content"]'
    );
    expect(target).not.toBeNull();
    target!.focus();
    expect(document.activeElement).toBe(target);
    expect(
      screen.getByText("请完整填写释义并选择语法结构")
    ).toBeInTheDocument();
  });

  it("#141-#147 restores the V2 Step 3 product hierarchy without exposing V3 identity", () => {
    const forms: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "noun",
          forms: [],
          form_groups: []
        }
      ]
    };
    const partOfSpeechCatalog: PartOfSpeechCatalogResponse = {
      catalog_version: 1,
      items: [
        {
          id: "catalog-noun",
          kind: "word",
          code: "noun",
          name_zh: "名词",
          name_en: "Noun",
          abbreviation: "n.",
          short_name_zh: "名词",
          full_name_en: "noun",
          sort_order: 1,
          allowed_form_types: [],
          default_form_types: [],
          sub_parts_extensible: true,
          sub_parts: [
            {
              id: "catalog-countable",
              code: "countable",
              name_zh: "可数名词",
              name_en: "Countable noun",
              short_name_zh: "可数名词",
              abbreviation: "n.",
              full_name_en: "countable noun",
              sort_order: 1
            }
          ]
        }
      ]
    };
    const { container } = render(
      <Harness
        forms={forms}
        partOfSpeechCatalog={partOfSpeechCatalog}
        wordId="entry-1"
      />
    );
    const editor = screen.getByTestId("meanings-value").previousElementSibling;

    expect(container.querySelector(".word-step-number")).toHaveTextContent(
      "STEP 03"
    );
    expect(screen.getByText("词义与例句")).toBeVisible();
    expect(container.querySelector(".word-meaning-groups-card")).not.toBeNull();
    expect(screen.getAllByText("语义区间")).toHaveLength(2);
    expect(screen.getByText("添加语义区间").closest("button")).toBeVisible();
    expect(container.querySelector(".word-grammar-card")).not.toBeNull();
    expect(container.querySelector(".word-meaning-editor-a1")).not.toBeNull();
    expect(screen.getByText("多维释义")).toBeVisible();
    expect(screen.queryByText("多维例句")).toBeNull();
    expect(screen.getByText("拓展词")).toBeVisible();
    expect(container.querySelector(".word-relations-grid")).not.toBeNull();
    expect(container.querySelectorAll(".word-relation-card")).toHaveLength(3);
    expect(screen.getAllByText("近义词").length).toBeGreaterThan(0);
    expect(screen.getAllByText("反义词").length).toBeGreaterThan(0);
    expect(screen.getAllByText("派生词").length).toBeGreaterThan(0);
    expect(screen.getByText("添加释义").closest("button")).toBeVisible();
    expect(screen.queryByText("添加例句")).toBeNull();
    expect(screen.getByText("完成并进入预览").closest("button")).toBeVisible();
    expect(screen.queryByText("删除当前词性释义")).toBeNull();
    const meaningEditor = container.querySelector<HTMLElement>(
      '[data-v3-field="meaning"]'
    )!;
    meaningEditor.focus();
    expect(meaningEditor).toHaveFocus();
    expect(editor).not.toHaveTextContent("meaning-group-1");
    expect(editor).not.toHaveTextContent("definition-content-1");
  });

  it("词性未填计数认 sub_pos_required，而不是能不能挂细分词性", () => {
    const posCatalogItem = (
      id: string,
      code: string,
      nameZh: string,
      subPosRequired: boolean
    ) => ({
      id,
      kind: "word" as const,
      code,
      name_zh: nameZh,
      name_en: code,
      abbreviation: code,
      short_name_zh: nameZh,
      full_name_en: code,
      sort_order: 1,
      allowed_form_types: [],
      default_form_types: [],
      // 扩展权限对所有词性恒真，必填与否只看 sub_pos_required。
      sub_parts_extensible: true,
      sub_pos_required: subPosRequired,
      sub_parts: []
    });
    const formsContent: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "particle",
          forms: [],
          form_groups: []
        }
      ]
    };
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.sub_pos = "";

    // 自建词性：释义选填细分词性，空 sub_pos 不算未填。
    const { unmount } = render(
      <Harness
        forms={formsContent}
        initial={initial}
        partOfSpeechCatalog={{
          catalog_version: 1,
          items: [
            posCatalogItem("catalog-particle", "particle", "小品词", false)
          ]
        }}
      />
    );
    expect(screen.queryByTitle("该词性未填项")).toBeNull();
    unmount();

    // 同一份内容，换成必填的词性：空 sub_pos 立刻计为未填。
    render(
      <Harness
        forms={formsContent}
        initial={initial}
        partOfSpeechCatalog={{
          catalog_version: 1,
          items: [
            posCatalogItem("catalog-particle", "particle", "小品词", true)
          ]
        }}
      />
    );
    expect(screen.getByTitle("该词性未填项")).toHaveTextContent("1");
  });

  it("#142 derives V2-style POS tabs from forms before meanings content exists", () => {
    const forms = structuredClone(meaningsFixture);
    const formsContent: DraftFormsStepContentV3 = {
      pos: [
        {
          pos_id: "pos-1",
          pos: "noun",
          forms: [],
          form_groups: []
        }
      ]
    };
    forms.pos = [];
    render(<Harness forms={formsContent} initial={forms} wordId="entry-1" />);

    expect(
      screen.getByLabelText("拖动名词").closest('[role="tab"]')
    ).toBeVisible();
    expect(screen.queryByText("当前词性还没有词义内容")).toBeNull();
    expect(screen.queryByText("开始录入词义")).toBeNull();
    expect(screen.queryByText(/暂无语义区间/u)).toBeNull();
    expect(screen.queryByText("草稿可暂时不添加词性释义")).toBeNull();
  });

  it("拖动词性标签把新顺序回写到 forms", () => {
    const posFixture = (posId: string, code: string, spelling: string) => ({
      pos_id: posId,
      pos: code,
      dialect_rules: {
        spelling_mode: "unified" as const,
        phonetic_mode: "unified" as const
      },
      forms: [
        {
          id: `${posId}-form`,
          form_type: "base" as const,
          regional_variants: {
            mode: "common" as const,
            common: {
              id: `${posId}-variant`,
              dialect: "common" as const,
              spelling,
              origin: "manual" as const,
              pronunciations: []
            }
          }
        }
      ],
      form_groups: []
    });
    const forms: DraftFormsStepContentV3 = {
      pos: [
        posFixture("pos-1", "verb", "give up"),
        posFixture("pos-2", "noun", "giving up")
      ]
    };
    const onFormsChange = vi.fn();
    render(
      <Harness
        forms={forms}
        initial={meaningsFixture}
        onFormsChange={onFormsChange}
      />
    );

    const handles = [
      ...document.querySelectorAll<HTMLElement>(".word-pos-tab-handle")
    ];
    expect(handles.map((handle) => handle.dataset.posId)).toEqual([
      "pos-1",
      "pos-2"
    ]);
    const grips = handles.map((handle) =>
      handle.querySelector<HTMLElement>(".word-sort-drag-handle")!
    );
    expect(grips.every((grip) => grip.draggable)).toBe(true);

    const store = new Map<string, string>();
    const dataTransfer = {
      effectAllowed: "none",
      dropEffect: "none",
      types: ["application/x-tsz-v3-pos"],
      setData: (type: string, data: string) => store.set(type, data),
      getData: (type: string) => store.get(type) ?? "",
      setDragImage: vi.fn()
    };
    fireEvent.dragStart(grips[0]!, { dataTransfer });
    expect(handles[0]!).toHaveClass("is-dragging");
    fireEvent.dragOver(handles[1]!, { dataTransfer });
    fireEvent.drop(handles[1]!, { dataTransfer });

    // 顺序只有 forms 一份，词义步拖动也回写到那里
    const next = onFormsChange.mock.calls.at(-1)![0] as DraftFormsStepContentV3;
    expect(next.pos.map((pos) => pos.pos_id)).toEqual(["pos-2", "pos-1"]);
    expect(
      [...document.querySelectorAll<HTMLElement>(".word-pos-tab-handle")].map(
        (handle) => handle.dataset.posId
      )
    ).toEqual(["pos-2", "pos-1"]);
    expect(
      screen.getByLabelText("拖动动词").closest('[role="tab"]')
    ).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(screen.getByLabelText("拖动动词"), { key: "ArrowUp" });
    expect(
      (onFormsChange.mock.calls.at(-1)![0] as DraftFormsStepContentV3).pos.map(
        (pos) => pos.pos_id
      )
    ).toEqual(["pos-1", "pos-2"]);
    expect(
      screen.getByLabelText("拖动动词").closest('[role="tab"]')
    ).toHaveAttribute("aria-selected", "true");
  });
});

it.each([false, true])(
  "切换中文前确认移除英文关联，确认=%s",
  async (confirm) => {
    const initial = structuredClone(meaningsFixture);
    const definition = initial.pos[0]!.meanings[0]!.definitions[0]!;
    initial.pos[0]!.meanings[0]!.definitions[0] = {
      id: definition.id,
      level: definition.level,
      definition_mode: "en_sentence",
      content: {
        mode: "unified",
        common: {
          id: "en-def",
          origin: "manual",
          value: { version: 2, text: "mother", annotations: [] },
          voice_profile: {
            voices: [{ voice_id: "sonia", enabled: false, rate_percent: 25 }]
          },
          text_links: [
            {
              id: "link",
              source_segments: [{ start: 0, end: 6, surface: "mother" }],
              target_word_id: "w",
              target_publication_id: "p",
              target_pos_id: "pos",
              target_base_form_id: "b",
              target_form_id: "f",
              target_variant_id: "v",
              target_meaning_id: "s"
            }
          ]
        }
      }
    };
    render(<Harness initial={initial} />);
    fireEvent.mouseDown(screen.getByLabelText("定义 1 语言"));
    fireEvent.click(
      document.querySelectorAll<HTMLElement>(
        ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
      )[0]!
    );
    // jsdom 不执行 antd 弹窗布局；验证确认内容和真实取消/确认回调。
    expect(
      await screen.findByText("切换后将移除这条释义的英文关联和发音设置。")
    ).toBeInTheDocument();
    if (confirm) {
      fireEvent.click(
        document.querySelector(".ui-modal-confirm-btns .ui-btn-primary")!
      );
      await waitFor(() =>
        expect(value().pos[0]!.meanings[0]!.definitions[0]).toMatchObject({
          definition_mode: "zh_sentence",
          content: { text: "mother" }
        })
      );
    } else {
      fireEvent.click(screen.getByText(/^取\s*消$/u));
      expect(value().pos[0]!.meanings[0]!.definitions[0]).toEqual(
        initial.pos[0]!.meanings[0]!.definitions[0]
      );
    }
  }
);

describe("V3MeaningsAndExamplesStep 词形组设置归属", () => {
  const dedicatedGroupId = uuidFromInt(9_012);
  const dedicatedForms = () =>
    formsFixture({
      pos_id: "pos-1",
      forms: [
        commonFormFixture({ spelling: "job" }),
        commonFormFixture({ id: uuidFromInt(9_002), spelling: "Job" })
      ],
      groups: [
        {
          id: uuidFromInt(9_011),
          is_regular: true,
          members: [{ id: uuidFromInt(9_021), form_id: UUIDS.form }]
        },
        {
          id: dedicatedGroupId,
          is_regular: true,
          scope: "dedicated",
          members: [{ id: uuidFromInt(9_022), form_id: uuidFromInt(9_002) }]
        }
      ]
    });

  it.each(["form_group_id", "form_group_ids"] as const)(
    "Step 3 不提供词形与发音选择器，编辑词义仍保留已有 %s",
    (field) => {
      const initial = structuredClone(meaningsFixture);
      const meaning = initial.pos[0]!.meanings[0]!;
      if (field === "form_group_id") meaning.form_group_id = dedicatedGroupId;
      else meaning.form_group_ids = [uuidFromInt(9_011), dedicatedGroupId];
      const forms = dedicatedForms();
      if (field === "form_group_ids") {
        forms.pos[0]!.form_groups[0]!.scope = "dedicated";
      }
      const { container } = render(<Harness initial={initial} forms={forms} />);
      const before = value().pos[0]!.meanings[0]!;
      expect(screen.queryByLabelText("释义 1 词形与发音")).toBeNull();
      expect(
        container.querySelector(".word-meaning-field-form-group .ui-select")
      ).toBeNull();
      fireEvent.click(screen.getByLabelText("释义 1 是否依赖语境"));
      const after = value().pos[0]!.meanings[0]!;
      expect(after.depends_on_context).toBe(true);
      expect(after.form_group_id).toEqual(before.form_group_id);
      expect(after.form_group_ids).toEqual(before.form_group_ids);
      expect(after.definitions).toEqual(before.definitions);
    }
  );

  it.each([
    "meaning_form_group_required",
    "meaning_form_group_invalid"
  ] as const)("Step 3 的 %s 问题仅保留定位提示并引导返回第 2 步", (code) => {
    const initial = structuredClone(meaningsFixture);
    initial.pos[0]!.meanings[0]!.form_group_id = "deleted-group";
    const meaningId = initial.pos[0]!.meanings[0]!.id;
    const issue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "meanings",
      node_id: meaningId,
      field: "form_group_id",
      code,
      message: "form group invalid",
      node_location: {
        node_role: "meaning",
        ancestor_node_ids: ["pos-1"],
        pos_id: "pos-1"
      }
    };
    const { container } = render(
      <Harness forms={dedicatedForms()} initial={initial} issues={[issue]} />
    );
    expect(screen.queryByLabelText("释义 1 词形与发音")).toBeNull();
    expect(
      container.querySelector(
        `[data-v3-field="form_group_id"][data-v3-node-id="${meaningId}"]`
      )
    ).not.toBeNull();
    expect(
      screen.getByText("请在第 2 步「词形与发音」调整专用词义设置。")
    ).toBeInTheDocument();
    expect(value().pos[0]!.meanings[0]!.form_group_id).toBe("deleted-group");
  });
});
