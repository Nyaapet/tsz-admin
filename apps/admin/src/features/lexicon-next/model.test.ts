import { partOfSpeechCatalogFixture } from "@/features/dictionary/word-creation/partOfSpeech.test.helper";
import { defaultLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { recommendDefinitionGrammar } from "./definitionSuggestion";
import { describe, expect, it } from "vitest";
import type { NextDraft, NextMeaning } from "@tsz/types";
import {
  previewDraft,
  draftProblem,
  ensureMeaningTemplates,
  grammarBindingIssues,
  defaultDefinitionGrammar,
  grammarDraftForSave,
  grammarMatchesMeaning,
  grammarSelectMatchesMeaning,
  normalizeGrammarVariants,
  meaningSummary
} from "./model";

describe("meaningSummary", () => {
  it("媒介语有多条释义时取第一条非空释义而不是译词", () => {
    const meaning: NextMeaning = {
      id: "meaning",
      part_of_speech: null,
      definitions: [
        { id: "blank", locale: "zh-Hans", text: "  ", style: "definition" },
        {
          id: "first",
          locale: "zh-Hans",
          text: "第一条释义",
          style: "definition"
        },
        {
          id: "second",
          locale: "zh-Hans",
          text: "第二条释义",
          style: "definition"
        }
      ],
      equivalents: [{ id: "equivalent", locale: "zh-Hans", text: "译词" }]
    };

    expect(meaningSummary(meaning, "en-GB", "zh-Hans")).toBe("第一条释义");
  });

  it("媒介语没有释义时使用媒介语译词作为兜底", () => {
    const meaning: NextMeaning = {
      id: "meaning",
      part_of_speech: null,
      definitions: [],
      equivalents: [{ id: "equivalent", locale: "zh-Hans", text: "译词" }]
    };

    expect(meaningSummary(meaning, "en-GB", "zh-Hans")).toBe("译词");
  });

  it("媒介语没有释义和译词时回退目标语释义", () => {
    const meaning: NextMeaning = {
      id: "meaning",
      part_of_speech: null,
      definitions: [
        {
          id: "target",
          locale: "en-GB",
          text: "target definition",
          style: "definition"
        }
      ],
      equivalents: []
    };

    expect(meaningSummary(meaning, "en-GB", "zh-Hans")).toBe(
      "target definition"
    );
  });
});

it("只为缺失的已配置词性补模板，保留已有内容、共享区间和稳定身份", () => {
  const initial: NextDraft = {
    schema_version: 1,
    headword: "centre",
    forms: [],
    form_editor: {
      forms_format: "shared_v1",
      contents: [],
      pos: ["noun", "verb"].map((pos) => ({
        pos_id: pos,
        pos,
        forms: [],
        form_groups: []
      }))
    },
    meaning_groups: [{ id: "group", name_zh: "中心", name_en: "centre" }],
    meanings: [
      {
        id: "meaning",
        part_of_speech: "noun",
        definitions: [],
        equivalents: []
      }
    ],
    grammar_structures: [
      { id: "grammar", part_of_speech: "noun", variants: [] }
    ]
  };
  const before = structuredClone(initial);
  const capabilities = {
    grammarAvailable: true,
    meaningGroupsAvailable: true,
    meaningMetadataAvailable: true
  };
  const next = ensureMeaningTemplates(initial, capabilities);
  expect(initial).toEqual(before);
  expect(next.meanings).toHaveLength(2);
  expect(next.meanings[0]).toBe(initial.meanings[0]);
  expect(next.meanings[1]).toMatchObject({
    part_of_speech: "verb",
    meaning_group_id: "group",
    level: "A1"
  });
  expect(next.grammar_structures).toHaveLength(2);
  expect(next.grammar_structures![0]).toBe(initial.grammar_structures![0]);
  expect(next.meaning_groups).toBe(initial.meaning_groups);
  expect(ensureMeaningTemplates(next, capabilities)).toBe(next);
  expect(draftProblem(next)).toBeNull();
  const legacy = ensureMeaningTemplates(initial, {
    grammarAvailable: false,
    meaningGroupsAvailable: false,
    meaningMetadataAvailable: false
  });
  expect(legacy.grammar_structures).toBe(initial.grammar_structures);
  expect(legacy.meanings[1]).toEqual({
    id: expect.any(String),
    part_of_speech: "verb",
    definitions: [],
    equivalents: []
  });
});
describe("本地草稿预览", () => {
  it("预览按所选语言寻找通用内容，不拿通用英语补齐其他语言", () => {
    const draft: NextDraft = {
      schema_version: 1,
      headword: "centre",
      forms: [{ id: "english", locale: "en", text: "center" }],
      meanings: [
        {
          id: "meaning",
          part_of_speech: null,
          definitions: [],
          equivalents: []
        }
      ]
    };
    expect(previewDraft(draft, "fr-CA", "zh-Hans").missing_forms).toBe(true);
    draft.forms.push({ id: "french", locale: "fr", text: "centre" });
    expect(previewDraft(draft, "fr-CA", "zh-Hans").forms).toEqual([
      draft.forms[1]
    ]);
  });

  it("只回退显式通用英语，绝不跨英美或简繁补齐，不改变原稿", () => {
    const draft: NextDraft = {
      schema_version: 1,
      headword: "centre",
      forms: [
        { id: "common", locale: "en", text: "shared" },
        { id: "us", locale: "en-US", text: "center" }
      ],
      meanings: [
        {
          id: "meaning",
          part_of_speech: null,
          definitions: [
            { id: "def", locale: "en-US", text: "middle", style: "definition" }
          ],
          equivalents: [{ id: "eq", locale: "zh-Hans", text: "中心" }]
        }
      ]
    };
    const original = structuredClone(draft);
    const gb = previewDraft(draft, "en-GB", "zh-Hant");
    expect(gb.forms).toEqual([draft.forms[0]]);
    expect(gb.meanings[0]?.missing_target_definitions).toBe(true);
    expect(gb.meanings[0]?.missing_equivalents).toBe(true);
    const us = previewDraft(
      draft,
      "en-US",
      "zh-Hans",
      partOfSpeechCatalogFixture
    );
    expect(us.forms).toEqual([draft.forms[1]]);
    expect(us.meanings[0]?.equivalents).toEqual(draft.meanings[0]?.equivalents);
    expect(draft).toEqual(original);
  });
  it("Unicode 码点限长与空行校验覆盖隐藏语言", () => {
    const draft: NextDraft = {
      schema_version: 1,
      headword: "𠮷".repeat(200),
      forms: [{ id: "hidden", locale: "en-US", text: " " }],
      meanings: []
    };
    expect(draftProblem(draft)).toContain("美式英语词形");
    draft.forms = [];
    expect(draftProblem(draft)).toBeNull();
    draft.headword += "a";
    expect(draftProblem(draft)).toContain("词条");
  });
  it("释义允许换行，其余字段保持单行且所有字段拒绝其他控制字符", () => {
    const draft: NextDraft = {
      schema_version: 1,
      headword: "centre",
      forms: [{ id: "form", locale: "en-US", text: "center" }],
      meanings: [
        {
          id: "meaning",
          part_of_speech: null,
          definitions: [
            {
              id: "definition",
              locale: "zh-Hant",
              text: "首行\r\n次行\n末行",
              style: "definition"
            }
          ],
          equivalents: [{ id: "equivalent", locale: "zh-Hant", text: "中心" }]
        }
      ]
    };
    expect(draftProblem(draft)).toBeNull();
    for (const control of ["\0", "\t", "\u007f", "\u0085"]) {
      const invalid = structuredClone(draft);
      invalid.meanings[0]!.definitions[0]!.text = `首行${control}次行`;
      expect(draftProblem(invalid)).toContain("繁体中文释义");
    }
    for (const field of ["headword", "form", "equivalent"]) {
      const invalid = structuredClone(draft);
      if (field === "headword") invalid.headword = "cen\ntre";
      else if (field === "form") invalid.forms[0]!.text = "cen\nter";
      else invalid.meanings[0]!.equivalents[0]!.text = "中\r\n心";
      expect(draftProblem(invalid)).not.toBeNull();
    }
  });
});

it("语义区间允许未填名称，限制 Unicode 名称长度，预览保留顺序与归属且不改草稿", () => {
  const draft: NextDraft = {
    schema_version: 1,
    headword: "centre",
    forms: [],
    meaning_groups: [{ id: "group", name_zh: "", name_en: "" }],
    meanings: [
      {
        id: "meaning",
        meaning_group_id: "group",
        part_of_speech: null,
        definitions: [],
        equivalents: []
      }
    ]
  };
  expect(draftProblem(draft)).toBeNull();
  const before = structuredClone(draft);
  const view = previewDraft(draft, "en-US", "zh-Hant");
  expect(view.meaning_groups).toEqual(draft.meaning_groups);
  expect(view.meanings[0]!.meaning_group_id).toBe("group");
  expect(draft).toEqual(before);
  draft.meaning_groups![0]!.name_zh = "𠮷".repeat(200);
  expect(draftProblem(draft)).toBeNull();
  draft.meaning_groups![0]!.name_zh += "字";
  expect(draftProblem(draft)).toContain("语义区间名称");
});

it("新语法预览按当前方言显示，失效引用保留 ID 并提示问题", () => {
  const draft: NextDraft = {
    schema_version: 1,
    headword: "job",
    forms: [],
    grammar_structures: [
      {
        id: "g",
        part_of_speech: "noun",
        sub_pos: "N-COUNT",
        variants: [
          {
            id: "gb",
            locale: "en-GB",
            content: { version: 2, text: "a job", annotations: [] }
          },
          {
            id: "us",
            locale: "en-US",
            content: { version: 2, text: "a role", annotations: [] }
          }
        ]
      }
    ],
    meanings: [
      {
        id: "s",
        part_of_speech: "noun",
        sub_pos: "N-COUNT",
        definitions: [
          {
            id: "d",
            locale: "en-US",
            text: "role",
            style: "definition",
            grammar_structure_id: "g"
          }
        ],
        equivalents: []
      }
    ]
  };
  const loading = previewDraft(draft, "en-US", "zh-Hans");
  expect(loading.grammar_issues).toEqual([]);
  expect(loading.grammar_structures![0]!.variants[0]!.content.text).toBe(
    "a role"
  );
  expect(loading.meanings[0]!.target_definitions[0]).toMatchObject({
    grammar_structure_id: "g",
    text: "role"
  });

  const good = previewDraft(
    draft,
    "en-US",
    "zh-Hans",
    partOfSpeechCatalogFixture
  );
  expect(
    good.grammar_structures![0]!.variants.map((v) => v.content.text)
  ).toEqual(["a role"]);
  expect(good.meanings[0]!.target_definitions[0]!.grammar_structure_id).toBe(
    "g"
  );
  draft.meanings[0]!.sub_pos = "N-UNCOUNT";
  const before = structuredClone(draft);
  const invalid = previewDraft(
    draft,
    "en-US",
    "zh-Hans",
    partOfSpeechCatalogFixture
  );
  expect(invalid.grammar_issues).toHaveLength(1);
  expect(invalid.meanings[0]!.target_definitions[0]!.grammar_structure_id).toBe(
    "g"
  );
  expect(draft).toEqual(before);
});

it("当前目录改码后，同编码的结构与词义也不能作为有效语法投影", () => {
  const draft: NextDraft = {
    schema_version: 1,
    headword: "job",
    forms: [],
    grammar_structures: [
      {
        id: "g",
        part_of_speech: "noun",
        sub_pos: "N-COUNT",
        variants: ["en-GB", "en-US"].map((locale) => ({
          id: locale,
          locale,
          content: { version: 2, text: "a job", annotations: [] }
        }))
      }
    ],
    meanings: [
      {
        id: "s",
        part_of_speech: "noun",
        sub_pos: "N-COUNT",
        definitions: [
          {
            id: "d",
            locale: "en-GB",
            style: "definition",
            text: "work",
            grammar_structure_id: "g"
          }
        ],
        equivalents: []
      }
    ]
  };
  const catalog = structuredClone(partOfSpeechCatalogFixture);
  const noun = catalog.items.find((part) => part.code === "noun")!;
  noun.sub_parts = noun.sub_parts.filter((part) => part.code !== "N-COUNT");
  const before = structuredClone(draft);
  const view = previewDraft(draft, "en-GB", "zh-Hans", catalog);
  expect(view.grammar_structures).toEqual([]);
  expect(view.meanings[0]!.target_definitions[0]!.grammar_structure_id).toBe(
    "g"
  );
  expect(
    view
      .grammar_issues!.filter((issue) => issue.field === "sub_pos")
      .map((issue) => issue.node_id)
  ).toEqual(["g", "s"]);
  expect(draft).toEqual(before);
});

it("编辑态按草稿词性匹配语法结构，不因目录暂未同步而隐藏下拉选项", () => {
  const grammar = {
    id: "g",
    part_of_speech: "noun",
    sub_pos: "N-UNCOUNT-ABSTRACT",
    variants: []
  };
  const meaning = {
    id: "s",
    part_of_speech: "noun",
    sub_pos: "N-UNCOUNT-ABSTRACT",
    definitions: [],
    equivalents: []
  };
  expect(grammarSelectMatchesMeaning(grammar, meaning)).toBe(true);
  expect(
    grammarMatchesMeaning(grammar, meaning, {
      ...partOfSpeechCatalogFixture,
      items: partOfSpeechCatalogFixture.items.map((item) =>
        item.code === "noun"
          ? {
              ...item,
              sub_parts: item.sub_parts.filter(
                (part) => part.code !== "N-UNCOUNT-ABSTRACT"
              )
            }
          : item
      )
    })
  ).toBe(false);
});

it("词义总体数据保留空白存量，预览共享元数据并按 V1 校验词频", () => {
  const draft: NextDraft = {
    schema_version: 1,
    headword: "job",
    forms: [],
    meanings: [
      {
        id: "meaning",
        part_of_speech: "noun",
        definitions: [],
        equivalents: []
      }
    ]
  };
  expect(draftProblem(draft)).toBeNull();
  expect(
    previewDraft(draft, "en-GB", "zh-Hans").meanings[0]
  ).not.toHaveProperty("level");
  Object.assign(draft.meanings[0]!, {
    level: "B2",
    frequency: "100.00",
    depends_on_context: false
  });
  expect(draftProblem(draft)).toBeNull();
  expect(previewDraft(draft, "en-US", "zh-Hans").meanings[0]).toMatchObject({
    level: "B2",
    frequency: "100.00",
    depends_on_context: false
  });
  for (const frequency of ["-1", "100.01", "1.234", "1e1", ""]) {
    draft.meanings[0]!.frequency = frequency;
    expect(draftProblem(draft)).toContain("词频");
  }
});

it("明确不绑定不产生缺少选择问题，未选与失效引用仍提示且保留身份", () => {
  const draft: NextDraft = {
    schema_version: 1,
    headword: "job",
    forms: [],
    grammar_structures: [],
    meanings: [
      {
        id: "meaning",
        part_of_speech: "noun",
        sub_pos: "N-COUNT",
        definitions: [
          {
            id: "unbound",
            locale: "en-GB",
            text: "work",
            style: "definition",
            grammar_unbound: true,
            level: "C1"
          },
          {
            id: "unselected",
            locale: "zh-Hans",
            text: "工作",
            style: "definition"
          },
          {
            id: "invalid",
            locale: "en-GB",
            text: "a job",
            style: "sentence",
            grammar_structure_id: "gone"
          }
        ],
        equivalents: []
      }
    ]
  };
  const before = structuredClone(draft);
  const view = previewDraft(
    draft,
    "en-GB",
    "zh-Hans",
    partOfSpeechCatalogFixture
  );
  expect(view.grammar_issues?.map((issue) => issue.node_id)).toEqual([
    "unselected",
    "invalid"
  ]);
  expect(view.meanings[0]!.target_definitions).toEqual([
    draft.meanings[0]!.definitions[0],
    draft.meanings[0]!.definitions[2]
  ]);
  expect(draft).toEqual(before);
});

it("混用通用英语和单一地区变体时报告缺失的英美结构", () => {
  const draft: NextDraft = {
    schema_version: 1,
    headword: "job",
    forms: [],
    grammar_structures: [
      {
        id: "grammar",
        part_of_speech: "noun",
        variants: [
          {
            id: "common",
            locale: "en",
            content: { version: 2, text: "a job", annotations: [] }
          },
          {
            id: "uk",
            locale: "en-GB",
            content: { version: 2, text: "a job", annotations: [] }
          }
        ]
      }
    ],
    meanings: []
  };
  expect(grammarBindingIssues(draft, partOfSpeechCatalogFixture)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ node_id: "grammar", field: "variants" })
    ])
  );
});

