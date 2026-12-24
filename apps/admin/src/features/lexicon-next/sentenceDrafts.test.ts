import { expect, it } from "vitest";
import type { NextDraft, NextSentence } from "@tsz/types";
import {
  cleanSentenceVariant,
  draftSentenceError,
  newSentenceVariant,
  sentenceChanges,
  useSentenceDrafts
} from "./sentenceDrafts";
import { act, renderHook } from "@testing-library/react";

const source: NextSentence = {
  id: "sentence",
  target_language: "en",
  owner_id: "owner",
  revision: 3,
  updated_at: "",
  reference_count: 2,
  draft: {
    schema_version: 1,
    variants: [
      {
        id: "uk",
        locale: "en-GB",
        level: "A1",
        content: { version: 2, text: "A centre.", annotations: [] },
        translations: [
          {
            id: "hant",
            locale: "zh-Hant",
            style: "balanced_fluency",
            content: { version: 2, text: "保留繁體", annotations: [] }
          }
        ]
      },
      {
        id: "us",
        locale: "en-US",
        level: "A2",
        content: { version: 2, text: "A center.", annotations: [] },
        translations: []
      }
    ]
  }
};
it("只提交变更的语言，保留共同修订并排除其他媒介语与已移除引用", () => {
  const value = structuredClone(source);
  value.draft.variants[0]!.content.text = "British draft.";
  value.draft.variants[1]!.content.text = "American draft.";
  const changes = sentenceChanges(
    [source],
    { sentence: value },
    ["sentence"],
    "zh-Hans"
  );
  expect(
    changes.map((v) => [v.id, v.expected_revision, v.target_locale])
  ).toEqual([
    ["sentence", 3, "en-GB"],
    ["sentence", 3, "en-US"]
  ]);
  expect(changes.every((v) => v.variant.translations.length === 0)).toBe(true);
  expect(
    value.draft.variants.find((v) => v.locale === "en-GB")!.translations[0]!
      .content.text
  ).toBe("保留繁體");
  expect(sentenceChanges([source], { sentence: value }, [], "zh-Hans")).toEqual(
    []
  );
  expect(
    sentenceChanges(
      [source],
      { sentence: structuredClone(source) },
      ["sentence"],
      "zh-Hans"
    )
  ).toEqual([]);
});
it("词条刷新例句后，已编辑的例句继续提交原修订号", () => {
  const edited = structuredClone(source);
  edited.draft.variants[0]!.content.text = "Edited locally.";
  const latest = structuredClone(source);
  latest.revision = 4;
  latest.draft.variants[0]!.content.text = "Edited on the server.";

  expect(
    sentenceChanges([latest], { sentence: edited }, [source.id], "zh-Hans")
  ).toMatchObject([{ expected_revision: 3, target_locale: "en-GB" }]);
});

it("已有例句添加另一方言时，原文填写后仍须选择该方言的等级", () => {
  const current = structuredClone(source);
  current.draft.variants = [current.draft.variants[0]!];
  const draft = structuredClone(current);
  const american = newSentenceVariant("en-US");
  american.content.text = "We took the subway downtown.";
  draft.draft.variants.push(american);
  const buildChanges = () =>
    sentenceChanges([current], { sentence: draft }, ["sentence"], "zh-Hans");

  expect(draftSentenceError(buildChanges())).toBe("请选择例句等级。");
  american.level = "B1";
  const changes = buildChanges();
  expect(draftSentenceError(changes)).toBeUndefined();
  expect(changes).toHaveLength(1);
  expect(changes[0]?.variant).toMatchObject({ locale: "en-US", level: "B1" });
});
it("默认零分的空白译文不提交，非零评分的半填行须补齐正文", () => {
  const value = structuredClone(source.draft.variants[1]!);
  const empty = {
    id: "empty",
    locale: "zh-Hans",
    style: "balanced_fluency" as const,
    content: { version: 2 as const, text: "", annotations: [] },
    metadata: { freedom: null as number | null, sources: [] }
  };
  value.translations = [empty];
  expect(cleanSentenceVariant(value).translations).toEqual([]);
  value.translations.push({
    ...empty,
    id: "zero",
    metadata: { freedom: 0, sources: [] }
  });
  expect(cleanSentenceVariant(value).translations).toEqual([]);
  value.translations.push({
    ...empty,
    id: "scored",
    metadata: { freedom: 52, sources: [] }
  });
  expect(cleanSentenceVariant(value).translations.map((v) => v.id)).toEqual([
    "scored"
  ]);
  expect(
    draftSentenceError([
      {
        id: "sentence",
        expected_revision: 3,
        target_locale: "en-US",
        medium_locale: "zh-Hans",
        variant: cleanSentenceVariant(value)
      }
    ])
  ).toContain("译文不能为空");
});
it("有正文的历史空值按零分提交，已有评分保留且不改输入", () => {
  const value = structuredClone(source.draft.variants[1]!);
  const legacy = {
    id: "legacy",
    locale: "zh-Hans",
    style: "balanced_fluency" as const,
    content: { version: 2 as const, text: "译文", annotations: [] },
    metadata: { freedom: null as number | null, sources: [] }
  };
  value.translations = [
    legacy,
    { ...legacy, id: "scored", metadata: { freedom: 52, sources: [] } }
  ];
  const rows = cleanSentenceVariant(value).translations;
  expect(rows[0]).toMatchObject({
    style: "word_for_word",
    metadata: { freedom: 0 }
  });
  expect(rows[1]).toEqual(value.translations[1]);
  expect(value.translations[0]!.metadata!.freedom).toBeNull();
});
it("新引用的既有资源保留原版本，修改不能误认为新建或无变更", () => {
  const word: NextDraft = {
    schema_version: 1 as const,
    headword: "centre",
    forms: [],
    meanings: [
      {
        id: "meaning",
        part_of_speech: "noun",
        definitions: [],
        equivalents: [],
        sentence_ids: [source.id]
      }
    ]
  };
  const { result } = renderHook(() => useSentenceDrafts([], word, "zh-Hans"));
  act(() => result.current.importResource(source));
  expect(result.current.dirty).toBe(false);
  act(() =>
    result.current.update(source, {
      ...source.draft.variants[0]!,
      content: { version: 2, text: "Imported edit.", annotations: [] }
    })
  );
  expect(result.current.changes[0]).toMatchObject({
    id: source.id,
    expected_revision: 3,
    target_locale: "en-GB"
  });
  expect(
    result.current.resources[source.id]!.draft.variants.find(
      (v) => v.locale === "en-GB"
    )!.translations[0]!.locale
  ).toBe("zh-Hant");
});

