import {
  encodeProgress,
  getProgress,
  reviewDocument,
  undoDraft
} from "./review";
import { it, expect } from "vitest";
import { expandFormContents, regionalVariants } from "@tsz/shared";
import type { NextDraft } from "@tsz/types";
import { partOfSpeechCatalogFixture as catalog } from "@/features/dictionary/word-creation/partOfSpeech.test.helper";
import { body, title, url } from "./yuque.test.helper";
import { parseDocument } from "./parseDocument";
import { buildImport, selectImport, type ImportTarget } from "./merge";
import { draftProblem, ensureMeaningTemplates } from "../model";
import { sentenceError } from "../sentenceModel";

const doc = parseDocument({ title, body_html: body });
const draft: NextDraft = {
  schema_version: 1,
  headword: "we",
  meanings: [],
  forms: []
};
const target: ImportTarget = {
  draft,
  kind: "word",
  catalog,
  medium: "zh-Hans",
  target: "en-US",
  actor: "admin",
  resources: {},
  sections: [
    "forms",
    "meanings",
    "groups",
    "grammar",
    "definitions",
    "equivalents",
    "relations",
    "examples",
    "translations"
  ],
  metadata: true,
  subtitles: true,
  scores: true,
  details: true,
  formQuestions: true
};
it("整词预览不碰草稿，确认后强弱读、分级释义、译词满分和例句能按同一份清单回填，重导不重复", () => {
  const first = buildImport(doc, url, target, {});
  expect(draft.meanings).toHaveLength(0);
  expect(first.sentences).toHaveLength(0);
  expect(
    first.rows.filter((r) => r.status === "review" && r.field === "examples")
  ).toHaveLength(2);
  const done = buildImport(doc, url, target, {
    "example:01:0": "A2",
    "example:01:1": "B1"
  });
  expect(done.blocked).toBeUndefined();
  expect(draftProblem(done.draft, true)).toBeNull();
  expect(done.draft.meanings).toHaveLength(2);
  expect(done.draft.meanings[0]).toMatchObject({
    sub_pos: "PRON",
    level: "A1",
    depends_on_context: false,
    definitions: [
      { text: "my friends and I", locale: "en", level: "A1" },
      { text: "We means a group.", level: "B1" }
    ],
    equivalents: [
      { text: "我们", metadata: { commonness: [{ score: "100.0" }] } },
      { text: "咱们" }
    ],
    relations: [{ pending_target_headword: "us" }]
  });
  expect(done.draft.meanings[1]).toMatchObject({
    depends_on_context: true,
    definitions: [{ locale: "zh-Hans", text: "带领听者继续。" }]
  });
  expect(done.draft.meanings[0]?.sentence_ids).toEqual(
    done.sentences.map((s) => s.id)
  );
  expect(done.sentences).toHaveLength(2);
  expect(sentenceError(done.sentences[0]!.draft.variants[0]!)).toBeUndefined();
  const forms = expandFormContents(done.draft.form_editor!);
  expect(
    regionalVariants(forms.pos[0]!.forms[0]!.regional_variants, "us")[0]
      ?.pronunciations
  ).toMatchObject([
    { style: "strong", dict_phonetic: "wiː" },
    { style: "weak", dict_phonetic: "wi", actual_pron: "wɪ" }
  ]);
  const again = buildImport(
    doc,
    url,
    {
      ...target,
      draft: done.draft,
      resources: Object.fromEntries(done.sentences.map((s) => [s.id, s]))
    },
    {}
  );
  expect(again.draft).toEqual(done.draft);
  expect(again.sentences).toHaveLength(0);
  expect(again.changed).toBe(false);
});
it("同一词义的已有值默认保留，明确选择后才变更，旧元数据不丢失", () => {
  const original = buildImport(doc, url, target, {}).draft;
  original.meanings[0]!.equivalents[0]!.metadata!.commonness = [
    { score: "90.0" },
    { domain_id: "science", score: "65.0" }
  ];
  const before = buildImport(doc, url, { ...target, draft: original }, {});
  expect(before.draft).toEqual(original);
  const conflict = before.rows.find(
    (r) => r.field === "equivalents" && r.status === "conflict"
  )!;
  const after = buildImport(
    doc,
    url,
    { ...target, draft: original },
    { [conflict.key]: "use" }
  );
  expect(after.draft.meanings[0]!.equivalents[0]!.metadata?.commonness).toEqual(
    [{ score: "100.0" }, { domain_id: "science", score: "65.0" }]
  );
  expect(
    original.meanings[0]!.equivalents[0]!.metadata?.commonness[0]?.score
  ).toBe("90.0");
});
it("词头不符阻止采纳，例句无写权限时即使指定等级也不创建", () => {
  expect(
    buildImport(
      doc,
      url,
      { ...target, draft: { ...draft, headword: "they" } },
      {}
    ).blocked
  ).toBe("headword");
  const result = buildImport(
    doc,
    url,
    { ...target, sections: ["meanings", "definitions"] },
    { "example:01:0": "A1" }
  );
  expect(result.sentences).toHaveLength(0);
  expect(
    result.draft.meanings.every((s) => !s.sentence_ids?.length && !s.sub_pos)
  ).toBe(true);
});
it("修改匹配目标不能让跳过的词义自动新增，两项命中同一原义时必须核对", () => {
  const old = buildImport(doc, url, target, {}).draft;
  const only = old.meanings[0]!;
  const curr = { ...target, draft: { ...old, meanings: [only] } };
  const changed = structuredClone(doc);
  for (const record of changed.meanings)
    record.definitions.forEach((r) => {
      r.text = "新" + r.text;
    });
  const planned = buildImport(changed, url, curr, {
    "meaning:01": only.id,
    "meaning:02": "skip"
  });
  expect(planned.draft.meanings).toHaveLength(1);
  expect(planned.rows.find((r) => r.key === "meaning:02")?.status).toBe("skip");
  const clash = structuredClone(doc);
  clash.meanings[1]!.definitions = clash.meanings[0]!.definitions;
  const disputed = buildImport(clash, url, curr, {});
  expect(disputed.draft.meanings).toHaveLength(1);
  expect(
    disputed.rows.filter((r) => r.field === "meanings" && r.status === "review")
  ).toHaveLength(2);
});
it("修改某一项的匹配目标后，原先允许覆盖的评分不转给另一词义", () => {
  const old = buildImport(doc, url, target, {}).draft;
  for (const meaning of old.meanings) {
    meaning.definitions = [
      {
        locale: "en",
        id: crypto.randomUUID(),
        text: "another",
        style: "definition"
      }
    ];
    meaning.equivalents = [
      {
        id: crypto.randomUUID(),
        locale: "zh-Hans",
        text: "我们",
        metadata: {
          register_ids: [],
          domain_ids: [],
          commonness: [{ score: "42.0" }]
        }
      }
    ];
  }
  const first = buildImport(
    doc,
    url,
    { ...target, draft: old },
    { "meaning:01": old.meanings[0]!.id }
  );
  const key = first.rows.find(
    (r) => r.status === "conflict" && r.field === "equivalents"
  )!.key;
  const second = buildImport(
    doc,
    url,
    { ...target, draft: old },
    { "meaning:01": old.meanings[1]!.id, [key]: "use" }
  );
  expect(
    second.draft.meanings[1]!.equivalents[0]!.metadata?.commonness[0]?.score
  ).toBe("42.0");
});
it("词形表中的另一词头不进入草稿，超出节点限制的文档阻止导入", () => {
  const wrong = structuredClone(doc);
  wrong.forms[0]!.spelling = "they";
  expect(buildImport(wrong, url, target, {}).blocked).toBe("headword");
  const huge = structuredClone(doc);
  huge.meanings[0]!.equivalents = Array.from({ length: 501 }, (_, i) => ({
    ...doc.meanings[0]!.equivalents[0]!,
    word: "词" + i
  }));
  expect(buildImport(huge, url, target, {}).blocked).toBe("limit");
});
it("单地区读音不跨区回填，已绑定的拓展词不新增重复的文本关系", () => {
  const regional = parseDocument({
    title,
    body_html: body.replace("英美通用", "美式")
  });
  const plan = buildImport(regional, url, target, {});
  expect(plan.draft.form_editor).toBeUndefined();
  expect(
    plan.rows.some((r) => r.status === "review" && r.field === "warning")
  ).toBe(true);
  const old = buildImport(doc, url, target, {}).draft;
  const bound = {
    id: "relation",
    target_meaning_id: "one",
    target_word_id: "word",
    score: "80",
    relation: "synonym"
  };
  old.meanings[0]!.relations = [bound];
  const again = buildImport(doc, url, { ...target, draft: old }, {});
  expect(again.draft.meanings[0]!.relations).toEqual([bound]);
  expect(again.rows.find((r) => r.field === "relations")?.status).toBe(
    "review"
  );
});
it("同一正文分级收录时保留两条，重导后不会把等级相互覆盖", () => {
  const copy = structuredClone(doc);
  const first = copy.meanings[0]!.definitions[0]!;
  copy.meanings[0]!.definitions.push({ ...first, level: "A2" });
  const parsed = buildImport(copy, url, target, {});
  expect(parsed.draft.meanings[0]!.definitions.map((r) => r.level)).toEqual([
    "A1",
    "B1",
    "A2"
  ]);
  const repeat = buildImport(copy, url, { ...target, draft: parsed.draft }, {});
  expect(repeat.changed).toBe(false);
  expect(
    repeat.rows
      .filter((r) => r.field === "definitions")
      .every((r) => r.status === "same")
  ).toBe(true);
});
it("手改后的区间副标题必须显示差异，默认不替换，也不自动绑定重名区间", () => {
  const old = buildImport(doc, url, target, {}).draft;
  old.meaning_groups![0]!.subtitle_zh = "人工副标题";
  const before = buildImport(doc, url, { ...target, draft: old }, {});
  const conflict = before.rows.find(
    (r) => r.field === "groups" && r.status === "conflict"
  )!;
  expect(conflict?.before).toContain("人工副标题");
  expect(before.draft).toEqual(old);
  const changed = buildImport(
    doc,
    url,
    { ...target, draft: old },
    { [conflict.key]: "use" }
  );
  expect(changed.draft.meaning_groups![0]!.subtitle_zh).toBe("群体");
  const ambiguous = structuredClone(old);
  ambiguous.meaning_groups!.push({ ...old.meaning_groups![0]!, id: "other" });
  ambiguous.meanings[0]!.meaning_group_id = undefined;
  expect(
    buildImport(doc, url, { ...target, draft: ambiguous }, {}).draft
      .meanings[0]!.meaning_group_id
  ).toBeUndefined();
});
it("不同编号使用同一词义标题时不串写，只有重复的错误编号取消自动归类", () => {
  const conflict = parseDocument({
    title,
    body_html: body.replace("[02] pron.", "[01] pron.")
  });
  const plan = buildImport(conflict, url, target, {});
  expect(
    plan.draft.meanings.flatMap((s) => s.definitions).map((d) => d.text)
  ).not.toContain("带领听者继续。");
  expect(conflict.warnings.length).toBeGreaterThan(0);
});
it("复用初始化的空词义及无标题分组，人工命名的区间不能被当作空模板", () => {
  const blank = {
    ...draft,
    meanings: [
      {
        id: "initial",
        part_of_speech: "pronoun",
        level: "A1",
        frequency: "0",
        depends_on_context: false,
        meaning_group_id: "empty",
        definitions: [],
        equivalents: []
      }
    ],
    meaning_groups: [{ id: "empty", name_en: "", name_zh: "" }]
  };
  const imported = buildImport(doc, url, { ...target, draft: blank }, {});
  expect(imported.draft.meanings).toHaveLength(2);
  expect(imported.draft.meanings[0]).toMatchObject({
    id: "initial",
    definitions: [{ level: "A1" }, { level: "B1" }]
  });
  expect(imported.draft.meaning_groups).toHaveLength(1);
  expect(imported.draft.meaning_groups![0]?.id).toBe("empty");
  blank.meaning_groups[0]!.name_zh = "保留分组";
  const guarded = buildImport(doc, url, { ...target, draft: blank }, {});
  expect(guarded.draft.meanings).toEqual(blank.meanings);
  expect(
    guarded.rows.filter((r) => r.field === "meanings" && r.status === "review")
  ).toHaveLength(2);
});
it("空分组还有其他未导入的词性引用时，保留它和其他词性不变", () => {
  const seeded = {
    ...draft,
    meanings: ["noun", "pronoun"].map((pos) => ({
      id: pos,
      part_of_speech: pos,
      level: "A1",
      frequency: "0",
      depends_on_context: false,
      meaning_group_id: "empty",
      definitions: [],
      equivalents: []
    })),
    meaning_groups: [{ id: "empty", name_en: "", name_zh: "" }]
  };
  const imported = buildImport(doc, url, { ...target, draft: seeded }, {});
  expect(imported.draft.meanings[0]).toEqual(seeded.meanings[0]);
  expect(imported.draft.meaning_groups![0]).toEqual(seeded.meaning_groups[0]);
  expect(imported.draft.meanings[1]?.definitions.length).toBe(2);
  expect(imported.draft.meanings[1]?.meaning_group_id).not.toBe("empty");
});
it("跨词义复用例句尊重逐项跳过和等级选择", () => {
  const copy = structuredClone(doc);
  copy.meanings[1]!.examples = [copy.meanings[0]!.examples[0]!];
  const preview = (value: string) =>
    buildImport(copy, url, target, {
      "example:01:0": "B1",
      "example:02:0": value
    });
  for (const v of ["skip", "", "A2"]) {
    const plan = preview(v);
    expect(plan.draft.meanings[1]?.sentence_ids).toBeUndefined();
    expect(plan.rows.find((r) => r.key === "example:02:0")).toMatchObject({
      choice: "level",
      status: v === "skip" ? "skip" : "review"
    });
  }
  const confirmed = preview("B1");
  expect(confirmed.draft.meanings[1]?.sentence_ids).toEqual([
    confirmed.sentences[0]?.id
  ]);
});
it("新建词义内部的同译词分数冲突可明确选择", () => {
  const copy = structuredClone(doc);
  const words = copy.meanings[0]!.equivalents;
  words.push({ ...words[0]!, score: "72" });
  const key = buildImport(copy, url, target, {}).rows.find(
    (r) => r.status === "conflict"
  )!.key;
  expect(
    buildImport(copy, url, target, { [key]: "use" }).draft.meanings[0]!
      .equivalents[0]!.metadata?.commonness[0]?.score
  ).toBe("72.0");
});

