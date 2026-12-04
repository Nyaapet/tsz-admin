import {
  spellingAnnotationsEqual,
  voiceSettingKey,
  voiceEffectKey,
  toRichTextV2,
  withDefaultVoiceProfile
} from "@tsz/voice-editor/core";
import {
  pronunciationSynthesisOrDefault,
  speechAccentGroup,
  spellingSpeechContent,
  synthesisForLocale
} from "@tsz/shared";
import type {
  VoiceAssociation,
  VoiceEditResult
} from "@tsz/voice-editor/types";
import type {
  Dialect,
  PhonemeLocaleV3,
  WordPronunciationV3,
  RichTextV2,
  RichTextV2V3,
  SpellingSpeechV3,
  VoiceProfileV3
} from "@tsz/types";

export interface SpellingAudioScope {
  /** 仅当前选用拼写来源的口音参与生成。 */
  activeLocales?: readonly PhonemeLocaleV3[];
  /** 读法已有显式来源时，选用拼写的口音必须解析成功。 */
  requiredLocales: readonly PhonemeLocaleV3[];
}

/** 共用拼写聚合各读法当前选用的口音；旧配置仍允许只保留已有的单侧音色池。 */
export function spellingAudioScope(
  variants: readonly {
    dialect: Dialect;
    pronunciations: readonly WordPronunciationV3[];
  }[]
): SpellingAudioScope {
  const active = new Set<PhonemeLocaleV3>();
  const required = new Set<PhonemeLocaleV3>();
  for (const variant of variants) {
    for (const row of variant.pronunciations) {
      const explicit = !!(
        row.synthesis?.uk?.source || row.synthesis?.us?.source
      );
      for (const side of ["uk", "us"] as const) {
        if (variant.dialect !== "common" && variant.dialect !== side) continue;
        const locale = side === "uk" ? "en-GB" : "en-US";
        const current = synthesisForLocale(
          pronunciationSynthesisOrDefault(row),
          locale,
          variant.dialect
        );
        const recording = row.audio_assets?.some(
          (asset) =>
            asset.is_default && speechAccentGroup(asset.locale) === side
        );
        const source =
          current.source ??
          (recording
            ? "upload"
            : current.use_spelling
              ? "spelling"
              : current.alphabet);
        if (source !== "spelling" || row.synthesis?.[side]?.spelling_speech)
          continue;
        active.add(locale);
        if (explicit) required.add(locale);
      }
    }
  }
  const requiredLocales = (["en-GB", "en-US"] as const).filter((locale) =>
    required.has(locale)
  );
  return {
    activeLocales: (["en-GB", "en-US"] as const).filter((locale) =>
      active.has(locale)
    ),
    requiredLocales
  };
}

/** 读法专属配置只保留同口音的音色及其推荐引用。 */
export function spellingVoiceProfileForSide(
  profile: VoiceProfileV3,
  side: "uk" | "us"
): VoiceProfileV3 {
  const voices = profile.voices.filter(
    (voice) => speechAccentGroup(voice.locale, voice.accent) === side
  );
  const dubbing = profile.dubbing;
  if (!dubbing) return { ...profile, voices };

  const { mode, recommendations } = dubbing[side];
  const retainedRecommendations =
    mode === "local"
      ? recommendations?.filter(({ voice_id, contribution_id }) =>
          voices.some(
            (voice) =>
              voice.voice_id === voice_id &&
              (contribution_id === undefined ||
                voice.version_id === contribution_id)
          )
        )
      : undefined;
  return {
    ...profile,
    voices,
    dubbing: {
      area: dubbing.area,
      uk: { mode: "inherit" },
      us: { mode: "inherit" },
      [side]: {
        mode,
        ...(retainedRecommendations?.length
          ? { recommendations: retainedRecommendations }
          : {})
      }
    }
  };
}

export function isSpellingSpeechAnnotation(
  annotation: RichTextV2["annotations"][number]
): boolean {
  return ["pause", "say_as", "sub"].includes(annotation.type);
}