it("保存前清理已存在目标地区的通用英语混合变体", () => {
  const draft: NextDraft = {
    schema_version: 1,
    headword: "job",
    forms: [],
    grammar_structures: [
      {
        id: "grammar",
        part_of_speech: "noun",
        variants: [
          {
            id: "common",
            locale: "en",
            content: { version: 2, text: "a job", annotations: [] }
          },
          {
            id: "uk",
            locale: "en-GB",
            content: { version: 2, text: "a job", annotations: [] }
          },
          {
            id: "us",
            locale: "en-US",
            content: { version: 2, text: "a job", annotations: [] }
          }
        ]
      }
    ],
    meanings: []
  };
  const normalized = normalizeGrammarVariants(draft);
  expect(
    normalized.grammar_structures![0]!.variants.map((v) => v.locale)
  ).toEqual(["en-GB", "en-US"]);
});

it("保存旧的通用加单地区草稿时复制缺失地区内容", () => {
  const draft: NextDraft = {
    schema_version: 1,
    headword: "job",
    forms: [],
    grammar_structures: [
      {
        id: "grammar",
        part_of_speech: "noun",
        variants: [
          {
            id: "common",
            locale: "en",
            content: { version: 2, text: "a job", annotations: [] }
          },
          {
            id: "uk",
            locale: "en-GB",
            content: { version: 2, text: "a job", annotations: [] }
          }
        ]
      }
    ],
    meanings: []
  };
  const normalized =
    normalizeGrammarVariants(draft).grammar_structures![0]!.variants;
  expect(normalized.map((variant) => variant.locale)).toEqual([
    "en-GB",
    "en-US"
  ]);
  expect(normalized[1]!.content.text).toBe("a job");
});

