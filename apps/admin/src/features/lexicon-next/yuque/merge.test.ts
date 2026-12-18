import { it, expect } from "vitest";
import { expandFormContents, regionalVariants } from "@tsz/shared";
import type { NextDraft } from "@tsz/types";
import { partOfSpeechCatalogFixture as catalog } from "@/features/dictionary/word-creation/partOfSpeech.test.helper";
import { body, title, url } from "./yuque.test.helper";
import { parseDocument } from "./parseDocument";
import { buildImport, type ImportTarget } from "./merge";
import { draftProblem } from "../model";
import { sentenceError } from "../sentenceModel";

const doc = parseDocument({ title, body_html: body });
const draft: NextDraft = {
  schema_version: 1,
  headword: "we",
  senses: [],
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
    "senses",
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
  expect(draft.senses).toHaveLength(0);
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
  expect(done.draft.senses).toHaveLength(2);
  expect(done.draft.senses[0]).toMatchObject({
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
  expect(done.draft.senses[1]).toMatchObject({
    depends_on_context: true,
    definitions: [{ locale: "zh-Hans", text: "带领听者继续。" }]
  });
  expect(done.draft.senses[0]?.sentence_ids).toEqual(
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
it("同义项的已有值默认保留，明确选择后才变更，旧元数据不丢失", () => {
  const original = buildImport(doc, url, target, {}).draft;
  original.senses[0]!.equivalents[0]!.metadata!.commonness = [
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
  expect(after.draft.senses[0]!.equivalents[0]!.metadata?.commonness).toEqual([
    { score: "100.0" },
    { domain_id: "science", score: "65.0" }
  ]);
  expect(
    original.senses[0]!.equivalents[0]!.metadata?.commonness[0]?.score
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
    { ...target, sections: ["senses", "definitions"] },
    { "example:01:0": "A1" }
  );
  expect(result.sentences).toHaveLength(0);
  expect(
    result.draft.senses.every((s) => !s.sentence_ids?.length && !s.sub_pos)
  ).toBe(true);
});
it("修改匹配目标不能让跳过的义项自动新增，两项命中同一原义时必须核对", () => {
  const old = buildImport(doc, url, target, {}).draft;
  const only = old.senses[0]!;
  const curr = { ...target, draft: { ...old, senses: [only] } };
  const changed = structuredClone(doc);
  for (const record of changed.senses)
    record.definitions.forEach((r) => {
      r.text = "新" + r.text;
    });
  const planned = buildImport(changed, url, curr, {
    "sense:01": only.id,
    "sense:02": "skip"
  });
  expect(planned.draft.senses).toHaveLength(1);
  expect(planned.rows.find((r) => r.key === "sense:02")?.status).toBe("skip");
  const clash = structuredClone(doc);
  clash.senses[1]!.definitions = clash.senses[0]!.definitions;
  const disputed = buildImport(clash, url, curr, {});
  expect(disputed.draft.senses).toHaveLength(1);
  expect(
    disputed.rows.filter((r) => r.field === "senses" && r.status === "review")
  ).toHaveLength(2);
});
it("修改某一项的匹配目标后，原先允许覆盖的评分不转给另一义项", () => {
  const old = buildImport(doc, url, target, {}).draft;
  for (const sense of old.senses) {
    sense.definitions = [
      {
        locale: "en",
        id: crypto.randomUUID(),
        text: "another",
        style: "definition"
      }
    ];
    sense.equivalents = [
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
    { "sense:01": old.senses[0]!.id }
  );
  const key = first.rows.find(
    (r) => r.status === "conflict" && r.field === "equivalents"
  )!.key;
  const second = buildImport(
    doc,
    url,
    { ...target, draft: old },
    { "sense:01": old.senses[1]!.id, [key]: "use" }
  );
  expect(
    second.draft.senses[1]!.equivalents[0]!.metadata?.commonness[0]?.score
  ).toBe("42.0");
});
it("词形表中的另一词头不进入草稿，超出节点限制的文档阻止导入", () => {
  const wrong = structuredClone(doc);
  wrong.forms[0]!.spelling = "they";
  expect(buildImport(wrong, url, target, {}).blocked).toBe("headword");
  const huge = structuredClone(doc);
  huge.senses[0]!.equivalents = Array.from({ length: 501 }, (_, i) => ({
    ...doc.senses[0]!.equivalents[0]!,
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
    target_sense_id: "one",
    target_word_id: "word",
    score: "80",
    relation: "synonym"
  };
  old.senses[0]!.relations = [bound];
  const again = buildImport(doc, url, { ...target, draft: old }, {});
  expect(again.draft.senses[0]!.relations).toEqual([bound]);
  expect(again.rows.find((r) => r.field === "relations")?.status).toBe(
    "review"
  );
});
it("同一正文分级收录时保留两条，重导后不会把等级相互覆盖", () => {
  const copy = structuredClone(doc);
  const first = copy.senses[0]!.definitions[0]!;
  copy.senses[0]!.definitions.push({ ...first, level: "A2" });
  const parsed = buildImport(copy, url, target, {});
  expect(parsed.draft.senses[0]!.definitions.map((r) => r.level)).toEqual([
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
  old.sense_groups![0]!.subtitle_zh = "人工副标题";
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
  expect(changed.draft.sense_groups![0]!.subtitle_zh).toBe("群体");
  const ambiguous = structuredClone(old);
  ambiguous.sense_groups!.push({ ...old.sense_groups![0]!, id: "other" });
  ambiguous.senses[0]!.sense_group_id = undefined;
  expect(
    buildImport(doc, url, { ...target, draft: ambiguous }, {}).draft.senses[0]!
      .sense_group_id
  ).toBeUndefined();
});
it("不同编号使用同一词义标题时不串写，只有重复的错误编号取消自动归类", () => {
  const conflict = parseDocument({
    title,
    body_html: body.replace("[02] pron.", "[01] pron.")
  });
  const plan = buildImport(conflict, url, target, {});
  expect(
    plan.draft.senses.flatMap((s) => s.definitions).map((d) => d.text)
  ).not.toContain("带领听者继续。");
  expect(conflict.warnings.length).toBeGreaterThan(0);
});
it("复用初始化的空词义及无标题分组，人工命名的区间不能被当作空模板", () => {
  const blank = {
    ...draft,
    senses: [
      {
        id: "initial",
        part_of_speech: "pronoun",
        level: "A1",
        frequency: "0",
        depends_on_context: false,
        sense_group_id: "empty",
        definitions: [],
        equivalents: []
      }
    ],
    sense_groups: [{ id: "empty", name_en: "", name_zh: "" }]
  };
  const imported = buildImport(doc, url, { ...target, draft: blank }, {});
  expect(imported.draft.senses).toHaveLength(2);
  expect(imported.draft.senses[0]).toMatchObject({
    id: "initial",
    definitions: [{ level: "A1" }, { level: "B1" }]
  });
  expect(imported.draft.sense_groups).toHaveLength(1);
  expect(imported.draft.sense_groups![0]?.id).toBe("empty");
  blank.sense_groups[0]!.name_zh = "保留分组";
  const guarded = buildImport(doc, url, { ...target, draft: blank }, {});
  expect(guarded.draft.senses).toEqual(blank.senses);
  expect(
    guarded.rows.filter((r) => r.field === "senses" && r.status === "review")
  ).toHaveLength(2);
});
it("空分组还有其他未导入的词性引用时，保留它和其他词性不变", () => {
  const seeded = {
    ...draft,
    senses: ["noun", "pronoun"].map((pos) => ({
      id: pos,
      part_of_speech: pos,
      level: "A1",
      frequency: "0",
      depends_on_context: false,
      sense_group_id: "empty",
      definitions: [],
      equivalents: []
    })),
    sense_groups: [{ id: "empty", name_en: "", name_zh: "" }]
  };
  const imported = buildImport(doc, url, { ...target, draft: seeded }, {});
  expect(imported.draft.senses[0]).toEqual(seeded.senses[0]);
  expect(imported.draft.sense_groups![0]).toEqual(seeded.sense_groups[0]);
  expect(imported.draft.senses[1]?.definitions.length).toBe(2);
  expect(imported.draft.senses[1]?.sense_group_id).not.toBe("empty");
});
it("跨义项复用例句尊重逐项跳过和等级选择", () => {
  const copy = structuredClone(doc);
  copy.senses[1]!.examples = [copy.senses[0]!.examples[0]!];
  const preview = (value: string) =>
    buildImport(copy, url, target, {
      "example:01:0": "B1",
      "example:02:0": value
    });
  for (const v of ["skip", "", "A2"]) {
    const plan = preview(v);
    expect(plan.draft.senses[1]?.sentence_ids).toBeUndefined();
    expect(plan.rows.find((r) => r.key === "example:02:0")).toMatchObject({
      choice: "level",
      status: v === "skip" ? "skip" : "review"
    });
  }
  const confirmed = preview("B1");
  expect(confirmed.draft.senses[1]?.sentence_ids).toEqual([
    confirmed.sentences[0]?.id
  ]);
});
it("新建词义内部的同译词分数冲突可明确选择", () => {
  const copy = structuredClone(doc);
  const words = copy.senses[0]!.equivalents;
  words.push({ ...words[0]!, score: "72" });
  const key = buildImport(copy, url, target, {}).rows.find(
    (r) => r.status === "conflict"
  )!.key;
  expect(
    buildImport(copy, url, target, { [key]: "use" }).draft.senses[0]!
      .equivalents[0]!.metadata?.commonness[0]?.score
  ).toBe("72.0");
});
