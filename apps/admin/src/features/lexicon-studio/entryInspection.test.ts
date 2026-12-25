import { expect, it, vi } from "vitest";
import type { EntryState } from "@tsz/api-client";
import type { NextEntry, NextPublicationState, NextSentence } from "@tsz/types";
import { inspectEntry, reviewText, inspectionIntent } from "./entryInspection";
import { planRequest } from "./studioAgent";
import { statusIntent } from "./entryStatus";

const state: EntryState = {
  entry_id: "entry-id",
  revision: 9,
  lifecycle_revision: 4,
  status: "published",
  has_unpublished_changes: true,
  current: { id: "publication-id", revision: 7 },
  medium_locale: "zh-Hans"
};
const original: NextEntry = {
  id: state.entry_id,
  target_language: "en",
  owner_id: "private-owner",
  revision: 9,
  updated_at: "",
  kind: "word",
  medium_locale: "zh-Hans",
  draft: {
    schema_version: 1,
    headword: "center",
    forms: [],
    meanings: [
      {
        id: "meaning-id",
        part_of_speech: "noun",
        level: "A2",
        definitions: [
          {
            id: "d",
            locale: "en",
            style: "definition",
            text: "the middle",
            level: "A2"
          }
        ],
        equivalents: [],
        no_equivalents: ["zh-Hans"]
      }
    ]
  }
};
function sentence(revision = 2): NextSentence {
  return {
    id: "s",
    revision,
    owner_id: "private-owner",
    reference_count: 3,
    target_language: "en",
    updated_at: "",
    draft: {
      schema_version: 1,
      variants: [
        {
          id: "variant",
          locale: "en",
          level: "A2",
          content: { version: 2, text: "In the center.", annotations: [] },
          translations: [],
          metadata: {
            register_ids: [],
            domain_ids: [],
            sources: [
              {
                id: "source",
                source_type: "web",
                url: "https://private.invalid",
                title: "private-note",
                locator: ""
              }
            ]
          }
        }
      ]
    }
  };
}
function reads(
  entry = structuredClone(original),
  before = structuredClone(original)
) {
  const pub: NextPublicationState = {
    entry_id: entry.id,
    status: "published",
    lifecycle_revision: 4,
    has_unpublished_changes: true,
    current: {
      id: "publication-id",
      entry_id: entry.id,
      revision: 7,
      lifecycle_revision: 2,
      published_by_admin_id: "publisher",
      published_at: "",
      snapshot: {
        draft: before.draft,
        sentence_resources: before.sentence_resources ?? [],
        relation_targets: []
      }
    }
  };
  return {
    get: vi.fn(async () => entry),
    publication: vi.fn(async () => pub),
    entryStates: vi.fn(async () => [state]),
    publicationPreview: vi.fn(async () => ({
      entry_id: entry.id,
      revision: 9,
      lifecycle_revision: 4,
      preview_token: "not-for-chat",
      can_publish: false,
      issues: [
        { field: "level", node_id: "meaning-id", message: "请选择词义等级" }
      ],
      warnings: [{ field: "audio", node_id: "d", message: "未设置音频" }]
    }))
  };
}
it.each([
  ["center 还缺什么？", "diagnose", "center"],
  ["帮我诊断一下这个词条", "diagnose", undefined],
  ["审查一下 bank 的释义和例句", "review", "bank"],
  ["帮我检查这个词的内容质量", "review", undefined],
  ["草稿和已发布版本有什么区别？", "diff", undefined],
  ["center v9 和 v7 有什么变化？", "diff", "center"],
  ["take off 改了什么？", "diff", "take off"],
  ["检查一下 center 能发布吗？", "check", "center"],
  ["为什么还不能发布？", "check", undefined],
  ["/check bank", "check", "bank"],
  ["/review ice cream", "review", "ice cream"],
  ["/diff center", "diff", "center"],
  ["/诊断 center", "diagnose", "center"]
])("检查指令 %s", (q, kind, word) => {
  const p = planRequest(q!, statusIntent(q!));
  expect(p).toMatchObject({ skill: "status", intent: { inspect: kind } });
  if (p.skill === "status") expect(p.intent.word).toBe(word);
});
it("检查指令不劫持生成、普通解释、状态和写操作", () => {
  for (const q of [
    "center 发布了吗",
    "帮我写几个例句",
    "检查下面这段英文有没有语法问题",
    "如何发布词条？",
    "比较两个模板的区别",
    "帮我直接发布 center",
    "整理一份释义审查规则",
    "把 bank 的例句改成什么好？"
  ])
    expect(inspectionIntent(q)).toBeUndefined();
});
it("诊断按词义标明缺项，通用英语和明确无译词不误报，看不到例句不报零", async () => {
  const api = reads();
  const result = await inspectEntry(api, "diagnose", state);
  expect(result.items.map((x) => x.key)).toEqual(
    expect.arrayContaining(["needForms", "needGroup", "hiddenExamples"])
  );
  expect(result.items.map((x) => x.key)).not.toEqual(
    expect.arrayContaining(["needDefinition"])
  );
  expect(
    result.items.some((x) => x.key === "needMeaning" || x.key === "needExample")
  ).toBe(false);
  expect(api.publicationPreview).not.toHaveBeenCalled();
});
it("内容审查发现重复释义、例句缺翻译，AI 审查材料排除 ID 和资源信息", async () => {
  const entry = structuredClone(original);
  const meaning = entry.draft.meanings[0]!;
  meaning.sentence_ids = ["s"];
  meaning.definitions.push({
    ...meaning.definitions[0]!,
    id: "d2",
    text: " THE middle "
  });
  entry.sentence_resources = [sentence()];
  const api = reads(entry);
  api.entryStates.mockResolvedValue([
    { ...state, sentence_revisions: [{ id: "s", revision: 2 }] }
  ]);
  const result = await inspectEntry(api, "review", state);
  expect(result.items.map((x) => x.key)).toEqual(
    expect.arrayContaining(["duplicateDefinition", "needTranslation"])
  );
  expect(reviewText(entry)).toContain("In the center.");
  expect(reviewText(entry)).not.toMatch(
    /private|meaning-id|variant|source|entry-id/
  );
});
it("版本对比逐项给出同数量释义的前后值，不暴露内部标识", async () => {
  const old = structuredClone(original);
  old.draft.meanings[0]!.definitions[0]!.text = "the midpoint";
  const report = await inspectEntry(reads(original, old), "diff", state);
  expect(report.items).toContainEqual(
    expect.objectContaining({
      key: "diffDefinition",
      before: expect.stringContaining("the midpoint"),
      after: expect.stringContaining("the middle")
    })
  );
  expect(JSON.stringify(report)).not.toMatch(
    /entry-id|publication-id|private-owner/
  );
});
it("共享例句变动不会因词条版本一致而漏查", async () => {
  const entry = { ...original, sentence_resources: [sentence()] };
  const prior = { ...original, sentence_resources: [sentence(1)] };
  prior.sentence_resources[0]!.draft.variants[0]!.content.text = "Old example.";
  const api = reads(entry, prior);
  const current = {
    ...state,
    current: { id: "publication-id", revision: 9 },
    sentence_revisions: [{ id: "s", revision: 2 }]
  };
  const publication = await api.publication();
  publication.current!.revision = 9;
  api.entryStates.mockResolvedValue([current]);
  const result = await inspectEntry(api, "diff", current);
  expect(result.items).toContainEqual(
    expect.objectContaining({
      key: "diffExample",
      before: expect.stringContaining("Old example."),
      after: expect.stringContaining("In the center.")
    })
  );
});
it("版本对比没有发布记录时不猜，版本改变时拒绝合并两份快照", async () => {
  const api = reads();
  expect(
    (
      await inspectEntry(api, "diff", {
        ...state,
        current: null,
        status: "draft"
      })
    ).summary
  ).toBe("neverPublished");
  expect(api.publication).not.toHaveBeenCalled();
  api.entryStates.mockResolvedValue([{ ...state, revision: 10 }]);
  await expect(inspectEntry(api, "diff", state)).rejects.toThrow(/changed/);
});
it("发布检查只传 poll_only，分离阻塞与提醒，不传播发布令牌，归档不发预检", async () => {
  const api = reads();
  const result = await inspectEntry(api, "check", state);
  expect(api.publicationPreview).toHaveBeenCalledExactlyOnceWith("entry-id", {
    base_revision: 9,
    base_lifecycle_revision: 4,
    poll_only: true
  });
  expect(result.summary).toBe("inspectionBlocked");
  expect(result.items.map((x) => x.key)).toEqual(["blocker", "advisory"]);
  expect(JSON.stringify(result)).not.toMatch(/not-for-chat|meaning-id/);
  expect(
    (await inspectEntry(api, "check", { ...state, status: "archived" })).summary
  ).toBe("archivedCheck");
  expect(api.publicationPreview).toHaveBeenCalledTimes(1);
});