it("保存只有通用英语的旧草稿时复制英美两侧内容", () => {
  const draft: NextDraft = {
    schema_version: 1,
    headword: "job",
    forms: [],
    grammar_structures: [
      {
        id: "grammar",
        part_of_speech: "noun",
        variants: [
          {
            id: "common",
            locale: "en",
            content: { version: 2, text: "a job", annotations: [] }
          }
        ]
      }
    ],
    meanings: []
  };
  const normalized =
    normalizeGrammarVariants(draft).grammar_structures![0]!.variants;
  expect(normalized.map((variant) => variant.locale)).toEqual([
    "en-GB",
    "en-US"
  ]);
  expect(normalized.every((variant) => variant.content.text === "a job")).toBe(
    true
  );
});

it("多标签结构只显示一次，移除后仅对应释义失效，恢复后沿用原引用", () => {
  const grammar = {
    id: "shared",
    part_of_speech: "noun",
    sub_pos_codes: ["N-COUNT", "N-UNCOUNT"],
    variants: [
      {
        id: "v",
        locale: "en",
        content: { version: 2 as const, text: "work", annotations: [] }
      }
    ]
  };
  const draft: NextDraft = {
    schema_version: 1,
    headword: "work",
    forms: [],
    grammar_structures: [grammar],
    meanings: ["N-COUNT", "N-UNCOUNT", "N-PROPER"].map((sub_pos, index) => ({
      id: "s" + index,
      part_of_speech: "noun",
      sub_pos,
      definitions: [
        {
          id: "d" + index,
          locale: "en",
          style: "definition",
          text: "work",
          ...(index === 2
            ? { grammar_unbound: true }
            : { grammar_structure_id: "shared" })
        }
      ],
      equivalents: []
    }))
  };
  const preview = () =>
    previewDraft(draft, "en-GB", "zh-Hans", partOfSpeechCatalogFixture);
  expect(preview().grammar_issues).toEqual([]);
  expect(preview().grammar_structures).toHaveLength(1);
  expect(grammarSelectMatchesMeaning(grammar, draft.meanings[2]!)).toBe(false);
  grammar.sub_pos_codes = ["N-COUNT"];
  expect(preview().grammar_issues).toMatchObject([
    { node_id: "d1", field: "grammar_structure_id" }
  ]);
  expect(
    preview().meanings[1]!.target_definitions[0]?.grammar_structure_id
  ).toBe("shared");
  grammar.sub_pos_codes = ["N-UNCOUNT", "N-COUNT"];
  expect(preview().grammar_issues).toEqual([]);
  grammar.sub_pos_codes = [];
  expect(preview().grammar_issues?.map((i) => i.node_id)).toEqual([
    "shared",
    "d0",
    "d1"
  ]);
  expect(
    grammarMatchesMeaning(
      { ...grammar, part_of_speech: "prep" },
      { ...draft.meanings[0]!, part_of_speech: "prep", sub_pos: "" },
      {
        ...partOfSpeechCatalogFixture,
        items: [
          {
            ...partOfSpeechCatalogFixture.items[0]!,
            code: "prep",
            sub_parts: []
          }
        ]
      }
    )
  ).toBe(true);
});

