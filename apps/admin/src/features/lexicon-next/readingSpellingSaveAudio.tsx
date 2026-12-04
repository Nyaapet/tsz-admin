import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { regionalVariants, speechAccentGroup } from "@tsz/shared";
import { HttpError } from "@tsz/api-client";
import type { NextDraft, SpellingSpeechV3, VoiceProfileV3 } from "@tsz/types";
import { withDefaultVoiceProfile } from "@tsz/voice-editor/core";
import { ReadingSpellingAudioTask } from "@/features/dictionary/word-creation-v3/components/V3FormsAudioTasks";
import { VoiceAudioTasksContext } from "@/features/dictionary/word-creation-v3/voiceSaveContext";

type Reading = {
  key: string;
  side: "uk" | "us";
  speech: SpellingSpeechV3;
};
type Job = Reading & {
  profile?: VoiceProfileV3;
  generated?: boolean;
  generation?: number;
};

function* readings(draft: NextDraft) {
  for (const content of draft.form_editor?.contents ?? []) {
    for (const variant of regionalVariants(content.regional_variants)) {
      for (const row of variant.pronunciations) {
        for (const side of ["uk", "us"] as const) {
          const candidate = row.synthesis?.[side];
          const speech = candidate?.spelling_speech;
          if (!speech || candidate.source !== "spelling") continue;
          yield {
            key: JSON.stringify([variant.id, row.id, side]),
            side,
            speech
          };
        }
      }
    }
  }
}

function needsAudio({ side, speech }: Reading) {
  if (
    !speech.content.text.trim() ||
    speech.audio_assets?.some((asset) => asset.is_default)
  )
    return false;
  const { voices, dubbing } = withDefaultVoiceProfile(
    speech.voice_profile,
    "word"
  );
  const selected = voices.filter((voice) => {
    if (!voice.enabled) return false;
    const accent = speechAccentGroup(voice.locale, voice.accent);
    return accent === side || accent === undefined;
  });
  return selected.length
    ? selected.some((voice) => !voice.audio_asset_id)
    : dubbing?.[side].mode === "inherit";
}

function sameSettings<T extends Reading>(a: Reading, b?: T): b is T {
  return (
    b !== undefined && JSON.stringify(a.speech) === JSON.stringify(b.speech)
  );
}

/** Generate against the accepted draft, then prepare a write that only changes the
 * selected reading profiles. Keep generated assets in memory until acknowledged. */
export function useReadingSpellingSaveAudio(enabled: boolean) {
  const tasks = useRef(new Map<string, () => Promise<boolean>>());
  const jobs = useRef<Job[]>([]);
  const [mounted, setMounted] = useState<Job[]>([]);
  const [status, setStatus] = useState<
    "running" | "generationFailed" | "writeFailed"
  >();
  useLayoutEffect(
    () => () => {
      jobs.current = [];
    },
    []
  );

  function replace(next: Job[]) {
    jobs.current = next;
    setMounted(next);
  }

  function clear() {
    replace([]);
    setStatus(undefined);
  }

  async function complete(
    accepted: NextDraft,
    before: NextDraft,
    persist: (draft: NextDraft) => Promise<void>
  ) {
    if (!enabled) return;
    const previous = new Map(
      Array.from(readings(before), (row) => [row.key, row])
    );
    const pending = new Map(jobs.current.map((job) => [job.key, job]));
    const next = Array.from(readings(accepted))
      .filter(needsAudio)
      .flatMap<Job>((row) => {
        const job = pending.get(row.key);
        if (sameSettings(row, job)) return [job];
        return sameSettings(row, previous.get(row.key)) ? [] : [row];
      });
    if (!next.length) {
      clear();
      return;
    }
    flushSync(() => {
      replace(next);
      setStatus("running");
    });

    for (const job of next) {
      if (job.generated) continue;
      const wait = tasks.current.get(job.key);
      if (!wait || !(await wait()) || jobs.current !== next || !job.profile)
        continue;
      job.generated =
        job.profile.voices.some(
          (voice) => voice.enabled && voice.audio_asset_id
        ) &&
        !needsAudio({
          ...job,
          speech: { ...job.speech, voice_profile: job.profile }
        });
    }
    if (jobs.current !== next) return;

    const completed = new Map(
      next.filter((job) => job.generated).map((job) => [job.key, job])
    );
    if (completed.size) {
      const updated = structuredClone(accepted);
      for (const row of readings(updated)) {
        const job = completed.get(row.key);
        if (job && sameSettings(row, job))
          row.speech.voice_profile = job.profile!;
      }
      try {
        await persist(updated);
      } catch (error) {
        if (
          error instanceof HttpError &&
          error.status === 409 &&
          error.meta?.code === "speech_recommendation_changed" &&
          jobs.current === next
        ) {
          // An inherited asset rejected for a changed recommendation cannot be reused.
          replace(
            next.map((job) => {
              if (
                !job.generated ||
                job.profile?.dubbing?.[job.side].mode !== "inherit"
              )
                return job;
              return {
                key: job.key,
                side: job.side,
                speech: job.speech,
                generation: (job.generation ?? 0) + 1
              };
            })
          );
        }
        setStatus("writeFailed");
        throw error;
      }
    }
    const remaining = next.filter((job) => !job.generated);
    replace(remaining);
    setStatus(remaining.length ? "generationFailed" : undefined);
  }

  const workers = enabled && (
    <VoiceAudioTasksContext.Provider value={tasks.current}>
      {mounted.map((job) => (
        <ReadingSpellingSaveTask
          key={JSON.stringify([job.key, job.speech, job.generation])}
          job={job}
          onProfile={(profile) => {
            job.profile = profile;
          }}
        />
      ))}
    </VoiceAudioTasksContext.Provider>
  );
  return { complete, clear, status, workers };
}

function ReadingSpellingSaveTask({
  job,
  onProfile
}: {
  job: Job;
  onProfile: (profile: VoiceProfileV3) => void;
}) {
  const [profile, setProfile] = useState(
    job.profile ?? job.speech.voice_profile
  );
  return (
    <ReadingSpellingAudioTask
      target={job.key}
      side={job.side}
      speech={{ ...job.speech, voice_profile: profile }}
      enabled
      onChange={(next) => {
        onProfile(next);
        setProfile(next);
      }}
      showError={false}
    />
  );
}