it("单独采纳例句只补关联词义，跳过的双语例句不产生资源，后续采纳保留映射", () => {
  const choices = {
    "example:01:0": "A1",
    "example:01:1": "B1",
    "omit:examples:01:1": "skip"
  };
  const full = buildImport(doc, url, target, choices);
  const first = selectImport(
    full,
    ["examples"],
    doc,
    url,
    target,
    choices,
    new Map()
  );
  expect(first.sentences).toHaveLength(1);
  expect(first.draft.meanings).toHaveLength(1);
  expect(first.draft.meanings[0]!.sentence_ids).toEqual([
    first.sentences[0]!.id
  ]);
  expect(first.draft.meanings[0]!.definitions).toHaveLength(0);
  const next = buildImport(
    doc,
    url,
    {
      ...target,
      draft: first.draft,
      resources: { [first.sentences[0]!.id]: first.sentences[0]! }
    },
    choices,
    first.bindings
  );
  expect(next.draft.meanings).toHaveLength(2);
  expect(next.draft.meanings[0]!.id).toBe(first.draft.meanings[0]!.id);
  expect(next.sentences).toHaveLength(0);
});

it("只选译词不会修改已有词义的等级、区间和细分词性", () => {
  const existing = buildImport(doc, url, target, {}).draft;
  const meaning = existing.meanings[0]!;
  meaning.equivalents = [];
  delete meaning.level;
  delete meaning.sub_pos;
  delete meaning.meaning_group_id;
  const destination = { ...target, draft: existing };
  const full = buildImport(doc, url, destination, {});
  const result = selectImport(
    full,
    ["equivalents"],
    doc,
    url,
    destination,
    {},
    new Map()
  );
  expect(result.draft.meanings[0]!.equivalents).toHaveLength(2);
  expect({ ...result.draft.meanings[0], equivalents: [] }).toEqual(meaning);
  expect(result.draft.meanings[1]).toEqual(existing.meanings[1]);
});

