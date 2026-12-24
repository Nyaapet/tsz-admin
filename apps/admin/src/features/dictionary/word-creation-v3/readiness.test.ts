import {
  lexiconEditorMessages,
  type LexiconEditorTranslation
} from "../i18n/editor";
import type {
  DraftMeaningsStepContentWritableV3,
  WordSentenceWritableV3
} from "@tsz/types";
import { partOfSpeechCatalogFixture } from "../word-creation/partOfSpeech.test.helper";
import { describe, expect, it } from "vitest";
import {
  commonFormFixture,
  formsFixture,
  ukUsFormFixture,
  UUIDS,
  uuidFromInt
} from "./fixtures";
import { buildV3ProductProgress } from "./readiness";

function sentence(id: string): WordSentenceWritableV3 {
  return {
    id,
    level: "A1",
    en_text: {
      mode: "unified",
      common: {
        id: uuidFromInt(Number.parseInt(id.slice(-4), 16) + 10_000),
        value: { version: 2, text: "A centre.", annotations: [] },
        origin: "manual"
      }
    },
    zh_text_id: uuidFromInt(Number.parseInt(id.slice(-4), 16) + 20_000),
    zh_text: { version: 2, text: "一个中心。", annotations: [] },
    zh_translations: [
      {
        id: uuidFromInt(Number.parseInt(id.slice(-4), 16) + 20_000),
        band: "adapted_creation",
        content: { version: 2, text: "一个中心。", annotations: [] }
      }
    ],
    links: []
  };
}

function meaningsFixture(): DraftMeaningsStepContentWritableV3 {
  return {
    meaning_groups: [
      { id: uuidFromInt(500), name_zh: "位置", name_en: "position" }
    ],
    pos: [
      {
        pos_id: UUIDS.pos,
        grammar_structures: [
          { id: uuidFromInt(501), variants: [] },
          { id: uuidFromInt(502), variants: [] }
        ],
        meanings: [
          {
            id: uuidFromInt(503),
            sub_pos: "countable",
            level: "A1",
            depends_on_context: false,
            definitions: [],
            sentences: [sentence(uuidFromInt(504)), sentence(uuidFromInt(505))],
            relations: []
          },
          {
            id: uuidFromInt(506),
            sub_pos: "uncountable",
            level: "B1",
            depends_on_context: false,
            definitions: [],
            sentences: [],
            relations: []
          }
        ]
      },
      {
        pos_id: UUIDS.pos_2,
        grammar_structures: [{ id: uuidFromInt(507), variants: [] }],
        meanings: [
          {
            id: uuidFromInt(508),
            sub_pos: "transitive",
            level: "A2",
            depends_on_context: false,
            definitions: [],
            sentences: [sentence(uuidFromInt(509))],
            relations: []
          }
        ]
      }
    ]
  };
}