/** 设置只替换当前口音；停顿变化时使该口音的合成音频失效。 */
export function mergeSpellingSettings<T extends VoiceAssociation>(
  latest: {
    value: RichTextV2;
    voiceProfile?: VoiceProfileV3 | null;
    audioAssets?: SpellingSpeechV3["audio_assets"] | null;
  },
  initial: {
    value: RichTextV2;
    voiceProfile?: VoiceProfileV3 | null;
    audioAssets?: SpellingSpeechV3["audio_assets"] | null;
  },
  result: VoiceEditResult<T>,
  side: "uk" | "us"
): VoiceEditResult<T> & { value: RichTextV2 } {
  const speechMarks = (value: RichTextV2) =>
    value.annotations.filter(isSpellingSpeechAnnotation);
  const changedContent =
    JSON.stringify(speechMarks(initial.value)) !==
    JSON.stringify(speechMarks(toRichTextV2(result.value)));
  const value = changedContent
    ? {
        ...latest.value,
        annotations: [
          ...latest.value.annotations.filter(
            (mark) => !isSpellingSpeechAnnotation(mark)
          ),
          ...speechMarks(toRichTextV2(result.value))
        ]
      }
    : latest.value;
  const original = withDefaultVoiceProfile(initial.voiceProfile, "word");
  const edited = result.voiceProfile;
  const profileChanged = JSON.stringify(original) !== JSON.stringify(edited);
  let voiceProfile = latest.voiceProfile ?? undefined;
  if (profileChanged && edited) {
    const originalKeys = new Set(original.voices.map(voiceSettingKey));
    const editedKeys = new Set(edited.voices.map(voiceSettingKey));
    const selected = edited.voices
      .filter((voice) => speechAccentGroup(voice.locale, voice.accent) === side)
      .map((voice) => {
        const previous = original.voices.find(
          (item) => voiceSettingKey(item) === voiceSettingKey(voice)
        );
        if (
          previous &&
          voiceEffectKey(previous) !== voiceEffectKey(voice) &&
          previous.audio_asset_id === voice.audio_asset_id
        ) {
          const { audio_asset_id: _audio, ...updated } = voice;
          return updated;
        }
        return voice;
      });
    const selectedKeys = new Set(selected.map(voiceSettingKey));
    voiceProfile = {
      ...latest.voiceProfile,
      ...(edited.dubbing
        ? {
            dubbing: {
              ...(withDefaultVoiceProfile(latest.voiceProfile, "word")
                .dubbing ?? {
                area: "word" as const,
                uk: { mode: "local" as const },
                us: { mode: "local" as const }
              }),
              [side]: edited.dubbing[side]
            }
          }
        : {}),
      voices: [
        ...(latest.voiceProfile?.voices ?? []).filter(
          (voice) =>
            speechAccentGroup(voice.locale, voice.accent) !== side &&
            !selectedKeys.has(voiceSettingKey(voice)) &&
            !(
              speechAccentGroup(voice.locale, voice.accent) === "other" &&
              originalKeys.has(voiceSettingKey(voice)) &&
              !editedKeys.has(voiceSettingKey(voice))
            )
        ),
        ...selected
      ]
    };
  }
  if (changedContent && voiceProfile) {
    voiceProfile = {
      ...voiceProfile,
      voices: voiceProfile.voices.map((voice) => {
        if (speechAccentGroup(voice.locale, voice.accent) !== side)
          return voice;
        const { audio_asset_id: _audio, ...updated } = voice;
        return updated;
      })
    };
  }
  return {
    ...result,
    value,
    voiceProfile,
    audioAssets:
      JSON.stringify(initial.audioAssets ?? []) ===
      JSON.stringify(result.audioAssets ?? [])
        ? (latest.audioAssets ?? undefined)
        : [
            ...(latest.audioAssets ?? []).filter(
              (asset) => speechAccentGroup(asset.locale) !== side
            ),
            ...(result.audioAssets ?? []).filter(
              (asset) => speechAccentGroup(asset.locale) === side
            )
          ]
  };
}

function spellingAccentContentsEqual(
  left?: SpellingSpeechV3["content_by_accent"],
  right?: SpellingSpeechV3["content_by_accent"]
): boolean {
  return (["uk", "us"] as const).every((side) => {
    const a = left?.[side];
    const b = right?.[side];
    return a && b ? spellingAnnotationsEqual(a, b) : a === b;
  });
}