it("已有词义被部分采纳后，其他未定位词义仍需编辑确认", () => {
  const [existing] = buildImport(doc, url, target, {}).draft.meanings;
  const destination = {
    ...target,
    draft: { ...draft, meanings: [{ ...existing!, equivalents: [] }] }
  };
  const full = buildImport(doc, url, destination, {});
  const first = selectImport(
    full,
    ["equivalents"],
    doc,
    url,
    destination,
    {},
    new Map()
  );
  const rest = buildImport(
    doc,
    url,
    { ...destination, draft: first.draft },
    {},
    first.bindings
  );
  expect(rest.rows.find((r) => r.key === "meaning:02")?.choice).toBe("meaning");
  expect(rest.draft.meanings).toHaveLength(1);
});

it("只采纳一个词义连同编辑过的双语例句，保留原文", () => {
  const edits = {
    "examples:01:0": { text: "We can dance.", translation: "我们会跳舞。" }
  };
  const changed = reviewDocument(doc, edits);
  const choices = { "example:01:0": "A1" };
  const full = buildImport(changed, url, target, choices);
  const result = selectImport(
    full,
    ["meanings", "definitions", "examples"],
    changed,
    url,
    target,
    choices,
    new Map(),
    "01"
  );
  expect(result.draft.meanings).toHaveLength(1);
  expect(result.draft.meanings[0]?.definitions).toHaveLength(2);
  expect(result.sentences[0]?.draft.variants[0]).toMatchObject({
    content: { text: "We can dance." },
    translations: [{ content: { text: "我们会跳舞。" } }]
  });
  expect(doc.meanings[0]!.examples[0]!.text).toBe("We can sing.");
  expect(result.draft.form_editor).toBeUndefined();
});

