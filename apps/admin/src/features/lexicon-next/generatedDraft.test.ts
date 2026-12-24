import { describe, expect, it } from "vitest";
import type {
  NextAgentGrammar,
  NextAgentResult,
  NextDraft,
  NextSentence
} from "@tsz/types";
import { partOfSpeechCatalogFixture } from "@/features/dictionary/word-creation/partOfSpeech.test.helper";
import { newSentenceVariant, sentenceChanges } from "./sentenceDrafts";
import { fillGeneratedDraft } from "./generatedDraft";
import { newGrammarStructure } from "./model";

describe("智能补全回填", () => {
  it("保留已有定义和明确无译词的决定，按具体词义保存新增例句与译文", () => {
    const original: NextDraft = {
      schema_version: 1,
      headword: "tomorrow",
      forms: [],
      meanings: [
        {
          id: "noun-id",
          part_of_speech: "noun",
          definitions: [
            {
              id: "manual",
              locale: "en",
              style: "definition",
              text: "My own definition"
            }
          ],
          no_equivalents: ["zh-Hans", "zh-Hant"],
          equivalents: []
        }
      ]
    };
    const result: NextAgentResult = {
      run_id: crypto.randomUUID(),
      snapshot_id: "digest",
      base_revision: 1,
      done: true,
      requires_human_review: true,
      steps: [],
      sources: [],
      proposals: {
        forms: [],
        groups: [],
        grammar: [],
        dialect: [
          {
            meaning: 1,
            usage: "en-GB",
            source_locator: "fixture",
            evidence: "British"
          }
        ],
        relations: [],
        meanings: [{ pos: "adverb", gloss: "在明天", level: "A2" }],
        definitions: [
          { meaning: 0, english: "Replacement", explanation: "明天这一天" }
        ],
        equivalents: [{ meaning: 0, word: "明天" }],
        examples: [{ meaning: 1, text: "I will visit tomorrow.", level: "A2" }],
        translations: [{ example: 0, text: "我明天来。" }]
      }
    };
    const { draft, resources, dialect } = fillGeneratedDraft(
      original,
      result,
      partOfSpeechCatalogFixture,
      "en-GB",
      "zh-Hans",
      "editor",
      [],
      {},
      [],
      undefined,
      "colleague-source-run"
    );
    expect(dialect[draft.meanings[1]!.id]).toMatchObject({
      usage: "en-GB",
      target: null
    });
    expect(original.meanings).toHaveLength(1);
    expect(draft.meanings[0]?.definitions.map((d) => d.text)).toEqual([
      "My own definition",
      "明天这一天"
    ]);
    expect(draft.meanings[0]?.equivalents).toEqual([]);
    expect(draft.meanings[0]?.no_equivalents).toEqual(["zh-Hans", "zh-Hant"]);
    const equivalentsOnly = fillGeneratedDraft(
      original,
      result,
      partOfSpeechCatalogFixture,
      "en-GB",
      "zh-Hans",
      "editor",
      [],
      {},
      [],
      { section: "equivalents", meaningId: "noun-id" }
    );
    expect(equivalentsOnly.draft.meanings[0]?.equivalents).toMatchObject([
      { locale: "zh-Hans", text: "明天" }
    ]);
    expect(equivalentsOnly.draft.meanings[0]?.no_equivalents).toEqual([
      "zh-Hant"
    ]);
    expect(draft.meanings[1]?.sentence_ids).toEqual([resources[0]!.id]);
    const meaningOnly = fillGeneratedDraft(
      original,
      result,
      partOfSpeechCatalogFixture,
      "en-GB",
      "zh-Hans",
      "editor",
      [],
      {},
      [],
      { section: "meanings" }
    );
    expect(meaningOnly.dialect[meaningOnly.draft.meanings[1]!.id]?.usage).toBe(
      "en-GB"
    );
    expect(meaningOnly.resources).toEqual([]);
    const changes = sentenceChanges(
      [],
      Object.fromEntries(resources.map((s) => [s.id, s])),
      draft.meanings[1]!.sentence_ids!,
      "zh-Hans"
    );
    expect(changes).toHaveLength(1);
    expect(changes[0]?.variant.metadata?.sources).toEqual([
      expect.objectContaining({
        source_type: "ai_composed",
        locator: "colleague-source-run"
      })
    ]);
    expect(changes[0]?.variant.translations[0]?.content.text).toBe(
      "我明天来。"
    );
    expect(changes[0]).not.toHaveProperty("expected_revision");
    const blankTranslation = {
      id: "first-translation",
      locale: "zh-Hans",
      style: "word_for_word" as const,
      content: { version: 2 as const, text: "", annotations: [] },
      metadata: {
        freedom: 20,
        sources: [
          {
            id: "source",
            source_type: "dictionary" as const,
            title: "词典",
            url: "",
            locator: "1"
          }
        ]
      }
    };
    const otherBlank = { ...blankTranslation, id: "second-translation" };
    const saved: NextSentence = {
      ...resources[0]!,
      revision: 2,
      draft: {
        schema_version: 1,
        variants: [
          {
            ...newSentenceVariant("en-GB"),
            translations: [blankTranslation, otherBlank],
            content: {
              version: 2,
              text: "An existing example.",
              annotations: []
            }
          }
        ]
      }
    };
    result.proposals = {
      forms: [],
      groups: [],
      dialect: [],
      grammar: [],
      relations: [],
      meanings: [],
      definitions: [],
      equivalents: [],
      examples: [],
      translations: [{ example: 0, text: "已有例句的译文" }]
    };
    const revised = fillGeneratedDraft(
      draft,
      result,
      partOfSpeechCatalogFixture,
      "en-GB",
      "zh-Hans",
      "editor",
      [saved]
    );
    expect(revised.resources[0]?.id).toBe(saved.id);
    expect(revised.resources[0]?.draft.variants[0]?.content.text).toBe(
      "An existing example."
    );
    expect(revised.resources[0]?.draft.variants[0]?.translations).toEqual([
      {
        ...blankTranslation,
        content: { ...blankTranslation.content, text: "已有例句的译文" }
      },
      otherBlank
    ]);
  });
});

