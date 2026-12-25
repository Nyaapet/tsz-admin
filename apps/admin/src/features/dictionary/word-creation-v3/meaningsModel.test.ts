import type {
  AudioAssetV3,
  DraftFormsStepContentV3,
  DraftMeaningsStepContentV3,
  EnglishTextV3,
  WordMeaningV3
} from "@tsz/types";
import { describe, expect, it, vi } from "vitest";
import { newWordNodeId } from "../word-model/primitives";
import {
  UUIDS,
  commonFormFixture,
  formsFixture,
  ukUsFormFixture
} from "./fixtures";
import {
  countFormGroupBindings,
  boundFormGroupIds,
  setFormGroupBindings,
  formGroupBindingPatches,
  formGroupBindingsChanged,
  syncFormGroupBindings,
  dropEmptySentenceTranslations,
  formGroupLabel,
  meaningsRequireFormsSave,
  spellingModeForPos,
  editableEnglishText,
  newSentenceTranslations,
  prepareTextLinksForSave,
  ensureV3MeaningsForForms,
  grammarMergeRequiresChoice,
  mergeGrammarVariants,
  fillDefaultMeaningGroups,
  DEFAULT_MEANING_GROUP_SLOTS,
  relationDisplaySnapshots,
  sentenceTranslationsV3,
  replaceRichText,
  stripBlankRelations,
  stripMeaningComponentUsages,
  toWritableMeanings
} from "./meaningsModel";

it("语法结构词形关联在保存回显时深拷贝保留，不绑定释义", () => {
  const canonical = structuredClone(meaningsCanonicalFixture);
  const variant = canonical.pos[0]!.grammar_structures[0]!.variants[0]!;
  variant.form_links = [
    {
      id: "link",
      source_segments: [{ start: 0, end: 4, surface: "used" }],
      target_word_id: "word",
      target_pos_id: "pos",
      target_form_id: "form",
      target_variant_id: "variant",
      target_dialect: "common"
    }
  ];
  const writable = toWritableMeanings(canonical);
  const saved = writable.pos[0]!.grammar_structures[0]!.variants[0]!;
  expect(saved.form_links).toEqual(variant.form_links);
  expect(saved.form_links).not.toBe(variant.form_links);
});

const audioAsset = (
  id: string,
  locale: AudioAssetV3["locale"]
): AudioAssetV3 => ({
  id,
  locale,
  gender: "female",
  content_type: "audio/mpeg",
  size_bytes: 3,
  original_name: `${id}.mp3`,
  created_at: "2026-09-06T00:00:00Z"
});

const meaningsCanonicalFixture: DraftMeaningsStepContentV3 = {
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
          frequency: "high",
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
              links: [
                { word_id: "entry-1", meaning_id: "meaning-1", role: "head" }
              ],
              associations: [
                {
                  id: "association-read-only",
                  association_schema_version: 3,
                  source_dialect: "common",
                  source_segments: [{ start: 4, end: 10, surface: "center" }],
                  target_word_id: "target-entry",
                  target_meaning_id: "target-meaning",
                  target_form_slot_id: "legacy-slot",
                  state: "linked",
                  target_component_usages: [],
                  origin: "auto",
                  target_headword: "center",
                  target_gloss: "中心",
                  resolved_pos: "noun",
                  resolved_form_type: "base"
                }
              ],
              associations_state: "resolved"
            }
          ],
          relations: [
            {
              id: "relation-1",
              relation: "synonym",
              target_word_id: "target-entry",
              target_meaning_id: "target-meaning",
              target_headword: "middle",
              target_gloss: "中部",
              score: "0.8"
            }
          ]
        }
      ]
    }
  ]
};

it("英文释义和例句的精确读法在草稿转换中深拷贝保留", () => {
  const canonical = structuredClone(meaningsCanonicalFixture);
  const variant = canonical.pos[0]!.meanings[0]!.sentences[0]!.en_text;
  if (variant.mode !== "unified") throw new Error("expected common");
  variant.common.reading_links = [
    {
      id: "reading",
      source_segments: [{ start: 4, end: 8, surface: "city" }],
      target_word_id: "word",
      target_pos_id: "pos",
      target_form_id: "form",
      target_variant_id: "variant",
      target_dialect: "common"
    }
  ];
  canonical.pos[0]!.meanings[0]!.definitions.push({
    id: "english",
    level: "A1",
    definition_mode: "en_definition",
    content: variant
  });
  const writable = toWritableMeanings(canonical);
  const sentence = writable.pos[0]!.meanings[0]!.sentences[0]!.en_text;
  const definition = writable.pos[0]!.meanings[0]!.definitions.at(-1)!;
  if (
    sentence.mode !== "unified" ||
    definition.definition_mode !== "en_definition" ||
    definition.content.mode !== "unified"
  )
    throw new Error("expected common");
  expect(sentence.common.reading_links).toEqual(variant.common.reading_links);
  expect(definition.content.common.reading_links).toEqual(
    variant.common.reading_links
  );
  expect(sentence.common.reading_links).not.toBe(variant.common.reading_links);
});

it("语义区间英文富文本和发音配置在编辑转换中保留且不共享引用", () => {
  const canonical = structuredClone(meaningsCanonicalFixture);
  canonical.meaning_groups[0]!.name_en_rich = {
    version: 2,
    text: "Core",
    annotations: [{ type: "emphasis", start: 0, end: 4, level: "core" }]
  };
  canonical.meaning_groups[0]!.voice_profile = {
    voices: [{ voice_id: "sonia", enabled: true, rate_percent: 10 }]
  };
  const writable = toWritableMeanings(canonical);
  expect(writable.meaning_groups[0]).toEqual(canonical.meaning_groups[0]);
  expect(writable.meaning_groups[0]!.name_en_rich).not.toBe(
    canonical.meaning_groups[0]!.name_en_rich
  );
  expect(writable.meaning_groups[0]!.voice_profile).not.toBe(
    canonical.meaning_groups[0]!.voice_profile
  );
});