it("例句变动仅改正文时不重复报关联变化，词义顺序调整不会重复报释义正文", async () => {
  const current = structuredClone(original);
  current.sentence_resources = [sentence(2)];
  current.draft.meanings[0]!.sentence_ids = ["s"];
  const prev = structuredClone(current);
  prev.sentence_resources![0]!.revision = 1;
  prev.sentence_resources![0]!.draft.variants[0]!.content.text = "before";
  const api = reads(current, prev);
  api.entryStates.mockResolvedValue([
    { ...state, sentence_revisions: [{ id: "s", revision: 2 }] }
  ]);
  const diff = await inspectEntry(api, "diff", state);
  expect(diff.items.map((i) => i.key)).toEqual(["diffExample"]);
});
it("版本对比明确标出顺序调整，内容没改不显示相同前后值", async () => {
  const entry = structuredClone(original);
  entry.draft.meanings.push({
    ...entry.draft.meanings[0]!,
    id: "s2",
    definitions: []
  });
  const old = structuredClone(entry);
  old.draft.meanings.reverse();
  const result = await inspectEntry(reads(entry, old), "diff", state);
  expect(result.items.filter((i) => i.key !== "hiddenExamples")).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ key: "diffOrder", before: "2", after: "1" })
    ])
  );
  expect(
    result.items.some(
      (i) => i.key === "diffDefinition" || i.key === "diffMeaning"
    )
  ).toBe(false);
});
it("内容审查以直接可读的摘录展示申请，标明真实内容范围", () => {
  const text = reviewText(original);
  expect(text).toMatch(/词义 1.*noun.*A2/);
  expect(text).toContain("the middle");
  expect(text).not.toContain('"definitions":');
});
it.each([
  ["center 有哪些内容还没有完善？", "diagnose"],
  ["哪些地方没有填完整？", "diagnose"],
  ["帮我看看 center 有没有达到发布要求", "check"],
  ["为什么这个词条发不了？", "check"],
  ["刚才的词跟线上版本差在哪？", "diff"],
  ["center 的释义有没有问题？", "review"],
  ["这个词条的例句和翻译怎么样？", "review"]
])("检查指令覆盖编辑常见追问 %s", (q, inspect) =>
  expect(inspectionIntent(q)).toMatchObject({ inspect })
);
it("版本对比不返回未指定的历史版本，缺失和不一致时不能说未发布", async () => {
  const api = reads();
  expect(
    (await inspectEntry(api, "diff", state, () => true, { versions: [2, 4] }))
      .summary
  ).toBe("onlyCurrent");
  await expect(
    inspectEntry(api, "diff", { ...state, current: null })
  ).rejects.toThrow(/changed/);
  expect(api.publication).not.toHaveBeenCalled();
});
it("发布检查期间共享例句发生变化，不能显示过期的通过结论", async () => {
  const api = reads({ ...original, sentence_resources: [sentence()] });
  api.entryStates.mockResolvedValue([
    { ...state, sentence_revisions: [{ id: "s", revision: 3 }] }
  ]);
  await expect(inspectEntry(api, "check", state)).rejects.toThrow(/changed/);
});