it("旧服务不可用删除整行覆盖多标签，单标签按协商格式提交", () => {
  const row = {
    id: "shared",
    part_of_speech: "noun",
    variants: [],
    sub_pos_codes: ["N-COUNT", "N-UNCOUNT"]
  };
  const draft: NextDraft = {
    schema_version: 1,
    headword: "work",
    forms: [],
    meanings: [],
    grammar_structures: []
  };
  expect(() =>
    grammarDraftForSave(draft, false, defaultLexiconEditorTranslation, [row])
  ).toThrow(/多个细分词性/);
  draft.grammar_structures = [{ ...row, sub_pos_codes: ["N-COUNT"] }];
  const old = grammarDraftForSave(
    draft,
    false,
    defaultLexiconEditorTranslation,
    []
  );
  expect(old.grammar_structures).toEqual([
    { id: "shared", part_of_speech: "noun", variants: [], sub_pos: "N-COUNT" }
  ]);
  expect(
    grammarDraftForSave(old, true, defaultLexiconEditorTranslation, [])
  ).toEqual(draft);
});

it("混合失效标签保留合法引用，排除整行预览和自动推荐", () => {
  const grammar = {
    id: "g",
    part_of_speech: "noun",
    sub_pos_codes: ["N-COUNT", "retired"],
    variants: [
      {
        id: "v",
        locale: "en",
        content: { version: 2 as const, text: "a work", annotations: [] }
      }
    ]
  };
  const meaning = {
    id: "s",
    part_of_speech: "noun",
    sub_pos: "N-COUNT",
    definitions: [
      {
        id: "def",
        locale: "zh-Hans",
        style: "definition" as const,
        text: "作品",
        grammar_structure_id: "g"
      }
    ],
    equivalents: []
  };
  const draft: NextDraft = {
    schema_version: 1,
    headword: "work",
    forms: [],
    grammar_structures: [grammar],
    meanings: [meaning]
  };
  const view = previewDraft(
    draft,
    "en-GB",
    "zh-Hans",
    partOfSpeechCatalogFixture
  );
  expect(view.grammar_issues).toMatchObject([
    { node_id: "g", field: "sub_pos" }
  ]);
  expect(view.grammar_structures).toEqual([]);
  expect(view.meanings[0]?.medium_definitions[0]?.grammar_structure_id).toBe(
    "g"
  );
  expect(grammarSelectMatchesMeaning(grammar, meaning)).toBe(true);
  expect(
    defaultDefinitionGrammar([grammar], meaning, partOfSpeechCatalogFixture)
  ).toBeUndefined();
  expect(
    recommendDefinitionGrammar(
      draft,
      "s",
      "en-GB",
      "en-GB",
      partOfSpeechCatalogFixture
    )
  ).toBeUndefined();
  grammar.sub_pos_codes = ["N-UNCOUNT", "N-COUNT"];
  expect(
    recommendDefinitionGrammar(
      draft,
      "s",
      "en-GB",
      "en-GB",
      partOfSpeechCatalogFixture
    )
  ).toBe("a work");
});