describe("V3 meanings writable model", () => {
  it("词义仅在新增词性或未保存的专用组上依赖词形保存", () => {
    const forms = formsFixture({ pos_id: "pos-1" });
    const word = { id: "word-1", forms };
    const content = toWritableMeanings(meaningsCanonicalFixture);
    expect(meaningsRequireFormsSave(word, content, word.forms)).toBe(false);
    content.pos[0]!.meanings[0]!.form_group_ids = ["new-dedicated-group"];
    expect(meaningsRequireFormsSave(word, content, word.forms)).toBe(true);
    forms.pos[0]!.form_groups.push({
      ...structuredClone(forms.pos[0]!.form_groups[0]!),
      id: "new-dedicated-group",
      scope: "dedicated"
    });
    expect(meaningsRequireFormsSave(word, content, word.forms)).toBe(false);
    content.pos[0]!.pos_id = "new-pos";
    expect(meaningsRequireFormsSave(word, content, word.forms)).toBe(true);
  });

  it("本词条草稿的语法读法关联保留词形确认，已发布版和其他词条不受影响", () => {
    const word = { id: "word-1", forms: formsFixture({ pos_id: "pos-1" }) };
    const content = toWritableMeanings(meaningsCanonicalFixture);
    const variant = content.pos[0]!.grammar_structures[0]!.variants[0]!;
    const draftForms = structuredClone(word.forms);
    const form = draftForms.pos[0]!.forms[0]!;
    if (form.regional_variants.mode !== "common") throw new Error("fixture");
    form.regional_variants.common.spelling = "edited";
    const link = {
      id: "reading-link",
      source_segments: [{ start: 0, end: 1, surface: "a" }],
      target_word_id: word.id,
      target_pos_id: "pos-1",
      target_form_id: form.id,
      target_variant_id: "variant-1",
      target_dialect: "common" as const
    };
    variant.form_links = [link];
    expect(meaningsRequireFormsSave(word, content, word.forms)).toBe(false);
    expect(meaningsRequireFormsSave(word, content, draftForms)).toBe(true);
    variant.form_links = [{ ...link, target_publication_id: "published" }];
    expect(meaningsRequireFormsSave(word, content, draftForms)).toBe(false);
    variant.form_links = [{ ...link, target_word_id: "another-word" }];
    expect(meaningsRequireFormsSave(word, content, draftForms)).toBe(false);
    variant.form_links = [];
    const text = content.pos[0]!.meanings[0]!.sentences[0]!.en_text;
    if (text.mode !== "unified") throw new Error("fixture");
    text.common.reading_links = [link];
    expect(meaningsRequireFormsSave(word, content, draftForms)).toBe(true);
    text.common.reading_links = [];
    text.common.text_links = [
      {
        ...link,
        target_base_form_id: form.id,
        target_meaning_id: "meaning-1"
      }
    ];
    expect(meaningsRequireFormsSave(word, content, draftForms)).toBe(true);
  });

  it("删改或排序共享词性时先保存词形，避免回显恢复旧词性", () => {
    const forms = formsFixture({ pos_id: "pos-1" });
    forms.pos.push(formsFixture({ pos_id: "pos-2", pos: "verb" }).pos[0]!);
    const word = { id: "word-1", forms };
    const content = toWritableMeanings(meaningsCanonicalFixture);
    expect(meaningsRequireFormsSave(word, content, forms)).toBe(false);
    const removed = { pos: [forms.pos[0]!] };
    expect(meaningsRequireFormsSave(word, content, removed)).toBe(true);
    const reordered = { pos: [...forms.pos].reverse() };
    expect(meaningsRequireFormsSave(word, content, reordered)).toBe(true);
  });

  it("initializes native V3 POS templates sharing one word-level meaning group", () => {
    let nextId = 0;
    const idFactory = vi.fn(() => `new-node-${++nextId}`);
    const first = formsFixture({ pos_id: "pos-1" }).pos[0]!;
    const second = formsFixture({ pos_id: "pos-2", pos: "verb" }).pos[0]!;
    const forms: DraftFormsStepContentV3 = { pos: [first, second] };

    const result = ensureV3MeaningsForForms(
      "word-1",
      forms,
      { meaning_groups: [], pos: [] },
      idFactory
    );

    expect(result.meaning_groups).toEqual([
      { id: "new-node-1", name_zh: "", name_en: "" }
    ]);
    expect(result.pos.map((pos) => pos.pos_id)).toEqual(["pos-1", "pos-2"]);
    for (const pos of result.pos) {
      expect(pos.grammar_structures).toEqual([
        {
          id: expect.any(String),
          variants: [
            {
              id: expect.any(String),
              dialect: "common",
              content: { version: 2, text: "", annotations: [] }
            }
          ]
        }
      ]);
      expect(pos.meanings).toHaveLength(1);
      const meaning = pos.meanings[0]!;
      expect(meaning).toMatchObject({
        id: expect.any(String),
        sub_pos: "",
        level: "A1",
        meaning_group_id: result.meaning_groups[0]!.id,
        depends_on_context: false,
        relations: []
      });
      // 自动播种的词义按 A1 的默认计划铺四行释义位。
      expect(
        meaning.definitions.map((definition) => [
          definition.definition_mode,
          definition.level
        ])
      ).toEqual([
        ["zh_definition", "A1"],
        ["en_definition", "A2"],
        ["zh_definition", "A2"],
        ["en_definition", "B1"]
      ]);
      expect(meaning.definitions[0]).toEqual({
        id: expect.any(String),
        level: "A1",
        definition_mode: "zh_definition",
        content_id: expect.any(String),
        content: { version: 2, text: "", annotations: [] }
      });
      expect(meaning.sentences).toEqual([]);
    }
    expect(
      new Set(idFactory.mock.results.map((entry) => entry.value)).size
    ).toBe(idFactory.mock.calls.length);
  });

  it("preserves every existing meanings node and only appends missing POS templates", () => {
    let nextId = 0;
    const idFactory = vi.fn(() => `missing-node-${++nextId}`);
    const existing = toWritableMeanings(meaningsCanonicalFixture);
    const existingJson = JSON.stringify(existing);
    const existingPos = existing.pos[0]!;
    const forms: DraftFormsStepContentV3 = {
      pos: [
        formsFixture({ pos_id: "pos-1" }).pos[0]!,
        formsFixture({ pos_id: "pos-2", pos: "verb" }).pos[0]!
      ]
    };

    const result = ensureV3MeaningsForForms(
      "entry-1",
      forms,
      existing,
      idFactory
    );

    expect(result).not.toBe(existing);
    expect(result.meaning_groups).toBe(existing.meaning_groups);
    expect(result.meaning_groups).toHaveLength(1);
    expect(result.pos[0]).toBe(existingPos);
    expect(JSON.stringify(existing)).toBe(existingJson);
    expect(result.pos.map((pos) => pos.pos_id)).toEqual(["pos-1", "pos-2"]);
    expect(result.pos[1]!.meanings[0]!.sentences).toEqual([]);
    expect(result.pos[1]!.meanings[0]!.meaning_group_id).toBe(
      result.meaning_groups[0]!.id
    );
    expect(result.pos[1]!.meanings[0]!.meaning_group_id).toBe(
      result.pos[0]!.meanings[0]!.meaning_group_id
    );
  });

  it("is idempotent and does not spend new UUIDs after the first initialization", () => {
    let nextId = 0;
    const idFactory = vi.fn(() => `stable-node-${++nextId}`);
    const forms = formsFixture({ pos_id: "pos-1" });
    const first = ensureV3MeaningsForForms(
      "word-1",
      forms,
      { meaning_groups: [], pos: [] },
      idFactory
    );
    const callCount = idFactory.mock.calls.length;
    const firstJson = JSON.stringify(first);

    const second = ensureV3MeaningsForForms("word-1", forms, first, idFactory);

    expect(second).toBe(first);
    expect(JSON.stringify(second)).toBe(firstJson);
    expect(idFactory).toHaveBeenCalledTimes(callCount);
  });

  it("restores a missing referenced group with the same UUID when every forms POS already has meanings", () => {
    const existing = toWritableMeanings(meaningsCanonicalFixture);
    existing.meaning_groups = [];
    const existingPos = existing.pos;
    const idFactory = vi.fn(() => "new-default-group");

    const result = ensureV3MeaningsForForms(
      "entry-1",
      formsFixture({ pos_id: "pos-1" }),
      existing,
      idFactory
    );

    expect(result.meaning_groups).toEqual([
      { id: "meaning-group-1", name_zh: "", name_en: "" }
    ]);
    expect(result.pos).toBe(existingPos);
    expect(idFactory).not.toHaveBeenCalled();
  });

  it("keeps a cross-POS shared group intact without cloning", () => {
    const existing = toWritableMeanings(meaningsCanonicalFixture);
    const secondPos = structuredClone(existing.pos[0]!);
    secondPos.pos_id = "pos-2";
    secondPos.meanings[0]!.id = "meaning-2";
    secondPos.meanings[0]!.definitions[0]!.id = "definition-2";
    secondPos.meanings[0]!.sentences[0]!.id = "sentence-2";
    existing.pos.push(secondPos);
    const before = structuredClone(existing);
    const idFactory = vi.fn(() => "never-used");
    const forms: DraftFormsStepContentV3 = {
      pos: [
        formsFixture({ pos_id: "pos-1" }).pos[0]!,
        formsFixture({ pos_id: "pos-2", pos: "verb" }).pos[0]!
      ]
    };

    const result = ensureV3MeaningsForForms(
      "entry-1",
      forms,
      existing,
      idFactory
    );

    expect(result).toBe(existing);
    expect(result.pos[0]!.meanings[0]!.meaning_group_id).toBe(
      "meaning-group-1"
    );
    expect(result.pos[1]!.meanings[0]!.meaning_group_id).toBe(
      "meaning-group-1"
    );
    expect(existing).toEqual(before);
    expect(idFactory).not.toHaveBeenCalled();
  });

  it("distinguish 词性把存量单条 common 语法结构拆成英美双条并保持幂等", () => {
    const existing = toWritableMeanings(meaningsCanonicalFixture);
    let nextId = 0;
    const idFactory = vi.fn(() => `split-variant-${++nextId}`);
    const forms = formsFixture({
      pos_id: "pos-1",
      dialect_rules: {
        spelling_mode: "distinguish",
        phonetic_mode: "distinguish"
      }
    });

    const result = ensureV3MeaningsForForms(
      "entry-1",
      forms,
      existing,
      idFactory
    );

    const structure = result.pos[0]!.grammar_structures[0]!;
    expect(structure.id).toBe("grammar-1");
    expect(structure.variants.map((variant) => variant.dialect)).toEqual([
      "uk",
      "us"
    ]);
    expect(structure.variants.map((variant) => variant.id)).toEqual([
      "split-variant-1",
      "split-variant-2"
    ]);
    for (const variant of structure.variants) {
      expect(variant.content).toEqual({
        version: 2,
        text: "used as a noun",
        annotations: []
      });
    }
    expect(structure.variants[0]!.content).not.toBe(
      structure.variants[1]!.content
    );

    const calls = idFactory.mock.calls.length;
    const repeated = ensureV3MeaningsForForms(
      "entry-1",
      forms,
      result,
      idFactory
    );
    expect(repeated).toBe(result);
    expect(idFactory).toHaveBeenCalledTimes(calls);
  });

  it("distinguish 词性的默认模板语法结构直接是英美双条", () => {
    let nextId = 0;
    const idFactory = vi.fn(() => `node-${++nextId}`);
    const forms = formsFixture({
      pos_id: "pos-1",
      dialect_rules: {
        spelling_mode: "distinguish",
        phonetic_mode: "distinguish"
      }
    });

    const result = ensureV3MeaningsForForms(
      "word-1",
      forms,
      { meaning_groups: [], pos: [] },
      idFactory
    );

    const variants = result.pos[0]!.grammar_structures[0]!.variants;
    expect(variants.map((variant) => variant.dialect)).toEqual(["uk", "us"]);
    expect(new Set(variants.map((variant) => variant.id)).size).toBe(2);
    expect(variants.every((variant) => variant.content.text === "")).toBe(true);
  });

  it("统一拼写保留不同的英美语法结构，空白侧仍可安全合并", () => {
    const existing = toWritableMeanings(meaningsCanonicalFixture);
    existing.pos[0]!.grammar_structures[0]!.variants = [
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
    let nextId = 0;
    const idFactory = vi.fn(() => `merged-variant-${++nextId}`);

    const result = ensureV3MeaningsForForms(
      "entry-1",
      formsFixture({ pos_id: "pos-1" }),
      existing,
      idFactory
    );

    expect(result.pos[0]!.grammar_structures[0]!.variants).toEqual(
      existing.pos[0]!.grammar_structures[0]!.variants
    );
    expect(idFactory).not.toHaveBeenCalled();

    const blankUk = toWritableMeanings(meaningsCanonicalFixture);
    blankUk.pos[0]!.grammar_structures[0]!.variants = [
      {
        id: "grammar-variant-uk",
        dialect: "uk",
        content: { version: 2, text: "  ", annotations: [] }
      },
      {
        id: "grammar-variant-us",
        dialect: "us",
        content: { version: 2, text: "a center", annotations: [] }
      }
    ];
    const fallback = ensureV3MeaningsForForms(
      "entry-1",
      formsFixture({ pos_id: "pos-1" }),
      blankUk,
      idFactory
    );
    expect(
      fallback.pos[0]!.grammar_structures[0]!.variants[0]!.content.text
    ).toBe("a center");
  });

  it.each(["uk", "us"] as const)(
    "只有 %s 侧保存了配音设置而正文全空时，自动归一仍保留该侧设置",
    (side) => {
      const existing = toWritableMeanings(meaningsCanonicalFixture);
      const grammar = existing.pos[0]!.grammar_structures[0]!;
      grammar.variants = (["uk", "us"] as const).map((dialect) => ({
        id: `empty-${dialect}`,
        dialect,
        content: { version: 2, text: "", annotations: [] },
        ...(dialect === side
          ? {
              voice_profile: {
                voices: [{ voice_id: dialect, enabled: true, rate_percent: 10 }]
              }
            }
          : {})
      }));
      const original = structuredClone(existing);
      const selected = grammar.variants.find((row) => row.dialect === side)!;
      const normalized = ensureV3MeaningsForForms(
        "entry-1",
        formsFixture({ pos_id: "pos-1" }),
        existing,
        () => "new-common"
      );
      expect(normalized.pos[0]!.grammar_structures[0]!.variants).toEqual([
        {
          id: "new-common",
          dialect: "common",
          content: selected.content,
          voice_profile: selected.voice_profile
        }
      ]);
      expect(existing).toEqual(original);
    }
  );

  it.each(["uk", "us"] as const)(
    "语法文字相同但配置不同需选择，采用 %s 时保留完整配置和新节点身份",
    (side) => {
      const existing = toWritableMeanings(meaningsCanonicalFixture);
      const grammar = existing.pos[0]!.grammar_structures[0]!;
      grammar.variants = (["uk", "us"] as const).map((dialect) => ({
        id: `variant-${dialect}`,
        dialect,
        content: { version: 2, text: "a centre", annotations: [] },
        voice_profile: {
          voices: [
            {
              voice_id: dialect,
              enabled: true,
              rate_percent: dialect === "uk" ? 0 : 10
            }
          ]
        },
        audio_assets: [
          audioAsset(`asset-${dialect}`, dialect === "uk" ? "en-GB" : "en-US")
        ]
      }));
      const before = structuredClone(grammar);
      expect(grammarMergeRequiresChoice(grammar)).toBe(true);
      const aligned = ensureV3MeaningsForForms(
        "entry-1",
        formsFixture({ pos_id: "pos-1" }),
        existing,
        () => "automatic"
      );
      expect(aligned.pos[0]!.grammar_structures[0]).toEqual(before);
      const merged = mergeGrammarVariants(grammar, side, () => "common-new-id");
      const selected = before.variants.find((row) => row.dialect === side)!;
      expect(merged.variants).toEqual([
        { ...selected, id: "common-new-id", dialect: "common" }
      ]);
      expect(merged.variants[0]!.voice_profile).not.toBe(
        selected.voice_profile
      );
      expect(merged.variants[0]!.audio_assets).not.toBe(selected.audio_assets);
      expect(grammar).toEqual(before);
    }
  );

  it("拆分复用 missingPosTemplates 里同 ID 结构的 variants，draft 与 clean 两次装配产出相同节点 ID", () => {
    const forms = formsFixture({
      pos_id: "pos-1",
      dialect_rules: {
        spelling_mode: "distinguish",
        phonetic_mode: "distinguish"
      }
    });
    const draft = ensureV3MeaningsForForms(
      "entry-1",
      forms,
      toWritableMeanings(meaningsCanonicalFixture),
      newWordNodeId
    );
    const clean = ensureV3MeaningsForForms(
      "entry-1",
      forms,
      toWritableMeanings(meaningsCanonicalFixture),
      newWordNodeId,
      draft
    );

    expect(JSON.stringify(clean)).toBe(JSON.stringify(draft));
    expect(
      clean.pos[0]!.grammar_structures[0]!.variants.map((variant) => variant.id)
    ).toEqual(
      draft.pos[0]!.grammar_structures[0]!.variants.map((variant) => variant.id)
    );
  });

  it("模板只对齐节点 ID，不把 draft 的未保存文本带进 clean 基线", () => {
    const forms = formsFixture({
      pos_id: "pos-1",
      dialect_rules: {
        spelling_mode: "distinguish",
        phonetic_mode: "distinguish"
      }
    });
    const edited = toWritableMeanings(meaningsCanonicalFixture);
    edited.pos[0]!.grammar_structures[0]!.variants[0]!.content = {
      version: 2,
      text: "edited by user",
      annotations: []
    };
    const draft = ensureV3MeaningsForForms(
      "entry-1",
      forms,
      edited,
      newWordNodeId
    );
    const clean = ensureV3MeaningsForForms(
      "entry-1",
      forms,
      toWritableMeanings(meaningsCanonicalFixture),
      newWordNodeId,
      draft
    );

    const cleanVariants = clean.pos[0]!.grammar_structures[0]!.variants;
    const draftVariants = draft.pos[0]!.grammar_structures[0]!.variants;
    expect(cleanVariants.map((variant) => variant.id)).toEqual(
      draftVariants.map((variant) => variant.id)
    );
    expect(
      cleanVariants.every(
        (variant) => variant.content.text === "used as a noun"
      )
    ).toBe(true);
    expect(
      draftVariants.every(
        (variant) => variant.content.text === "edited by user"
      )
    ).toBe(true);
    expect(JSON.stringify(clean)).not.toBe(JSON.stringify(draft));
  });

  it("与拼写模式不匹配的畸形 variants 形态原样保留，交给发布校验兜底", () => {
    const existing = toWritableMeanings(meaningsCanonicalFixture);
    existing.pos[0]!.grammar_structures[0]!.variants = [
      {
        id: "grammar-variant-1",
        dialect: "common",
        content: { version: 2, text: "a", annotations: [] }
      },
      {
        id: "grammar-variant-2",
        dialect: "common",
        content: { version: 2, text: "b", annotations: [] }
      }
    ];
    const before = structuredClone(existing);
    const idFactory = vi.fn();

    const result = ensureV3MeaningsForForms(
      "entry-1",
      formsFixture({
        pos_id: "pos-1",
        dialect_rules: {
          spelling_mode: "distinguish",
          phonetic_mode: "distinguish"
        }
      }),
      existing,
      idFactory
    );

    expect(result).toBe(existing);
    expect(existing).toEqual(before);
    expect(idFactory).not.toHaveBeenCalled();
  });

  it("prunes a removed forms POS but keeps word-level meaning groups", () => {
    const existing = toWritableMeanings(meaningsCanonicalFixture);
    const secondPos = structuredClone(existing.pos[0]!);
    secondPos.pos_id = "pos-2";
    secondPos.meanings[0]!.id = "meaning-2";
    secondPos.meanings[0]!.meaning_group_id = "meaning-group-2";
    existing.pos.push(secondPos);
    existing.meaning_groups.push({
      id: "meaning-group-2",
      name_zh: "第二词性",
      name_en: "Second"
    });
    existing.pos[0]!.meanings[0]!.sentences[0]!.links.push({
      word_id: "entry-1",
      meaning_id: "meaning-2",
      role: "context"
    });
    existing.pos[0]!.meanings[0]!.relations.push({
      id: "relation-to-removed-meaning",
      relation: "synonym",
      target_word_id: "entry-1",
      target_meaning_id: "meaning-2",
      score: "80"
    });

    const result = ensureV3MeaningsForForms(
      "entry-1",
      formsFixture({ pos_id: "pos-1" }),
      existing,
      vi.fn()
    );

    expect(result.pos).toHaveLength(1);
    expect(result.pos[0]!.pos_id).toBe("pos-1");
    expect(result.meaning_groups).toBe(existing.meaning_groups);
    expect(result.meaning_groups.map((group) => group.id)).toEqual([
      "meaning-group-1",
      "meaning-group-2"
    ]);
    expect(result.pos[0]!.meanings[0]!.sentences[0]!.links).not.toContainEqual(
      expect.objectContaining({ meaning_id: "meaning-2" })
    );
    expect(result.pos[0]!.meanings[0]!.relations).not.toContainEqual(
      expect.objectContaining({ target_meaning_id: "meaning-2" })
    );
  });

  it("深投影排除只读 association/target snapshots，保留全部 writable UUID 与顺序", () => {
    const writable = toWritableMeanings(meaningsCanonicalFixture);
    const snapshots = relationDisplaySnapshots(meaningsCanonicalFixture);
    const meaning = writable.pos[0]!.meanings[0]!;

    expect(writable.meaning_groups[0]!.id).toBe("meaning-group-1");
    expect(writable.pos[0]!.pos_id).toBe("pos-1");
    expect(meaning.id).toBe("meaning-1");
    expect(meaning.sentences[0]!.id).toBe("sentence-1");
    expect(meaning.sentences[0]).not.toHaveProperty("associations");
    expect(meaning.sentences[0]).not.toHaveProperty("associations_state");
    expect(meaning.relations[0]).not.toHaveProperty("target_headword");
    expect(meaning.relations[0]).not.toHaveProperty("target_gloss");
    expect(meaning.relations[0]).toMatchObject({
      id: "relation-1",
      target_word_id: "target-entry",
      target_meaning_id: "target-meaning"
    });
    expect(snapshots["relation-1"]).toEqual({
      headword: "middle",
      gloss: "中部"
    });
  });

  it("关联词 canonical 缺字段或混合目标时拒绝转换", () => {
    for (const malformed of [
      {},
      { target_word_id: "target-entry" },
      { target_meaning_id: "target-meaning" },
      {
        target_word_id: "target-entry",
        target_meaning_id: "target-meaning",
        pending_target_headword: "reliability"
      },
      {
        target_word_id: "target-entry",
        target_meaning_id: "target-meaning",
        pending_target_gloss: "可靠性"
      },
      {
        pending_target_headword: "reliability",
        target_status: "draft" as const
      }
    ]) {
      const canonical = structuredClone(meaningsCanonicalFixture);
      const relation = canonical.pos[0]!.meanings[0]!.relations[0]!;
      delete relation.target_word_id;
      delete relation.target_meaning_id;
      Object.assign(relation, malformed);
      expect(() => toWritableMeanings(canonical)).toThrow(
        `invalid relation target shape: ${relation.id}`
      );
    }
  });

  it("只读关系快照区分无展示值、仅词面与仅词义", () => {
    const canonical = structuredClone(meaningsCanonicalFixture);
    canonical.pos[0]!.meanings[0]!.relations = [
      {
        id: "relation-without-display",
        relation: "synonym",
        target_word_id: "target-1",
        target_meaning_id: "meaning-1",
        score: "10"
      },
      {
        id: "relation-headword-only",
        relation: "antonym",
        target_word_id: "target-2",
        target_meaning_id: "meaning-2",
        target_headword: "outside",
        score: "20"
      },
      {
        id: "relation-gloss-only",
        relation: "derivative",
        target_word_id: "target-3",
        target_meaning_id: "meaning-3",
        target_gloss: "外部词义",
        score: "30"
      }
    ];

    expect(relationDisplaySnapshots(canonical)).toEqual({
      "relation-headword-only": { headword: "outside" },
      "relation-gloss-only": { gloss: "外部词义" }
    });
  });

  it("meaning 仅归属 POS，不产生 group/form/variant ownership 字段", () => {
    const writable = toWritableMeanings(meaningsCanonicalFixture);
    expect(Object.keys(writable.pos[0]!.meanings[0]!).sort()).toEqual([
      "definitions",
      "depends_on_context",
      "frequency",
      "id",
      "level",
      "meaning_group_id",
      "relations",
      "sentences",
      "sub_pos"
    ]);
    expect(JSON.stringify(writable)).not.toMatch(
      /"(?:group_id|form_id|variant_id|membership_id)":/
    );
  });

  it("RichText 文本编辑保留版本与 annotation，EnglishText 行读取保留 text variant UUID", () => {
    const rich = {
      version: 2 as const,
      text: "before",
      annotations: [
        {
          type: "emphasis" as const,
          start: 0,
          end: 3,
          level: "strong" as const
        }
      ]
    };
    expect(replaceRichText(rich, "after")).toEqual({
      ...rich,
      text: "after"
    });

    const english =
      meaningsCanonicalFixture.pos[0]!.meanings[0]!.sentences[0]!.en_text;
    expect(editableEnglishText(english)).toEqual([
      expect.objectContaining({
        dialect: "common",
        variant_id: "sentence-en-1",
        text: "The city center is busy."
      })
    ]);
  });

  it("文本缩短时清除越界 V1 spans/liaisons，并按 Unicode 码点判断边界", () => {
    expect(
      replaceRichText(
        {
          version: 1,
          text: "A😀BC",
          spans: [
            { start: 0, end: 2, type: "bold" },
            { start: 1, end: 4, type: "blue" }
          ],
          liaisons: [0, 2]
        },
        "😀A"
      )
    ).toEqual({
      version: 1,
      text: "😀A",
      spans: [{ start: 0, end: 2, type: "bold" }],
      liaisons: [0]
    });
  });

  it("文本缩短时仅保留范围与 pause 仍在 Unicode 码点边界内的 V2 annotations", () => {
    expect(
      replaceRichText(
        {
          version: 2,
          text: "A😀BC",
          annotations: [
            { type: "emphasis", start: 0, end: 2, level: "strong" },
            { type: "liaison", start: 2, end: 4 },
            { type: "pause", at: 2, duration_ms: 200 },
            { type: "pause", at: 4, duration_ms: 200 }
          ]
        },
        "😀A"
      )
    ).toEqual({
      version: 2,
      text: "😀A",
      annotations: [
        { type: "emphasis", start: 0, end: 2, level: "strong" },
        { type: "pause", at: 2, duration_ms: 200 }
      ]
    });
  });

  it("V1/V2 offset 边界会过滤负值、零长和越界项并保留终点边界", () => {
    expect(
      replaceRichText(
        {
          version: 1,
          text: "before",
          spans: [
            { start: 0, end: 3, type: "bold" },
            { start: 1, end: 1, type: "blue" },
            { start: -1, end: -1, type: "bold" },
            { start: 0, end: 4, type: "blue" }
          ],
          liaisons: [-1, 0, 1, 2]
        },
        "abc"
      )
    ).toEqual({
      version: 1,
      text: "abc",
      spans: [{ start: 0, end: 3, type: "bold" }],
      liaisons: [0, 1]
    });

    expect(
      replaceRichText(
        {
          version: 2,
          text: "before",
          annotations: [
            { type: "pause", at: -1, duration_ms: 100 },
            { type: "pause", at: 3, duration_ms: 200 },
            { type: "pause", at: 4, duration_ms: 300 },
            { type: "liaison", start: 0, end: 3 },
            { type: "emphasis", start: 2, end: 2, level: "strong" },
            { type: "highlight", start: 0, end: 4, color: "yellow" }
          ]
        },
        "abc"
      )
    ).toEqual({
      version: 2,
      text: "abc",
      annotations: [
        { type: "pause", at: 3, duration_ms: 200 },
        { type: "liaison", start: 0, end: 3 }
      ]
    });
  });

  it("distinguish EnglishText 只暴露 ready 方言", () => {
    const ukReady: EnglishTextV3 = {
      mode: "distinguish",
      source_dialect: "uk",
      uk: {
        state: "ready",
        variant: {
          id: "uk-variant",
          origin: "manual",
          value: {
            version: 1,
            text: "centre",
            spans: [{ start: 0, end: 6, type: "blue" }],
            liaisons: [0]
          }
        }
      },
      us: { state: "missing" }
    };
    expect(editableEnglishText(ukReady)).toEqual([
      { dialect: "uk", variant_id: "uk-variant", text: "centre" }
    ]);

    const usReady: EnglishTextV3 = {
      mode: "distinguish",
      source_dialect: "us",
      uk: { state: "missing" },
      us: {
        state: "ready",
        variant: {
          id: "us-variant",
          origin: "manual",
          value: { version: 2, text: "center", annotations: [] }
        }
      }
    };
    expect(editableEnglishText(usReady)).toEqual([
      { dialect: "us", variant_id: "us-variant", text: "center" }
    ]);
  });

  it("canonical 深投影覆盖 V1、definition modes 与可选字段存在/缺失", () => {
    const canonical = structuredClone(meaningsCanonicalFixture);
    const pos = canonical.pos[0]!;
    pos.grammar_structures[0]!.variants[0]!.content = {
      version: 1,
      text: "grammar",
      spans: [{ start: 0, end: 7, type: "bold" }],
      liaisons: [0]
    };
    const meaning = pos.meanings[0]!;
    delete meaning.meaning_group_id;
    delete meaning.frequency;
    meaning.definitions.push(
      {
        id: "definition-zh-sentence",
        level: "A2",
        definition_mode: "zh_sentence",
        content_id: "zh-sentence-content",
        content: { version: 1, text: "例句", spans: [], liaisons: [] }
      },
      {
        id: "definition-en",
        level: "B1",
        definition_mode: "en_definition",
        content: {
          mode: "distinguish",
          source_dialect: "uk",
          uk: {
            state: "ready",
            variant: {
              id: "definition-uk",
              origin: "manual",
              value: { version: 2, text: "centre", annotations: [] }
            }
          },
          us: { state: "missing" }
        }
      }
    );
    meaning.sentences[0]!.en_text = {
      mode: "distinguish",
      source_dialect: "us",
      uk: { state: "missing" },
      us: {
        state: "ready",
        variant: {
          id: "sentence-us",
          origin: "manual",
          value: { version: 2, text: "center", annotations: [] }
        }
      }
    };
    meaning.relations = [
      {
        id: "relation-pending",
        relation: "synonym",
        pending_target_headword: "centre",
        pending_target_gloss: "中心点",
        target_headword: "read-only",
        target_gloss: "只读",
        score: "0"
      }
    ];

    const writable = toWritableMeanings(canonical);
    const projectedMeaning = writable.pos[0]!.meanings[0]!;
    expect(
      writable.pos[0]!.grammar_structures[0]!.variants[0]!.content
    ).toEqual({
      version: 1,
      text: "grammar",
      spans: [{ start: 0, end: 7, type: "bold" }],
      liaisons: [0]
    });
    expect(projectedMeaning).not.toHaveProperty("meaning_group_id");
    expect(projectedMeaning).not.toHaveProperty("frequency");
    expect(projectedMeaning.definitions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "definition-zh-sentence",
          definition_mode: "zh_sentence",
          content_id: "zh-sentence-content"
        }),
        expect.objectContaining({
          id: "definition-en",
          definition_mode: "en_definition",
          content: {
            mode: "distinguish",
            source_dialect: "uk",
            uk: expect.objectContaining({ state: "ready" }),
            us: { state: "missing" }
          }
        })
      ])
    );
    expect(projectedMeaning.relations[0]).toEqual({
      id: "relation-pending",
      relation: "synonym",
      pending_target_headword: "centre",
      pending_target_gloss: "中心点",
      score: "0"
    });
    expect(projectedMeaning.sentences[0]!.zh_translations).toEqual([
      {
        id: projectedMeaning.sentences[0]!.zh_text_id,
        band: "balanced_fluency",
        language: "zh",
        content: projectedMeaning.sentences[0]!.zh_text
      }
    ]);
  });
});