it("发布检查通过仍显示非阻塞提醒，不把跟读未准备误报成阻塞", async () => {
  const api = reads();
  const preview = await api.publicationPreview();
  api.publicationPreview.mockResolvedValue({
    ...preview,
    can_publish: true,
    issues: [],
    follow_along_readiness: [{ locale: "en-GB", state: "not_prepared" }]
  } as typeof preview);
  const result = await inspectEntry(api, "check", state);
  expect(result.summary).toBe("checkClear");
  expect(result.items.map((i) => i.key)).toEqual(["advisory", "readiness"]);
  expect(JSON.stringify(result)).not.toContain("not_prepared");
});
it("发布检查返回错位版本或其他词条时不展示检查结果", async () => {
  const api = reads();
  api.publicationPreview.mockResolvedValue({
    ...(await api.publicationPreview()),
    entry_id: "other",
    revision: 8
  });
  await expect(inspectEntry(api, "check", state)).rejects.toThrow(/changed/);
});
it("检查词条取消后不再继续请求发布检查", async () => {
  const api = reads();
  await expect(inspectEntry(api, "check", state, () => false)).rejects.toThrow(
    /changed/
  );
  expect(api.publicationPreview).not.toHaveBeenCalled();
});
it("检查指令显式使用英文和繁体技能时刷新仍能识别对应操作", () => {
  for (const q of ["Compare versions", "版本對比", "/diff center"])
    expect(inspectionIntent(q)).toMatchObject({ inspect: "diff" });
  expect(inspectionIntent("Publication check")).toEqual({ inspect: "check" });
  expect(inspectionIntent("Review content")).toEqual({ inspect: "review" });
  expect(inspectionIntent("Diagnose entry")).toEqual({ inspect: "diagnose" });
});
it("版本对比没有权限看例句时不展示发布版里独有的内容，不混淆为删除", async () => {
  const before = { ...original, sentence_resources: [sentence()] };
  const api = reads(original, before);
  const result = await inspectEntry(api, "diff", state);
  expect(result.items).toContainEqual({ key: "hiddenExamples" });
  expect(JSON.stringify(result)).not.toContain("In the center.");
});
it("检查指令区分发布状态、具体草稿和模板讨论", () => {
  expect(inspectionIntent("这个词条发布了没？")).toBeUndefined();
  expect(inspectionIntent("发布检查是什么意思？")).toBeUndefined();
  expect(inspectionIntent("提炼规则和试词有什么区别？")).toBeUndefined();
  expect(inspectionIntent("帮我看看这个词条有什么问题")).toMatchObject({
    inspect: "diagnose"
  });
  expect(inspectionIntent("对比 center 的草稿和线上版")).toMatchObject({
    inspect: "diff",
    word: "center"
  });
  expect(inspectionIntent("center 的草稿和已发布版有什么差别？")).toMatchObject(
    { inspect: "diff", word: "center" }
  );
});