describe("buildV3ProductProgress", () => {
  it.each(["actual_pron", "ipa", "ups"] as const)(
    "TASK#8：%s 不同的原形不能合并，恢复一致后实时合并",
    (field) => {
      const noun = commonFormFixture({ spelling: "job" });
      const verb = commonFormFixture({
        id: uuidFromInt(1100),
        spelling: "job"
      });
      const first = noun.regional_variants.common.pronunciations[0]!;
      const second = verb.regional_variants.common.pronunciations[0]!;
      first.synthesis = { alphabet: "ipa", ipa: "dʒɒb", ups: "jh aa b" };
      second.synthesis = structuredClone(first.synthesis);
      const input = {
        language: "en",
        wordId: "test",
        completedSteps: [] as const,
        forms: {
          pos: [
            ...formsFixture({ forms: [noun] }).pos,
            ...formsFixture({
              pos_id: uuidFromInt(1101),
              pos: "verb",
              forms: [verb]
            }).pos
          ]
        },
        meanings: { meaning_groups: [], pos: [] }
      };
      expect(buildV3ProductProgress(input)[2]!.count).toBe(1);
      if (field === "actual_pron") second.actual_pron = "different";
      else second.synthesis[field] = "different";
      expect(buildV3ProductProgress(input)[2]).toMatchObject({
        count: 2,
        details: [{ count: 1 }, { count: 1 }]
      });
      second.actual_pron = first.actual_pron;
      second.synthesis = structuredClone(first.synthesis);
      expect(buildV3ProductProgress(input)[2]!.count).toBe(1);
    }
  );

  it("TASK#8：空音标原形合并，填写任一音标后拆分，不合并空白派生词形", () => {
    const noun = commonFormFixture({ spelling: "job", pronunciations: [] });
    const verb = commonFormFixture({
      id: uuidFromInt(1110),
      spelling: "job",
      pronunciations: [
        {
          id: uuidFromInt(1111),
          dict_phonetic: "",
          actual_pron: "",
          synthesis: { alphabet: "ipa", ipa: "", ups: "" }
        }
      ]
    });
    const input = {
      language: "en",
      wordId: "test",
      completedSteps: [] as const,
      forms: {
        pos: [
          ...formsFixture({ forms: [noun] }).pos,
          ...formsFixture({
            pos_id: uuidFromInt(1112),
            pos: "verb",
            forms: [verb]
          }).pos
        ]
      },
      meanings: { meaning_groups: [], pos: [] }
    };
    expect(buildV3ProductProgress(input)[2]).toMatchObject({
      count: 1,
      completed: false
    });
    verb.regional_variants.common.pronunciations[0]!.actual_pron = "dʒɒb";
    expect(buildV3ProductProgress(input)[2]!.count).toBe(2);
    verb.regional_variants.common.pronunciations[0]!.actual_pron = "";
    input.forms.pos[1]!.forms.push(
      commonFormFixture({
        id: uuidFromInt(1113),
        form_type: "past_tense",
        spelling: "",
        pronunciations: []
      }),
      commonFormFixture({
        id: uuidFromInt(1114),
        form_type: "past_participle",
        spelling: "",
        pronunciations: []
      })
    );
    expect(buildV3ProductProgress(input)[2]!.count).toBe(3);
  });

  it("TASK#8：多条发音必须成组匹配，不能分别比较各字段集合", () => {
    const first = commonFormFixture({
      spelling: "job",
      pronunciations: [
        { id: uuidFromInt(1120), dict_phonetic: "a", actual_pron: "x" },
        { id: uuidFromInt(1121), dict_phonetic: "b", actual_pron: "y" }
      ]
    });
    const second = structuredClone(first);
    second.id = uuidFromInt(1122);
    second.regional_variants.common.pronunciations.reverse();
    const input = {
      language: "en",
      wordId: "test",
      completedSteps: [] as const,
      forms: formsFixture({ forms: [first, second] }),
      meanings: { meaning_groups: [], pos: [] }
    };
    expect(buildV3ProductProgress(input)[2]!.count).toBe(1);
    second.regional_variants.common.pronunciations[0]!.actual_pron = "x";
    second.regional_variants.common.pronunciations[1]!.actual_pron = "y";
    expect(buildV3ProductProgress(input)[2]!.count).toBe(2);
  });

  it("TASK#8：job 名词3种、动词6种，只合并重复原形，总数8", () => {
    const makeForm = (
      id: number,
      form_type: string,
      spelling: string,
      phonetic: string
    ) =>
      commonFormFixture({
        id: uuidFromInt(id),
        form_type,
        spelling,
        pronunciations: [
          {
            id: uuidFromInt(id + 100),
            dict_phonetic: phonetic,
            actual_pron: phonetic
          }
        ]
      });
    const noun = makeForm(1200, "base", "job", "dʒɒb");
    const nounSecond = makeForm(1201, "base", "job", "dʒɒb");
    nounSecond.regional_variants.common.pronunciations[0]!.synthesis = {
      alphabet: "ipa",
      ipa: "dʒɑːb",
      ups: ""
    };
    const input = {
      language: "en",
      wordId: "test",
      completedSteps: [] as const,
      forms: {
        pos: [
          ...formsFixture({
            forms: [noun, makeForm(1202, "plural", "jobs", "dʒɒbz"), nounSecond]
          }).pos,
          ...formsFixture({
            pos_id: uuidFromInt(1220),
            pos: "verb",
            forms: [
              makeForm(1203, "base", "job", "dʒɒb"),
              makeForm(1204, "third_person_singular", "jobs", "dʒɒbz"),
              makeForm(1205, "present_participle", "jobbing", "dʒɒbɪŋ"),
              makeForm(1206, "gerund", "jobbing", "dʒɒbɪŋ"),
              makeForm(1207, "past_tense", "jobbed", "dʒɒbd"),
              makeForm(1208, "past_participle", "jobbed", "dʒɒbd")
            ]
          }).pos
        ]
      },
      meanings: { meaning_groups: [], pos: [] }
    };
    expect(buildV3ProductProgress(input)[2]).toMatchObject({
      count: 8,
      details: [{ count: 3 }, { count: 6 }]
    });
    // 第二个名词原形恢复全部音标一致时，才应合并为7。
    delete nounSecond.regional_variants.common.pronunciations[0]!.synthesis;
    expect(buildV3ProductProgress(input)[2]).toMatchObject({
      count: 7,
      details: [{ count: 2 }, { count: 6 }]
    });
  });

  it("截图规则：原形计入，跨词性同拼写同音标合并，不同音标分别计数", () => {
    const noun = commonFormFixture({ spelling: "job" });
    const plural = commonFormFixture({
      id: uuidFromInt(980),
      form_type: "plural",
      spelling: "jobs"
    });
    const verb = commonFormFixture({ id: uuidFromInt(981), spelling: "job" });
    const input = {
      language: "en",
      wordId: "test",
      completedSteps: [] as const,
      forms: {
        pos: [
          ...formsFixture({ forms: [noun, plural] }).pos,
          ...formsFixture({
            pos_id: uuidFromInt(982),
            pos: "verb",
            forms: [verb]
          }).pos
        ]
      },
      meanings: { meaning_groups: [], pos: [] }
    };
    expect(buildV3ProductProgress(input)[2]).toMatchObject({
      count: 2,
      details: [{ count: 2 }, { count: 1 }]
    });
    verb.regional_variants.common.pronunciations = [
      {
        ...verb.regional_variants.common.pronunciations[0]!,
        dict_phonetic: "different"
      }
    ];
    expect(buildV3ProductProgress(input)[2]).toMatchObject({ count: 3 });
  });

  it.each([
    {
      name: "TASK#8：record 名词与动词同形不同音，分别计数",
      spelling: "record",
      otherSpelling: "record",
      phonetic: "ˈrekɔːd",
      otherPhonetic: "rɪˈkɔːd",
      otherType: "base" as const,
      count: 2
    },
    {
      name: "TASK#8：同音但拼写不同，不合并",
      spelling: "sale",
      otherSpelling: "sail",
      phonetic: "seɪl",
      otherPhonetic: "seɪl",
      otherType: "base" as const,
      count: 2
    },
    {
      name: "TASK#8：原形与过去式同形同音，保留不同词形类型",
      spelling: "cut",
      otherSpelling: "cut",
      phonetic: "kʌt",
      otherPhonetic: "kʌt",
      otherType: "past_tense" as const,
      count: 2
    }
  ])(
    "$name",
    ({
      spelling,
      otherSpelling,
      phonetic,
      otherPhonetic,
      otherType,
      count
    }) => {
      const first = commonFormFixture({ spelling });
      const second = commonFormFixture({
        id: uuidFromInt(996),
        spelling: otherSpelling,
        form_type: otherType
      });
      first.regional_variants.common.pronunciations[0]!.dict_phonetic =
        phonetic;
      second.regional_variants.common.pronunciations[0]!.dict_phonetic =
        otherPhonetic;
      const input = {
        language: "en",
        wordId: "test",
        completedSteps: [] as const,
        forms:
          otherType === "base"
            ? {
                pos: [
                  ...formsFixture({ forms: [first] }).pos,
                  ...formsFixture({
                    pos_id: uuidFromInt(998),
                    pos: "verb",
                    forms: [second]
                  }).pos
                ]
              }
            : formsFixture({ pos: "verb", forms: [first, second] }),
        meanings: { meaning_groups: [], pos: [] }
      };
      expect(buildV3ProductProgress(input)[2]).toMatchObject({
        count,
        details:
          otherType === "base" ? [{ count: 1 }, { count: 1 }] : [{ count }]
      });
      // 删除其中一条后，只剩原形仍计 1；不依赖保存或完成步骤状态。
      input.forms = formsFixture({ forms: [first] });
      expect(buildV3ProductProgress(input)[2]).toMatchObject({
        count: 1,
        details: [{ count: 1 }]
      });
    }
  );

  it("TASK#8：英美共用与两侧内容相同的独立变体等价，任一侧音标变化立即拆分", () => {
    const common = commonFormFixture({ spelling: "job" });
    const variant = common.regional_variants.common;
    const separate = ukUsFormFixture({
      uk: {
        spelling: variant.spelling,
        pronunciations: structuredClone(variant.pronunciations)
      },
      us: {
        spelling: variant.spelling,
        pronunciations: structuredClone(variant.pronunciations)
      }
    });
    const input = {
      language: "en",
      wordId: "test",
      completedSteps: [] as const,
      forms: {
        pos: [
          ...formsFixture({ forms: [common] }).pos,
          ...formsFixture({
            pos_id: uuidFromInt(997),
            pos: "verb",
            forms: [separate]
          }).pos
        ]
      },
      meanings: { meaning_groups: [], pos: [] }
    };
    expect(buildV3ProductProgress(input)[2]).toMatchObject({
      count: 1,
      details: [{ count: 1 }, { count: 1 }]
    });
    separate.regional_variants.us.pronunciations[0]!.dict_phonetic =
      "different";
    expect(buildV3ProductProgress(input)[2]).toMatchObject({
      count: 2,
      details: [{ count: 1 }, { count: 1 }]
    });
  });

  it("英美各侧和多条音标全部匹配才合并，音标顺序不影响判断", () => {
    const first = ukUsFormFixture({ id: uuidFromInt(950) });
    const second = structuredClone(first);
    second.id = uuidFromInt(951);
    const input = {
      language: "en",
      wordId: "test",
      completedSteps: [] as const,
      forms: formsFixture({ forms: [first, second] }),
      meanings: { meaning_groups: [], pos: [] }
    };
    first.regional_variants.uk.pronunciations.push({
      ...first.regional_variants.uk.pronunciations[0]!,
      id: uuidFromInt(952),
      dict_phonetic: "another"
    });
    second.regional_variants.uk.pronunciations = [
      ...first.regional_variants.uk.pronunciations
    ].reverse();
    expect(buildV3ProductProgress(input)[2]!.count).toBe(1);
    second.regional_variants.us.spelling = "different";
    expect(buildV3ProductProgress(input)[2]!.count).toBe(2);
    second.regional_variants.us.spelling = first.regional_variants.us.spelling;
    second.regional_variants.us.pronunciations[0]!.dict_phonetic = "different";
    expect(buildV3ProductProgress(input)[2]!.count).toBe(2);
  });

  it("同一变化类型的全部行完整才计为完成，重复行和共享组不重复计数", () => {
    const first = commonFormFixture({ form_type: "plural" });
    const second = commonFormFixture({
      id: uuidFromInt(990),
      form_type: "plural",
      pronunciations: [
        {
          id: uuidFromInt(991),
          dict_phonetic: "",
          actual_pron: "",
          style: "normal"
        }
      ]
    });
    const input = {
      language: "en",
      wordId: "test",
      completedSteps: [] as const,
      forms: formsFixture({ forms: [first, second] }),
      meanings: { meaning_groups: [], pos: [] }
    };
    expect(buildV3ProductProgress(input)[2]).toMatchObject({
      count: 2,
      completed: false,
      details: [{ count: 2 }]
    });
    second.regional_variants.common.pronunciations =
      first.regional_variants.common.pronunciations;
    expect(buildV3ProductProgress(input)[2]).toMatchObject({
      count: 1,
      completed: true
    });
    second.regional_variants.common.spelling = " ";
    expect(buildV3ProductProgress(input)[2]).toMatchObject({
      count: 2,
      completed: false
    });
  });

  it("完整词形之外有空组时未完成，计数仍只含真实词形", () => {
    const forms = formsFixture();
    const input = {
      language: "en",
      wordId: "word-1",
      completedSteps: ["forms"] as const,
      forms,
      meanings: { meaning_groups: [], pos: [] },
      partOfSpeechCatalog: partOfSpeechCatalogFixture.items
    };
    expect(buildV3ProductProgress(input)[2]).toMatchObject({
      count: 1,
      completed: true,
      details: [{ count: 1 }]
    });
    forms.pos[0]!.form_groups.push({
      ...structuredClone(forms.pos[0]!.form_groups[0]!),
      id: uuidFromInt(995),
      members: []
    });
    expect(buildV3ProductProgress(input)[2]).toMatchObject({
      count: 1,
      completed: false,
      details: [{ count: 1 }]
    });
  });

  it("已有草稿缺少目录类型时只统计实际词形，不降低完成度", () => {
    const forms = formsFixture();
    const input = {
      language: "en",
      wordId: "word-1",
      completedSteps: ["forms"] as const,
      forms,
      meanings: { meaning_groups: [], pos: [] },
      partOfSpeechCatalog: partOfSpeechCatalogFixture.items
    };
    expect(buildV3ProductProgress(input)[2]).toMatchObject({
      count: 1,
      completed: true,
      details: [{ count: 1 }]
    });
  });

  it("returns the fixed seven product rows for an empty native draft", () => {
    const rows = buildV3ProductProgress({
      language: "en",
      wordId: "word-1",
      completedSteps: ["basics"],
      forms: { pos: [] },
      meanings: { meaning_groups: [], pos: [] }
    });

    expect(rows.map(({ key, label }) => [key, label])).toEqual([
      ["dialect", "语言识别"],
      ["parts_of_speech", "基本词性"],
      ["forms", "词形变化"],
      ["meaning_groups", "语义区间"],
      ["grammar_structures", "语法结构"],
      ["meanings", "多维词义"],
      ["sentences", "多维例句"]
    ]);
    expect(rows.map((row) => row.index)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(rows.slice(1).map((row) => row.count)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(rows[0]).toMatchObject({ completed: true, value: "完成" });
  });

  it("各词性包含原形明细，总数跨词性合并相同词形", () => {
    const base = commonFormFixture();
    const plural = commonFormFixture({
      id: UUIDS.form_2,
      form_type: "plural",
      spelling: "centres"
    });
    const comparative = commonFormFixture({
      id: uuidFromInt(601),
      form_type: "comparative",
      spelling: "more central"
    });
    const first = formsFixture({
      forms: [base, plural],
      groups: [
        {
          id: UUIDS.group,
          is_regular: true,
          members: [
            { id: UUIDS.membership, form_id: base.id },
            { id: UUIDS.membership_2, form_id: plural.id }
          ]
        },
        {
          id: UUIDS.group_2,
          is_regular: false,
          members: [{ id: UUIDS.membership_3, form_id: plural.id }]
        }
      ]
    });
    const second = formsFixture({
      pos_id: UUIDS.pos_2,
      pos: "adjective",
      forms: [commonFormFixture({ id: uuidFromInt(602) }), comparative]
    }).pos[0]!;
    const rows = buildV3ProductProgress({
      language: "en",
      wordId: "word-1",
      completedSteps: ["basics", "forms"],
      forms: { pos: [...first.pos, second] },
      meanings: { meaning_groups: [], pos: [] }
    });

    expect(rows[1]).toMatchObject({ count: 2, completed: true });
    expect(rows[2]).toMatchObject({ count: 3, completed: true });
    expect(rows[1]!.details.map((item) => item.label)).toEqual([
      "名词",
      "形容词"
    ]);
    expect(rows[2]!.details.map((item) => item.count)).toEqual([2, 2]);
  });

  it("counts meaning groups, grammar, meaning, and nested sentence nodes across POS", () => {
    const rows = buildV3ProductProgress({
      language: "en",
      wordId: "word-1",
      completedSteps: ["basics", "forms"],
      forms: formsFixture(),
      meanings: meaningsFixture()
    });

    expect(rows.slice(3).map((row) => row.count)).toEqual([1, 3, 3, 3]);
  });

  it("keeps ungrouped regional derived forms countable", () => {
    const derived = ukUsFormFixture({
      id: uuidFromInt(701),
      form_type: "plural"
    });
    const meanings = meaningsFixture();
    meanings.pos[0]!.meanings[0]!.definitions = [
      {
        id: uuidFromInt(702),
        level: "A1",
        definition_mode: "en_definition",
        content: {
          mode: "unified",
          common: {
            id: uuidFromInt(703),
            origin: "manual",
            value: { version: 2, text: "centre", annotations: [] }
          }
        }
      }
    ];
    meanings.pos[0]!.meanings[0]!.sentences[0]!.en_text = {
      mode: "distinguish",
      source_dialect: "uk",
      uk: {
        state: "ready",
        variant: {
          id: uuidFromInt(704),
          origin: "manual",
          value: { version: 2, text: "A centre.", annotations: [] }
        }
      },
      us: {
        state: "ready",
        variant: {
          id: uuidFromInt(705),
          origin: "manual",
          value: { version: 2, text: "A center.", annotations: [] }
        }
      }
    };
    const rows = buildV3ProductProgress({
      language: "en",
      wordId: "word-1",
      completedSteps: ["basics"],
      forms: formsFixture({
        forms: [commonFormFixture(), derived],
        groups: []
      }),
      meanings
    });

    expect(rows[2]).toMatchObject({ count: 2 });
  });
});

describe("实时摘要明细", () => {
  it("语义区间跨词性统计词义，归属调整和删除后重新计算，空区间为零", () => {
    const meanings = meaningsFixture();
    const groupId = meanings.meaning_groups[0]!.id;
    meanings.meaning_groups.push({
      id: "empty",
      name_zh: "空区间",
      name_en: ""
    });
    meanings.pos[0]!.meanings[0]!.meaning_group_id = groupId;
    meanings.pos[1]!.meanings[0]!.meaning_group_id = groupId;
    const summary = () =>
      buildV3ProductProgress({
        wordId: "word",
        language: "en",
        completedSteps: [],
        forms: formsFixture(),
        meanings
      })[3]!;
    expect(summary().count).toBe(2);
    expect(summary().details.map((item) => item.count)).toEqual([2, 0]);
    meanings.pos[0]!.meanings[1]!.meaning_group_id = groupId;
    expect(summary().details.map((item) => item.count)).toEqual([3, 0]);
    meanings.pos[1]!.meanings[0]!.meaning_group_id = "empty";
    expect(summary().details.map((item) => item.count)).toEqual([2, 1]);
    meanings.pos[0]!.meanings.pop();
    expect(summary().details.map((item) => item.count)).toEqual([1, 1]);
  });

  it("分组真实文本和数量，英美变体与多档译文不重复计数", () => {
    const forms = {
      pos: [
        ...formsFixture().pos,
        ...formsFixture({ pos_id: UUIDS.pos_2, pos: "verb" }).pos
      ]
    };
    const meanings = meaningsFixture();
    meanings.meaning_groups.push({
      id: "empty-group",
      name_zh: " ",
      name_en: " "
    });
    meanings.pos[0]!.grammar_structures[0]!.variants = [
      {
        id: "uk",
        dialect: "uk",
        content: { version: 2, text: "a centre", annotations: [] }
      },
      {
        id: "us",
        dialect: "us",
        content: { version: 2, text: "a center", annotations: [] }
      }
    ];
    const meaning = meanings.pos[0]!.meanings[0]!;
    meaning.definitions = [
      {
        id: "definition",
        level: "A1",
        definition_mode: "zh_definition",
        content_id: "zh-definition",
        content: { version: 2, text: "  真实释义  ", annotations: [] }
      }
    ];
    meaning.sentences[0]!.level = "C2";
    meaning.sentences[1]!.level = "";
    meaning.sentences[0]!.zh_translations.push({
      id: "advanced",
      band: "word_for_word",
      content: { version: 2, text: "另一译文", annotations: [] }
    });
    const before = structuredClone({ forms, meanings });
    const rows = buildV3ProductProgress({
      wordId: "word",
      language: "en",
      completedSteps: ["basics", "forms", "meanings"],
      forms,
      meanings
    });
    expect(rows[3]!.details.map((item) => item.label)).toEqual([
      "位置",
      "待填写语义区间"
    ]);
    expect(rows[3]!.details.map((item) => item.pending)).toEqual([false, true]);
    expect(rows[5]!.details[0]!.items?.map((item) => item.pending)).toEqual([
      false,
      true
    ]);
    expect(rows[4]!.count).toBe(3);
    expect(rows[4]!.details.map((item) => [item.label, item.count])).toEqual([
      ["名词", 2],
      ["动词", 1]
    ]);
    expect(rows[5]!.details[0]!.items?.map((item) => item.label)).toEqual([
      "真实释义",
      "待填写释义"
    ]);
    expect(rows[6]!.count).toBe(3);
    expect(rows[6]!.details.map((item) => [item.label, item.count])).toEqual([
      ["A1", 1],
      ["C2", 1],
      ["未分级", 1]
    ]);
    expect(
      rows[6]!.details.reduce((sum, item) => sum + (item.count ?? 0), 0)
    ).toBe(rows[6]!.count);
    expect({ forms, meanings }).toEqual(before);
    meanings.meaning_groups.reverse();
    meaning.definitions[0]!.content = {
      version: 2,
      text: "修改后的释义",
      annotations: []
    };
    const updated = buildV3ProductProgress({
      wordId: "word",
      language: "en",
      completedSteps: ["basics", "forms", "meanings"],
      forms,
      meanings,
      dirtySteps: { forms: false, meanings: true }
    });
    expect(updated[3]!.details.map((item) => item.label)).toEqual([
      "待填写语义区间",
      "位置"
    ]);
    expect(updated[5]!.details[0]!.items?.[0]!.label).toBe("修改后的释义");
    expect(updated.slice(3).every((row) => !row.completed)).toBe(true);
    expect(updated[3]!.statusDescription).toBe("编辑中，完成状态待确认");
    expect(updated[1]!.completed).toBe(true);
  });

  it("英美判断按变化组：同词性只要有一组区分英美就显示 BrE / AmE", () => {
    const forms = formsFixture({
      forms: [commonFormFixture(), ukUsFormFixture()],
      groups: [
        {
          id: UUIDS.group,
          is_regular: true,
          dialect_rules: { spelling_mode: "unified", phonetic_mode: "unified" },
          members: [{ id: UUIDS.membership, form_id: UUIDS.form }]
        },
        {
          id: UUIDS.group_2,
          is_regular: true,
          scope: "dedicated",
          dialect_rules: {
            spelling_mode: "unified",
            phonetic_mode: "distinguish"
          },
          members: [{ id: UUIDS.membership_2, form_id: UUIDS.form_2 }]
        }
      ]
    });
    const dialectKeys = (content: typeof forms) =>
      buildV3ProductProgress({
        wordId: "word",
        language: "en",
        completedSteps: ["basics"] as const,
        forms: content,
        meanings: { meaning_groups: [], pos: [] }
      })[0]!.details.map((item) => item.key);
    expect(dialectKeys(forms)).toEqual(["language", "uk", "us"]);

    const unified = structuredClone(forms);
    unified.pos[0]!.form_groups[1]!.dialect_rules = {
      spelling_mode: "unified",
      phonetic_mode: "unified"
    };
    expect(dialectKeys(unified)).toEqual(["language", "common"]);
  });

  it("通用显示子行，实时类型与目录名称来自输入，未知语言不完成", () => {
    const forms = formsFixture();
    const input = {
      wordId: "word",
      language: "en",
      completedSteps: ["basics", "forms"] as const,
      forms,
      meanings: { meaning_groups: [], pos: [] },
      issues: []
    };
    expect(buildV3ProductProgress(input)[0]!.details).toEqual([
      { key: "language", label: "英语 English" },
      { key: "common", label: "英美通用", dialect: "common" }
    ]);
    forms.pos[0]!.form_groups[0]!.dialect_rules.phonetic_mode = "distinguish";
    const rows = buildV3ProductProgress({
      ...input,
      dirtySteps: { forms: true, meanings: false },
      partOfSpeechCatalog: [
        {
          id: "catalog",
          kind: "word",
          code: "noun",
          name_zh: "配置名词",
          name_en: "Noun",
          abbreviation: "n.",
          short_name_zh: "配置名词",
          full_name_en: "noun",
          sort_order: 1,
          sub_parts_extensible: true,
          sub_parts: []
        }
      ]
    });
    expect(rows[0]!.details.map((item) => item.label)).toEqual([
      "英语 English",
      "BrE",
      "AmE"
    ]);
    expect(rows[1]!.details[0]!.label).toBe("配置名词");
    expect(rows[1]!.completed).toBe(false);
    expect(
      buildV3ProductProgress({ ...input, language: "xx" })[0]
    ).toMatchObject({ completed: false, value: "未完成" });
    const orphan = buildV3ProductProgress({
      ...input,
      forms: { pos: [] },
      meanings: meaningsFixture(),
      completedSteps: ["basics", "meanings"]
    });
    expect(orphan[5]!.details.map((item) => item.label)).toEqual([
      "未识别词性",
      "未识别词性"
    ]);
    expect(orphan[5]!.count).toBe(3);
    expect(orphan[5]!.completed).toBe(false);
  });
});

it("进度翻译只影响显示，保留业务标识、计数、完成状态与输入", () => {
  const input = {
    wordId: "raw-entry",
    language: "en",
    completedSteps: ["basics", "forms", "meanings"] as const,
    forms: formsFixture(),
    meanings: meaningsFixture(),
    partOfSpeechCatalog: partOfSpeechCatalogFixture.items
  };
  const before = JSON.stringify(input);
  const zh = buildV3ProductProgress(input);
  const t: LexiconEditorTranslation = (key, values) =>
    lexiconEditorMessages[key][2].replace(/{{(\w+)}}/g, (_, name: string) =>
      String(values?.[name] ?? "")
    );
  const en = buildV3ProductProgress(input, t, "en-GB");
  const flags = (rows: ReturnType<typeof buildV3ProductProgress>) =>
    rows.map(({ key, step, completed, count, details }) => ({
      key,
      step,
      completed,
      count,
      details: details.map(({ key, count, pending, dialect, items }) => ({
        key,
        count,
        pending,
        dialect,
        items: items?.map(({ key, pending }) => ({ key, pending }))
      }))
    }));
  expect(flags(en)).toEqual(flags(zh));
  expect(en[0]!.label).not.toEqual(zh[0]!.label);
  expect(JSON.stringify(input)).toBe(before);
});