describe("释义级成分用词在词义投影中的往返", () => {
  const usage = {
    state: "resolved" as const,
    id: "usage-1",
    literal: "give",
    target_word_id: "entry-give",
    target_publication_id: "pub-give",
    target_pos_id: "pos-give",
    target_base_form_id: "base-give",
    target_meaning_id: "meaning-give-1",
    target_form_id: "form-give",
    target_variant_id: "variant-give",
    target_dialect: "common" as const,
    target_form_type: "base" as const,
    target_headword: "give",
    target_gloss: "给；交给"
  };

  it("toWritableMeanings 保留服务端返回的 meaning.component_usages（深拷贝）", () => {
    const canonical = structuredClone(meaningsCanonicalFixture);
    canonical.pos[0]!.meanings[0]!.component_usages = [usage];
    const writable = toWritableMeanings(canonical);
    expect(writable.pos[0]!.meanings[0]!.component_usages).toEqual([usage]);
    expect(writable.pos[0]!.meanings[0]!.component_usages![0]).not.toBe(usage);
  });

  it("toWritableMeanings 在字段缺失时不凭空生成键（旧后端 deny_unknown_fields）", () => {
    const writable = toWritableMeanings(meaningsCanonicalFixture);
    expect("component_usages" in writable.pos[0]!.meanings[0]!).toBe(false);
    const variant = writable.pos[0]!.grammar_structures[0]!.variants[0]!;
    expect("voice_profile" in variant).toBe(false);
    expect("audio_assets" in variant).toBe(false);
  });

  it("toWritableMeanings 保留语法结构变体的 voice_profile 与 audio_assets（深拷贝）", () => {
    const canonical = structuredClone(meaningsCanonicalFixture);
    const source = canonical.pos[0]!.grammar_structures[0]!.variants[0]!;
    source.voice_profile = {
      voices: [
        { voice_id: "en-GB-SoniaNeural", enabled: true, rate_percent: -10 }
      ]
    };
    source.audio_assets = [audioAsset("asset-1", "en-GB")];
    const writable = toWritableMeanings(canonical);
    const variant = writable.pos[0]!.grammar_structures[0]!.variants[0]!;
    expect(variant.voice_profile).toEqual(source.voice_profile);
    expect(variant.audio_assets).toEqual(source.audio_assets);
    expect(variant.voice_profile).not.toBe(source.voice_profile);
    expect(variant.audio_assets![0]).not.toBe(source.audio_assets[0]);
  });

  it("拼写模式切换重建变体时音频引用不丢：拆分按归属语种分侧，合并两侧拼接", () => {
    const existing = toWritableMeanings(meaningsCanonicalFixture);
    const common = existing.pos[0]!.grammar_structures[0]!.variants[0]!;
    common.voice_profile = {
      voices: [
        { voice_id: "en-GB-SoniaNeural", enabled: true, rate_percent: 0 }
      ]
    };
    common.audio_assets = [
      audioAsset("asset-uk", "en-GB"),
      audioAsset("asset-us", "en-US")
    ];
    let nextId = 0;
    const idFactory = () => `variant-${++nextId}`;

    const split = ensureV3MeaningsForForms(
      "entry-1",
      formsFixture({
        pos_id: "pos-1",
        dialect_rules: {
          spelling_mode: "distinguish",
          phonetic_mode: "distinguish"
        }
      }),
      existing,
      idFactory
    ).pos[0]!.grammar_structures[0]!.variants;
    expect(split.map((variant) => variant.dialect)).toEqual(["uk", "us"]);
    expect(split.map((variant) => variant.audio_assets)).toEqual([
      [audioAsset("asset-uk", "en-GB")],
      [audioAsset("asset-us", "en-US")]
    ]);
    expect(split.every((variant) => variant.voice_profile)).toBe(true);

    const merged = ensureV3MeaningsForForms(
      "entry-1",
      formsFixture({ pos_id: "pos-1" }),
      {
        ...existing,
        pos: [
          {
            ...existing.pos[0]!,
            grammar_structures: [{ id: "grammar-1", variants: split }]
          }
        ]
      },
      idFactory
    ).pos[0]!.grammar_structures[0]!.variants;
    expect(merged).toHaveLength(1);
    expect(merged[0]!.audio_assets!.map((asset) => asset.id)).toEqual([
      "asset-uk",
      "asset-us"
    ]);
    expect(merged[0]!.voice_profile).toEqual(common.voice_profile);
  });

  it("stripMeaningComponentUsages 整键剥除，其余内容与引用不变", () => {
    const canonical = structuredClone(meaningsCanonicalFixture);
    canonical.pos[0]!.meanings[0]!.component_usages = [usage];
    const writable = toWritableMeanings(canonical);
    const stripped = stripMeaningComponentUsages(writable);
    expect("component_usages" in stripped.pos[0]!.meanings[0]!).toBe(false);
    expect(stripped.pos[0]!.meanings[0]!.definitions).toBe(
      writable.pos[0]!.meanings[0]!.definitions
    );
    // 无字段时原样返回同一引用
    const plain = toWritableMeanings(meaningsCanonicalFixture);
    expect(stripMeaningComponentUsages(plain)).toBe(plain);
  });

  it("stripBlankRelations 只丢全空行，填了任一字段的都留下", () => {
    const writable = toWritableMeanings(meaningsCanonicalFixture);
    writable.pos[0]!.meanings[0]!.relations = [
      // 点了「添加派生词」就走的行：库里存不下，发出去会让整次保存 422
      { id: "blank", relation: "derivative", score: "0.00" },
      // 词面只有空白，等同于没填
      {
        id: "whitespace",
        relation: "derivative",
        score: "0.00",
        pending_target_headword: "   "
      },
      {
        id: "bound",
        relation: "synonym",
        score: "80.00",
        target_word_id: "word-1",
        target_meaning_id: "meaning-1"
      },
      {
        id: "text",
        relation: "antonym",
        score: "10.00",
        pending_target_headword: "job-huntird"
      },
      // 只填了词义：留给后端报「文本注释必须跟随关联词文本」，别在这吞掉输入
      {
        id: "gloss-only",
        relation: "derivative",
        score: "0.00",
        pending_target_gloss: "只填了词义"
      }
    ];
    expect(
      stripBlankRelations(writable).pos[0]!.meanings[0]!.relations.map(
        (relation) => relation.id
      )
    ).toEqual(["bound", "text", "gloss-only"]);

    // 没有空行时原样返回同一引用
    const plain = toWritableMeanings(meaningsCanonicalFixture);
    expect(stripBlankRelations(plain)).toBe(plain);
  });
});

