import { api } from "@/lib/auth";
import { HttpError } from "@tsz/api-client";
import { pronunciationSynthesisContent, speechAccentGroup } from "@tsz/shared";
import {
  normalizeSpeechLiaisons,
  toRichTextV2,
  withDefaultVoiceProfile
} from "@tsz/voice-editor/core";
import type { GeneratedSpeechSource, VoiceProfileV3 } from "@tsz/types";
import {
  spellingCopyInput,
  variantForCopyReference,
  sourceForVoiceCopy,
  voiceCopySpeech,
  type FormCopyPlan,
  type ResolvedFormCopyProfile
} from "./formCopyModel";

export async function loadFormCopyVoiceCatalogue(signal: AbortSignal) {
  return new Map(
    (await api.speech.voices(signal)).items.map((item) => [item.alias, item])
  );
}

/** 将当前有效配音取成局部快照；不生成音频，也不沿用来源的音频引用。 */
export async function resolveFormCopyProfiles(
  plan: FormCopyPlan,
  signal: AbortSignal
): Promise<ResolvedFormCopyProfile[]> {
  if (plan.kind !== "voices") return [];
  const profiles = new Map<string, Promise<ResolvedFormCopyProfile>>();
  const rowCopies = plan.matches.map(({ side, source }) => ({
    side,
    source,
    activeOnly: false
  }));
  const sharedSides = plan.sharedSpellings.flatMap(({ sides }) => sides);
  let catalogueRequest:
    ReturnType<typeof loadFormCopyVoiceCatalogue> | undefined;
  const resolveCopy = async (match: (typeof rowCopies)[number]) => {
    if (!match.source) return [];
    const reference = match.source;
    const variant = variantForCopyReference(
      plan.source.contentSnapshot,
      match.source
    );
    const pronunciation = variant.pronunciations.find(
      (row) => row.id === reference.pronunciationId
    )!;
    const locale = match.side === "uk" ? "en-GB" : "en-US";
    const synthesis = sourceForVoiceCopy(
      variant,
      pronunciation,
      match.side,
      reference.region
    );
    if (synthesis.source === "none" || synthesis.source === "upload") return [];
    const pending: Promise<ResolvedFormCopyProfile>[] = [];
    const add = (
      channel: ResolvedFormCopyProfile["channel"],
      profile: VoiceProfileV3 | undefined,
      source: GeneratedSpeechSource,
      usesDefault = false
    ) => {
      if (!profile) return;
      const key = `${match.side}:${pronunciation.id}:${channel}`;
      const cached = profiles.get(key);
      if (cached) {
        pending.push(cached);
        return;
      }
      catalogueRequest ??= loadFormCopyVoiceCatalogue(signal);
      const request = catalogueRequest.then(async (catalogue) => {
        signal.throwIfAborted();
        const { voices } = profile.dubbing
          ? await api.speech
              .resolve(
                { profile, source, accent: match.side === "uk" ? "gb" : "us" },
                signal
              )
              .catch((error: unknown) => {
                // 隐式推荐可能只覆盖一侧，仍可复制另一侧有音色的配置。
                if (
                  usesDefault &&
                  error instanceof HttpError &&
                  error.status === 400 &&
                  error.code === "invalid_speech_preview"
                )
                  return { voices: [] };
                throw error;
              })
          : {
              voices: profile.voices.filter((setting) => {
                const voice = catalogue.get(setting.voice_id);
                return (
                  speechAccentGroup(
                    voice?.locale ?? setting.locale,
                    voice?.accent ?? setting.accent
                  ) === match.side
                );
              })
            };
        const voiceKey = (setting: (typeof voices)[number]) =>
          setting.version_id ?? setting.voice_id;
        const resolved = new Map(
          voices.map((setting) => [voiceKey(setting), setting])
        );
        const stored = profile.voices.filter((setting) => {
          const voice = catalogue.get(setting.voice_id);
          const side = speechAccentGroup(
            voice?.locale ?? setting.locale,
            voice?.accent ?? setting.accent
          );
          return (
            resolved.has(voiceKey(setting)) ||
            (side === match.side &&
              (profile.dubbing?.[match.side].mode !== "inherit" ||
                !setting.enabled))
          );
        });
        const merged = stored.map((setting) => {
          const next = resolved.get(voiceKey(setting));
          resolved.delete(voiceKey(setting));
          return next ?? { ...setting, enabled: false };
        });
        return {
          side: match.side,
          sourcePronunciationId: pronunciation.id,
          channel,
          sideScoped: true,
          catalogue,
          profile: {
            ...profile,
            voices: [...merged, ...resolved.values()]
          }
        };
      });
      profiles.set(key, request);
      pending.push(request);
    };
    if (synthesis.use_spelling) {
      const spelling = spellingCopyInput(variant, match.side, pronunciation);
      add(
        "fallback",
        spelling.profile,
        {
          kind: "text",
          content: spelling.usesDefault
            ? normalizeSpeechLiaisons(spelling.content)
            : spelling.content
        },
        spelling.usesDefault
      );
      return Promise.all(pending);
    }

    let rowFallback = pronunciation.voice_profile;
    for (const alphabet of ["ipa", "ups"] as const) {
      const active = alphabet === synthesis.alphabet;
      if (!active && match.activeOnly) continue;
      const speech = voiceCopySpeech(synthesis, alphabet);
      if (
        !speech &&
        (!active ||
          !pronunciationSynthesisContent(variant.spelling, synthesis, locale))
      )
        continue;
      const stored = speech?.voice_profile ?? rowFallback;
      const profile = active
        ? withDefaultVoiceProfile(stored, "azure")
        : stored;
      // 旧读法提供当前音素的参数，按音素正文解析一次，保留其行级复制语义。
      const channel = !speech && rowFallback ? "fallback" : alphabet;
      add(
        channel,
        profile,
        {
          kind: "phoneme",
          phoneme_locale: locale,
          content: speech?.content ?? {
            version: 2,
            text: variant.spelling,
            annotations: []
          },
          alphabet,
          phoneme: synthesis[alphabet],
          ...(alphabet === "ups"
            ? { ups_words: synthesis.ups_words ?? [] }
            : {})
        },
        profile !== stored
      );
      if (channel === "fallback") rowFallback = undefined;
    }
    if (rowFallback) {
      add("fallback", rowFallback, {
        kind: "text",
        content: toRichTextV2(
          pronunciation.dict_phonetic_rich ?? {
            version: 2,
            text: pronunciation.dict_phonetic || variant.spelling,
            annotations: []
          }
        )
      });
    }
    return Promise.all(pending);
  };
  await Promise.all([
    ...rowCopies.map(resolveCopy),
    ...sharedSides.map(async ({ side, sources, preferredSources }) => {
      const resolveShared = (source: (typeof sources)[number]) =>
        resolveCopy({ side, source, activeOnly: true });
      const preferred = await Promise.all(preferredSources.map(resolveShared));
      if (
        preferred.some((items) =>
          items.some((item) => item.profile.voices.length)
        )
      )
        return;
      await Promise.all(sources.map(resolveShared));
    })
  ]);
  return Promise.all(profiles.values());
}
