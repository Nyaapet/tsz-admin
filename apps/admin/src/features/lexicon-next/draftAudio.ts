import { HttpError } from "@tsz/api-client";
import { speechAccentGroup } from "@tsz/shared";
import type {
  NextDefinition,
  NextDraft,
  NextSentenceVariant
} from "@tsz/types";
import { v3ContentFingerprint } from "@/features/dictionary/word-creation-v3/saveFlow";
import {
  normalizeSpeechLiaisons,
  toRichTextV2,
  voiceEffectKey
} from "@tsz/voice-editor/core";

type DraftAudio = Pick<
  NextSentenceVariant,
  "locale" | "content" | "voice_profile" | "audio_assets"
>;

export function shareDefinition(row: NextDefinition): NextDefinition {
  const shared =
    row.locale === "en"
      ? row
      : {
          ...row,
          locale: "en",
          ...(row.associations && {
            associations: row.associations.map((link) => ({
              ...link,
              source_dialect: "common"
            }))
          })
        };
  const profile = row.voice_profile;
  const pool = profile?.dubbing;
  if (!pool) return shared;
  // 共用正文保存时服务端校验两侧。仅选一侧音色的编辑器也会把另一侧
  // 写成 local，空池改为继承，保留原有版本、音频及来源。
  const selected = profile.voices
    .filter((voice) => voice.enabled)
    .map((voice) =>
      speechAccentGroup(voice.locale ?? row.locale, voice.accent)
    );
  if (selected.includes(undefined)) return shared;
  const empty = (["uk", "us"] as const).find(
    (side) =>
      side !== speechAccentGroup(row.locale) &&
      pool[side].mode === "local" &&
      !selected.includes(side)
  );
  if (!empty) return shared;
  return {
    ...shared,
    voice_profile: {
      ...profile,
      dubbing: { ...pool, [empty]: { mode: "inherit" } }
    }
  };
}

export function discardStaleDraftAudio<T extends DraftAudio>(
  previous: DraftAudio | undefined,
  next: T
): T {
  const spokenText = (value: DraftAudio) =>
    v3ContentFingerprint(normalizeSpeechLiaisons(toRichTextV2(value.content)));
  const speechChanged = previous && spokenText(previous) !== spokenText(next);
  let voiceProfile = next.voice_profile;
  const oldVoices = previous?.voice_profile?.voices;
  if (voiceProfile && oldVoices?.some((voice) => voice.audio_asset_id)) {
    const voices = voiceProfile.voices.map((voice) => {
      const old = voice.audio_asset_id
        ? oldVoices.find(
            (value) => value.audio_asset_id === voice.audio_asset_id
          )
        : undefined;
      if (
        !old ||
        (!speechChanged && voiceEffectKey(old) === voiceEffectKey(voice))
      )
        return voice;
      const { audio_asset_id: _oldAudio, ...settings } = voice;
      return settings;
    });
    if (voices.some((voice, index) => voice !== voiceProfile!.voices[index]))
      voiceProfile = { ...voiceProfile, voices };
  }
  const pool = voiceProfile?.dubbing;
  const emptyLocalPool =
    pool &&
    ((next.locale !== "en-US" && pool.uk.mode === "local") ||
      (next.locale !== "en-GB" && pool.us.mode === "local"));
  if (
    voiceProfile &&
    emptyLocalPool &&
    !voiceProfile.voices.some((voice) => voice.enabled)
  ) {
    // An empty local pool cannot be resolved by the existing draft API.
    const { dubbing: _emptyPool, ...preferences } = voiceProfile;
    voiceProfile = preferences.voices.length ? preferences : undefined;
  }
  const assets = next.audio_assets;
  const oldAssets = new Set(previous?.audio_assets?.map((asset) => asset.id));
  const audioAssets =
    previous &&
    previous.content.text !== next.content.text &&
    assets?.some((asset) => oldAssets.has(asset.id))
      ? assets.filter((asset) => !oldAssets.has(asset.id))
      : assets;
  if (voiceProfile === next.voice_profile && audioAssets === assets)
    return next;
  return {
    ...next,
    ...(voiceProfile !== next.voice_profile
      ? { voice_profile: voiceProfile }
      : {}),
    ...(audioAssets !== assets ? { audio_assets: audioAssets } : {})
  };
}

export function isUnavailableDraftVoice(error: unknown) {
  // The server uses the same code for asset and settings errors.
  return (
    error instanceof HttpError &&
    error.status === 400 &&
    error.code === "invalid_speech_preview" &&
    [
      "当前口音没有满足声音、参数和读法能力的已选推荐，请明确选择或修复配置",
      "目前口音沒有符合聲音、參數和讀法能力的已選推薦，請明確選擇或修復設定",
      "No selected recommendation for this accent supports the voice, settings and pronunciation. Choose one or fix the configuration."
    ].includes(error.problem?.detail ?? error.message)
  );
}

type DraftVoiceOwner = {
  voice_profile?: DraftAudio["voice_profile"];
  content?: DraftAudio["content"] | null;
  text?: string;
};

/** On a capability rejection, defer changed audio settings without touching bound assets. */
export function deferUnboundDraftVoice<T extends DraftVoiceOwner>(
  previous: DraftVoiceOwner | undefined,
  next: T
): T {
  const profile = next.voice_profile;
  if (
    !profile?.dubbing ||
    profile.voices.some((voice) => voice.audio_asset_id) ||
    (previous &&
      JSON.stringify([
        previous.content,
        previous.text,
        previous.voice_profile
      ]) === JSON.stringify([next.content, next.text, profile]))
  )
    return next;
  return { ...next, voice_profile: undefined };
}

export function deferUnboundEntryDraftVoices(
  previous: NextDraft,
  next: NextDraft
) {
  const previousDefinitions = new Map(
    previous.meanings.flatMap((meaning) =>
      meaning.definitions.map((value) => [value.id, value] as const)
    )
  );
  const previousGrammar = new Map(
    (previous.grammar_structures ?? []).flatMap((row) =>
      row.variants.map((value) => [value.id, value] as const)
    )
  );
  let changed = false;
  const defer = <T extends DraftVoiceOwner>(old: T | undefined, value: T) => {
    const result = deferUnboundDraftVoice(old, value);
    changed ||= result !== value;
    return result;
  };
  const meanings = next.meanings.map((meaning) => ({
    ...meaning,
    definitions: meaning.definitions.map((value) => {
      const saved = previousDefinitions.get(value.id);
      // 转为共用会调整空侧音色池。重试时按相同范围比较，保留原侧配音。
      const converted =
        value.locale === "en" &&
        (saved?.locale === "en-GB" || saved?.locale === "en-US");
      return defer(converted ? shareDefinition(saved) : saved, value);
    })
  }));
  const grammar = next.grammar_structures?.map((row) => ({
    ...row,
    variants: row.variants.map((value) =>
      defer(previousGrammar.get(value.id), value)
    )
  }));
  return changed
    ? { ...next, meanings, ...(grammar ? { grammar_structures: grammar } : {}) }
    : next;
}