it("正文关联和语音克隆后独立保存；去除只读快照，旧后端不接收新字段", () => {
  const input = structuredClone(meaningsCanonicalFixture);
  const sentence = input.pos[0]!.meanings[0]!.sentences[0]!;
  if (sentence.en_text.mode !== "unified") throw new Error("fixture");
  sentence.en_text.common.voice_profile = {
    voices: [{ voice_id: "en-GB-SoniaNeural", enabled: true, rate_percent: 25 }]
  };
  sentence.en_text.common.text_links = [
    {
      id: "link",
      source_segments: [{ start: 9, end: 15, surface: "center" }],
      target_word_id: "w",
      target_publication_id: "p",
      target_pos_id: "pos",
      target_base_form_id: "b",
      target_form_id: "f",
      target_variant_id: "v",
      target_meaning_id: "s",
      target_headword: "center",
      target_gloss: "中心"
    }
  ];
  input.pos[0]!.meanings[0]!.definitions.push({
    id: "d",
    level: "B1",
    definition_mode: "en_sentence",
    content: {
      mode: "distinguish",
      source_dialect: "uk",
      uk: {
        state: "ready",
        variant: { ...structuredClone(sentence.en_text.common), id: "uk" }
      },
      us: { state: "missing" }
    }
  });
  const cloned = toWritableMeanings(input);
  expect(cloned.pos[0]!.meanings[0]!.sentences[0]!.en_text).toEqual(
    sentence.en_text
  );
  const saved = prepareTextLinksForSave(cloned, true);
  const en = saved.pos[0]!.meanings[0]!.sentences[0]!.en_text;
  if (en.mode !== "unified") throw new Error("fixture");
  expect(en.common.voice_profile).toEqual(
    sentence.en_text.common.voice_profile
  );
  expect(en.common.text_links![0]).not.toHaveProperty("target_gloss");
  const definition = saved.pos[0]!.meanings[0]!.definitions[1]!;
  expect(JSON.stringify(definition)).not.toContain("target_headword");
  expect(sentence.en_text.common.text_links[0]!.target_gloss).toBe("中心");
  expect(() => prepareTextLinksForSave(cloned, false)).toThrow(
    "当前后端不支持"
  );
  const empty = structuredClone(meaningsCanonicalFixture);
  const emptyText = empty.pos[0]!.meanings[0]!.sentences[0]!.en_text;
  if (emptyText.mode !== "unified") throw new Error("fixture");
  emptyText.common.text_links = [];
  expect(
    JSON.stringify(prepareTextLinksForSave(toWritableMeanings(empty), false))
  ).not.toContain("text_links");
});