it("采纳常见译词建议时给已有译词补空字段并保留人工评分与标签", () => {
  const original: NextDraft = {
    schema_version: 1,
    headword: "cheap",
    forms: [],
    meanings: [
      {
        id: "adjective-meaning",
        part_of_speech: "adjective",
        definitions: [
          {
            id: "definition",
            locale: "zh-Hans",
            style: "definition",
            text: "价格低"
          }
        ],
        equivalents: [
          {
            id: "existing-equivalent",
            locale: "zh-Hans",
            text: "便宜",
            metadata: {
              register_ids: ["manual-register"],
              domain_ids: [],
              commonness: [
                { score: "93.0", assessed_at: "2026-01-01T00:00:00Z" }
              ]
            }
          }
        ]
      }
    ]
  };
  const suggestion = {
    commonness: 80,
    registers: [{ id: "spoken", name: "口语" }],
    domains: [{ id: "retail", name: "零售" }]
  };
  const result: NextAgentResult = {
    run_id: "run",
    snapshot_id: "snapshot",
    base_revision: 1,
    done: true,
    requires_human_review: true,
    steps: [],
    sources: [],
    proposals: {
      forms: [],
      groups: [],
      grammar: [],
      dialect: [],
      relations: [],
      meanings: [],
      definitions: [],
      examples: [],
      translations: [],
      equivalents: [
        { meaning: 0, word: "便宜", suggestion },
        { meaning: 0, word: "低价", suggestion }
      ]
    }
  };
  const { draft } = fillGeneratedDraft(
    original,
    result,
    partOfSpeechCatalogFixture,
    "en-GB",
    "zh-Hans",
    "editor",
    [],
    {},
    []
  );
  expect(draft.meanings[0]!.equivalents).toMatchObject([
    {
      id: "existing-equivalent",
      text: "便宜",
      metadata: {
        register_ids: ["manual-register"],
        domain_ids: ["retail"],
        commonness: [{ score: "93.0", assessed_at: "2026-01-01T00:00:00Z" }]
      }
    },
    {
      text: "低价",
      metadata: {
        register_ids: ["spoken"],
        domain_ids: ["retail"],
        commonness: [{ score: "80.0" }]
      }
    }
  ]);
});