it("内容审查材料区分无例句与例句不可见，不能凭权限推断词条为空", () => {
  expect(reviewText(original)).toContain("未提供例句资源");
  expect(reviewText({ ...original, sentence_resources: [] })).not.toContain(
    "未提供例句资源"
  );
});
it("检查指令不会把普通对话中的产品诊断或版本询问当成查词", () => {
  for (const q of [
    "诊断一下刚才的网络问题",
    "工作台版本有哪些变化？",
    "我的模板版本改了什么？",
    "为什么聊天记录不完整？",
    "你的版本与之前有什么区别？"
  ])
    expect(inspectionIntent(q)).toBeUndefined();
});
function pronunciationDraft(spelling: string, actual: string) {
  const entry = structuredClone(original);
  entry.draft.form_editor = {
    forms_format: "shared_v1",
    pos: [],
    contents: [
      {
        id: "content",
        dialect_rules: {},
        regional_variants: {
          mode: "common",
          common: {
            id: "variant",
            spelling,
            origin: "manual",
            pronunciations: [
              {
                id: "pron",
                dict_phonetic: actual ? "IPA" : "",
                actual_pron: actual,
                style: "standard"
              }
            ]
          }
        }
      }
    ]
  } as unknown as NextEntry["draft"]["form_editor"];
  return entry;
}
it("交付回归：空拼写和占位读音都属于待补内容", async () => {
  const result = await inspectEntry(
    reads(pronunciationDraft(" ", "")),
    "diagnose",
    state
  );
  expect(result.items.map((x) => x.key)).toEqual(
    expect.arrayContaining(["needSpelling", "needPronunciation"])
  );
});
it("交付回归：实际发音变化可定位到读音及改前改后文本", async () => {
  const diff = await inspectEntry(
    reads(
      pronunciationDraft("center", "new"),
      pronunciationDraft("center", "old")
    ),
    "diff",
    state
  );
  expect(diff.items).toContainEqual(
    expect.objectContaining({
      key: "diffPronunciation",
      before: expect.stringContaining("old"),
      after: expect.stringContaining("new")
    })
  );
});

it.each([
  "/diff v2 v4",
  "/diff center v2 和 v4",
  "/diff center v2、v4",
  "/diff center, bank v2 v4",
  "/diff center v2 vs v4"
])("复查回归：检查版本在选词前后不丢失 %s", (q) => {
  const intent = inspectionIntent(q);
  expect(intent?.versions).toEqual([2, 4]);
  if (q.includes("center") && !q.includes("bank"))
    expect(intent?.word).toBe("center");
});
it.each([
  ["请 AI 检查一下这个词的释义", undefined],
  ["请对 Dubai 审查一下例句", "Dubai"],
  ["审查一下第 2 个词义", undefined],
  ["审查 apple 第2个词义的释义", "apple"],
  ["诊断 3D 第2个词义", "3D"],
  ["/check AI", "AI"],
  ["请检查 AI 的释义", "AI"]
])("复查回归：区分操作修饰语、词义序号与词头 %s", (q, word) => {
  const i = inspectionIntent(q!);
  expect(i).toBeDefined();
  expect(i?.word).toBe(word);
  expect(i?.choose).not.toBe(true);
});
it.each([
  ["center v9 能发布吗", "center"],
  ["审查一下 bank v9 的释义", "bank"],
  ["请对 AI 检查一下例句", "AI"],
  ["请对 generative AI 检查一下例句", "generative AI"],
  ["检查 CO2 释义", "CO2"],
  ["审查 MP3 例句", "MP3"],
  ["检查 CO12 释义", "CO12"],
  ["请 AI 检查一下这个词的释义", undefined],
  ["检查 apple 的 2 个词义", "apple"]
])("复查回归：分离操作、词头、序号和显式版本 %s", (text, word) => {
  const intent = inspectionIntent(text!);
  expect(intent?.word).toBe(word);
  expect(intent?.choose).not.toBe(true);
});
it.each([
  "/diff “V8 engine” v2 v4",
  "/diff 「V8 engine」 v2 和 v4",
  "对比 “V8 engine” 的草稿 v2 与发布版 v4"
])("复查回归：引号中的版本形词头不参与版本过滤 %s", (text) => {
  expect(inspectionIntent(text)).toMatchObject({
    word: "V8 engine",
    versions: [2, 4]
  });
});