it("词形写入前补齐编辑器必需的语法模板，局部应用不混入其他板块的待核对行", () => {
  const full = buildImport(doc, url, target, { "example:01:0": "B1" });
  expect(
    ensureMeaningTemplates(full.draft, {
      grammarAvailable: true,
      meaningGroupsAvailable: true,
      meaningMetadataAvailable: true
    })
  ).toBe(full.draft);
  const part = selectImport(
    full,
    ["examples"],
    doc,
    url,
    target,
    { "example:01:0": "B1" },
    new Map()
  );
  expect(part.rows.some((r) => r.field === "relations")).toBe(false);
});

it("跨保存撤销空白草稿时显式清空已启用的编辑器结构", () => {
  const saved = buildImport(doc, url, target, {}).draft;
  expect(undoDraft(draft, saved)).toMatchObject({
    form_editor: { contents: [], pos: [] },
    grammar_structures: [],
    meaning_groups: []
  });
  expect(undoDraft(draft, draft)).toEqual(draft);
});

it("采纳模型建议的子词性按词义计数，刷新后准确标识已有值", () => {
  const copy = structuredClone(doc);
  copy.meanings[0]!.sub = "复数人称代词";
  const decisions = { "sub:01:new": "PRON", "example:01:0": "A2" };
  const applied = buildImport(copy, url, target, decisions);
  expect(applied.draft.meanings[0]?.sub_pos).toBe("PRON");
  expect(
    applied.rows.filter((r) => r.field === "sub" && r.number === "01")
  ).toHaveLength(1);
  const after = buildImport(
    copy,
    url,
    { ...target, draft: applied.draft },
    decisions,
    applied.bindings
  );
  expect(
    after.rows.find((r) => r.field === "sub" && r.number === "01")?.status
  ).toBe("same");
});