/** 编辑器合并显示标注与独立试听停顿，wire 仍分别保存。 */
export function spellingEditorValue(
  variant: {
    spelling: string;
    spelling_rich?: RichTextV2V3;
    spelling_speech?: SpellingSpeechV3;
  },
  side?: "uk" | "us"
): RichTextV2 {
  const content = spellingSpeechContent(variant.spelling_speech, side);
  return {
    version: 2,
    text: variant.spelling,
    annotations: [
      ...(variant.spelling_rich?.annotations ?? []),
      ...(content?.annotations ?? [])
    ]
  };
}

export function spellingSpeechMarksEqual(
  left?: SpellingSpeechV3,
  right?: SpellingSpeechV3
): boolean {
  const empty: RichTextV2 = { version: 2, text: "", annotations: [] };
  return (
    spellingAnnotationsEqual(left?.content ?? empty, right?.content ?? empty) &&
    spellingAccentContentsEqual(
      left?.content_by_accent,
      right?.content_by_accent
    )
  );
}

/** 缺省与显式空配置等价；显式配音模式的版本顺序决定默认播放。 */
export function spellingSpeechEqual(
  left?: SpellingSpeechV3,
  right?: SpellingSpeechV3
): boolean {
  const voices = (speech?: SpellingSpeechV3) => {
    const values = (speech?.voice_profile.voices ?? []).map((voice) => ({
      voice_id: voice.voice_id,
      version_id: voice.version_id,
      audio_asset_id: voice.audio_asset_id,
      version_name: voice.version_name,
      locale: voice.locale,
      accent: voice.accent,
      enabled: voice.enabled,
      rate_percent: voice.rate_percent,
      pitch_semitones: voice.pitch_semitones ?? 0,
      volume_percent: voice.volume_percent ?? 100,
      style: voice.style ?? "",
      style_degree: voice.style_degree,
      role: voice.role,
      output_format: voice.output_format ?? "mp3"
    }));
    if (!speech?.voice_profile.dubbing)
      values.sort(
        (a, b) =>
          a.voice_id.localeCompare(b.voice_id) ||
          (a.version_id ?? "").localeCompare(b.version_id ?? "")
      );
    return JSON.stringify(values);
  };
  return (
    spellingSpeechMarksEqual(left, right) &&
    voices(left) === voices(right) &&
    JSON.stringify(left?.audio_assets ?? []) ===
      JSON.stringify(right?.audio_assets ?? []) &&
    JSON.stringify(left?.voice_profile.dubbing) ===
      JSON.stringify(right?.voice_profile.dubbing)
  );
}

/** 与后端英美结构校验保持一致，保留语音字段缺省值与显式默认值的区别。 */
export function spellingSpeechDialectEqual(
  left?: SpellingSpeechV3,
  right?: SpellingSpeechV3
): boolean {
  const voices = (speech?: SpellingSpeechV3) => {
    const values = (speech?.voice_profile.voices ?? []).map((voice) => ({
      voice_id: voice.voice_id,
      version_id: voice.version_id,
      audio_asset_id: voice.audio_asset_id,
      version_name: voice.version_name,
      locale: voice.locale,
      accent: voice.accent,
      enabled: voice.enabled,
      rate_percent: voice.rate_percent,
      pitch_semitones: voice.pitch_semitones,
      volume_percent: voice.volume_percent,
      style: voice.style,
      style_degree: voice.style_degree,
      role: voice.role,
      output_format: voice.output_format
    }));
    if (!speech?.voice_profile.dubbing)
      values.sort(
        (a, b) =>
          a.voice_id.localeCompare(b.voice_id) ||
          (a.version_id ?? "").localeCompare(b.version_id ?? "")
      );
    return values;
  };
  return (
    spellingSpeechMarksEqual(left, right) &&
    JSON.stringify(voices(left)) === JSON.stringify(voices(right)) &&
    JSON.stringify(left?.voice_profile.dubbing) ===
      JSON.stringify(right?.voice_profile.dubbing) &&
    JSON.stringify(left?.audio_assets ?? []) ===
      JSON.stringify(right?.audio_assets ?? [])
  );
}