it("按本次送出的词义顺序回填，并只修改点选语言的解释", () => {
  const original: NextDraft = {
    schema_version: 1,
    headword: "bank",
    forms: [],
    meanings: [
      {
        id: "first",
        part_of_speech: "noun",
        definitions: [
          {
            id: "owned",
            locale: "zh-Hans",
            style: "definition",
            text: "银行的人工解释"
          },
          {
            id: "draft-blank",
            locale: "en-GB",
            style: "definition",
            text: ""
          }
        ],
        equivalents: []
      },
      { id: "second", part_of_speech: "noun", definitions: [], equivalents: [] }
    ]
  };
  const result: NextAgentResult = {
    run_id: "run",
    base_revision: 1,
    snapshot_id: "snapshot",
    done: true,
    requires_human_review: true,
    sources: [],
    steps: [],
    proposals: {
      forms: [],
      meanings: [],
      grammar: [],
      groups: [],
      relations: [],
      examples: [],
      translations: [],
      dialect: [],
      definitions: [
        { meaning: 0, english: "Side of a river.", explanation: "河岸" }
      ],
      equivalents: [{ meaning: 0, word: "其他板块的候选" }]
    }
  };
  const { draft } = fillGeneratedDraft(
    original,
    result,
    partOfSpeechCatalogFixture,
    "en-GB",
    "zh-Hans",
    "editor",
    [],
    {},
    [],
    { section: "definitions", meaningId: "second", locale: "zh-Hans" }
  );
  expect(draft.meanings[0]).toEqual(original.meanings[0]);
  expect(draft.meanings[1]?.definitions).toEqual([
    {
      id: expect.any(String),
      locale: "zh-Hans",
      text: "河岸",
      style: "definition"
    }
  ]);
  expect(draft.meanings[1]?.equivalents).toEqual([]);
});

it("英语释义回填建议等级和方式，但不覆盖手工设置或正文", () => {
  const candidate = {
    meaning: 0,
    english: "You say hello when you greet someone.",
    explanation: "与人打招呼",
    english_level: "A2",
    english_style: "sentence"
  } as const;
  const apply = (
    definitions: NextDraft["meanings"][number]["definitions"],
    shareDefinition = false
  ) =>
    fillGeneratedDraft(
      {
        schema_version: 1,
        headword: "hello",
        forms: [],
        meanings: [
          {
            id: "greeting",
            part_of_speech: "interjection",
            definitions,
            equivalents: []
          }
        ]
      },
      {
        run_id: "run",
        base_revision: 1,
        snapshot_id: "snapshot",
        done: true,
        requires_human_review: true,
        sources: [],
        steps: [],
        proposals: {
          definitions: [candidate],
          forms: [],
          meanings: [],
          groups: [],
          grammar: [],
          equivalents: [],
          relations: [],
          examples: [],
          dialect: [],
          translations: []
        }
      },
      partOfSpeechCatalogFixture,
      "en-US",
      "zh-Hans",
      "editor",
      [],
      {},
      [],
      {
        section: "definitions",
        meaningId: "greeting",
        locale: "en-US",
        shareDefinition
      }
    ).draft.meanings[0]?.definitions;
  const suggested = {
    id: expect.any(String),
    locale: "en-US",
    text: candidate.english,
    level: "A2",
    style: "sentence"
  };
  expect(apply([])).toEqual([suggested]);
  expect(apply([], true)).toEqual([{ ...suggested, locale: "en" }]);

  const rated = {
    id: "rated",
    locale: "en-US",
    style: "sentence",
    level: "C1",
    text: ""
  } as const;
  expect(apply([rated])).toEqual([{ ...rated, text: candidate.english }]);

  const otherStyle = { ...rated, style: "definition" } as const;
  expect(apply([otherStyle])).toEqual([
    { ...otherStyle, text: candidate.english }
  ]);

  const manual = { ...rated, text: "A manually written definition." };
  expect(apply([manual])).toEqual([manual]);
  expect(apply([manual], true)).toEqual([manual]);
  const sharedBlank = { ...rated, locale: "en" };
  expect(apply([sharedBlank], true)).toEqual([
    { ...sharedBlank, text: candidate.english }
  ]);
});