it("编辑冲突候选后必须重新确认覆盖，旧确认不能用于不同的评分或等级", () => {
  const original = buildImport(doc, url, target, {}).draft;
  const meaning = original.meanings[0]!;
  meaning.level = "B2";
  meaning.equivalents[0]!.metadata!.commonness = [{ score: "90.0" }];
  const destination = { ...target, draft: original };
  const review = buildImport(doc, url, destination, {});
  const approvals = Object.fromEntries(
    review.rows
      .filter((r) => r.status === "conflict")
      .map((r) => [r.key, "use"])
  );
  const accepted = buildImport(doc, url, destination, approvals).draft
    .meanings[0]!;
  expect(accepted.level).toBe("A1");
  expect(accepted.equivalents[0]?.metadata?.commonness[0]?.score).toBe("100.0");
  const edited = reviewDocument(doc, {
    "meaning:01": { level: "C1" },
    "equivalents:01:0": { score: "57" }
  });
  const again = buildImport(edited, url, destination, approvals);
  expect(again.draft.meanings[0]).toEqual(meaning);
  expect(
    again.rows.filter((r) => r.status === "conflict").map((r) => r.field)
  ).toEqual(["level", "equivalents"]);
});

it.each(["translation", "level"])(
  "按单义采纳不能绕过整词例句冲突：%s",
  (field) => {
    const copy = structuredClone(doc);
    const example = copy.meanings[0]!.examples[0]!;
    copy.meanings[1]!.examples = [
      {
        ...example,
        translation:
          field === "translation" ? "大家会唱歌。" : example.translation
      }
    ];
    const choices = {
      "example:01:0": "B1",
      "example:02:0": field === "level" ? "A2" : "B1"
    };
    const full = buildImport(copy, url, target, choices);
    const key = "example:02:0";
    expect(full.rows.find((r) => r.key === key)?.status).toBe("review");
    const part = selectImport(
      full,
      ["meanings", "examples"],
      copy,
      url,
      target,
      choices,
      new Map(),
      "02"
    );
    expect(part.rows.find((r) => r.key === key)?.status).toBe("review");
    expect(part.sentences).toHaveLength(0);
    expect(part.draft.meanings[0]?.sentence_ids).toBeUndefined();
  }
);

