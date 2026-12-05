import {
  primaryRegionalVariant,
  pronunciationPlaybackSource
} from "@tsz/shared";
import { describe, expect, it } from "vitest";
import { synthesisForLocale } from "@tsz/shared";
import type {
  AdminSpeechVoice,
  AudioAssetV3,
  FormContentV3,
  FormContentVariantV3,
  SharedFormsStepContentV3,
  VoiceProfileV3,
  WordConcreteFormV3
} from "@tsz/types";
import { applyFormsStructure, expandFormContents } from "./sharedFormsModel";
import {
  commonFormFixture,
  formsFixture,
  pronunciationFixture,
  ukUsFormFixture,
  uuidFromInt
} from "./fixtures";
import {
  applyFormCopy,
  FormCopyVoiceCatalogueRequired,
  planFormCopy
} from "./formCopyModel";

function profile(id: string, inherited = false): VoiceProfileV3 {
  return {
    voices: [
      {
        voice_id: id,
        enabled: true,
        rate_percent: 12,
        pitch_semitones: 2,
        volume_percent: 90,
        style: "cheerful",
        style_degree: 1.5,
        role: "YoungAdultFemale",
        output_format: "wav",
        version_id: uuidFromInt(900),
        version_name: "慢速",
        locale: "en-GB",
        audio_asset_id: `${id}-audio`
      },
      {
        voice_id: `${id}-disabled`,
        enabled: false,
        rate_percent: -10,
        locale: "en-GB",
        audio_asset_id: `${id}-disabled-audio`
      }
    ],
    ...(inherited
      ? {
          dubbing: {
            area: "azure" as const,
            uk: { mode: "inherit" as const },
            us: { mode: "inherit" as const }
          }
        }
      : {})
  };
}

function recording(id: string): AudioAssetV3 {
  return {
    id,
    locale: "en-GB",
    gender: "female",
    content_type: "audio/mpeg",
    size_bytes: 42,
    original_name: `${id}.mp3`,
    created_at: "2026-10-01T00:00:00Z"
  };
}

function recordingFor(
  id: string,
  locale: "en-GB" | "en-US",
  is_default = true
): AudioAssetV3 {
  return { ...recording(id), locale, ...(is_default ? { is_default } : {}) };
}

function setup(source?: WordConcreteFormV3, target?: WordConcreteFormV3) {
  const forms = applyFormsStructure(
    { forms_format: "shared_v1", contents: [], pos: [] },
    formsFixture({
      forms: [
        source ?? commonFormFixture({ spelling: "old word" }),
        target ??
          commonFormFixture({
            id: uuidFromInt(700),
            spelling: "longer spelling"
          })
      ]
    })
  ) as SharedFormsStepContentV3;
  return {
    forms,
    sourceId: forms.pos[0]!.forms[0]!.id,
    targetId: forms.pos[0]!.forms[1]!.id
  };
}

function variant(
  content: FormContentV3,
  side: "uk" | "us" = "uk"
): FormContentVariantV3 {
  return primaryRegionalVariant(content.regional_variants, side);
}

function rich(text: string) {
  return {
    version: 2 as const,
    text,
    annotations: [{ type: "italic" as const, start: 0, end: 1 }]
  };
}

function speech(text: string, voice: VoiceProfileV3) {
  return {
    content: { version: 2 as const, text, annotations: [] },
    voice_profile: voice
  };
}

it.each(["automatic", "manual"] as const)(
  "空音标不能覆盖已有音标（%s）",
  (mode) => {
    const { forms, sourceId, targetId } = setup();
    const source = variant(forms.contents[0]!).pronunciations[0]!;
    const target = variant(forms.contents[1]!).pronunciations[0]!;
    source.dict_phonetic = "";
    source.actual_pron = "  ";
    const mapping =
      mode === "manual"
        ? { uk: { [target.id]: source.id }, us: { [target.id]: source.id } }
        : undefined;

    expect(() =>
      applyFormCopy(
        forms,
        planFormCopy(forms, sourceId, targetId, "phonetics", mapping)
      )
    ).toThrow(
      expect.objectContaining({ messageKey: "copy_source_phonetics_empty" })
    );
    expect(target.actual_pron).toBe("centre");
  }
);

it.each(["dictionary", "azure"] as const)(
  "部分来源保留目标已有的实际发音和富文本（%s）",
  (mode) => {
    const { forms, sourceId, targetId } = setup();
    const source = variant(forms.contents[0]!).pronunciations[0]!;
    const target = variant(forms.contents[1]!).pronunciations[0]!;
    source.actual_pron = "";
    source.dict_phonetic = mode === "dictionary" ? "ˈsɔːs" : "";
    if (mode === "azure")
      source.synthesis = { alphabet: "ipa", ipa: "ˈsɔːs", ups: "" };
    target.actual_pron_rich = rich("centre");

    const copied = variant(
      applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "phonetics"))
        .contents[1]!
    ).pronunciations[0]!;
    expect(copied.actual_pron).toBe("centre");
    expect(copied.actual_pron_rich).toEqual(rich("centre"));
    expect(copied.dict_phonetic).toBe(
      mode === "dictionary" ? "ˈsɔːs" : "sen-tre"
    );
    if (mode === "azure") expect(copied.synthesis?.uk?.ipa).toBe("ˈsɔːs");
  }
);

it.each(["phonetics", "voices"] as const)(
  "同侧总读法数相同，但各拼写读法数不同时要求确认（%s）",
  (kind) => {
    const form = (id: number, counts: number[]): WordConcreteFormV3 => {
      const base = ukUsFormFixture({ id: uuidFromInt(id) });
      return {
        ...base,
        regional_variants: {
          mode: "uk_us_many",
          uk: counts.map((count, index) => ({
            ...base.regional_variants.uk,
            id: uuidFromInt(id + 10 + index),
            spelling: `spelling-${index}`,
            pronunciations: Array.from({ length: count }, (_, row) =>
              pronunciationFixture({
                id: uuidFromInt(id + 20 + index * 3 + row),
                style: "citation",
                synthesis: { alphabet: "ipa", ipa: "s", ups: "" }
              })
            )
          })),
          us: [base.regional_variants.us]
        }
      };
    };
    const { forms, sourceId, targetId } = setup(
      form(500, [1, 2]),
      form(700, [2, 1])
    );
    const plan = planFormCopy(forms, sourceId, targetId, kind);
    expect(plan.needsMapping).toBe(true);
    expect(plan.matches.filter((match) => match.side === "uk")).toEqual(
      Array.from({ length: 3 }, () =>
        expect.objectContaining({ source: null, requiresMapping: true })
      )
    );
  }
);

it("复制英式上传录音时保留目标旧格式的美式 IPA 和 UPS", () => {
  const { forms, sourceId, targetId } = setup();
  const source = variant(forms.contents[0]!).pronunciations[0]!;
  source.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: { source: "upload", ipa: "", ups: "" },
    us: { source: "none", ipa: "", ups: "" }
  };
  source.audio_assets = [recordingFor("source-uk", "en-GB")];
  variant(forms.contents[1]!).pronunciations[0]!.synthesis = {
    alphabet: "ipa",
    ipa: "ˈtɑɹɡət",
    ups: "T AA R G AH T"
  };
  const copied = variant(
    applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "voices"))
      .contents[1]!
  ).pronunciations[0]!;
  expect(copied.synthesis?.uk?.source).toBe("upload");
  expect(copied.audio_assets?.map((asset) => asset.id)).toEqual(["source-uk"]);
  expect(synthesisForLocale(copied.synthesis!, "en-US")).toMatchObject({
    ipa: "ˈtɑɹɡət",
    ups: "T AA R G AH T"
  });
});

it("复制音标将目标的默认拼写音色迁入新活动 IPA", () => {
  const { forms, sourceId, targetId } = setup();
  const from = variant(forms.contents[0]!).pronunciations[0]!;
  from.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: { source: "ipa", ipa: "s", ups: "" }
  };
  const target = variant(forms.contents[1]!);
  target.spelling_speech = speech(target.spelling, profile("target-uk"));
  const next = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "phonetics")
  );
  const copied = variant(next.contents[1]!).pronunciations[0]!;
  expect(
    copied.synthesis?.uk?.ipa_speech?.voice_profile.voices[0]
  ).toMatchObject({
    voice_id: "target-uk",
    rate_percent: 12,
    enabled: true
  });
  expect(synthesisForLocale(copied.synthesis!, "en-US").use_spelling).toBe(
    true
  );
});

it.each(["current", "legacy", "versioned-legacy"] as const)(
  "复制音标保留被跳过的读法和迁入音色（旧音色：%s）",
  (format) => {
    const legacy = format !== "current";
    const { forms, sourceId, targetId } = setup();
    const from = variant(forms.contents[0]!);
    const to = variant(forms.contents[1]!);
    from.pronunciations[0]!.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: { source: "spelling", ipa: "s", ups: "" },
      us: { source: "none", ipa: "", ups: "" }
    };
    to.pronunciations[0]!.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: {
        source: "ipa",
        ipa: "t",
        ups: "",
        ipa_speech: speech(to.spelling, profile("own-uk"))
      },
      us: { source: "none", ipa: "", ups: "" }
    };
    if (legacy)
      to.pronunciations[0]!.synthesis!.uk!.ipa_speech!.voice_profile = {
        voices: [
          {
            voice_id: "own-uk",
            enabled: true,
            rate_percent: 12,
            ...(format === "versioned-legacy"
              ? { version_id: uuidFromInt(990), version_name: "Keep version" }
              : {})
          }
        ]
      };
    from.pronunciations.push(pronunciationFixture({ id: uuidFromInt(711) }));
    const empty = pronunciationFixture({ id: uuidFromInt(712) });
    to.pronunciations.push(empty);
    const plan = planFormCopy(forms, sourceId, targetId, "phonetics", {
      uk: { [empty.id]: null },
      us: { [empty.id]: null }
    });
    const voice: AdminSpeechVoice = {
      alias: "own-uk",
      display_name: "Legacy UK",
      locale: "en-GB",
      accent: "gb",
      gender: "female",
      is_common: true,
      capabilities: {
        styles: [],
        min_rate_percent: -50,
        max_rate_percent: 50,
        min_pitch_semitones: -12,
        max_pitch_semitones: 12
      }
    };
    if (legacy) {
      expect(() => applyFormCopy(forms, plan)).toThrow(
        FormCopyVoiceCatalogueRequired
      );
      expect(() => applyFormCopy(forms, plan, [], new Map())).toThrow(/口音/);
    }
    const next = applyFormCopy(
      forms,
      plan,
      [],
      new Map([[voice.alias, voice]])
    );
    const copied = variant(next.contents[1]!);
    expect(copied.spelling_speech).toBeUndefined();
    expect(
      copied.pronunciations[0]?.synthesis?.uk?.spelling_speech?.voice_profile
        .voices[0]?.voice_id
    ).toBe("own-uk");
    expect(copied.pronunciations[1]).toEqual(empty);
  }
);

it("复制音标切回已有的专属拼写配音时不改共享配置", () => {
  const { forms, sourceId, targetId } = setup();
  const from = variant(forms.contents[0]!).pronunciations[0]!;
  const to = variant(forms.contents[1]!);
  const dedicated = speech(to.spelling, profile("dedicated"));
  from.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: { source: "spelling", ipa: "s", ups: "" }
  };
  to.pronunciations[0]!.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: { source: "ipa", ipa: "t", ups: "", spelling_speech: dedicated }
  };
  const copied = variant(
    applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "phonetics"))
      .contents[1]!
  );
  expect(copied.spelling_speech).toBeUndefined();
  expect(copied.pronunciations[0]?.synthesis?.uk).toMatchObject({
    source: "spelling",
    spelling_speech: dedicated
  });
});

it.each(["split", "conflict", "keep-recommendation", "keep-legacy"] as const)(
  "英美共用拼写时逐侧核对迁入的音色（%s）",
  (scenario) => {
    const differentSides = scenario !== "conflict";
    const { forms, sourceId, targetId } = setup();
    const from = variant(forms.contents[0]!);
    const target = variant(forms.contents[1]!);
    from.pronunciations = [0, 1].map((index) =>
      pronunciationFixture({
        id: uuidFromInt(500 + index),
        synthesis: {
          alphabet: "ipa",
          ipa: "",
          ups: "",
          uk: {
            source: index === 0 || !differentSides ? "spelling" : "ipa",
            ipa: "s",
            ups: ""
          },
          us: {
            source: index === 1 && differentSides ? "spelling" : "ipa",
            ipa: "s",
            ups: ""
          }
        }
      })
    );
    target.pronunciations = [0, 1].map((index) => {
      const voicesFor = (side: "uk" | "us") => ({
        voices: [
          {
            ...profile(`${side}-${index}`).voices[0]!,
            locale: side === "uk" ? ("en-GB" as const) : ("en-US" as const),
            version_id: uuidFromInt(610 + index * 2 + (side === "us" ? 1 : 0))
          }
        ]
      });
      return pronunciationFixture({
        id: uuidFromInt(600 + index),
        synthesis: {
          alphabet: "ipa",
          ipa: "",
          ups: "",
          uk: {
            source: "ipa",
            ipa: "t",
            ups: "",
            ipa_speech: speech(target.spelling, voicesFor("uk"))
          },
          us: {
            source: "ipa",
            ipa: "t",
            ups: "",
            ipa_speech: speech(target.spelling, voicesFor("us"))
          }
        }
      });
    });
    const usRecommendation = {
      mode: "inherit" as const,
      recommendations: [
        {
          group_id: uuidFromInt(801),
          recommendation_id: uuidFromInt(802),
          contribution_id: uuidFromInt(803),
          voice_id: "old-us"
        }
      ]
    };
    const keepOtherSide =
      scenario === "keep-recommendation" || scenario === "keep-legacy";
    const legacy = {
      voice_id: "legacy-us",
      rate_percent: 0,
      accent: "us" as const,
      enabled: true
    };
    if (keepOtherSide) {
      target.pronunciations[1]!.synthesis!.us!.source = "spelling";
      target.spelling_speech = speech(target.spelling, {
        voices: scenario === "keep-legacy" ? [legacy] : [],
        dubbing: {
          area: "word",
          uk: { mode: "inherit" },
          us: usRecommendation
        }
      });
    }

    const plan = planFormCopy(forms, sourceId, targetId, "phonetics");
    if (!differentSides) {
      expect(() => applyFormCopy(forms, plan)).toThrow(
        "所选映射或跳过项无法同时保留"
      );
      expect(target.spelling_speech).toBeUndefined();
      return;
    }
    const voice: AdminSpeechVoice = {
      alias: legacy.voice_id,
      locale: "en-US",
      accent: "us",
      display_name: "Legacy US",
      gender: "female",
      is_common: true,
      capabilities: {
        styles: [],
        min_rate_percent: -50,
        max_rate_percent: 50,
        min_pitch_semitones: -12,
        max_pitch_semitones: 12
      }
    };
    if (scenario === "keep-legacy")
      expect(() => applyFormCopy(forms, plan)).toThrow(
        FormCopyVoiceCatalogueRequired
      );
    const copied = variant(
      applyFormCopy(forms, plan, [], new Map([[voice.alias, voice]]))
        .contents[1]!
    );
    expect(
      copied.spelling_speech?.voice_profile.voices.map(
        (voice) => voice.voice_id
      )
    ).toEqual(
      scenario === "keep-legacy"
        ? ["legacy-us", "uk-0"]
        : keepOtherSide
          ? ["uk-0"]
          : ["uk-0", "us-1"]
    );
    if (scenario === "keep-legacy")
      expect(copied.spelling_speech?.voice_profile.voices).toContainEqual(
        expect.objectContaining({
          ...legacy,
          locale: "en-US",
          version_id: expect.any(String),
          version_name: "Legacy US"
        })
      );
    if (keepOtherSide)
      expect(copied.spelling_speech?.voice_profile.dubbing?.us).toEqual(
        usRecommendation
      );
    expect(
      copied.pronunciations.map((row) => [
        row.synthesis?.uk?.source,
        row.synthesis?.us?.source
      ])
    ).toEqual([
      ["spelling", "ipa"],
      ["ipa", "spelling"]
    ]);
  }
);