describe("例句译文的默认录入位与收尾清洗", () => {
  const withTranslations = (texts: readonly string[], aliasIndex: number) => {
    const writable = toWritableMeanings(meaningsCanonicalFixture);
    const sentence = writable.pos[0]!.meanings[0]!.sentences[0]!;
    const rows = texts.map((text, index) => ({
      id: `translation-${index + 1}`,
      band: newSentenceTranslations(() => "x")[index]!.band,
      content: { version: 2 as const, text, annotations: [] }
    }));
    sentence.zh_translations = rows;
    sentence.zh_text_id = rows[aliasIndex]!.id;
    sentence.zh_text = rows[aliasIndex]!.content;
    return writable;
  };

  it("新建例句摆出初、中、高、高四个录入位且各自独立", () => {
    let seq = 0;
    const rows = newSentenceTranslations(() => `translation-${++seq}`);

    expect(rows.map((row) => row.band)).toEqual([
      "word_for_word",
      "balanced_fluency",
      "adapted_creation",
      "adapted_creation"
    ]);
    expect(rows.every((row) => row.content.text === "")).toBe(true);
    expect(new Set(rows.map((row) => row.id)).size).toBe(4);
  });

  it("收尾提交丢掉没填的行，主译文改指向留下来的那条", () => {
    const content = withTranslations(["", "", "深层重构译文", ""], 1);

    const cleaned = dropEmptySentenceTranslations(content);

    const sentence = cleaned.pos[0]!.meanings[0]!.sentences[0]!;
    expect(sentence.zh_translations!.map((row) => row.content.text)).toEqual([
      "深层重构译文"
    ]);
    expect(sentence.zh_text_id).toBe("translation-3");
    expect(sentence.zh_text.text).toBe("深层重构译文");
  });

  it("主译文自己有内容时保持原来的指向", () => {
    const content = withTranslations(["逐字直译", "语句通顺", "", ""], 1);

    const sentence =
      dropEmptySentenceTranslations(content).pos[0]!.meanings[0]!.sentences[0]!;

    expect(sentence.zh_translations).toHaveLength(2);
    expect(sentence.zh_text_id).toBe("translation-2");
    expect(sentence.zh_text.text).toBe("语句通顺");
  });

  it("一条都没填时留下第一行，交给后端报缺译文", () => {
    const content = withTranslations(["", "", "", ""], 1);

    const sentence =
      dropEmptySentenceTranslations(content).pos[0]!.meanings[0]!.sentences[0]!;

    expect(sentence.zh_translations).toHaveLength(1);
    expect(sentence.zh_translations![0]!.band).toBe("word_for_word");
    expect(sentence.zh_text_id).toBe("translation-1");
  });
});