it("采纳释义默认关联第一条完整匹配的结构，保留手工绑定决定", () => {
  const grammar: NonNullable<NextDraft["grammar_structures"]>[number] = {
    id: "matching-grammar",
    part_of_speech: "verb",
    sub_pos: "V-I",
    variants: [
      {
        id: "common",
        locale: "en",
        content: { version: 2, text: "rely on somebody", annotations: [] }
      }
    ]
  };
  const result: NextAgentResult = {
    run_id: "run",
    base_revision: 1,
    snapshot_id: "snapshot",
    done: true,
    requires_human_review: true,
    sources: [],
    steps: [],
    proposals: {
      definitions: [
        { meaning: 0, english: "to need someone's help", explanation: "依赖" }
      ],
      forms: [],
      meanings: [],
      groups: [],
      grammar: [],
      equivalents: [],
      relations: [],
      examples: [],
      dialect: [],
      translations: []
    }
  };
  const applyRows = (
    grammar_structures: NextDraft["grammar_structures"],
    definitions: NextDraft["meanings"][number]["definitions"] = [],
    sub_pos: string = "V-I",
    locale = "en-US"
  ) =>
    fillGeneratedDraft(
      {
        schema_version: 1,
        headword: "rely",
        forms: [],
        grammar_structures,
        meanings: [
          {
            id: "rely",
            part_of_speech: "verb",
            sub_pos,
            definitions,
            equivalents: []
          }
        ]
      },
      result,
      partOfSpeechCatalogFixture,
      "en-US",
      "zh-Hans",
      "editor",
      [],
      {},
      [],
      { section: "definitions", meaningId: "rely", locale }
    ).draft.meanings[0]!.definitions;
  const apply = (...args: Parameters<typeof applyRows>) =>
    applyRows(...args)[0];

  expect(
    apply([{ ...grammar, id: "wrong", sub_pos: "V-UNKNOWN" }, grammar])
  ).toMatchObject({ grammar_structure_id: "matching-grammar" });
  expect(apply([grammar, { ...grammar, id: "second" }])).toMatchObject({
    grammar_structure_id: "matching-grammar"
  });
  expect(
    apply([grammar, { ...grammar, id: "second" }], [], "V-I", "zh-Hans")
  ).toMatchObject({
    locale: "zh-Hans",
    grammar_structure_id: "matching-grammar"
  });
  expect(
    apply([
      {
        ...grammar,
        id: "incomplete",
        variants: grammar.variants.map((row) => ({ ...row, locale: "en-US" }))
      },
      grammar
    ])
  ).toMatchObject({ grammar_structure_id: "matching-grammar" });
  expect(
    apply([
      {
        ...grammar,
        variants: grammar.variants.map((row) => ({ ...row, locale: "en-GB" }))
      }
    ])
  ).not.toHaveProperty("grammar_structure_id");
  expect(apply([grammar], [], "")).not.toHaveProperty("grammar_structure_id");

  const blank = {
    id: "manual",
    locale: "en-US",
    style: "definition",
    text: ""
  } as const;
  expect(apply([grammar], [{ ...blank, grammar_unbound: true }])).toMatchObject(
    { id: blank.id, grammar_unbound: true }
  );
  expect(
    apply([grammar], [{ ...blank, grammar_unbound: true }])
  ).not.toHaveProperty("grammar_structure_id");
  expect(
    apply([grammar], [{ ...blank, grammar_structure_id: "manual-grammar" }])
  ).toMatchObject({ grammar_structure_id: "manual-grammar" });
  expect(
    applyRows(
      [grammar],
      [{ ...blank, locale: "zh-Hans", grammar_unbound: true }]
    )
  ).toMatchObject([
    { locale: "zh-Hans", grammar_unbound: true },
    { locale: "en-US", grammar_structure_id: "matching-grammar" }
  ]);
});