it("重复复制同一套命名音色保留目标版本和已生成的资产引用", () => {
  const { forms, sourceId, targetId } = setup();
  const from = variant(forms.contents[0]!).pronunciations[0]!;
  const to = variant(forms.contents[1]!).pronunciations[0]!;
  from.voice_profile = { voices: [profile("donor").voices[0]!] };
  to.voice_profile = { voices: [] };
  const copied = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "voices")
  );
  const target = variant(copied.contents[1]!).pronunciations[0]!;
  target.voice_profile!.voices[0]!.audio_asset_id = "target-generated";
  const repeated = applyFormCopy(
    copied,
    planFormCopy(copied, sourceId, targetId, "voices")
  );
  expect(repeated).toBe(copied);
  expect(target.voice_profile!.voices[0]!.audio_asset_id).toBe(
    "target-generated"
  );
});

it("显式映射到同一拼写来源的等效音色可以共用一套目标版本", () => {
  const base = ukUsFormFixture();
  const source: WordConcreteFormV3 = {
    ...base,
    regional_variants: {
      mode: "uk_us_many",
      uk: [0, 1].map((index) => ({
        ...base.regional_variants.uk,
        id: uuidFromInt(510 + index),
        spelling: `source-${index}`,
        pronunciations: [
          pronunciationFixture({
            id: uuidFromInt(520 + index),
            voice_profile: {
              voices: [
                {
                  ...profile("source").voices[0]!,
                  version_id: uuidFromInt(530 + index),
                  volume_percent: index === 0 ? 100 : undefined
                }
              ]
            }
          })
        ]
      })),
      us: [{ ...base.regional_variants.us, pronunciations: [] }]
    }
  };
  const { forms, sourceId, targetId } = setup(
    source,
    commonFormFixture({
      id: uuidFromInt(700),
      pronunciations: [0, 1].map((index) =>
        pronunciationFixture({
          id: uuidFromInt(710 + index),
          synthesis: { alphabet: "ipa", ipa: "", ups: "", use_spelling: true }
        })
      )
    })
  );
  const from = forms.contents[0]!.regional_variants;
  if (from.mode !== "uk_us_many")
    throw new Error("expected multiple spellings");
  const to = variant(forms.contents[1]!);
  const plan = planFormCopy(forms, sourceId, targetId, "voices", {
    uk: Object.fromEntries(
      to.pronunciations.map((row, index) => [
        row.id,
        from.uk[index]!.pronunciations[0]!.id
      ])
    )
  });
  const copied = variant(applyFormCopy(forms, plan).contents[1]!);
  expect(copied.spelling_speech?.voice_profile.voices).toEqual([
    expect.objectContaining({
      voice_id: "source",
      rate_percent: 12,
      version_id: expect.any(String)
    })
  ]);
});