describe("译文语言", () => {
  const sentence = (
    translations?: { id: string; band: string; language?: string }[]
  ) => ({
    level: "A1",
    zh_text_id: "zh-alias",
    zh_text: { version: 2 as const, text: "旧译文", annotations: [] },
    ...(translations
      ? {
          zh_translations: translations.map((row) => ({
            ...row,
            band: row.band as "word_for_word",
            language: row.language as "zh" | undefined,
            content: { version: 2 as const, text: "旧译文", annotations: [] }
          }))
        }
      : {})
  });

  it("新建的四个录入位都带汉语", () => {
    let seq = 0;
    const rows = newSentenceTranslations(() => `t-${++seq}`);
    expect(rows.map((row) => row.language)).toEqual(["zh", "zh", "zh", "zh"]);
  });

  it("历史译文缺 language 时补成汉语", () => {
    // 后端 publication_from_record 原样返回历史快照，2026-09-12 之前发布的没有这个键。
    const rows = sentenceTranslationsV3(
      sentence([{ id: "t-1", band: "word_for_word" }])
    );
    expect(rows.map((row) => row.language)).toEqual(["zh"]);
  });

  it("译文为空时兜底出来的那条也带汉语", () => {
    const rows = sentenceTranslationsV3(sentence());
    expect(rows).toHaveLength(1);
    expect(rows[0]!.language).toBe("zh");
    expect(rows[0]!.id).toBe("zh-alias");
  });

  it("已有 language 原样保留，不被默认值覆盖", () => {
    const rows = sentenceTranslationsV3(
      sentence([{ id: "t-1", band: "word_for_word", language: "zh" }])
    );
    expect(rows[0]!.language).toBe("zh");
  });
});