it("详细草稿预览按同一组展示英文释义和词形，原稿及发布快照保留来源", () => {
  const draft: NextDraft = {
    schema_version: 1,
    headword: "colour",
    forms: [
      { id: "uk", locale: "en-GB", text: "colour" },
      { id: "us", locale: "en-US", text: "color" }
    ],
    meanings: [
      {
        id: "s",
        part_of_speech: "noun",
        equivalents: [],
        definitions: [
          {
            id: "old",
            locale: "en-GB",
            text: "a colour",
            style: "definition",
            content: {
              version: 2,
              text: "a colour",
              annotations: [
                { type: "emphasis", start: 2, end: 8, level: "core" }
              ]
            }
          },
          {
            id: "shared",
            locale: "en",
            text: "another colour",
            style: "definition"
          }
        ]
      }
    ]
  };
  const before = structuredClone(draft);
  const preview = previewDraft(draft, "en-US", "zh-Hans", undefined, {
    sharedDefinitions: true
  });
  expect(preview.meanings[0]?.target_definitions).toMatchObject([
    {
      id: "old",
      text: "a color",
      content: { text: "a color", annotations: [{ start: 2, end: 7 }] }
    },
    { id: "shared", text: "another color" }
  ]);
  expect(
    previewDraft(draft, "en-US", "zh-Hans").meanings[0]?.target_definitions
  ).toEqual([before.meanings[0]!.definitions[1]]);
  expect(draft).toEqual(before);
});

it("accepts Pre-A1 in an edited meaning but rejects an unknown level", () => {
  const draft: NextDraft = {
    schema_version: 1,
    headword: "cat",
    forms: [],
    meanings: [
      {
        id: "meaning",
        part_of_speech: "noun",
        level: "Pre-A1",
        definitions: [],
        equivalents: []
      }
    ]
  };
  expect(draftProblem(draft)).toBeNull();
  Object.assign(draft.meanings[0]!, { level: "A0" });
  expect(draftProblem(draft)).not.toBeNull();
});