describe("词形内容定向复制", () => {
  it("拼写来源缺少独立音色时不复制残留读法profile", () => {
    const { forms, sourceId, targetId } = setup();
    const source = variant(forms.contents[0]!).pronunciations[0]!;
    source.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      use_spelling: true
    };
    source.voice_profile = profile("stale-row");
    const original = structuredClone(forms);
    expect(() =>
      applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "voices"))
    ).toThrow("未配置");
    expect(forms).toEqual(original);
  });

  it("单侧复制到未配置的拼写来源，不将跳过侧的残留读法profile启用", () => {
    const { forms, sourceId, targetId } = setup();
    variant(forms.contents[0]!).pronunciations[0]!.voice_profile =
      profile("new-uk");
    const to = variant(forms.contents[1]!);
    const target = to.pronunciations[0]!;
    target.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      use_spelling: true
    };
    target.voice_profile = profile("stale-us");
    target.voice_profile.voices.forEach((voice) => {
      voice.locale = "en-US";
    });
    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "voices", {
        us: { [target.id]: null }
      })
    );
    expect(
      variant(next.contents[1]!).spelling_speech!.voice_profile.voices.map(
        (voice) => voice.voice_id
      )
    ).toEqual(["new-uk", "new-uk-disabled"]);
    expect(to.spelling_speech).toBeUndefined();
  });

  it("一套英式拼写配音可直接复制给共用拼写的不同读法，并保留美式参数", () => {
    const { forms, sourceId, targetId } = setup(
      commonFormFixture({
        spelling: "consults",
        pronunciations: [pronunciationFixture({ style: "citation" })]
      }),
      commonFormFixture({
        id: uuidFromInt(700),
        spelling: "consulting",
        pronunciations: [
          pronunciationFixture({ id: uuidFromInt(701), style: "normal" }),
          pronunciationFixture({ id: uuidFromInt(702), style: "citation" })
        ]
      })
    );
    const source = variant(forms.contents[0]!);
    source.spelling_speech = speech(source.spelling, profile("new-uk"));
    const target = variant(forms.contents[1]!);
    const originalUs = {
      ...profile("old-us").voices[0]!,
      locale: "en-US" as const
    };
    target.spelling_speech = speech(target.spelling, { voices: [originalUs] });
    target.spelling_speech.content.annotations = [
      { type: "pause", at: 0, duration_ms: 100 }
    ];
    const original = structuredClone(forms);

    const plan = planFormCopy(forms, sourceId, targetId, "voices");
    expect(plan.needsMapping).toBe(false);
    const next = applyFormCopy(forms, plan);
    const copied = variant(next.contents[1]!);

    expect(copied.spelling_speech?.voice_profile.voices).toEqual([
      expect.objectContaining({
        voice_id: "new-uk",
        rate_percent: 12,
        volume_percent: 90
      }),
      expect.objectContaining({ voice_id: "new-uk-disabled", enabled: false }),
      originalUs
    ]);
    expect(copied.spelling_speech?.content).toEqual(
      target.spelling_speech.content
    );
    expect(copied.pronunciations).toEqual(target.pronunciations);
    expect(forms).toEqual(original);
  });

  it.each(["skip", "skip-default", "different", "same"] as const)(
    "共享拼写音色按整个variant核对读法映射（%s）",
    (mapping) => {
      const secondProfile = profile(mapping === "same" ? "first" : "second");
      secondProfile.voices[0]!.version_id = uuidFromInt(503);
      secondProfile.voices[0]!.audio_asset_id = "another-generated-asset";
      const { forms, sourceId, targetId } = setup(
        commonFormFixture({
          pronunciations: [
            pronunciationFixture({
              id: uuidFromInt(501),
              voice_profile: profile("first")
            }),
            pronunciationFixture({
              id: uuidFromInt(502),
              voice_profile: secondProfile
            })
          ]
        }),
        commonFormFixture({
          id: uuidFromInt(700),
          pronunciations: [
            pronunciationFixture({
              id: uuidFromInt(701),
              synthesis: {
                alphabet: "ipa",
                ipa: "",
                ups: "",
                use_spelling: true
              }
            }),
            pronunciationFixture({
              id: uuidFromInt(702),
              synthesis: {
                alphabet: "ipa",
                ipa: "",
                ups: "",
                use_spelling: true
              }
            })
          ]
        })
      );
      const to = variant(forms.contents[1]!);
      to.spelling_speech = speech(to.spelling, profile("original"));
      if (mapping === "skip-default") delete to.pronunciations[1]!.synthesis;
      const skipped = to.pronunciations[1]!.id;
      const plan = planFormCopy(
        forms,
        sourceId,
        targetId,
        "voices",
        mapping === "skip" || mapping === "skip-default"
          ? { uk: { [skipped]: null }, us: { [skipped]: null } }
          : {}
      );
      const original = structuredClone(forms);
      if (mapping === "same") {
        const next = applyFormCopy(forms, plan);
        expect(
          variant(next.contents[1]!).spelling_speech!.voice_profile.voices[0]!
            .voice_id
        ).toBe("first");
        expect(variant(next.contents[1]!).spelling_speech!.content).toEqual(
          to.spelling_speech.content
        );
      } else {
        expect(() => applyFormCopy(forms, plan)).toThrow(
          mapping === "different" ? "来源有多套英式配音参数" : "共用"
        );
      }
      expect(forms).toEqual(original);
    }
  );

  it("共用英式拼写配音和独立美式音素配音各自写入活动来源", () => {
    const { forms, sourceId, targetId } = setup(
      commonFormFixture({
        pronunciations: [
          pronunciationFixture({ id: uuidFromInt(501) }),
          pronunciationFixture({ id: uuidFromInt(502) })
        ]
      }),
      commonFormFixture({
        id: uuidFromInt(700),
        pronunciations: [
          pronunciationFixture({ id: uuidFromInt(701) }),
          pronunciationFixture({ id: uuidFromInt(702) })
        ]
      })
    );
    const from = variant(forms.contents[0]!);
    const to = variant(forms.contents[1]!);
    const synthesis = {
      alphabet: "ipa" as const,
      ipa: "",
      ups: "",
      uk: { source: "spelling" as const, ipa: "", ups: "" },
      us: { source: "ipa" as const, ipa: "test", ups: "" }
    };
    const usVoice = (id: string) => ({
      ...profile(id).voices[0]!,
      locale: "en-US" as const
    });
    from.spelling_speech = speech(from.spelling, profile("source-uk"));
    const previousUsSpelling = usVoice("target-us-spelling");
    to.spelling_speech = speech(to.spelling, { voices: [previousUsSpelling] });
    const hiddenUkVoice = profile("target-uk-legacy").voices[0]!;
    for (const [index, row] of from.pronunciations.entries()) {
      row.synthesis = structuredClone(synthesis);
      row.voice_profile = { voices: [usVoice(`source-us-${index}`)] };
    }
    for (const row of to.pronunciations) {
      row.synthesis = structuredClone(synthesis);
      row.voice_profile = { voices: [hiddenUkVoice, usVoice("target-us-ipa")] };
    }

    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "voices")
    );
    const copied = variant(next.contents[1]!);
    expect(copied.spelling_speech?.voice_profile.voices).toEqual([
      expect.objectContaining({ voice_id: "source-uk" }),
      expect.objectContaining({ voice_id: "source-uk-disabled" }),
      previousUsSpelling
    ]);
    for (const [index, row] of copied.pronunciations.entries()) {
      expect(row.synthesis?.uk).toEqual(synthesis.uk);
      expect(
        row.synthesis?.us?.ipa_speech?.voice_profile.voices[0]?.voice_id
      ).toBe(`source-us-${index}`);
      expect(row.voice_profile?.voices).toContainEqual(hiddenUkVoice);
    }
  });

  it.each(["match", "skip", "upload"] as const)(
    "同一口音的独立配音和共享拼写各自处理（%s）",
    (operation) => {
      const form = (id: number, name: string, sharedReadings: number) =>
        commonFormFixture({
          id: uuidFromInt(id),
          spelling: name,
          pronunciations: Array.from(
            { length: sharedReadings + 1 },
            (_, index) => {
              const usesSpelling = index < sharedReadings;
              return pronunciationFixture({
                id: uuidFromInt(id + index + 10),
                style: usesSpelling ? "normal" : "citation",
                synthesis: {
                  alphabet: "ipa",
                  ipa: "",
                  ups: "",
                  uk: usesSpelling
                    ? { source: "spelling", ipa: "", ups: "" }
                    : {
                        source: "ipa",
                        ipa: "test",
                        ups: "",
                        ipa_speech: speech(name, profile(`${name}-ipa`))
                      },
                  us: { source: "none", ipa: "", ups: "" }
                }
              });
            }
          )
        });
      const { forms, sourceId, targetId } = setup(
        form(500, "source", 2),
        form(700, "target", operation === "match" ? 2 : 3)
      );
      const source = variant(forms.contents[0]!);
      const target = variant(forms.contents[1]!);
      const fromReading = source.pronunciations.at(-1)!;
      const targetReading = target.pronunciations.at(-1)!;
      if (operation === "upload") {
        fromReading.synthesis!.uk!.source = "upload";
        fromReading.audio_assets = [recording("source-upload")];
        targetReading.synthesis!.uk!.source = "upload";
      }
      source.spelling_speech = speech(
        source.spelling,
        profile("source-spelling")
      );
      const mapping =
        operation === "match"
          ? {}
          : {
              ...(operation === "skip"
                ? { uk: { [targetReading.id]: null } }
                : {}),
              us: Object.fromEntries(
                target.pronunciations.map(({ id }) => [id, null])
              )
            };
      const plan = planFormCopy(forms, sourceId, targetId, "voices", mapping);
      expect(plan.needsMapping).toBe(false);
      const copied = variant(applyFormCopy(forms, plan).contents[1]!);
      expect(copied.spelling_speech?.voice_profile.voices[0]?.voice_id).toBe(
        "source-spelling"
      );
      const independent = copied.pronunciations.at(-1)!;
      if (operation === "upload") {
        expect(independent.audio_assets).toEqual(fromReading.audio_assets);
      } else {
        expect(
          independent.synthesis?.uk?.ipa_speech?.voice_profile.voices[0]
            ?.voice_id
        ).toBe(operation === "skip" ? "target-ipa" : "source-ipa");
      }
    }
  );

  it.each(["voices", "phonetics"] as const)(
    "多拼写换序时仍按拼写配对（%s）",
    (kind) => {
      const form = (id: number, spellings: string[]): WordConcreteFormV3 => {
        const base = ukUsFormFixture({ id: uuidFromInt(id) });
        return {
          ...base,
          regional_variants: {
            mode: "uk_us_many",
            uk: spellings.map((name, index) => {
              return {
                ...base.regional_variants.uk,
                id: uuidFromInt(id + 10 + index),
                spelling: name,
                pronunciations: ["citation", "normal"].map((style, row) =>
                  pronunciationFixture({
                    id: uuidFromInt(id + 20 + index * 2 + row),
                    style: style === "citation" ? "citation" : "normal",
                    actual_pron: `${id}-${name}`
                  })
                ),
                spelling_speech: speech(name, profile(name))
              };
            }),
            us: [{ ...base.regional_variants.us, pronunciations: [] }]
          }
        };
      };
      const { forms, sourceId, targetId } = setup(
        form(500, ["color", "colour"]),
        form(700, ["colour", "color"])
      );
      const ambiguous = setup(
        form(500, ["color", "colour"]),
        form(700, ["shade", "hue"])
      );
      const ambiguousPlan = planFormCopy(
        ambiguous.forms,
        ambiguous.sourceId,
        ambiguous.targetId,
        kind
      );
      expect(ambiguousPlan.needsMapping).toBe(true);
      expect(
        ambiguousPlan.matches
          .filter((match) => match.side === "uk")
          .every((match) => match.source === null)
      ).toBe(true);
      const next = applyFormCopy(
        forms,
        planFormCopy(forms, sourceId, targetId, kind)
      );
      const regions = next.contents[1]!.regional_variants;
      if (regions.mode !== "uk_us_many") throw new Error("fixture");
      expect(
        regions.uk.map((variant) => [
          variant.spelling,
          kind === "voices"
            ? variant.spelling_speech?.voice_profile.voices[0]?.voice_id
            : variant.pronunciations[0]?.actual_pron
        ])
      ).toEqual([
        ["colour", kind === "voices" ? "colour" : "500-colour"],
        ["color", kind === "voices" ? "color" : "500-color"]
      ]);
    }
  );

  it("来源拼写只有对侧音色时，保留仍需复制到共享读法的独立录音", () => {
    const { forms, sourceId, targetId } = setup(
      commonFormFixture({
        pronunciations: [0, 1, 2].map((index) =>
          pronunciationFixture({ id: uuidFromInt(520 + index) })
        )
      }),
      commonFormFixture({
        id: uuidFromInt(700),
        pronunciations: [0, 1, 2].map((index) =>
          pronunciationFixture({ id: uuidFromInt(720 + index) })
        )
      })
    );
    const source = variant(forms.contents[0]!);
    const target = variant(forms.contents[1]!);
    const upload = recording("uk-upload");
    source.pronunciations[0]!.audio_assets = [upload];
    const us = { source: "none" as const, ipa: "", ups: "" };
    const setSources = (ref: typeof source, from: boolean) => {
      for (const [index, row] of ref.pronunciations.entries()) {
        row.synthesis = {
          alphabet: "ipa",
          ipa: "",
          ups: "",
          us,
          uk:
            index === 2
              ? {
                  source: "ipa",
                  ipa: "test",
                  ups: "",
                  ipa_speech: speech(ref.spelling, profile("independent-uk"))
                }
              : {
                  source: from && index === 0 ? "upload" : "spelling",
                  ipa: "",
                  ups: ""
                }
        };
      }
    };
    setSources(source, true);
    setSources(target, false);
    const usProfile = profile("us-only");
    usProfile.voices.forEach((voice) => {
      voice.locale = "en-US";
    });
    source.spelling_speech = speech(source.spelling, usProfile);
    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "voices")
    );
    const copied = variant(next.contents[1]!);
    expect(copied.pronunciations[0]!.audio_assets).toEqual([upload]);
    expect(copied.pronunciations[0]!.synthesis?.uk?.source).toBe("upload");
  });

  it.each(["upload", "spelling"] as const)(
    "美式录音沿用原路径（%s），英式共享拼写只复制一次",
    (recordingSource) => {
      const { forms, sourceId, targetId } = setup(
        commonFormFixture(),
        commonFormFixture({
          id: uuidFromInt(700),
          pronunciations: [
            pronunciationFixture({ id: uuidFromInt(701), style: "citation" }),
            pronunciationFixture({ id: uuidFromInt(702), style: undefined })
          ]
        })
      );
      const from = variant(forms.contents[0]!);
      const to = variant(forms.contents[1]!);
      const source = from.pronunciations[0]!;
      const recording = recordingFor("us-recording", "en-US");
      const incomingUs = {
        ...profile("source-us").voices[0]!,
        locale: "en-US" as const
      };
      const previousUs = {
        ...profile("target-us").voices[0]!,
        locale: "en-US" as const
      };
      from.spelling_speech = speech(from.spelling, {
        voices: [...profile("source-uk").voices, incomingUs]
      });
      to.spelling_speech = speech(to.spelling, { voices: [previousUs] });
      source.synthesis = {
        alphabet: "ipa",
        ipa: "",
        ups: "",
        uk: { source: "spelling", ipa: "", ups: "" },
        us: { source: recordingSource, ipa: "", ups: "" }
      };
      if (recordingSource === "upload") source.audio_assets = [recording];
      else from.spelling_speech.audio_assets = [recording];

      const plan = planFormCopy(forms, sourceId, targetId, "voices");
      expect(plan.matches.map((match) => match.side)).toEqual(["us", "us"]);
      const mapped = planFormCopy(forms, sourceId, targetId, "voices", {
        us: {
          [to.pronunciations[0]!.id]: source.id,
          [to.pronunciations[1]!.id]:
            recordingSource === "upload" ? null : source.id
        }
      });
      const copied = variant(applyFormCopy(forms, mapped).contents[1]!);
      const spellingVoices = copied.spelling_speech!.voice_profile.voices;
      expect(spellingVoices.map((setting) => setting.voice_id)).toEqual(
        expect.arrayContaining(["source-uk", "source-uk-disabled"])
      );
      if (recordingSource === "upload") {
        expect(copied.pronunciations[0]!.audio_assets).toEqual([recording]);
        expect(copied.pronunciations[1]!.audio_assets).toBeUndefined();
        expect(spellingVoices).toContainEqual(previousUs);
      } else {
        expect(copied.spelling_speech?.audio_assets).toEqual([recording]);
        expect(spellingVoices).toContainEqual(
          expect.objectContaining({
            voice_id: "source-us",
            locale: "en-US"
          })
        );
      }
    }
  );

  it.each(["uk", "us"] as const)(
    "单侧复制%s音色保留跳过侧的无locale旧格式合成",
    (side) => {
      const { forms, sourceId, targetId } = setup(
        commonFormFixture({ spelling: "cat" }),
        commonFormFixture({ id: uuidFromInt(700), spelling: "cats" })
      );
      const source = variant(forms.contents[0]!).pronunciations[0]!;
      const to = variant(forms.contents[1]!);
      const target = to.pronunciations[0]!;
      source.voice_profile = profile("new-voice");
      target.synthesis = {
        alphabet: "ipa",
        ipa: "kæts",
        ups: "K AE T S",
        use_spelling: false
      };
      Object.assign(target.synthesis, {
        ipa_speech: speech(to.spelling, profile("old-ipa")),
        ups_speech: speech(to.spelling, profile("old-ups"))
      });
      const skipped = side === "uk" ? "us" : "uk";
      const skippedLocale = skipped === "uk" ? "en-GB" : "en-US";
      const before = synthesisForLocale(target.synthesis, skippedLocale);
      const original = structuredClone(forms);
      const next = applyFormCopy(
        forms,
        planFormCopy(forms, sourceId, targetId, "voices", {
          [skipped]: { [target.id]: null }
        })
      );
      const copied = variant(next.contents[1]!).pronunciations[0]!;
      expect(synthesisForLocale(copied.synthesis!, skippedLocale)).toEqual({
        ...before,
        ipa_locale: skippedLocale,
        ups_locale: skippedLocale
      });
      expect(
        copied.synthesis![side]!.ipa_speech!.voice_profile.voices[0]!.voice_id
      ).toBe("new-voice");
      expect(forms).toEqual(original);
    }
  );

  it.each([false, true])(
    "复制独立拼写音色与上传音频而不使用残留profile（残留=%s）",
    (stale) => {
      const { forms, sourceId, targetId } = setup();
      const from = variant(forms.contents[0]!);
      const to = variant(forms.contents[1]!);
      const source = from.pronunciations[0]!;
      const target = to.pronunciations[0]!;
      source.synthesis = {
        alphabet: "ipa",
        ipa: "",
        ups: "",
        use_spelling: true
      };
      from.spelling_speech = {
        ...speech(from.spelling, profile("spelling-source")),
        audio_assets: [recording("source")]
      };
      source.audio_assets = [recording("stale-row-upload")];
      if (stale) {
        source.voice_profile = profile("stale-row");
        source.synthesis.uk = {
          ipa: "inactive",
          ups: "",
          ipa_speech: speech(from.spelling, profile("stale-ipa"))
        };
      }
      target.synthesis = {
        alphabet: "ups",
        ipa: "",
        ups: "",
        use_spelling: true
      };
      to.spelling_speech = {
        ...speech(to.spelling, profile("target")),
        content: {
          version: 2,
          text: to.spelling,
          annotations: [{ type: "pause", at: 6, duration_ms: 100 }]
        },
        audio_assets: [recording("target")]
      };
      target.audio_assets = [recording("target-row-upload")];
      const original = structuredClone(forms);
      const next = applyFormCopy(
        forms,
        planFormCopy(forms, sourceId, targetId, "voices")
      );
      const copied = variant(next.contents[1]!);
      expect(copied.spelling_speech!.voice_profile.voices[0]!.voice_id).toBe(
        "spelling-source"
      );
      expect(
        copied.spelling_speech!.voice_profile.voices[0]!.version_id
      ).not.toBe(from.spelling_speech.voice_profile.voices[0]!.version_id);
      expect(
        JSON.stringify(copied.spelling_speech!.voice_profile)
      ).not.toContain("audio_asset_id");
      expect(copied.spelling_speech!.content).toEqual(
        to.spelling_speech.content
      );
      expect(copied.spelling_speech!.audio_assets).toEqual(
        from.spelling_speech.audio_assets
      );
      expect(copied.pronunciations[0]!.synthesis).toMatchObject({
        alphabet: "ups",
        use_spelling: true
      });
      expect(forms).toEqual(original);
    }
  );

  it.each(["cat", "𐐀cat"])(
    "音标复制映射%s正文首尾停顿，偏移按码点计算",
    (spelling) => {
      const { forms, sourceId, targetId } = setup(
        commonFormFixture({ spelling }),
        commonFormFixture({ id: uuidFromInt(700), spelling: `${spelling}s` })
      );
      const from = variant(forms.contents[0]!);
      const source = from.pronunciations[0]!;
      source.synthesis = {
        alphabet: "ipa",
        ipa: "",
        ups: "",
        uk: {
          ipa: "kæt",
          ups: "",
          ipa_speech: {
            ...speech(spelling, profile("source")),
            content: {
              version: 2,
              text: spelling,
              annotations: [
                { type: "pause", at: 0, duration_ms: 100 },
                {
                  type: "pause",
                  at: Array.from(spelling).length,
                  duration_ms: 200
                }
              ]
            }
          }
        }
      };
      const original = structuredClone(forms);
      const next = applyFormCopy(
        forms,
        planFormCopy(forms, sourceId, targetId, "phonetics")
      );
      expect(
        variant(next.contents[1]!).pronunciations[0]!.synthesis!.uk!.ipa_speech!
          .content
      ).toEqual({
        version: 2,
        text: `${spelling}s`,
        annotations: [
          { type: "pause", at: 0, duration_ms: 100 },
          {
            type: "pause",
            at: Array.from(spelling).length + 1,
            duration_ms: 200
          }
        ]
      });
      expect(forms).toEqual(original);
    }
  );

  it("复制音标同步读法、保留目标身份、拼写、继承音色与真人录音，并重建词界和清理全部正式音频", () => {
    const { forms, sourceId, targetId } = setup();
    const from = variant(forms.contents[0]!);
    const to = variant(forms.contents[1]!);
    const source = from.pronunciations[0]!;
    const target = to.pronunciations[0]!;
    source.dict_phonetic = "/source/";
    source.dict_phonetic_rich = rich("/source/");
    source.actual_pron = "source actual";
    source.actual_pron_rich = rich("source actual");
    source.style = "weak";
    source.audio_assets = [recording("source-upload")];
    source.voice_profile = profile("source");
    source.synthesis = {
      alphabet: "ups",
      ipa: "",
      ups: "",
      use_spelling: false,
      uk: {
        ipa: "old word",
        ups: "OW L D W ER D",
        ups_words: [
          { text: "old", phoneme: "OW L D" },
          { text: "word", phoneme: "W ER D" }
        ],
        ipa_speech: {
          ...speech(from.spelling, profile("source-ipa")),
          content: {
            version: 2,
            text: from.spelling,
            annotations: [
              { type: "pause", at: 3, duration_ms: 200 },
              { type: "sub", start: 4, end: 8, alias: "word" }
            ]
          }
        }
      },
      us: {
        ipa: "other",
        ups: "",
        ups_speech: speech(from.spelling, profile("source-ups"))
      }
    };
    target.style = "normal";
    target.voice_profile = profile("target", true);
    target.audio_assets = [recording("target-upload")];
    target.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: {
        ipa: "target",
        ups: "",
        ipa_speech: speech(to.spelling, profile("target-ipa", true))
      },
      us: {
        ipa: "target us",
        ups: "",
        ups_speech: speech(to.spelling, profile("target-ups", true))
      }
    };
    to.spelling_speech = {
      ...speech(to.spelling, profile("spelling")),
      audio_assets: [recording("spelling")]
    };
    const before = structuredClone(forms);
    const plan = planFormCopy(forms, sourceId, targetId, "phonetics");
    expect(plan.warnings[0]).toContain("审听");
    const next = applyFormCopy(forms, plan);
    const copied = variant(next.contents[1]!).pronunciations[0]!;
    expect(next.pos).toEqual(before.pos);
    expect(next.contents[0]).toEqual(before.contents[0]);
    expect(next.contents[1]).toMatchObject({
      id: before.contents[1]!.id,
      dialect_rules: before.contents[1]!.dialect_rules
    });
    expect(variant(next.contents[1]!)).toMatchObject({
      id: to.id,
      spelling: to.spelling,
      origin: to.origin,
      spelling_speech: to.spelling_speech
    });
    expect(copied).toMatchObject({
      id: target.id,
      style: "weak",
      dict_phonetic: "/source/",
      dict_phonetic_rich: source.dict_phonetic_rich,
      actual_pron_rich: source.actual_pron_rich,
      audio_assets: target.audio_assets,
      voice_profile: { dubbing: target.voice_profile.dubbing }
    });
    expect(
      copied.voice_profile!.voices.map(({ audio_asset_id }) => audio_asset_id)
    ).toEqual([undefined, undefined]);
    expect(copied.synthesis!.uk!.ups_words).toEqual([
      { text: "longer", phoneme: "OW L D" },
      { text: "spelling", phoneme: "W ER D" }
    ]);
    expect(copied.synthesis!.uk!.ipa_speech!.content).toEqual({
      version: 2,
      text: to.spelling,
      annotations: [
        { type: "pause", at: 6, duration_ms: 200 },
        { type: "sub", start: 7, end: 15, alias: "word" }
      ]
    });
    expect(
      copied.synthesis!.uk!.ipa_speech!.voice_profile.voices[0]!.voice_id
    ).toBe("target-ipa");
    expect(
      copied.synthesis!.us!.ups_speech!.voice_profile.voices[0]!.voice_id
    ).toBe("target");
    expect(JSON.stringify(copied)).not.toContain("audio_asset_id");
    expect(forms).toEqual(before);
  });

  it("英美读法分开时可整体复制拼写和 IPA 混用的音标", () => {
    const base = ukUsFormFixture();
    const plural = ukUsFormFixture({
      id: uuidFromInt(700),
      form_type: "plural",
      uk: { id: uuidFromInt(710) },
      us: { id: uuidFromInt(720) }
    });
    const sides = [
      {
        side: "uk",
        locale: "en-GB",
        id: 500,
        dict: ["ˈfɔːhed", "ˈfɒrɪd"],
        actual: ["ˈfɔː.hed", "ˈfɒr(h)ɪd"]
      },
      {
        side: "us",
        locale: "en-US",
        id: 600,
        dict: ["ˈfɔrhed", "ˈfɔrəd"],
        actual: ["ˈfɔr.hed", "ˈfɔr(h)əd"]
      }
    ] as const;
    for (const { side, id, dict, actual } of sides) {
      const from = base.regional_variants[side];
      from.spelling = "forehead";
      from.pronunciations = (["spelling", "ipa"] as const).map(
        (source, index) =>
          pronunciationFixture({
            id: uuidFromInt(id + index),
            style: source === "spelling" ? "citation" : "normal",
            dict_phonetic: dict[index],
            actual_pron: actual[index],
            synthesis: {
              alphabet: "ipa",
              use_spelling: true,
              ipa: "",
              ups: "",
              [side]: { source, ipa: dict[index], ups: "" }
            }
          })
      );
      const to = plural.regional_variants[side];
      to.spelling = "foreheads";
      to.pronunciations = [0, 1].map((index) =>
        pronunciationFixture({
          id: uuidFromInt(id + 10 + index),
          style: "citation",
          dict_phonetic: "",
          actual_pron: ""
        })
      );
    }
    const { forms, sourceId, targetId } = setup(base, plural);

    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "phonetics")
    );

    for (const { side, locale, dict, actual } of sides) {
      const copied = variant(next.contents[1]!, side);
      expect(copied.spelling).toBe("foreheads");
      expect(copied.pronunciations.map((row) => row.style)).toEqual([
        "citation",
        "normal"
      ]);
      expect(copied.pronunciations.map((row) => row.dict_phonetic)).toEqual(
        dict
      );
      expect(copied.pronunciations.map((row) => row.actual_pron)).toEqual(
        actual
      );
      expect(
        copied.pronunciations.map(
          (row) => synthesisForLocale(row.synthesis!, locale, side).source
        )
      ).toEqual(["spelling", "ipa"]);
    }
  });

  it("复制音标时来源缺少读法会清除目标读法", () => {
    const { forms, sourceId, targetId } = setup();
    const from = variant(forms.contents[0]!);
    const to = variant(forms.contents[1]!);
    const source = from.pronunciations[0]!;
    const target = to.pronunciations[0]!;
    source.style = undefined;
    source.dict_phonetic = "/source/";
    source.actual_pron = "source actual";
    target.style = "strong";

    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "phonetics")
    );

    expect(variant(next.contents[1]!).pronunciations[0]!.style).toBeUndefined();
  });

  it("复制音色保留目标所有正文，复制禁用版本参数与顺序且不带生成音频", () => {
    const { forms, sourceId, targetId } = setup();
    const source = variant(forms.contents[0]!).pronunciations[0]!;
    const to = variant(forms.contents[1]!);
    const target = to.pronunciations[0]!;
    source.synthesis = {
      alphabet: "ups",
      ipa: "",
      ups: "",
      uk: {
        ipa: "source",
        ups: "",
        ipa_speech: speech("old word", profile("source-ipa"))
      },
      us: {
        ipa: "source us",
        ups: "",
        ups_speech: speech("old word", profile("source-ups"))
      }
    };
    target.synthesis = {
      alphabet: "ipa",
      use_spelling: true,
      ipa: "legacy",
      ups: "legacy ups",
      uk: {
        ipa: "target",
        ups: "target ups",
        ups_words: [{ text: "longer", phoneme: "X" }],
        ipa_speech: {
          ...speech(to.spelling, profile("target")),
          content: {
            version: 2,
            text: to.spelling,
            annotations: [{ type: "pause", at: 6, duration_ms: 50 }]
          }
        }
      },
      us: { ipa: "target us", ups: "" }
    };
    target.audio_assets = [recording("target")];
    const before = structuredClone(forms);
    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "voices")
    );
    const copied = variant(next.contents[1]!).pronunciations[0]!;
    expect(next.pos).toEqual(before.pos);
    expect(copied).toMatchObject({
      id: target.id,
      dict_phonetic: target.dict_phonetic,
      actual_pron: target.actual_pron,
      style: target.style,
      audio_assets: target.audio_assets,
      synthesis: {
        alphabet: "ipa",
        use_spelling: true,
        ipa: "legacy",
        ups: "legacy ups",
        uk: {
          ipa: "target",
          ups: "target ups",
          ups_words: target.synthesis.uk!.ups_words,
          ipa_speech: { content: target.synthesis.uk!.ipa_speech!.content }
        }
      }
    });
    const copiedProfile = copied.synthesis!.uk!.ipa_speech!.voice_profile;
    expect(copiedProfile.voices).toHaveLength(2);
    expect(copiedProfile.voices[0]).toMatchObject({
      voice_id: "source-ipa",
      enabled: true,
      rate_percent: 12,
      pitch_semitones: 2,
      volume_percent: 90,
      style: "cheerful",
      style_degree: 1.5,
      role: "YoungAdultFemale",
      output_format: "wav",
      version_name: "慢速"
    });
    expect(copiedProfile.voices[0]!.version_id).not.toBe(
      source.synthesis.uk!.ipa_speech!.voice_profile.voices[0]!.version_id
    );
    expect(copiedProfile.voices[1]).toMatchObject({
      voice_id: "source-ipa-disabled",
      enabled: false,
      rate_percent: -10
    });
    expect(JSON.stringify(copiedProfile)).not.toContain("audio_asset_id");
    expect(
      copied.synthesis!.us!.ups_speech!.voice_profile.voices[0]!.voice_id
    ).toBe("source-ups");
    expect(forms).toEqual(before);
  });

  it("来源仅选择拼写发音时复制该选择，并保留目标拼写和音色", () => {
    const { forms, sourceId, targetId } = setup();
    const source = variant(forms.contents[0]!).pronunciations[0]!;
    const target = variant(forms.contents[1]!).pronunciations[0]!;
    source.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      use_spelling: true
    };
    target.synthesis = {
      alphabet: "ups",
      ipa: "old",
      ups: "OLD",
      use_spelling: false
    };
    target.voice_profile = profile("target");
    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "phonetics")
    );
    const copied = variant(next.contents[1]!).pronunciations[0]!;
    expect(copied.synthesis!.use_spelling).toBe(true);
    expect(copied.synthesis!.alphabet).toBe("ipa");
    expect(variant(next.contents[1]!).spelling).toBe("longer spelling");
    expect(copied.voice_profile!.voices[0]!.voice_id).toBe("target");
  });

  it.each([true, false])(
    "复制音标从拼写切到 IPA 时沿用目标读法的专属音色（共享配置 %s）",
    (hasSharedProfile) => {
      const { forms, sourceId, targetId } = setup(
        commonFormFixture({ spelling: "test" }),
        commonFormFixture({ id: uuidFromInt(700), spelling: "check" })
      );
      const source = variant(forms.contents[0]!).pronunciations[0]!;
      source.synthesis = {
        alphabet: "ipa",
        ipa: "t",
        ups: "T",
        uk: { source: "ipa", ipa: "t", ups: "T" }
      };
      const target = variant(forms.contents[1]!);
      if (hasSharedProfile)
        target.spelling_speech = speech(target.spelling, profile("shared"));
      target.pronunciations[0]!.synthesis = {
        alphabet: "ipa",
        ipa: "k",
        ups: "K",
        uk: {
          source: "spelling",
          ipa: "k",
          ups: "K",
          spelling_speech: speech(target.spelling, profile("dedicated"))
        }
      };

      const result = applyFormCopy(
        forms,
        planFormCopy(forms, sourceId, targetId, "phonetics")
      );
      const uk = variant(result.contents[1]!).pronunciations[0]!.synthesis!.uk!;
      expect(uk.source).toBe("ipa");
      expect(uk.ipa_speech?.voice_profile.voices[0]).toMatchObject({
        voice_id: "dedicated",
        enabled: true
      });
      expect(uk.ipa_speech?.voice_profile.voices[0]).not.toHaveProperty(
        "audio_asset_id"
      );
    }
  );

  it.each(["spelling", "ups"] as const)(
    "音标切换 IPA→%s 保留目标原来有效的音色",
    (selection) => {
      const { forms, sourceId, targetId } = setup();
      const source = variant(forms.contents[0]!).pronunciations[0]!;
      const targetVariant = variant(forms.contents[1]!);
      const target = targetVariant.pronunciations[0]!;
      target.synthesis = {
        alphabet: "ipa",
        ipa: "old",
        ups: "OLD",
        uk: {
          ipa: "old",
          ups: "OLD",
          ipa_speech: speech(targetVariant.spelling, profile("target-active")),
          ups_speech: speech(targetVariant.spelling, profile("target-inactive"))
        },
        us: {
          ipa: "old",
          ups: "OLD",
          ipa_speech: speech(targetVariant.spelling, profile("target-active")),
          ups_speech: speech(targetVariant.spelling, profile("target-inactive"))
        }
      };
      source.synthesis = {
        alphabet: selection === "ups" ? "ups" : "ipa",
        use_spelling: selection === "spelling",
        ipa: "new",
        ups: "N EW",
        uk: {
          ipa: "new",
          ups: "N EW",
          ups_words: [
            { text: "old", phoneme: "N" },
            { text: "word", phoneme: "EW" }
          ]
        },
        us: {
          ipa: "new",
          ups: "N EW",
          ups_words: [
            { text: "old", phoneme: "N" },
            { text: "word", phoneme: "EW" }
          ]
        }
      };
      const copied = variant(
        applyFormCopy(
          forms,
          planFormCopy(forms, sourceId, targetId, "phonetics")
        ).contents[1]!
      ).pronunciations[0]!;
      const effective =
        selection === "spelling"
          ? copied.voice_profile
          : copied.synthesis!.uk!.ups_speech!.voice_profile;
      expect(effective!.voices[0]!.voice_id).toBe("target-active");
      expect(JSON.stringify(effective)).not.toContain("audio_asset_id");
    }
  );

  it("common 目标按侧复制后保留跳过侧模式、区域和声音顺序", () => {
    const { forms, sourceId, targetId } = setup();
    const source = variant(forms.contents[0]!).pronunciations[0]!;
    const target = variant(forms.contents[1]!).pronunciations[0]!;
    source.voice_profile = profile("source");
    source.voice_profile.voices.forEach((voice) => {
      voice.locale = "en-GB";
    });
    target.voice_profile = {
      voices: [
        { ...profile("keep-us").voices[0]!, locale: "en-US" },
        { ...profile("keep-us").voices[1]!, locale: "en-US" }
      ],
      dubbing: {
        area: "word" as const,
        uk: { mode: "local" },
        us: { mode: "inherit" }
      }
    };
    const before = structuredClone(forms);
    const plan = planFormCopy(forms, sourceId, targetId, "voices", {
      us: { [target.id]: null }
    });
    const result = applyFormCopy(forms, plan);
    const copied = variant(result.contents[1]!).pronunciations[0]!
      .voice_profile!;
    expect(copied.dubbing).toEqual(target.voice_profile!.dubbing);
    expect(copied.voices.filter((voice) => voice.locale === "en-US")).toEqual(
      target.voice_profile!.voices
    );
    expect(
      copied.voices
        .filter((voice) => voice.locale === "en-GB")
        .map((voice) => voice.voice_id)
    ).toEqual(source.voice_profile!.voices.map((voice) => voice.voice_id));
    expect(forms).toEqual(before);
  });

  it("已按目录解析的口音归属优先于原生 locale，保留启用状态", () => {
    const { forms, sourceId, targetId } = setup();
    const source = variant(forms.contents[0]!).pronunciations[0]!;
    source.voice_profile = profile("stored", true);
    const resolved = (["uk", "us"] as const).map((side) => ({
      side,
      sourcePronunciationId: source.id,
      channel: "fallback" as const,
      sideScoped: true,
      profile: {
        voices: [
          {
            voice_id: side === "uk" ? "us-native-gb" : "canadian",
            version_id: uuidFromInt(side === "uk" ? 801 : 802),
            version_name: side,
            locale: side === "uk" ? ("en-US" as const) : ("en-CA" as const),
            enabled: true,
            rate_percent: 0
          }
        ],
        dubbing: {
          area: "azure" as const,
          uk: { mode: "inherit" as const },
          us: { mode: "inherit" as const }
        }
      }
    }));
    const copied = variant(
      applyFormCopy(
        forms,
        planFormCopy(forms, sourceId, targetId, "voices"),
        resolved
      ).contents[1]!
    ).pronunciations[0]!;
    expect(
      copied.voice_profile!.voices.map((voice) => [
        voice.voice_id,
        voice.enabled
      ])
    ).toEqual([
      ["us-native-gb", true],
      ["canadian", true]
    ]);
  });

  it("版本不同要求逐侧映射，null跳过且不增删重排版本", () => {
    const { forms, sourceId, targetId } = setup(
      ukUsFormFixture({
        uk: { pronunciations: [pronunciationFixture({ dict_phonetic: "UK" })] },
        us: { pronunciations: [] }
      }),
      ukUsFormFixture({
        id: uuidFromInt(700),
        uk: {
          pronunciations: [
            pronunciationFixture({
              id: uuidFromInt(701),
              actual_pron: "first"
            }),
            pronunciationFixture({
              id: uuidFromInt(702),
              actual_pron: "second"
            })
          ]
        },
        us: {
          pronunciations: [
            pronunciationFixture({
              id: uuidFromInt(703),
              actual_pron: "US unchanged"
            })
          ]
        }
      })
    );
    const plan = planFormCopy(forms, sourceId, targetId, "phonetics");
    expect(plan.needsMapping).toBe(true);
    expect(() => applyFormCopy(forms, plan)).toThrow("选择来源或跳过");
    const source = variant(forms.contents[0]!).pronunciations[0]!;
    const target = variant(forms.contents[1]!);
    const mapped = planFormCopy(forms, sourceId, targetId, "phonetics", {
      uk: {
        [target.pronunciations[0]!.id]: null,
        [target.pronunciations[1]!.id]: source.id
      }
    });
    expect(mapped.needsMapping).toBe(false);
    const next = applyFormCopy(forms, mapped);
    expect(next.pos).toEqual(forms.pos);
    expect(
      variant(next.contents[1]!).pronunciations.map((row) => row.id)
    ).toEqual(target.pronunciations.map((row) => row.id));
    expect(variant(next.contents[1]!).pronunciations[0]).toEqual(
      target.pronunciations[0]
    );
    expect(variant(next.contents[1]!).pronunciations[1]!.dict_phonetic).toBe(
      "UK"
    );
    expect(variant(next.contents[1]!, "us")).toEqual(
      variant(forms.contents[1]!, "us")
    );
  });

  it("读法数量不同时按唯一读法标签自动匹配来源", () => {
    const source = commonFormFixture({
      pronunciations: [
        pronunciationFixture({
          id: uuidFromInt(801),
          style: "citation",
          actual_pron: "citation pronunciation"
        }),
        pronunciationFixture({
          id: uuidFromInt(802),
          style: "normal",
          actual_pron: "normal pronunciation"
        })
      ]
    });
    const target = commonFormFixture({
      id: uuidFromInt(803),
      pronunciations: [
        pronunciationFixture({ id: uuidFromInt(804), style: "normal" })
      ]
    });
    const { forms, sourceId, targetId } = setup(source, target);

    const plan = planFormCopy(forms, sourceId, targetId, "phonetics");

    expect(plan.needsMapping).toBe(false);
    const expectedSourceId = variant(forms.contents[0]!).pronunciations[1]!.id;
    expect(
      plan.matches.find((match) => match.side === "uk")?.source?.pronunciationId
    ).toBe(expectedSourceId);
    const next = applyFormCopy(forms, plan);
    expect(variant(next.contents[1]!).pronunciations[0]!.actual_pron).toBe(
      "normal pronunciation"
    );
  });

  it("未选择读法标签时仍要求手动映射", () => {
    const source = commonFormFixture({
      pronunciations: [
        pronunciationFixture({ style: undefined }),
        pronunciationFixture({
          id: uuidFromInt(805),
          style: "citation"
        })
      ]
    });
    const target = commonFormFixture({
      id: uuidFromInt(806),
      pronunciations: [pronunciationFixture({ style: undefined })]
    });
    const { forms, sourceId, targetId } = setup(source, target);

    expect(
      planFormCopy(forms, sourceId, targetId, "phonetics").needsMapping
    ).toBe(true);
  });

  it("目标拼写为空时复制文本并清除无法绑定的合成配置", () => {
    const source = commonFormFixture({
      pronunciations: [
        pronunciationFixture({
          dict_phonetic: "source phonetic",
          actual_pron: "source pronunciation",
          synthesis: {
            alphabet: "ups",
            ipa: "",
            ups: "S OW R S",
            use_spelling: false,
            uk: { ipa: "source", ups: "" }
          }
        })
      ]
    });
    const target = commonFormFixture({
      id: uuidFromInt(807),
      spelling: "",
      pronunciations: [
        pronunciationFixture({
          dict_phonetic: "old phonetic",
          actual_pron: "old pronunciation",
          synthesis: {
            alphabet: "ipa",
            ipa: "old",
            ups: "",
            use_spelling: false
          }
        })
      ]
    });
    const { forms, sourceId, targetId } = setup(source, target);

    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "phonetics")
    );
    const copied = variant(next.contents[1]!).pronunciations[0]!;

    expect(copied).toMatchObject({
      dict_phonetic: "source phonetic",
      actual_pron: "source pronunciation",
      style: "normal"
    });
    expect(copied.synthesis).toBeUndefined();
  });

  it("拒绝两套不同英美正文写入common，common双侧候选按侧写入uk_us并保留来源缺侧目标", () => {
    const conflict = setup(
      ukUsFormFixture({
        uk: { pronunciations: [pronunciationFixture({ dict_phonetic: "UK" })] },
        us: { pronunciations: [pronunciationFixture({ dict_phonetic: "US" })] }
      })
    );
    expect(() =>
      applyFormCopy(
        conflict.forms,
        planFormCopy(
          conflict.forms,
          conflict.sourceId,
          conflict.targetId,
          "phonetics"
        )
      )
    ).toThrow("英美区分");
    const { forms, sourceId, targetId } = setup(
      commonFormFixture({
        spelling: "cat",
        pronunciations: [
          pronunciationFixture({
            synthesis: {
              alphabet: "ipa",
              ipa: "",
              ups: "",
              uk: { ipa: "UK", ups: "" }
            }
          })
        ]
      }),
      ukUsFormFixture({
        id: uuidFromInt(700),
        uk: { spelling: "cats" },
        us: {
          spelling: "cats",
          pronunciations: [
            pronunciationFixture({
              id: uuidFromInt(703),
              synthesis: {
                alphabet: "ipa",
                ipa: "",
                ups: "",
                us: { ipa: "KEEP US", ups: "" }
              }
            })
          ]
        }
      })
    );
    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "phonetics")
    );
    expect(
      variant(next.contents[1]!).pronunciations[0]!.synthesis!.uk!.ipa
    ).toBe("UK");
    expect(
      variant(next.contents[1]!, "us").pronunciations[0]!.synthesis!.us!.ipa
    ).toBe("KEEP US");
  });

  it("inherit/local均使用解析后的有效音色并落local，未配置来源不清空目标", () => {
    const { forms, sourceId, targetId } = setup();
    const source = variant(forms.contents[0]!).pronunciations[0]!;
    source.voice_profile = profile("stored", true);
    const plan = planFormCopy(forms, sourceId, targetId, "voices");
    expect(() => applyFormCopy(forms, plan)).toThrow("解析");
    const resolved = ["uk", "us"].map((side) => {
      const effective = profile(`resolved-${side}`, true);
      effective.voices.forEach((voice) => {
        voice.locale = side === "uk" ? "en-GB" : "en-US";
      });
      return {
        side: side as "uk" | "us",
        sourcePronunciationId: source.id,
        channel: "fallback" as const,
        profile: effective
      };
    });
    const next = applyFormCopy(forms, plan, resolved);
    const row = variant(next.contents[1]!).pronunciations[0]!;
    expect(row.synthesis!.uk!.ipa_speech!.voice_profile).toMatchObject({
      dubbing: { area: "azure", uk: { mode: "local" }, us: { mode: "local" } },
      voices: [
        { voice_id: "resolved-uk" },
        { voice_id: "resolved-uk-disabled" }
      ]
    });
    expect(
      row.synthesis!.us!.ups_speech!.voice_profile.voices[0]!.voice_id
    ).toBe("resolved-us");
    source.voice_profile.dubbing!.uk.mode = "local";
    expect(() =>
      applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "voices"))
    ).toThrow("解析");
    delete source.voice_profile;
    expect(() =>
      applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "voices"))
    ).toThrow("未配置");
  });

  it("common拼写来源合并双侧有效fallback并保留禁用版本，口音不明的差异或部分复制拒绝", () => {
    const { forms, sourceId, targetId } = setup();
    const source = variant(forms.contents[0]!).pronunciations[0]!;
    const target = variant(forms.contents[1]!).pronunciations[0]!;
    source.voice_profile = profile("stored", true);
    target.voice_profile = profile("target");
    target.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      use_spelling: true
    };
    const resolved = (["uk", "us"] as const).map((side) => {
      const effective = profile(`resolved-${side}`, true);
      effective.voices.forEach((voice) => {
        voice.locale = side === "uk" ? "en-GB" : "en-US";
      });
      return {
        side,
        sourcePronunciationId: source.id,
        channel: "fallback" as const,
        profile: effective
      };
    });
    const plan = planFormCopy(forms, sourceId, targetId, "voices");
    const next = applyFormCopy(forms, plan, resolved);
    const copied = variant(next.contents[1]!).pronunciations[0]!;
    expect(copied.synthesis!.use_spelling).toBe(true);
    expect(
      copied.voice_profile!.voices.map((voice) => [
        voice.voice_id,
        voice.enabled
      ])
    ).toEqual([
      ["resolved-uk", true],
      ["resolved-uk-disabled", false],
      ["resolved-us", true],
      ["resolved-us-disabled", false]
    ]);
    expect(copied.voice_profile!.dubbing!.uk.mode).toBe("local");
    expect(JSON.stringify(copied.voice_profile)).not.toContain(
      "audio_asset_id"
    );
    resolved.forEach((item) =>
      item.profile.voices.forEach((voice) => {
        delete voice.locale;
      })
    );
    expect(() => applyFormCopy(forms, plan, resolved)).toThrow("口音不明确");
    delete source.voice_profile.dubbing;
    source.voice_profile.voices.forEach((voice) => {
      delete voice.locale;
    });
    target.voice_profile.voices.forEach((voice) => {
      delete voice.locale;
    });
    const partial = planFormCopy(forms, sourceId, targetId, "voices", {
      us: { [target.id]: null }
    });
    expect(() => applyFormCopy(forms, partial)).toThrow("口音不明确");
    const completeLegacy = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "voices")
    );
    expect(
      variant(completeLegacy.contents[1]!).pronunciations[0]!.voice_profile!
        .voices[0]!.voice_id
    ).toBe("stored");
  });

  it("来源仅有nested音色时把当前选中通道复制到拼写来源fallback，单侧legacy可无locale", () => {
    const { forms, sourceId, targetId } = setup(
      ukUsFormFixture(),
      ukUsFormFixture({ id: uuidFromInt(700) })
    );
    for (const side of ["uk", "us"] as const) {
      const source = variant(forms.contents[0]!, side).pronunciations[0]!;
      const target = variant(forms.contents[1]!, side).pronunciations[0]!;
      const spelling = variant(forms.contents[0]!, side).spelling;
      const ipaProfile = profile(`ipa-${side}`);
      const upsProfile = profile(`ups-${side}`);
      upsProfile.voices.forEach((voice) => {
        delete voice.locale;
      });
      source.synthesis = {
        alphabet: "ups",
        ipa: "",
        ups: "",
        [side]: {
          ipa: "source ipa",
          ups: "SOURCE UPS",
          ipa_speech: speech(spelling, ipaProfile),
          ups_speech: speech(spelling, upsProfile)
        }
      };
      target.synthesis = {
        alphabet: "ipa",
        ipa: "target",
        ups: "",
        use_spelling: true
      };
    }
    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "voices")
    );
    for (const side of ["uk", "us"] as const) {
      const row = variant(next.contents[1]!, side).pronunciations[0]!;
      expect(row.voice_profile!.voices[0]!.voice_id).toBe(`ups-${side}`);
      expect(row.synthesis!.use_spelling).toBe(true);
      expect(row.synthesis!.alphabet).toBe("ipa");
      expect(variant(next.contents[1]!, side).spelling_speech).toMatchObject({
        content: {
          version: 2,
          text: variant(forms.contents[1]!, side).spelling,
          annotations: []
        },
        voice_profile: {
          voices: [
            { voice_id: `ups-${side}`, enabled: true },
            { voice_id: `ups-${side}-disabled`, enabled: false }
          ]
        }
      });
    }
  });

  it("来源缺侧只更新展示音标，保留目标该侧发音源选择与候选；全null操作不改forms", () => {
    const { forms, sourceId, targetId } = setup(
      commonFormFixture({
        pronunciations: [
          pronunciationFixture({
            dict_phonetic: "new dictionary",
            synthesis: {
              alphabet: "ups",
              ipa: "",
              ups: "",
              use_spelling: false,
              uk: { ipa: "source UK", ups: "SOURCE" }
            }
          })
        ]
      }),
      ukUsFormFixture({ id: uuidFromInt(700) })
    );
    const target = variant(forms.contents[1]!, "us").pronunciations[0]!;
    target.synthesis = {
      alphabet: "ipa",
      ipa: "legacy US",
      ipa_locale: "en-US",
      ups: "",
      use_spelling: true
    };
    const previous = structuredClone(target.synthesis);
    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "phonetics")
    );
    expect(
      variant(next.contents[1]!, "us").pronunciations[0]!.dict_phonetic
    ).toBe("new dictionary");
    expect(
      variant(next.contents[1]!, "us").pronunciations[0]!.synthesis
    ).toEqual(previous);
    expect(
      variant(next.contents[1]!, "uk").pronunciations[0]!.synthesis!.alphabet
    ).toBe("ups");
    const skipped = planFormCopy(forms, sourceId, targetId, "voices", {
      uk: { [variant(forms.contents[1]!, "uk").pronunciations[0]!.id]: null },
      us: { [target.id]: null }
    });
    expect(applyFormCopy(forms, skipped)).toBe(forms);
  });

  it("标注无法对应时原子拒绝，UPS不因词形差异阻断复制", () => {
    const { forms, sourceId, targetId } = setup();
    const source = variant(forms.contents[0]!).pronunciations[0]!;
    source.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: {
        ipa: "old word",
        ups: "",
        ipa_speech: {
          ...speech("old word", profile("source")),
          content: {
            version: 2,
            text: "old word",
            annotations: [{ type: "pause", at: 2, duration_ms: 100 }]
          }
        }
      }
    };
    const before = structuredClone(forms);
    expect(() =>
      applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "phonetics"))
    ).toThrow("词界");
    expect(forms).toEqual(before);
    source.synthesis.uk = {
      ipa: "",
      ups: "A B",
      ups_words: [
        { text: "old", phoneme: "A" },
        { text: "word", phoneme: "B" }
      ]
    };
    variant(forms.contents[1]!).spelling = "single";
    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "phonetics")
    );
    expect(
      variant(next.contents[1]!).pronunciations[0]!.synthesis!.uk
    ).toMatchObject({
      ipa: "",
      ups: "A B",
      source: "spelling",
      ups_words: [
        { text: "old", phoneme: "A" },
        { text: "word", phoneme: "B" }
      ]
    });
  });

  it("复制单词到短语时保留来源 Azure UPS", () => {
    const source = commonFormFixture({
      spelling: "absurd",
      pronunciations: [
        pronunciationFixture({
          dict_phonetic: "əbˈsɜːd",
          actual_pron: "əbˈsɜːd",
          synthesis: {
            alphabet: "ups",
            ipa: "",
            ups: "AH B S ER D",
            use_spelling: false,
            uk: {
              ipa: "",
              ups: "AH B S ER D",
              ups_words: [{ text: "absurd", phoneme: "AH B S ER D" }]
            },
            us: {
              ipa: "",
              ups: "AH B S ER D",
              ups_words: [{ text: "absurd", phoneme: "AH B S ER D" }]
            }
          }
        })
      ]
    });
    const target = commonFormFixture({
      id: uuidFromInt(910),
      spelling: "more absurd"
    });
    const { forms, sourceId, targetId } = setup(source, target);

    const next = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "phonetics")
    );
    const copied = variant(next.contents[1]!).pronunciations[0]!;

    expect(copied.actual_pron).toBe("əbˈsɜːd");
    expect(copied.synthesis!.uk).toMatchObject({
      source: "spelling",
      ups: "AH B S ER D",
      ups_words: [{ text: "absurd", phoneme: "AH B S ER D" }]
    });
  });

  it("保持共享引用，仅替换target content，并拦截source/target快照及改绑变化", () => {
    const { forms, sourceId, targetId } = setup();
    const other = structuredClone(forms.pos[0]!.forms[1]!);
    other.id = uuidFromInt(800);
    forms.pos[0]!.forms.push(other);
    const plan = planFormCopy(forms, sourceId, targetId, "phonetics");
    const next = applyFormCopy(forms, plan);
    expect(next.pos).toEqual(forms.pos);
    expect(
      expandFormContents(next).pos[0]!.forms[2]!.regional_variants
    ).toMatchObject({
      common: {
        pronunciations: [
          {
            dict_phonetic: variant(forms.contents[0]!).pronunciations[0]!
              .dict_phonetic
          }
        ]
      }
    });
    expect(planFormCopy(forms, targetId, other.id, "voices").sameContent).toBe(
      true
    );
    expect(
      applyFormCopy(forms, planFormCopy(forms, targetId, other.id, "voices"))
    ).toBe(forms);
    variant(forms.contents[0]!).pronunciations[0]!.dict_phonetic = "changed";
    expect(() => applyFormCopy(forms, plan)).toThrow("已变化");
    variant(forms.contents[0]!).pronunciations[0]!.dict_phonetic =
      plan.source.contentSnapshot.regional_variants.mode === "common"
        ? plan.source.contentSnapshot.regional_variants.common
            .pronunciations[0]!.dict_phonetic
        : "";
    variant(forms.contents[1]!).origin = "manual";
    expect(() => applyFormCopy(forms, plan)).toThrow("已变化");
    forms.pos[0]!.forms[1]!.content_id = forms.contents[0]!.id;
    expect(() => applyFormCopy(forms, plan)).toThrow("已变化");
  });
});