describe("fillDefaultMeaningGroups", () => {
  const meanings = (count: number) => ({
    meaning_groups: Array.from({ length: count }, (_, index) => ({
      id: `group-${index + 1}`,
      name_zh: index === 0 ? "核心" : "",
      name_en: ""
    })),
    pos: []
  });

  it("不够默认条数就补空区间，已填的保持原样", () => {
    let seq = 0;
    const filled = fillDefaultMeaningGroups(
      meanings(1),
      () => `new-${(seq += 1)}`
    );
    expect(filled.meaning_groups).toHaveLength(DEFAULT_MEANING_GROUP_SLOTS);
    expect(filled.meaning_groups[0]).toEqual({
      id: "group-1",
      name_zh: "核心",
      name_en: ""
    });
    expect(filled.meaning_groups.slice(1).map((group) => group.id)).toEqual([
      "new-1",
      "new-2",
      "new-3",
      "new-4"
    ]);
    expect(
      filled.meaning_groups
        .slice(1)
        .every((group) => group.name_zh === "" && group.name_en === "")
    ).toBe(true);
  });

  it("已经够条数或更多时原样返回，不删多出来的", () => {
    const exact = meanings(DEFAULT_MEANING_GROUP_SLOTS);
    expect(fillDefaultMeaningGroups(exact, newWordNodeId)).toBe(exact);
    const more = meanings(DEFAULT_MEANING_GROUP_SLOTS + 2);
    expect(fillDefaultMeaningGroups(more, newWordNodeId)).toBe(more);
  });
});