describe("语法结构候选回填", () => {
  const original: NextDraft = {
    schema_version: 1,
    headword: "rely",
    forms: [],
    meanings: []
  };
  const apply = (
    draft: NextDraft,
    grammar: NextAgentGrammar[],
    multiSubPos = false
  ) =>
    fillGeneratedDraft(
      draft,
      {
        run_id: "run",
        base_revision: 1,
        snapshot_id: "snapshot",
        done: true,
        requires_human_review: true,
        sources: [],
        steps: [],
        proposals: {
          forms: [],
          meanings: [],
          grammar,
          groups: [],
          relations: [],
          examples: [],
          translations: [],
          dialect: [],
          definitions: [],
          equivalents: []
        }
      },
      partOfSpeechCatalogFixture,
      "en-GB",
      "zh-Hans",
      "editor",
      [],
      {},
      [],
      { section: "grammar", pos: "verb" },
      undefined,
      undefined,
      multiSubPos
    ).draft;

  it("多选下复用包含推荐标签的同文行，保护人工标签和异类占位", () => {
    const shared = {
      ...newGrammarStructure("verb"),
      sub_pos_codes: ["V-T", "V-I"]
    };
    shared.variants[1]!.content.text = "rely on somebody";
    const blank = { ...newGrammarStructure("verb"), sub_pos_codes: ["V-T"] };
    const filled = apply(
      { ...original, grammar_structures: [blank, shared] },
      [
        { pos: "verb", pattern: "rely on somebody", sub_pos: "V-I" },
        { pos: "verb", pattern: "rely on evidence", sub_pos: "V-I" }
      ],
      true
    );
    const rows = filled.grammar_structures!;
    expect(rows[0]).toEqual(blank);
    expect(rows[1]?.variants[0]?.content.text).toBe("rely on somebody");
    expect(rows[1]?.sub_pos_codes).toEqual(["V-T", "V-I"]);
    expect(rows[1]).not.toHaveProperty("sub_pos");
    expect(rows[2]?.sub_pos_codes).toEqual(["V-I"]);
    expect(rows[2]).not.toHaveProperty("sub_pos");
  });

  it("有失效标签的占位不接受 AI 回填", () => {
    const stale = {
      ...newGrammarStructure("verb"),
      sub_pos_codes: ["V-I", "retired"]
    };
    const rows = apply(
      { ...original, grammar_structures: [stale] },
      [{ pos: "verb", pattern: "rely on somebody", sub_pos: "V-I" }],
      true
    ).grammar_structures!;
    expect(rows[0]).toEqual(stale);
    expect(rows[1]?.sub_pos_codes).toEqual(["V-I"]);
  });

  it("按顺序回填同一词性的全部候选，保留初始占位 ID", () => {
    const blank = newGrammarStructure("verb");
    blank.variants[0]!.content = {
      version: 1,
      text: "",
      spans: [],
      liaisons: []
    };
    const patterns = [
      "rely on somebody",
      "rely on somebody to help",
      "rely on somebody for advice"
    ];
    const proposals = patterns.map((pattern, index) => ({
      pos: "verb",
      pattern,
      sub_pos: index === 2 ? "N-COUNT" : "V-I"
    }));
    const filled = apply(
      { ...original, grammar_structures: [blank] },
      proposals
    );

    expect(
      filled.grammar_structures?.map((row) => row.variants[0]?.content.text)
    ).toEqual(patterns);
    expect(filled.grammar_structures?.[0]?.id).toBe(blank.id);
    expect(filled.grammar_structures?.[0]?.variants[0]?.id).toBe(
      blank.variants[0]?.id
    );
    expect(filled.grammar_structures?.map((row) => row.sub_pos)).toEqual([
      "V-I",
      "V-I",
      undefined
    ]);
    expect(apply(filled, proposals)).toEqual(filled);
  });

  it("保留人工和另一方言内容，按同一结构对齐方言并去重", () => {
    const manual = newGrammarStructure("verb");
    manual.sub_pos = "V-T";
    manual.variants[0]!.content.text = "rely on evidence";
    const unrelated = newGrammarStructure("verb");
    unrelated.variants[1]!.content.text = "rely on the system";
    const matching = newGrammarStructure("verb");
    matching.variants[1]!.content.text = "rely on somebody";
    const legacy = newGrammarStructure("verb");
    legacy.variants = [
      {
        ...legacy.variants[0]!,
        locale: "en",
        content: { version: 2, text: "rely on the weather", annotations: [] }
      }
    ];
    const filled = apply(
      {
        ...original,
        grammar_structures: [manual, unrelated, matching, legacy]
      },
      [
        { pos: "verb", pattern: "rely on somebody", sub_pos: "V-I" },
        { pos: "verb", pattern: "rely on somebody for advice" },
        { pos: "verb", pattern: " rely on evidence ", sub_pos: "V-I" },
        { pos: "verb", pattern: "rely on somebody for advice" },
        { pos: "verb", pattern: "rely on the weather" },
        { pos: "noun", pattern: "out of scope" }
      ]
    );
    expect(filled.grammar_structures?.slice(0, 2)).toEqual([manual, unrelated]);
    const rows = filled.grammar_structures!;
    expect(rows[2]?.id).toBe(matching.id);
    expect(rows[2]?.sub_pos).toBe("V-I");
    expect(rows[2]?.variants.map((variant) => variant.content.text)).toEqual([
      "rely on somebody",
      "rely on somebody"
    ]);
    expect(rows[3]).toEqual(legacy);
    expect(
      rows
        .slice(4)
        .map((row) => row.variants.map((variant) => variant.content.text))
    ).toEqual([["rely on somebody for advice", ""]]);
  });

  it("采纳语法结构并补齐另一方言后关联已录入的未选释义", () => {
    const grammar = newGrammarStructure("verb");
    grammar.sub_pos = "V-I";
    grammar.variants[1]!.content.text = "rely on somebody";
    const filled = apply(
      {
        ...original,
        grammar_structures: [grammar],
        meanings: [
          {
            id: "meaning",
            part_of_speech: "verb",
            sub_pos: "V-I",
            equivalents: [],
            definitions: [
              {
                id: "english",
                locale: "en",
                text: "to depend on",
                style: "definition"
              },
              {
                id: "chinese",
                locale: "zh-Hans",
                text: "依赖",
                style: "definition",
                grammar_unbound: true
              }
            ]
          }
        ]
      },
      [{ pos: "verb", pattern: "rely on somebody", sub_pos: "V-I" }]
    );
    expect(filled.meanings[0]?.definitions).toMatchObject([
      { id: "english", grammar_structure_id: grammar.id },
      { id: "chinese", grammar_unbound: true }
    ]);
    expect(filled.meanings[0]?.definitions[1]).not.toHaveProperty(
      "grammar_structure_id"
    );
  });
});