it("复制音色时按英美口音复制上传音频，并切换目标活动来源", () => {
  const { forms, sourceId, targetId } = setup();
  const source = variant(forms.contents[0]!).pronunciations[0]!;
  const target = variant(forms.contents[1]!).pronunciations[0]!;
  source.audio_assets = [
    recordingFor("source-uk", "en-GB"),
    recordingFor("source-us", "en-US")
  ];
  source.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: { source: "upload", ipa: "", ups: "" },
    us: { source: "upload", ipa: "", ups: "" }
  };
  target.audio_assets = [
    recordingFor("target-uk", "en-GB"),
    recordingFor("target-us", "en-US")
  ];
  target.synthesis = {
    alphabet: "ipa",
    ipa: "target",
    ups: "",
    uk: { source: "ipa", ipa: "target", ups: "" },
    us: { source: "ipa", ipa: "target", ups: "" }
  };

  const before = structuredClone(forms);
  const next = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "voices")
  );
  const copied = variant(next.contents[1]!).pronunciations[0]!;

  expect(copied.audio_assets).toEqual(source.audio_assets);
  expect(copied.audio_assets).not.toBe(source.audio_assets);
  expect(copied.synthesis?.uk?.source).toBe("upload");
  expect(copied.synthesis?.us?.source).toBe("upload");
  expect(forms).toEqual(before);
});