describe("词义绑定变化组", () => {
  const job = ukUsFormFixture({
    uk: { spelling: "job" },
    us: { spelling: "job" }
  });
  const capital = commonFormFixture({ spelling: "Job" });
  const forms = formsFixture({
    forms: [job, capital],
    groups: [
      {
        id: UUIDS.group,
        is_regular: true,
        dialect_rules: {
          spelling_mode: "unified",
          phonetic_mode: "distinguish"
        },
        members: [{ id: UUIDS.membership, form_id: job.id }]
      },
      {
        id: UUIDS.group_2,
        is_regular: true,
        scope: "dedicated",
        dialect_rules: { spelling_mode: "unified", phonetic_mode: "unified" },
        members: [{ id: UUIDS.membership_2, form_id: capital.id }]
      }
    ]
  });

  it("语法结构形态按本词性任一变化组区分拼写派生", () => {
    expect(spellingModeForPos(forms, UUIDS.pos)).toBe("unified");
    const distinguished = structuredClone(forms);
    distinguished.pos[0]!.form_groups[1]!.dialect_rules = {
      spelling_mode: "distinguish",
      phonetic_mode: "distinguish"
    };
    expect(spellingModeForPos(distinguished, UUIDS.pos)).toBe("distinguish");
    expect(spellingModeForPos(distinguished, "missing-pos")).toBe("unified");
    expect(spellingModeForPos(undefined, UUIDS.pos)).toBe("unified");
  });

  it("组名按本词性顺序编号并带原形拼写，英美拼写不同时并列", () => {
    const pos = forms.pos[0]!;
    expect(formGroupLabel(pos, UUIDS.group)).toBe("第 1 组 · job");
    expect(formGroupLabel(pos, UUIDS.group_2)).toBe("第 2 组 · Job");
    expect(formGroupLabel(pos, "missing-group")).toBeUndefined();
    expect(
      formGroupLabel(
        formsFixture({ forms: [ukUsFormFixture()] }).pos[0]!,
        UUIDS.group
      )
    ).toBe("第 1 组 · centre / center");
    const derivedOnly = formsFixture({
      forms: [commonFormFixture({ form_type: "plural", spelling: "jobs" })]
    });
    expect(formGroupLabel(derivedOnly.pos[0]!, UUIDS.group)).toBe(
      "第 1 组 · 未填写原形"
    );
  });

  it("写入投影保留绑定，并统计每个变化组被多少词义绑定", () => {
    const meaning = (id: string, formGroupId?: string): WordMeaningV3 => ({
      id,
      sub_pos: "",
      level: "B1",
      depends_on_context: false,
      ...(formGroupId ? { form_group_id: formGroupId } : {}),
      definitions: [],
      sentences: [],
      relations: []
    });
    const meanings = toWritableMeanings({
      meaning_groups: [],
      pos: [
        {
          pos_id: UUIDS.pos,
          grammar_structures: [],
          meanings: [
            meaning("job-1", UUIDS.group_2),
            meaning("job-2", UUIDS.group_2),
            meaning("general")
          ]
        }
      ]
    });
    expect(meanings.pos[0]!.meanings.map((item) => item.form_group_id)).toEqual(
      [UUIDS.group_2, UUIDS.group_2, undefined]
    );
    expect(Object.keys(meanings.pos[0]!.meanings[2]!)).not.toContain(
      "form_group_id"
    );
    expect(countFormGroupBindings(meanings)).toEqual(
      new Map([[UUIDS.group_2, 2]])
    );
  });
});

it("多组绑定投影与保存保留完整集合，空数组优先于旧单组且顺序不产生假修改", () => {
  const saved: DraftMeaningsStepContentV3 = {
    meaning_groups: [],
    pos: [
      {
        pos_id: UUIDS.pos,
        grammar_structures: [],
        meanings: [
          {
            id: "meaning",
            sub_pos: "",
            level: "A1",
            depends_on_context: false,
            definitions: [],
            sentences: [],
            relations: [],
            form_group_ids: [UUIDS.group, UUIDS.group_2]
          }
        ]
      }
    ]
  };
  const local = toWritableMeanings(saved);
  expect(countFormGroupBindings(local)).toEqual(
    new Map([
      [UUIDS.group, 1],
      [UUIDS.group_2, 1]
    ])
  );
  const meaning = local.pos[0]!.meanings[0]!;
  meaning.form_group_ids!.reverse();
  expect(formGroupBindingsChanged(local, saved)).toBe(false);
  expect(formGroupBindingPatches(local, saved)).toEqual([]);
  setFormGroupBindings(meaning, [UUIDS.group_2]);
  expect(formGroupBindingPatches(local, saved)).toEqual([
    { meaning_id: "meaning", form_group_ids: [UUIDS.group_2] }
  ]);
  expect(
    boundFormGroupIds(syncFormGroupBindings(local, saved).pos[0]!.meanings[0]!)
  ).toEqual([UUIDS.group, UUIDS.group_2]);
  expect(
    boundFormGroupIds({ form_group_id: UUIDS.group, form_group_ids: [] })
  ).toEqual([]);
});