it("复查回归：明确要求检查旧版时不返回新草稿的发布结论", async () => {
  const api = reads();
  for (const q of ["center v8 能发布吗", "/check center v8"]) {
    const intent = inspectionIntent(q);
    expect(intent).toMatchObject({ word: "center", versions: [8] });
    expect(
      (await inspectEntry(api, "check", state, () => true, intent)).summary
    ).toBe("onlyDraft");
  }
  expect(api.get).not.toHaveBeenCalled();
  expect(api.publicationPreview).not.toHaveBeenCalled();
});
it("复查回归：保留版本形词头与词内撇号之间的真实版本范围", () => {
  expect(inspectionIntent("检查 V8 engine 的释义")).toMatchObject({
    word: "V8 engine"
  });
  expect(inspectionIntent("请检查 V8 的例句")).toMatchObject({ word: "V8" });
  expect(inspectionIntent("对比 don't 的 v2 和 don't 的 v4")?.versions).toEqual(
    [2, 4]
  );
  expect(inspectionIntent("请再用 AI 检查一下这个词的释义")).toEqual({
    inspect: "review"
  });
});
it("复查回归：标注发布版的 vs 对比也必须核对两端版本", async () => {
  const intent = inspectionIntent("对比 center 的草稿 v2 vs 发布版 v7");
  expect(intent).toMatchObject({ versions: [2, 7], word: "center" });
  const api = reads();
  expect(
    (await inspectEntry(api, "diff", state, () => true, intent)).summary
  ).toBe("onlyCurrent");
  expect(api.publication).not.toHaveBeenCalled();
});

it.each(["V8 草稿 v9 能发布吗", "V8 的草稿 v9 能发布吗", "/check V8 草稿 v9"])(
  "复查回归：版本形词头和草稿版本分别识别 %s",
  (text) => {
    expect(inspectionIntent(text)).toMatchObject({
      inspect: "check",
      word: "V8",
      versions: [9]
    });
  }
);
it.each([
  "/diff center 草稿 v9 vs 发布版 v7",
  "对比 center 的线上版 v7 与草稿 v9"
])("复查回归：保留对比双方各自指定的版本 %s", (text) => {
  const intent = inspectionIntent(text);
  expect(intent).toMatchObject({
    inspect: "diff",
    word: "center",
    versionRoles: expect.arrayContaining([
      { role: "draft", version: 9 },
      { role: "published", version: 7 }
    ])
  });
});
it.each([
  "center v9 和 v8 都能发布吗",
  "center v9 与 v8 都能发布吗",
  "/check center v9 v8",
  "center 草稿 v9、v8 可以发布吗"
])("复查回归：非对比检查也不能忽略指定的第二版 %s", async (text) => {
  const intent = inspectionIntent(text);
  expect(intent).toMatchObject({ word: "center", versions: [9, 8] });
  const api = reads();
  expect(
    (await inspectEntry(api, "check", state, () => true, intent)).summary
  ).toBe("onlyDraft");
  expect(api.publicationPreview).not.toHaveBeenCalled();
});
it("复查回归：并列词头中重复的 V8 不能变成版本组", () => {
  const intent = inspectionIntent("/check V8, V8 engine");
  expect(intent).toMatchObject({ choose: true, words: ["V8", "V8 engine"] });
  expect(intent?.versions).toBeUndefined();
});
it("复查回归：V8 词头后跟版本可直接预检", async () => {
  const intent = inspectionIntent("/check V8 v9");
  expect(intent).toMatchObject({ word: "V8", versions: [9] });
  const api = reads();
  await inspectEntry(api, "check", state, () => true, intent);
  expect(api.publicationPreview).toHaveBeenCalledTimes(1);
});