it("复制混合来源时只替换上传口音，保留另一侧目标音频与音色", () => {
  const { forms, sourceId, targetId } = setup();
  const source = variant(forms.contents[0]!).pronunciations[0]!;
  const target = variant(forms.contents[1]!).pronunciations[0]!;
  source.audio_assets = [recordingFor("source-uk", "en-GB")];
  source.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: { source: "upload", ipa: "", ups: "" },
    us: {
      source: "ipa",
      ipa: "source us",
      ups: "",
      ipa_speech: speech("old word", profile("source-us"))
    }
  };
  target.audio_assets = [
    recordingFor("target-uk", "en-GB"),
    recordingFor("target-us", "en-US")
  ];
  target.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: { source: "ipa", ipa: "target uk", ups: "" },
    us: {
      source: "ipa",
      ipa: "target us",
      ups: "",
      ipa_speech: speech("longer spelling", profile("target-us"))
    }
  };

  const copied = variant(
    applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "voices"))
      .contents[1]!
  ).pronunciations[0]!;

  expect(copied.audio_assets?.map((asset) => asset.id)).toEqual([
    "source-uk",
    "target-us"
  ]);
  expect(copied.synthesis?.uk?.source).toBe("upload");
  expect(copied.synthesis?.us?.source).toBe("ipa");
  expect(
    copied.synthesis?.us?.ipa_speech?.voice_profile.voices[0]?.voice_id
  ).toBe("source-us");
});