describe("共享空白语义区间回填", () => {
  const movement = { name_en: "movement", name_zh: "运动" };
  const business = { name_en: "business", name_zh: "经营" };
  const blank = { id: "original", name_en: "", name_zh: "" };
  const manual = { ...blank, id: "manual" };

  function apply(
    groups: NextAgentResult["proposals"]["groups"],
    existing = [blank, manual]
  ) {
    return fillGeneratedDraft(
      {
        schema_version: 1,
        headword: "run",
        forms: [],
        meaning_groups: existing,
        meanings: ["one", "two"].map((id) => ({
          id,
          part_of_speech: "verb",
          meaning_group_id: blank.id,
          equivalents: [],
          definitions: []
        }))
      },
      {
        run_id: "run",
        snapshot_id: "snapshot",
        base_revision: 1,
        done: true,
        requires_human_review: true,
        sources: [],
        steps: [],
        proposals: {
          groups,
          grammar: [],
          forms: [],
          meanings: [],
          relations: [],
          examples: [],
          translations: [],
          dialect: [],
          definitions: [],
          equivalents: []
        }
      },
      partOfSpeechCatalogFixture,
      "en-GB",
      "zh-Hans",
      "editor",
      [],
      {},
      [],
      { section: "groups" }
    ).draft;
  }

  it("两个词义同名时保留共享区间 ID，草稿没有多余的待命名区间", () => {
    const draft = apply(
      [
        { meaning: 0, ...movement },
        { meaning: 1, ...movement }
      ],
      [blank]
    );
    expect(draft.meaning_groups).toEqual([{ id: blank.id, ...movement }]);
    expect(draft.meanings.map((s) => s.meaning_group_id)).toEqual([
      blank.id,
      blank.id
    ]);
  });

  it("部分推荐保留另一词义的空区间及未参与回填的手工占位", () => {
    const draft = apply([
      { meaning: 0, ...movement },
      { meaning: 1, ...movement, name_en: "" }
    ]);
    expect(draft.meaning_groups).toEqual([
      blank,
      manual,
      { id: draft.meanings[0]!.meaning_group_id, ...movement }
    ]);
    expect(draft.meanings[1]!.meaning_group_id).toBe(blank.id);
  });

  it("分到不同组时按草稿词义顺序复用原 ID", () => {
    const draft = apply([
      { meaning: 1, ...business },
      { meaning: 0, ...movement }
    ]);
    expect(draft.meanings[0]!.meaning_group_id).toBe(blank.id);
    expect(draft.meaning_groups).toEqual([
      { id: blank.id, ...movement },
      manual,
      { id: draft.meanings[1]!.meaning_group_id, ...business }
    ]);
  });

  it("保留只填了副标题的区间及其词义归属", () => {
    const withSubtitle = { ...blank, subtitle_zh: "手工备注" };
    const named = { id: "named", ...movement };
    const draft = apply(
      [
        { meaning: 0, ...movement },
        { meaning: 1, ...movement }
      ],
      [withSubtitle, named]
    );
    expect(draft.meaning_groups).toEqual([withSubtitle, named]);
    expect(draft.meanings.map((meaning) => meaning.meaning_group_id)).toEqual([
      withSubtitle.id,
      withSubtitle.id
    ]);
  });

  it("并入已有同名区间时仅移除本次腾空的占位", () => {
    const named = { id: "named", ...movement };
    const draft = apply(
      [
        { meaning: 0, ...movement },
        { meaning: 1, ...movement }
      ],
      [blank, manual, named]
    );
    expect(draft.meaning_groups).toEqual([manual, named]);
    expect(draft.meanings.map((s) => s.meaning_group_id)).toEqual([
      named.id,
      named.id
    ]);
  });
});