it("提交文字时只解除与新正文不匹配的旧合成音频，保留新生成的版本", () => {
  const saved = structuredClone(source);
  const uk = saved.draft.variants[0]!;
  uk.voice_profile = {
    voices: [
      {
        voice_id: "first",
        enabled: true,
        rate_percent: 0,
        audio_asset_id: "old-first"
      },
      {
        voice_id: "second",
        enabled: true,
        rate_percent: 0,
        audio_asset_id: "old-second"
      }
    ]
  };
  const edited = structuredClone(saved);
  const variant = edited.draft.variants[0]!;
  variant.translations = [];
  const payload = () =>
    sentenceChanges([saved], { sentence: edited }, [saved.id], "zh-Hant")[0]!
      .variant;
  uk.content = {
    version: 1,
    text: variant.content.text,
    spans: [],
    liaisons: []
  };
  expect(payload().voice_profile).toEqual(uk.voice_profile);
  uk.content = {
    version: 2,
    text: variant.content.text,
    annotations: [{ at: 2, duration_ms: 250, type: "pause" }]
  };
  variant.content = {
    version: 2,
    text: uk.content.text,
    annotations: [{ type: "pause", at: 2, duration_ms: 250 }]
  };
  expect(payload().voice_profile).toEqual(uk.voice_profile);
  variant.content.text = "New text.";
  variant.voice_profile!.voices[0]!.audio_asset_id = "new-first";
  const voices = payload().voice_profile!.voices;
  expect(voices[0]!.audio_asset_id).toBe("new-first");
  expect(voices[1]).toEqual({
    voice_id: "second",
    enabled: true,
    rate_percent: 0
  });
  expect(uk.voice_profile.voices[1]!.audio_asset_id).toBe("old-second");
  variant.content = uk.content;
  variant.voice_profile!.voices[1]!.rate_percent = 15;
  expect(payload().voice_profile!.voices[1]!.audio_asset_id).toBeUndefined();
});