it("兼容没有显式 upload source 的旧上传资料", () => {
  const { forms, sourceId, targetId } = setup();
  const source = variant(forms.contents[0]!).pronunciations[0]!;
  source.audio_assets = [recordingFor("legacy-upload", "en-GB")];
  source.synthesis = {
    alphabet: "ipa",
    ipa: "legacy",
    ups: "",
    uk: { ipa: "legacy", ups: "" }
  };
  const target = variant(forms.contents[1]!).pronunciations[0]!;
  target.synthesis = {
    alphabet: "ipa",
    ipa: "target",
    ups: "",
    uk: { source: "ipa", ipa: "target", ups: "" }
  };

  const copied = variant(
    applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "voices"))
      .contents[1]!
  ).pronunciations[0]!;

  expect(copied.audio_assets?.map((asset) => asset.id)).toEqual([
    "legacy-upload"
  ]);
  expect(copied.synthesis?.uk?.source).toBe("upload");
});

it("旧读法的备用录音不覆盖正在使用的 IPA 参数", () => {
  const { forms, sourceId, targetId } = setup();
  const from = variant(forms.contents[0]!);
  const source = from.pronunciations[0]!;
  source.audio_assets = [{ ...recording("backup"), is_default: false }];
  source.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: {
      ipa: "s",
      ups: "",
      ipa_speech: speech(from.spelling, profile("sonia"))
    },
    us: { source: "none", ipa: "", ups: "" }
  };
  const target = variant(forms.contents[1]!).pronunciations[0]!;
  target.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: { source: "ipa", ipa: "z", ups: "" },
    us: { source: "none", ipa: "", ups: "" }
  };
  const copied = variant(
    applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "voices"))
      .contents[1]!
  ).pronunciations[0]!;
  expect(copied.audio_assets).toEqual(target.audio_assets);
  expect(copied.synthesis!.uk).toMatchObject({
    source: "ipa",
    ipa: "z",
    ipa_speech: {
      voice_profile: {
        voices: expect.arrayContaining([
          expect.objectContaining({ voice_id: "sonia", rate_percent: 12 })
        ])
      }
    }
  });
});

it.each([
  { targetSource: "ipa", dedicated: false },
  { targetSource: "spelling", dedicated: false },
  { targetSource: "ipa", dedicated: true },
  { targetSource: "spelling", dedicated: true }
] as const)(
  "复制到显式 $targetSource 来源后仍能播放未标默认的旧拼写录音（专属=$dedicated）",
  ({ targetSource, dedicated }) => {
    const { forms, sourceId, targetId } = setup();
    const from = variant(forms.contents[0]!);
    const to = variant(forms.contents[1]!);
    const source = from.pronunciations[0]!;
    source.synthesis = {
      alphabet: "ipa",
      use_spelling: true,
      ipa: "",
      ups: "",
      us: { source: "none", ipa: "", ups: "" }
    };
    from.spelling_speech = {
      ...speech(from.spelling, { voices: [] }),
      audio_assets: [recording("first-take"), recording("alternate")]
    };
    to.pronunciations[0]!.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: {
        source: targetSource,
        ipa: "s",
        ups: "",
        ...(dedicated
          ? { spelling_speech: speech(to.spelling, { voices: [] }) }
          : {})
      },
      us: { source: "none", ipa: "", ups: "" }
    };
    const copied = variant(
      applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "voices"))
        .contents[1]!
    );
    const active = pronunciationPlaybackSource(
      copied.spelling,
      copied.pronunciations[0]!,
      copied.spelling_speech,
      "en-GB",
      "common"
    );
    expect(active.assetId).toBe("first-take");
    const copiedSpeech = dedicated
      ? copied.pronunciations[0]!.synthesis?.uk?.spelling_speech
      : copied.spelling_speech;
    expect(copiedSpeech?.audio_assets).toEqual([
      { ...recording("first-take"), is_default: true },
      recording("alternate")
    ]);
    expect(from.spelling_speech.audio_assets).toEqual([
      recording("first-take"),
      recording("alternate")
    ]);
  }
);

it.each([true, false])(
  "复制拼写录音（默认=%s）时只随活动录音切换目标来源",
  (isDefault) => {
    const { forms, sourceId, targetId } = setup();
    const sourceVariant = variant(forms.contents[0]!);
    const targetVariant = variant(forms.contents[1]!);
    const source = sourceVariant.pronunciations[0]!;
    const target = targetVariant.pronunciations[0]!;
    source.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: { source: "spelling", ipa: "", ups: "" }
    };
    sourceVariant.spelling_speech = {
      ...speech(sourceVariant.spelling, profile("source-spelling")),
      audio_assets: [
        {
          ...recordingFor("source-spelling-upload", "en-GB"),
          is_default: isDefault
        }
      ]
    };
    target.synthesis = {
      alphabet: "ipa",
      ipa: "target",
      ups: "",
      uk: { source: "ipa", ipa: "target", ups: "" }
    };
    targetVariant.spelling_speech = {
      ...speech(targetVariant.spelling, profile("target-spelling")),
      audio_assets: [recordingFor("target-spelling-upload", "en-GB")]
    };

    const copiedVariant = variant(
      applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "voices"))
        .contents[1]!
    );
    const copied = copiedVariant.pronunciations[0]!;

    expect(
      copiedVariant.spelling_speech?.audio_assets?.map((asset) => asset.id)
    ).toEqual(["source-spelling-upload"]);
    expect(copied.synthesis?.uk?.source).toBe(isDefault ? "spelling" : "ipa");
    const active = isDefault
      ? copiedVariant.spelling_speech
      : copied.synthesis?.uk?.ipa_speech;
    expect(active?.voice_profile.voices[0]?.voice_id).toBe("source-spelling");
  }
);

it("复制音标保留逐侧UPS和停配，复制上传来源时保留目标选择与录音", () => {
  const { forms, sourceId, targetId } = setup(
    commonFormFixture({ spelling: "cat" }),
    commonFormFixture({ id: uuidFromInt(700), spelling: "cats" })
  );
  const from = variant(forms.contents[0]!).pronunciations[0]!;
  const to = variant(forms.contents[1]!).pronunciations[0]!;
  from.synthesis = {
    alphabet: "ipa",
    use_spelling: false,
    ipa: "",
    ups: "",
    uk: { source: "ups", ipa: "kæt", ups: "K AE T" },
    us: { source: "none", ipa: "kæt", ups: "K AE T" }
  };
  let result = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "phonetics")
  );
  let copied = variant(result.contents[1]!).pronunciations[0]!;
  expect(copied.synthesis!.uk!.source).toBe("ups");
  expect(copied.synthesis!.us!.source).toBe("none");
  from.synthesis.uk!.source = "upload";
  to.synthesis = {
    alphabet: "ipa",
    use_spelling: false,
    ipa: "",
    ups: "",
    uk: { source: "none", ipa: "", ups: "" },
    us: { source: "ipa", ipa: "", ups: "" }
  };
  from.audio_assets = [recording("source-upload")];
  to.audio_assets = [recording("target-upload")];
  result = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "phonetics")
  );
  copied = variant(result.contents[1]!).pronunciations[0]!;
  expect(copied.synthesis!.uk!.source).toBe("none");
  expect(copied.audio_assets).toEqual(to.audio_assets);
});

it("复制音色按逐侧拼写与音素来源取值，不读取相反的旧全局开关", () => {
  const { forms, sourceId, targetId } = setup(
    commonFormFixture({ spelling: "cat" }),
    commonFormFixture({ id: uuidFromInt(700), spelling: "cats" })
  );
  const fromVariant = variant(forms.contents[0]!);
  const toVariant = variant(forms.contents[1]!);
  const from = fromVariant.pronunciations[0]!;
  const to = toVariant.pronunciations[0]!;
  const voice = profile("spelling-current");
  fromVariant.spelling_speech = speech("cat", voice);
  from.synthesis = {
    alphabet: "ipa",
    use_spelling: false,
    ipa: "",
    ups: "",
    uk: { source: "spelling", ipa: "", ups: "" },
    us: { source: "spelling", ipa: "", ups: "" }
  };
  to.synthesis = {
    alphabet: "ipa",
    use_spelling: false,
    ipa: "",
    ups: "",
    uk: { source: "spelling", ipa: "", ups: "" },
    us: { source: "spelling", ipa: "", ups: "" }
  };
  let result = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "voices")
  );
  expect(
    variant(result.contents[1]!).spelling_speech!.voice_profile.voices[0]!
      .voice_id
  ).toBe("spelling-current");
  from.synthesis.use_spelling = true;
  for (const side of ["uk", "us"] as const) {
    const selected = profile("phoneme-current");
    selected.voices.forEach((item) => {
      item.locale = side === "uk" ? "en-GB" : "en-US";
    });
    from.synthesis[side] = {
      source: "ipa",
      ipa: "kæt",
      ups: "",
      ipa_speech: speech("cat", selected)
    };
  }
  result = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "voices")
  );
  expect(
    variant(result.contents[1]!).spelling_speech!.voice_profile.voices[0]!
      .voice_id
  ).toBe("phoneme-current");
  expect(toVariant.spelling_speech).toBeUndefined();
});