it("恢复历史导入中的词义选择、原文和可撤销草稿", () => {
  const key = "tsz:yuque:1:compat";
  const draft = {
    schema_version: 1,
    headword: "senses",
    senses: [],
    forms: []
  };
  const progress = {
    url: "",
    digest: "d",
    history: [{ draft, panels: ["senses"] }],
    bindings: [],
    edits: { "sense:01": { label: "sense" } },
    choices: { "sense:01": "skip" },
    view: { panel: "senses", sense: "01", filter: "all", auto: true },
    excluded: ["senses"],
    snapshot: JSON.stringify(["a", 1, draft, "1", ["senses"]])
  };
  sessionStorage.setItem(key, JSON.stringify(progress));
  try {
    const current = getProgress(key);
    expect(JSON.parse(encodeProgress(current!))).toEqual(progress);
    expect(current).toMatchObject({
      view: { meaning: "01", panel: "meanings" },
      edits: { "meaning:01": { label: "sense" } },
      choices: { "meaning:01": "skip" },
      excluded: ["meanings"],
      history: [
        { draft: { headword: "senses", meanings: [] }, panels: ["meanings"] }
      ]
    });
    expect(JSON.parse(current!.snapshot)[2]).toEqual(
      current!.history[0]!.draft
    );
  } finally {
    sessionStorage.removeItem(key);
  }
});