it("未保存的正文和配音变更不预览旧录音，原草稿绑定保留供保存复用", () => {
  const audioSource = structuredClone(source);
  audioSource.draft.variants[0]!.voice_profile = {
    voices: [
      {
        voice_id: "voice",
        enabled: true,
        rate_percent: 0,
        audio_asset_id: "old-audio"
      }
    ]
  };
  const word: NextDraft = {
    schema_version: 1 as const,
    headword: "centre",
    forms: [],
    meanings: [
      {
        id: "meaning",
        part_of_speech: "noun",
        definitions: [],
        equivalents: [],
        sentence_ids: [source.id]
      }
    ]
  };
  const { result } = renderHook(() =>
    useSentenceDrafts([audioSource], word, "zh-Hans")
  );
  const variant = () =>
    result.current.previewResources[source.id]!.draft.variants.find(
      (v) => v.locale === "en-GB"
    )!;
  expect(variant().voice_profile?.voices[0]!.audio_asset_id).toBe("old-audio");
  act(() =>
    result.current.update(audioSource, {
      ...audioSource.draft.variants[0]!,
      content: { version: 2, text: "Changed text.", annotations: [] }
    })
  );
  expect(variant().voice_profile).toBeUndefined();
  expect(
    result.current.resources[source.id]!.draft.variants.find(
      (v) => v.locale === "en-GB"
    )!.voice_profile?.voices[0]!.audio_asset_id
  ).toBe("old-audio");
  act(() =>
    result.current.update(audioSource, {
      ...audioSource.draft.variants[0]!,
      voice_profile: {
        voices: [
          {
            voice_id: "voice",
            enabled: true,
            rate_percent: 10,
            audio_asset_id: "old-audio"
          }
        ]
      }
    })
  );
  expect(variant().voice_profile).toBeUndefined();
  act(() => result.current.update(audioSource, audioSource.draft.variants[0]!));
  expect(variant().voice_profile?.voices[0]!.audio_asset_id).toBe("old-audio");
});

it("按回读的已保存例句、当前方言和引用计算待补配音", () => {
  const word: NextDraft = {
    schema_version: 1,
    headword: "centre",
    forms: [],
    meanings: [
      {
        id: "meaning",
        part_of_speech: "noun",
        definitions: [],
        equivalents: [],
        sentence_ids: [source.id]
      }
    ]
  };
  const saved = structuredClone(source);
  const uk = saved.draft.variants[0]!;
  uk.audio_assets = [
    {
      id: "original-recording",
      locale: "en-GB",
      gender: "female",
      is_default: true,
      content_type: "audio/mpeg",
      size_bytes: 200,
      original_name: "original.mp3",
      created_at: "2026-12-12T00:00:00Z"
    }
  ];
  const unrelated = { ...source, id: "unrelated" };
  const { result, rerender } = renderHook(
    ({ target, base }) => useSentenceDrafts(base, word, "zh-Hans", target),
    { initialProps: { target: "en-GB", base: [saved, unrelated] } }
  );
  expect(result.current.audioAvailable).toBe(false);
  expect(result.current.hasPendingAudio).toBe(false);
  rerender({ target: "en-US", base: [saved, unrelated] });
  expect(result.current.hasPendingAudio).toBe(true);
  expect(result.current.audioQueue).toEqual([]);
  expect(result.current.changes).toEqual([]);
});

it("只改译文时保留匹配的录音，改原文时移除旧录音并保留新录音", () => {
  const saved = structuredClone(source);
  saved.draft.variants[0]!.audio_assets = [
    {
      id: "old-recording",
      locale: "en-GB",
      gender: "female",
      is_default: true,
      content_type: "audio/mpeg",
      size_bytes: 200,
      original_name: "original.mp3",
      created_at: "2026-12-12T00:00:00Z"
    }
  ];
  const updated = structuredClone(saved);
  const variant = updated.draft.variants[0]!;
  variant.translations.push({
    id: "hans",
    locale: "zh-Hans",
    style: "balanced_fluency",
    content: { version: 2, text: "中心", annotations: [] }
  });
  const changes = () =>
    sentenceChanges([saved], { sentence: updated }, ["sentence"], "zh-Hans");
  expect(changes()[0]?.variant.audio_assets?.map((asset) => asset.id)).toEqual([
    "old-recording"
  ]);
  variant.content.text = "A new example.";
  variant.audio_assets!.push({
    ...variant.audio_assets![0]!,
    id: "new-recording"
  });
  expect(changes()[0]?.variant.audio_assets?.map((asset) => asset.id)).toEqual([
    "new-recording"
  ]);
});

it("解除引用时按当前草稿判断是否仍保存编辑，忽略例句库的引用计数", () => {
  const entry = (n: number): NextDraft => ({
    schema_version: 1,
    headword: "centre",
    forms: [],
    meanings: Array.from({ length: n }, (_, i) => ({
      id: String(i),
      part_of_speech: "noun",
      definitions: [],
      equivalents: [],
      sentence_ids: [source.id]
    }))
  });
  const { result, rerender } = renderHook(
    (n: number) => useSentenceDrafts([source], entry(n), "zh-Hans"),
    { initialProps: 2 }
  );
  act(() =>
    result.current.update(source, {
      ...source.draft.variants[0]!,
      content: { version: 2, text: "Revised centre.", annotations: [] }
    })
  );
  expect(result.current.hasOtherReference(source.id)).toBe(true);
  rerender(1);
  expect(result.current.hasOtherReference(source.id)).toBe(false);
  expect(result.current.changes[0]?.variant.content.text).toBe(
    "Revised centre."
  );
  rerender(0);
  expect(result.current.changes).toEqual([]);
});