it("只复制英式拼写音色时保留美式IPA行的原有音色缓存", () => {
  const { forms, sourceId, targetId } = setup(
    commonFormFixture({ spelling: "cat" }),
    commonFormFixture({ id: uuidFromInt(700), spelling: "cats" })
  );
  const fromVariant = variant(forms.contents[0]!);
  const toVariant = variant(forms.contents[1]!);
  const from = fromVariant.pronunciations[0]!;
  const to = toVariant.pronunciations[0]!;
  fromVariant.spelling_speech = speech("cat", profile("new-spelling"));
  from.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: { source: "spelling", ipa: "", ups: "" }
  };
  to.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: { source: "spelling", ipa: "", ups: "" },
    us: { source: "ipa", ipa: "kæts", ups: "" }
  };
  const retained = profile("keep-us");
  retained.voices.forEach((voice) => {
    voice.locale = "en-US";
  });
  to.voice_profile = retained;
  const result = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "voices", { us: { [to.id]: null } })
  );
  const copied = variant(result.contents[1]!);
  expect(copied.pronunciations[0]!.voice_profile).toEqual(retained);
  expect(copied.pronunciations[0]!.synthesis!.us).toEqual(to.synthesis.us);
  expect(copied.spelling_speech!.voice_profile.voices[0]!.voice_id).toBe(
    "new-spelling"
  );
});

it("混合旧格式复制上传来源时保留目标该侧有效拼写来源", () => {
  const { forms, sourceId, targetId } = setup(
    commonFormFixture({ spelling: "cat" }),
    commonFormFixture({ id: uuidFromInt(700), spelling: "cats" })
  );
  const from = variant(forms.contents[0]!).pronunciations[0]!;
  const to = variant(forms.contents[1]!).pronunciations[0]!;
  from.synthesis = {
    alphabet: "ipa",
    use_spelling: false,
    ipa: "",
    ups: "",
    uk: { source: "upload", ipa: "kæt", ups: "" },
    us: { ipa: "kæt", ups: "" }
  };
  to.synthesis = {
    alphabet: "ipa",
    use_spelling: true,
    ipa: "",
    ups: "",
    uk: { ipa: "", ups: "" },
    us: { ipa: "", ups: "" }
  };
  const result = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "phonetics")
  );
  const synthesis = variant(result.contents[1]!).pronunciations[0]!.synthesis!;
  expect(synthesisForLocale(synthesis, "en-GB", "common").use_spelling).toBe(
    true
  );
  expect(synthesisForLocale(synthesis, "en-US", "common").use_spelling).toBe(
    false
  );
});

it("另一侧旧来源改变时不覆盖显式侧既有IPA音色缓存", () => {
  const { forms, sourceId, targetId } = setup(
    commonFormFixture({ spelling: "cat" }),
    commonFormFixture({ id: uuidFromInt(700), spelling: "cats" })
  );
  const from = variant(forms.contents[0]!).pronunciations[0]!;
  const targetVariant = variant(forms.contents[1]!);
  const to = targetVariant.pronunciations[0]!;
  from.synthesis = {
    alphabet: "ipa",
    use_spelling: false,
    ipa: "",
    ups: "",
    uk: { source: "ipa", ipa: "kæt", ups: "" },
    us: { ipa: "kæt", ups: "" }
  };
  to.voice_profile = profile("row-fallback");
  const spellingProfile = profile("spelling-target", true);
  spellingProfile.dubbing!.area = "word";
  targetVariant.spelling_speech = speech("cats", spellingProfile);
  to.synthesis = {
    alphabet: "ipa",
    use_spelling: true,
    ipa: "",
    ups: "",
    uk: {
      source: "ipa",
      ipa: "kæts",
      ups: "",
      ipa_speech: speech("cats", profile("keep-uk-ipa"))
    },
    us: { ipa: "kæts", ups: "" }
  };
  const result = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "phonetics")
  );
  const synthesis = variant(result.contents[1]!).pronunciations[0]!.synthesis!;
  expect(synthesis.uk!.ipa_speech!.voice_profile.voices[0]!.voice_id).toBe(
    "keep-uk-ipa"
  );
  expect(synthesis.us!.ipa_speech!.voice_profile.voices[0]!.voice_id).toBe(
    "spelling-target"
  );
  expect(synthesis.us!.ipa_speech!.voice_profile.dubbing!.area).toBe("azure");
  expect(synthesis.us!.ipa_speech!.voice_profile.dubbing!.us.mode).toBe(
    "inherit"
  );
});

it("批量迁移到拼写来源时同步拼写试听正文，避免旧文本导致保存被拒绝", () => {
  const { forms, sourceId, targetId } = setup(
    commonFormFixture({ spelling: "old word" }),
    commonFormFixture({ id: uuidFromInt(700), spelling: "longer spelling" })
  );
  const source = variant(forms.contents[0]!).pronunciations[0]!;
  const sourceVariant = variant(forms.contents[0]!);
  const targetVariant = variant(forms.contents[1]!);
  const target = targetVariant.pronunciations[0]!;
  source.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    use_spelling: false,
    uk: {
      source: "spelling",
      ipa: "old",
      ups: "",
      ipa_speech: speech("old word", profile("source"))
    },
    us: {
      source: "spelling",
      ipa: "old",
      ups: "",
      ipa_speech: speech("old word", profile("source"))
    }
  };
  sourceVariant.spelling_speech = speech(
    "old word",
    profile("source-spelling")
  );
  target.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    use_spelling: false,
    uk: { source: "ipa", ipa: "new", ups: "" },
    us: { source: "ipa", ipa: "new", ups: "" }
  };
  targetVariant.spelling_speech = speech("stale text", profile("stale"));

  const next = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "phonetics")
  );

  expect(variant(next.contents[1]!).spelling_speech?.content.text).toBe(
    "longer spelling"
  );
});

it("部分合并按保存的口音归属替换，而不是按原生locale保留旧英式声音", () => {
  const { forms, sourceId, targetId } = setup();
  const from = variant(forms.contents[0]!).pronunciations[0]!;
  const to = variant(forms.contents[1]!).pronunciations[0]!;
  from.voice_profile = profile("same-voice");
  const oldBritish = {
    ...profile("same-voice").voices[0]!,
    version_id: uuidFromInt(599),
    locale: "en-US" as const,
    accent: "gb" as const,
    rate_percent: 30
  };
  const american = {
    ...profile("keep-us").voices[0]!,
    version_id: uuidFromInt(598),
    locale: "en-US" as const,
    accent: "us" as const
  };
  to.voice_profile = {
    voices: [oldBritish, american],
    dubbing: { area: "word", uk: { mode: "local" }, us: { mode: "local" } }
  };
  const result = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "voices", { us: { [to.id]: null } })
  );
  const copied = variant(result.contents[1]!).pronunciations[0]!.voice_profile!;
  expect(
    copied.voices.filter(
      (voice) => voice.voice_id === "same-voice" && voice.enabled
    )
  ).toHaveLength(1);
  expect(
    copied.voices.find((voice) => voice.voice_id === "same-voice")!.rate_percent
  ).toBe(12);
  expect(copied.voices.find((voice) => voice.voice_id === "keep-us")).toEqual(
    american
  );
});

it.each([true, false])(
  "音标迁移保留本侧继承及另一侧拼写模式，既有holder带dubbing=%s",
  (versioned) => {
    const { forms, sourceId, targetId } = setup(
      commonFormFixture({ spelling: "cat" }),
      commonFormFixture({ id: uuidFromInt(700), spelling: "cats" })
    );
    const from = variant(forms.contents[0]!).pronunciations[0]!;
    const targetVariant = variant(forms.contents[1]!);
    const to = targetVariant.pronunciations[0]!;
    from.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: { source: "spelling", ipa: "kæt", ups: "" },
      us: { source: "ipa", ipa: "kæt", ups: "" }
    };
    const inherited = profile("own-ipa", true);
    const american = {
      ...profile("keep-us-spelling").voices[0]!,
      locale: "en-US" as const,
      accent: "us" as const
    };
    targetVariant.spelling_speech = speech("cats", {
      voices: [american],
      ...(versioned
        ? {
            dubbing: {
              area: "word" as const,
              uk: { mode: "local" as const },
              us: { mode: "local" as const }
            }
          }
        : {})
    });
    to.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: {
        source: "ipa",
        ipa: "kæts",
        ups: "",
        ipa_speech: speech("cats", inherited)
      },
      us: { source: "ipa", ipa: "kæts", ups: "" }
    };
    const result = applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "phonetics")
    );
    const migrated = variant(result.contents[1]!).spelling_speech!
      .voice_profile;
    expect(migrated.dubbing).toEqual({
      area: "word",
      uk: { mode: "inherit" },
      us: { mode: "local" }
    });
    expect(migrated.voices.find((voice) => voice.locale === "en-US")).toEqual(
      american
    );
  }
);

it("原无合成来源的目标从显式IPA资料复制后仍使用自己的逐侧音色", () => {
  const { forms, sourceId, targetId } = setup(
    commonFormFixture({ spelling: "cat" }),
    commonFormFixture({ id: uuidFromInt(700), spelling: "cats" })
  );
  const from = variant(forms.contents[0]!).pronunciations[0]!;
  const to = variant(forms.contents[1]!).pronunciations[0]!;
  from.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: { source: "ipa", ipa: "kæt", ups: "" },
    us: { source: "ipa", ipa: "kæt", ups: "" }
  };
  delete to.synthesis;
  const british = profile("own-uk").voices[0]!;
  const american = {
    ...profile("own-us").voices[0]!,
    locale: "en-US" as const,
    version_id: uuidFromInt(901)
  };
  to.voice_profile = { voices: [british, american] };
  const result = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "phonetics")
  );
  const copied = variant(result.contents[1]!).pronunciations[0]!;
  expect(
    copied
      .synthesis!.uk!.ipa_speech!.voice_profile.voices.filter(
        (voice) => voice.enabled
      )
      .map((voice) => voice.voice_id)
  ).toEqual(["own-uk"]);
  expect(
    copied
      .synthesis!.us!.ipa_speech!.voice_profile.voices.filter(
        (voice) => voice.enabled
      )
      .map((voice) => voice.voice_id)
  ).toEqual(["own-us"]);
  expect(JSON.stringify(copied.synthesis)).not.toContain("audio_asset_id");
});

it("复制音色到旧行级音频目标时保留 Azure 默认来源", () => {
  const { forms, sourceId, targetId } = setup();
  const source = variant(forms.contents[0]!).pronunciations[0]!;
  const target = variant(forms.contents[1]!).pronunciations[0]!;
  source.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: {
      source: "ipa",
      ipa: "kæt",
      ups: "",
      ipa_speech: speech("cat", profile("source-ipa"))
    }
  };
  delete target.synthesis;
  target.voice_profile = profile("legacy-target");

  const copied = variant(
    applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "voices"))
      .contents[1]!
  ).pronunciations[0]!;

  expect(copied.synthesis?.use_spelling).toBe(false);
});

it.each([false, true])(
  "整体复制同时更新共享和专属拼写音色（目标已有专属配置：%s）",
  (hasDedicated) => {
    const { forms, sourceId, targetId } = setup();
    const from = variant(forms.contents[0]!);
    const to = variant(forms.contents[1]!);
    from.spelling_speech = speech(from.spelling, profile("shared-source"));
    to.spelling_speech = speech(to.spelling, profile("shared-target"));
    for (const [form, id, dedicated] of [
      [from, 810, "dedicated-source"],
      [to, 910, hasDedicated ? "dedicated-target" : undefined]
    ] as const) {
      form.pronunciations = [0, 1].map((index) =>
        pronunciationFixture({
          id: uuidFromInt(id + index),
          synthesis: {
            alphabet: "ipa",
            ipa: "",
            ups: "",
            uk: {
              source: "spelling",
              ipa: "",
              ups: "",
              ...(index === 1 && dedicated
                ? { spelling_speech: speech(form.spelling, profile(dedicated)) }
                : {})
            },
            us: { source: "none", ipa: "", ups: "" }
          }
        })
      );
    }
    const copied = variant(
      applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "voices"))
        .contents[1]!
    );
    expect(copied.spelling_speech?.voice_profile.voices[0]?.voice_id).toBe(
      "shared-source"
    );
    expect(
      copied.pronunciations[0]?.synthesis?.uk?.spelling_speech
    ).toBeUndefined();
    const dedicated = copied.pronunciations[1]?.synthesis?.uk?.spelling_speech;
    expect(dedicated?.voice_profile.voices[0]?.voice_id).toBe(
      "dedicated-source"
    );
    expect(dedicated?.content.text).toBe(to.spelling);
  }
);

it("分别复制两个读法的拼写配音参数，并为目标重新获取音频", () => {
  const form = (id: number, spelling: string) =>
    commonFormFixture({
      id: uuidFromInt(id),
      spelling,
      pronunciations: [0, 1].map((index) =>
        pronunciationFixture({
          id: uuidFromInt(id + index + 10),
          synthesis: {
            alphabet: "ipa",
            ipa: "",
            ups: "",
            uk: {
              source: "spelling",
              ipa: "",
              ups: "",
              spelling_speech: {
                content: { version: 2, text: spelling, annotations: [] },
                voice_profile: profile(`voice-${id}-${index}`)
              }
            },
            us: { source: "none", ipa: "", ups: "" }
          }
        })
      )
    });
  const { forms, sourceId, targetId } = setup(
    form(800, "washroom"),
    form(900, "restroom")
  );
  const copied = applyFormCopy(
    forms,
    planFormCopy(forms, sourceId, targetId, "voices")
  );
  const target = variant(copied.contents[1]!);
  expect(
    target.pronunciations.map(
      (reading) =>
        reading.synthesis?.uk?.spelling_speech?.voice_profile.voices[0]
          ?.voice_id
    )
  ).toEqual(["voice-800-0", "voice-800-1"]);
  for (const reading of target.pronunciations) {
    const speech = reading.synthesis?.uk?.spelling_speech;
    expect(speech?.content.text).toBe("restroom");
    expect(
      speech?.voice_profile.voices.every((voice) => !voice.audio_asset_id)
    ).toBe(true);
  }
});

it.each(["same", "different", "reordered", "generated-cache"] as const)(
  "共享拼写比较实际录音而非排序或合成缓存（%s）",
  (scenario) => {
    const form = ukUsFormFixture({ id: uuidFromInt(800) });
    const { forms, sourceId, targetId } = setup(
      {
        ...form,
        regional_variants: {
          mode: "uk_us_many",
          uk: [0, 1].map((index) => ({
            ...form.regional_variants.uk,
            id: uuidFromInt(810 + index),
            spelling: `source-${index}`,
            pronunciations: [
              pronunciationFixture({ id: uuidFromInt(820 + index) })
            ],
            spelling_speech: {
              ...speech(`source-${index}`, profile("same-voice")),
              audio_assets:
                scenario === "reordered"
                  ? index
                    ? [
                        recordingFor("B", "en-GB", false),
                        recordingFor("A", "en-GB")
                      ]
                    : [
                        recordingFor("A", "en-GB"),
                        recordingFor("B", "en-GB", false)
                      ]
                  : [recording(`take-${scenario === "different" ? index : 0}`)]
            }
          })),
          us: [{ ...form.regional_variants.us, pronunciations: [] }]
        }
      },
      commonFormFixture({
        id: uuidFromInt(900),
        pronunciations: [
          pronunciationFixture({ id: uuidFromInt(901) }),
          pronunciationFixture({ id: uuidFromInt(902) })
        ]
      })
    );
    const source = forms.contents[0]!.regional_variants;
    if (source.mode !== "uk_us_many") throw new Error("fixture");
    if (scenario === "generated-cache") {
      for (const [index, from] of source.uk.entries()) {
        from.spelling_speech!.audio_assets![0]!.is_default = false;
        from.spelling_speech!.voice_profile.voices[0]!.audio_asset_id = `cache-${index}`;
      }
    }
    const target = variant(forms.contents[1]!);
    const original = structuredClone(forms);
    const plan = planFormCopy(forms, sourceId, targetId, "voices", {
      uk: Object.fromEntries(
        target.pronunciations.map((row, index) => [
          row.id,
          source.uk[index]!.pronunciations[0]!.id
        ])
      )
    });
    if (scenario !== "different") {
      const copied = variant(applyFormCopy(forms, plan).contents[1]!);
      expect(
        copied.spelling_speech?.audio_assets?.map((asset) => asset.id)
      ).toEqual(
        scenario === "reordered"
          ? expect.arrayContaining(["A", "B"])
          : ["take-0"]
      );
      if (scenario === "reordered")
        expect(
          copied.spelling_speech?.audio_assets?.find((item) => item.is_default)
            ?.id
        ).toBe("A");
    } else {
      expect(() => applyFormCopy(forms, plan)).toThrow(/录音/);
      const sharedPlan = planFormCopy(
        forms,
        sourceId,
        targetId,
        "voices",
        {},
        { uk: { [target.id]: source.uk[1]!.pronunciations[0]!.id } }
      );
      const copied = variant(applyFormCopy(forms, sharedPlan).contents[1]!);
      expect(
        copied.spelling_speech?.audio_assets?.map((asset) => asset.id)
      ).toEqual(["take-1"]);
      expect(copied.pronunciations).toEqual(target.pronunciations);
    }
    expect(forms).toEqual(original);
    if (scenario === "different") {
      for (const from of source.uk)
        from.spelling_speech!.audio_assets![0]!.is_default = true;
      for (const row of target.pronunciations)
        row.synthesis = {
          alphabet: "ipa",
          ipa: "",
          ups: "",
          uk: { source: "ipa", ipa: "s", ups: "" }
        };
      const mapping = {
        uk: Object.fromEntries(
          target.pronunciations.map((row, index) => [
            row.id,
            source.uk[index]!.pronunciations[0]!.id
          ])
        )
      };
      expect(() =>
        applyFormCopy(
          forms,
          planFormCopy(forms, sourceId, targetId, "voices", mapping)
        )
      ).toThrow(/录音/);
      const retry = (id: string | null) =>
        planFormCopy(forms, sourceId, targetId, "voices", mapping, {
          uk: { [target.id]: id }
        });
      expect(applyFormCopy(forms, retry(null))).toBe(forms);
      const copied = variant(
        applyFormCopy(forms, retry(source.uk[1]!.pronunciations[0]!.id))
          .contents[1]!
      );
      expect(
        copied.spelling_speech?.audio_assets?.map((asset) => asset.id)
      ).toEqual(["take-1"]);
      expect(
        copied.pronunciations.map((row) => row.synthesis?.uk?.source)
      ).toEqual(["spelling", "spelling"]);
    }
  }
);

it.each(["phonetics", "voices"] as const)(
  "同名来源没有读法时允许映射同侧其他拼写（%s）",
  (kind) => {
    const source = ukUsFormFixture({
      uk: { spelling: "alpha", pronunciations: [] }
    });
    const target = ukUsFormFixture({
      id: uuidFromInt(920),
      uk: {
        spelling: "alpha",
        id: uuidFromInt(921),
        pronunciations: [pronunciationFixture({ id: uuidFromInt(922) })]
      }
    });
    const { forms, sourceId, targetId } = setup(
      {
        ...source,
        regional_variants: {
          mode: "uk_us_many",
          uk: [
            source.regional_variants.uk,
            {
              ...source.regional_variants.uk,
              id: uuidFromInt(930),
              spelling: "beta",
              pronunciations: [pronunciationFixture({ id: uuidFromInt(931) })]
            }
          ],
          us: [source.regional_variants.us]
        }
      },
      target
    );
    const plan = planFormCopy(forms, sourceId, targetId, kind);
    expect(plan.needsMapping).toBe(true);
    expect(plan.matches.find((item) => item.side === "uk")).toMatchObject({
      source: null,
      requiresMapping: true
    });
  }
);

it("跳过唯一有配音的共享组时不报另一侧停配", () => {
  const { forms, sourceId, targetId } = setup();
  const from = variant(forms.contents[0]!);
  const to = variant(forms.contents[1]!);
  for (const [index, current] of [from, to].entries()) {
    current.pronunciations = [0, 1].map((row) =>
      pronunciationFixture({
        id: uuidFromInt(940 + index * 10 + row),
        synthesis: {
          alphabet: "ipa",
          ipa: "",
          ups: "",
          uk: { source: index ? "spelling" : "ipa", ipa: "s", ups: "" },
          us: { source: index ? "spelling" : "none", ipa: "", ups: "" }
        },
        ...(index ? {} : { voice_profile: profile(`source-${row}`) })
      })
    );
  }
  const plan = planFormCopy(
    forms,
    sourceId,
    targetId,
    "voices",
    {},
    { uk: { [to.id]: null } }
  );
  expect(applyFormCopy(forms, plan)).toBe(forms);
  const selectedStopped = planFormCopy(
    forms,
    sourceId,
    targetId,
    "voices",
    {
      us: { [to.pronunciations[0]!.id]: from.pronunciations[0]!.id }
    },
    { uk: { [to.id]: null } }
  );
  expect(() => applyFormCopy(forms, selectedStopped)).toThrow(/未配置可复制/);
  for (const row of from.pronunciations)
    row.synthesis!.us = { source: "ipa", ipa: "t", ups: "" };
  const emptyAutomatic = planFormCopy(
    forms,
    sourceId,
    targetId,
    "voices",
    {},
    { uk: { [to.id]: null } }
  );
  expect(applyFormCopy(forms, emptyAutomatic)).toBe(forms);
});

function recordingConflictFixture() {
  const source = ukUsFormFixture({ id: uuidFromInt(1200) });
  const { forms, sourceId, targetId } = setup(
    {
      ...source,
      regional_variants: {
        mode: "uk_us_many",
        uk: [0, 1, 2, 3].map((i) => ({
          ...source.regional_variants.uk,
          id: uuidFromInt(1210 + i),
          spelling: `source-${i}`,
          pronunciations: [
            pronunciationFixture({
              id: uuidFromInt(1220 + i),
              ...(i === 3
                ? {
                    synthesis: {
                      alphabet: "ipa",
                      ipa: "",
                      ups: "",
                      uk: { source: "upload", ipa: "", ups: "" }
                    },
                    audio_assets: [recordingFor("independent", "en-GB")]
                  }
                : {})
            })
          ],
          ...(i === 3
            ? {}
            : {
                spelling_speech: {
                  ...speech(`source-${i}`, { voices: [] }),
                  audio_assets: [recordingFor(`take-${i}`, "en-GB")]
                }
              })
        })),
        us: [{ ...source.regional_variants.us, pronunciations: [] }]
      }
    },
    commonFormFixture({
      id: uuidFromInt(1300),
      pronunciations: [0, 1, 2, 3, 4].map((i) =>
        pronunciationFixture({ id: uuidFromInt(1310 + i) })
      )
    })
  );
  const from = forms.contents[0]!.regional_variants;
  if (from.mode !== "uk_us_many") throw new Error("fixture");
  const to = variant(forms.contents[1]!);
  to.spelling_speech = {
    ...speech(to.spelling, { voices: [] }),
    audio_assets: [recordingFor("original", "en-GB")]
  };
  const ids = from.uk.map((v) => v.pronunciations[0]!.id);
  const mapping = {
    uk: Object.fromEntries(
      to.pronunciations.map((row, i) => [row.id, ids[i] ?? null])
    )
  };
  return { forms, sourceId, targetId, to, ids, mapping };
}

it("录音冲突列出所有参与者，不丢失第三个候选", () => {
  const { forms, sourceId, targetId, ids, mapping } =
    recordingConflictFixture();
  expect(() =>
    applyFormCopy(
      forms,
      planFormCopy(forms, sourceId, targetId, "voices", mapping)
    )
  ).toThrow(
    expect.objectContaining({
      sharedSpellingConflict: expect.objectContaining({
        sourceIds: ids.slice(0, 3)
      })
    })
  );
});

it.each(["choose", "skip"] as const)(
  "共享录音重试保留跳过读法与已选上传录音（%s）",
  (choice) => {
    const { forms, sourceId, targetId, to, ids, mapping } =
      recordingConflictFixture();
    const original = structuredClone(forms);
    const plan = planFormCopy(forms, sourceId, targetId, "voices", mapping, {
      uk: { [to.id]: choice === "choose" ? ids[2]! : null }
    });
    const copied = variant(applyFormCopy(forms, plan).contents[1]!);
    expect(copied.spelling_speech).toEqual(to.spelling_speech);
    expect(copied.pronunciations[4]).toEqual(to.pronunciations[4]);
    expect(copied.pronunciations[3]?.synthesis?.uk?.source).toBe("upload");
    expect(
      copied.pronunciations[3]?.audio_assets?.map((asset) => asset.id)
    ).toEqual(["independent"]);
    for (const row of copied.pronunciations.slice(0, 3)) {
      expect(
        row.synthesis?.uk?.spelling_speech?.audio_assets?.map(
          (asset) => asset.id
        )
      ).toEqual(choice === "choose" ? ["take-2"] : undefined);
    }
    expect(forms).toEqual(original);
  }
);

it("重选录音时，同组余下读法仍可更新共享配音", () => {
  const { forms, sourceId, targetId, to, ids, mapping } =
    recordingConflictFixture();
  const from = forms.contents[0]!.regional_variants;
  if (from.mode !== "uk_us_many") throw new Error("fixture");
  from.uk[2]!.spelling_speech = speech(
    from.uk[2]!.spelling,
    profile("voice-only")
  );
  to.pronunciations.splice(3);
  for (const row of to.pronunciations)
    row.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: { source: "spelling", ipa: "", ups: "" },
      us: { source: "none", ipa: "", ups: "" }
    };
  const plan = planFormCopy(forms, sourceId, targetId, "voices", mapping, {
    uk: { [to.id]: ids[1]! }
  });
  const next = variant(applyFormCopy(forms, plan).contents[1]!);
  expect(next.spelling_speech?.voice_profile.voices[0]?.voice_id).toBe(
    "voice-only"
  );
  expect(next.spelling_speech?.audio_assets?.map((a) => a.id)).toEqual([
    "original"
  ]);
  expect(
    next.pronunciations
      .slice(0, 2)
      .map((row) => row.synthesis?.uk?.spelling_speech?.audio_assets?.[0]?.id)
  ).toEqual(["take-1", "take-1"]);
});

it.each([true, false])(
  "保留跳过读法及英式拼写标注，只为默认录音切换播放来源（%s）",
  (isDefault) => {
    const { forms, sourceId, targetId, to, ids, mapping } =
      recordingConflictFixture();
    const from = forms.contents[0]!.regional_variants;
    if (from.mode !== "uk_us_many") throw new Error("fixture");
    from.uk[2]!.spelling_speech!.audio_assets![0]!.is_default = isDefault;
    to.pronunciations[0]!.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: { source: "ipa", ipa: "t", ups: "" }
    };
    const annotated = {
      version: 2 as const,
      text: to.spelling,
      annotations: [
        { type: "pause" as const, at: 3, duration_ms: 250 },
        { type: "sub" as const, start: 4, end: 8, alias: "word" }
      ]
    };
    to.spelling_speech!.content_by_accent = { uk: annotated };
    const plan = planFormCopy(forms, sourceId, targetId, "voices", mapping, {
      uk: { [to.id]: ids[2]! }
    });
    const next = variant(applyFormCopy(forms, plan).contents[1]!);
    expect(next.pronunciations[0]?.synthesis?.uk?.source).toBe(
      isDefault ? "spelling" : "ipa"
    );
    expect(
      next.pronunciations[0]?.synthesis?.uk?.spelling_speech?.audio_assets?.[0]
        ?.id
    ).toBe("take-2");
    expect(
      next.pronunciations[1]?.synthesis?.uk?.spelling_speech?.content
    ).toEqual(annotated);
  }
);

it("复制音标不能改写同词形另一条隐式默认拼写的音色", () => {
  const { forms, sourceId, targetId } = setup();
  const from = variant(forms.contents[0]!);
  const to = variant(forms.contents[1]!);
  from.pronunciations[0]!.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: { source: "spelling", ipa: "s", ups: "" },
    us: { source: "none", ipa: "", ups: "" }
  };
  to.pronunciations[0]!.synthesis = {
    alphabet: "ipa",
    ipa: "",
    ups: "",
    uk: {
      source: "ipa",
      ipa: "t",
      ups: "",
      ipa_speech: speech(to.spelling, profile("own-uk"))
    },
    us: { source: "none", ipa: "", ups: "" }
  };
  from.pronunciations.push(pronunciationFixture({ id: uuidFromInt(1710) }));
  to.pronunciations.push(pronunciationFixture({ id: uuidFromInt(1711) }));
  const next = variant(
    applyFormCopy(forms, planFormCopy(forms, sourceId, targetId, "phonetics"))
      .contents[1]!
  );
  expect(
    next.pronunciations[0]?.synthesis?.uk?.spelling_speech?.voice_profile
      .voices[0]?.voice_id
  ).toBe("own-uk");
  expect(next.pronunciations[1]?.synthesis).toBeUndefined();
  expect(next.spelling_speech).toBeUndefined();
});
