import {
  defaultLexiconEditorTranslation,
  type LexiconEditorTranslation,
  useLexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { flushSync } from "react-dom";
import type {
  NextDraft,
  NextEquivalentCatalog,
  NextSentence,
  NextSentenceDraftChange,
  NextSentenceVariant
} from "@tsz/types";
import { normalizeTranslationFreedom, sentenceError } from "./sentenceModel";
import { discardStaleDraftAudio } from "./draftAudio";
import { savedVoiceAudioAsset, speechAccentGroup } from "@tsz/shared";
import { canAdminResourceAction } from "@tsz/shared/auth";
import { useSelectedVoiceAudio } from "@/features/dictionary/word-creation-v3/useSelectedVoiceAudio";
import {
  adminVoicePreviewAdapter,
  voicePreviewIsMock
} from "@/features/dictionary/voice-editor/dataSource";
import { toRichTextV2, withDefaultVoiceProfile } from "@tsz/voice-editor/core";
import { env } from "@/lib/env";
import { useAuthStore, usePermission } from "@/lib/auth";

export function newSentenceVariant(locale: string): NextSentenceVariant {
  return {
    id: crypto.randomUUID(),
    locale,
    level: "",
    content: { version: 2, text: "", annotations: [] },
    translations: [],
    metadata: { register_ids: [], domain_ids: [], sources: [] }
  };
}
export function scopedSentenceVariant(
  value: NextSentenceVariant,
  medium: string
) {
  return {
    ...value,
    translations: value.translations
      .filter((v) => v.locale === medium)
      .map(normalizeTranslationFreedom)
  };
}
export function cleanSentenceVariant(value: NextSentenceVariant) {
  return {
    ...value,
    translations: value.translations
      .filter(
        (row) =>
          row.content.text.trim() ||
          (row.metadata?.freedom ?? 0) !== 0 ||
          row.metadata?.sources.length
      )
      .map(normalizeTranslationFreedom)
  };
}
export function sentenceChanges(
  base: NextSentence[],
  drafts: Record<string, NextSentence>,
  refs: string[],
  medium: string
): NextSentenceDraftChange[] {
  return [...new Set(refs)].flatMap((id) => {
    const current = drafts[id];
    if (!current) return [];
    const saved = base.find((v) => v.id === id);
    return current.draft.variants.flatMap((variant) => {
      const next = cleanSentenceVariant(scopedSentenceVariant(variant, medium));
      const previous = saved?.draft.variants.find(
        (v) => v.locale === variant.locale
      );
      if (
        previous &&
        JSON.stringify(next) ===
          JSON.stringify(
            cleanSentenceVariant(scopedSentenceVariant(previous, medium))
          )
      )
        return [];
      return [
        {
          id,
          ...(current.revision > 0
            ? { expected_revision: current.revision }
            : {}),
          target_locale: variant.locale,
          medium_locale: medium,
          variant: discardStaleDraftAudio(previous, next)
        }
      ];
    });
  });
}
export function draftSentenceError(
  changes: NextSentenceDraftChange[],
  t: LexiconEditorTranslation = defaultLexiconEditorTranslation
) {
  for (const change of changes) {
    if (!change.variant.content.text.trim())
      return t("next_sentence_original_required");
    const error = sentenceError(change.variant, t);
    if (error) return error;
  }
}
const audioKey = (c: Pick<NextSentenceDraftChange, "id" | "target_locale">) =>
  `${c.id}:${c.target_locale}`;

function hasSentenceAudio(variant: NextSentenceVariant) {
  return (
    variant.audio_assets?.some((asset) => asset.locale === variant.locale) ||
    ((variant.locale === "en-GB" || variant.locale === "en-US") &&
      !!savedVoiceAudioAsset(variant.voice_profile, variant.locale))
  );
}

function needsSentenceAudio(variant: NextSentenceVariant) {
  if (variant.audio_assets?.some((asset) => asset.locale === variant.locale))
    return false;
  const accent = speechAccentGroup(variant.locale);
  const voices = variant.voice_profile?.voices.filter(
    (voice) =>
      voice.enabled && speechAccentGroup(voice.locale, voice.accent) === accent
  );
  return !voices?.length || voices.some((voice) => !voice.audio_asset_id);
}

export function useSentenceDrafts(
  base: NextSentence[],
  word: NextDraft,
  medium: string,
  target = "en-GB"
) {
  const { t } = useLexiconEditorTranslation();
  const actor = useAuthStore((state) => state.profile);
  const canGenerate = usePermission("speech.generate");
  const audioAvailable =
    canGenerate && env.VOICE_PREVIEW && !voicePreviewIsMock;
  const [attempted, setAttempted] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, NextSentence>>({});
  const [imported, setImported] = useState<Record<string, NextSentence>>({});
  const allBase = useMemo(
    () => [
      ...base,
      ...Object.values(imported).filter((v) => !base.some((b) => b.id === v.id))
    ],
    [base, imported]
  );
  const resources = useMemo(
    () => ({ ...Object.fromEntries(allBase.map((v) => [v.id, v])), ...drafts }),
    [allBase, drafts]
  );
  const previewResources = useMemo(
    () =>
      Object.fromEntries(
        Object.values(resources).map((source) => [
          source.id,
          {
            ...source,
            draft: {
              ...source.draft,
              variants: source.draft.variants.map((variant) => {
                const saved = allBase
                  .find((row) => row.id === source.id)
                  ?.draft.variants.find((row) => row.locale === variant.locale);
                if (
                  saved &&
                  JSON.stringify([
                    saved.content,
                    saved.voice_profile,
                    saved.associations
                  ]) ===
                    JSON.stringify([
                      variant.content,
                      variant.voice_profile,
                      variant.associations
                    ])
                )
                  return variant;
                // Unsaved text/settings must not play the previous formal recording.
                return {
                  ...variant,
                  voice_profile: undefined,
                  audio_assets: undefined
                };
              })
            }
          }
        ])
      ),
    [allBase, resources]
  );
  const refs = new Set(word.meanings.flatMap((v) => v.sentence_ids ?? []));
  const changes = sentenceChanges(allBase, drafts, [...refs], medium);
  const pendingAudio = base.flatMap((source) => {
    if (!refs.has(source.id) || (target !== "en-GB" && target !== "en-US"))
      return [];
    const variant = source.draft.variants.find((row) => row.locale === target);
    if (!variant?.content.text.trim() || !needsSentenceAudio(variant))
      return [];
    return [{ source, variant }];
  });
  const audioQueue = audioAvailable
    ? pendingAudio.flatMap(({ source, variant }) =>
        canAdminResourceAction(actor, "sentences", "edit", source.owner_id)
          ? [
              {
                id: source.id,
                target_locale: variant.locale,
                medium_locale: medium,
                variant: scopedSentenceVariant(
                  drafts[source.id]?.draft.variants.find(
                    (row) => row.locale === target
                  ) ?? variant,
                  medium
                )
              }
            ]
          : []
      )
    : [];
  const prepareTasks = useRef(new Map<string, () => Promise<boolean>>());
  const latest = useRef(changes);
  useLayoutEffect(() => {
    latest.current = changes;
  });
  const update = (source: NextSentence, value: NextSentenceVariant) =>
    setDrafts((current) => {
      const stored = current[source.id] ?? source;
      const existing = stored.draft.variants.find(
        (v) => v.locale === value.locale
      );
      const variant = {
        ...value,
        translations: [
          ...value.translations.filter((v) => v.locale === medium),
          ...(existing?.translations.filter((v) => v.locale !== medium) ?? [])
        ]
      };
      return {
        ...current,
        [source.id]: {
          ...stored,
          draft: {
            ...stored.draft,
            variants: [
              ...stored.draft.variants.filter((v) => v.locale !== value.locale),
              variant
            ]
          }
        }
      };
    });
  return {
    attempted,
    validate() {
      setAttempted(true);
      return draftSentenceError(latest.current, t);
    },
    hasOtherReference(id: string) {
      return (
        word.meanings.filter((meaning) => meaning.sentence_ids?.includes(id))
          .length > 1
      );
    },
    base: allBase,
    resources,
    previewResources,
    changes,
    dirty: changes.length > 0,
    update,
    add(locale: string, owner: string, catalog?: NextEquivalentCatalog) {
      const value: NextSentence = {
        id: crypto.randomUUID(),
        target_language: "en",
        owner_id: owner,
        revision: 0,
        updated_at: "",
        reference_count: 0,
        draft: { schema_version: 1, variants: [newSentenceVariant(locale)] }
      };
      if (catalog)
        value.draft.variants[0]!.metadata = {
          register_ids: catalog.registers.map((v) => v.id),
          domain_ids: catalog.domains.map((v) => v.id),
          sources: []
        };
      setDrafts((current) => ({ ...current, [value.id]: value }));
      return value.id;
    },
    discardUnsaved(ids: string[]) {
      setDrafts((current) => {
        const next = { ...current };
        for (const id of ids) if (next[id]?.revision === 0) delete next[id];
        return next;
      });
    },
    importResource(source: NextSentence) {
      setImported((current) => ({ ...current, [source.id]: source }));
    },
    keepEditsAgainstComparedSentences(compared: NextSentence[]) {
      setDrafts((current) => {
        const next = { ...current };
        for (const remote of compared) {
          const local = current[remote.id];
          if (
            !local?.revision ||
            local.revision === remote.revision ||
            !refs.has(remote.id)
          )
            continue;
          // Compare with the old baseline before replacing it, so unedited
          // variants follow the server instead of becoming new local changes.
          const editedLocales = new Set(
            changes
              .filter((change) => change.id === remote.id)
              .map((change) => change.target_locale)
          );
          if (!editedLocales.size) {
            delete next[remote.id];
            continue;
          }
          next[remote.id] = {
            ...remote,
            draft: {
              ...remote.draft,
              variants: [
                ...remote.draft.variants.filter(
                  (variant) => !editedLocales.has(variant.locale)
                ),
                ...local.draft.variants.filter((variant) =>
                  editedLocales.has(variant.locale)
                )
              ]
            }
          };
        }
        return next;
      });
    },
    audioAvailable,
    audioQueue,
    hasPendingAudio: pendingAudio.length > 0,
    reset() {
      setAttempted(false);
      setImported({});
      setDrafts({});
    },
    async generateAudio() {
      let incomplete = false;
      for (const change of audioQueue) {
        const task = prepareTasks.current.get(audioKey(change));
        if (
          !task ||
          !(await task()) ||
          !latest.current.some(
            (row) =>
              audioKey(row) === audioKey(change) &&
              !needsSentenceAudio(row.variant)
          )
        ) {
          incomplete = true;
          break;
        }
      }
      return {
        changes: latest.current.filter((row) => hasSentenceAudio(row.variant)),
        incomplete
      };
    },
    prepareTasks
  };
}
export type SentenceDraftWorkspace = ReturnType<typeof useSentenceDrafts>;
export const SentenceDraftContext =
  createContext<SentenceDraftWorkspace | null>(null);
export const useSentenceDraftWorkspace = () => useContext(SentenceDraftContext);

function SentenceAudioTask({
  change,
  workspace
}: {
  change: NextSentenceDraftChange;
  workspace: SentenceDraftWorkspace;
}) {
  const content = useMemo(
    () => toRichTextV2(change.variant.content),
    [change.variant.content]
  );
  const profile = useMemo(
    () => withDefaultVoiceProfile(change.variant.voice_profile, "example"),
    [change.variant.voice_profile]
  );
  const audio = useSelectedVoiceAudio({
    target: `next-sentence:${change.id}:${change.target_locale}`,
    content,
    profile,
    adapter: adminVoicePreviewAdapter,
    locale: change.target_locale as "en-GB" | "en-US",
    enabled: workspace.audioAvailable,
    defer: true,
    requireSelectedVoice: true,
    persistPendingVoices: true,
    waitForSave: false,
    onChange: (voice_profile) =>
      flushSync(() =>
        workspace.update(workspace.resources[change.id]!, {
          ...change.variant,
          voice_profile
        })
      )
  });
  const retry = useRef(audio.retry);
  useLayoutEffect(() => {
    retry.current = audio.retry;
  });
  const key = `${change.id}:${change.target_locale}`;
  useLayoutEffect(() => {
    workspace.prepareTasks.current.set(key, () => retry.current());
    return () => {
      workspace.prepareTasks.current.delete(key);
    };
  }, [key, workspace.prepareTasks]);
  return null;
}
export function SentenceDraftAudioTasks({
  workspace
}: {
  workspace: SentenceDraftWorkspace;
}) {
  return (
    <>
      {workspace.audioQueue.map((change) => (
        <SentenceAudioTask
          key={`${change.id}:${change.target_locale}`}
          change={change}
          workspace={workspace}
        />
      ))}
    </>
  );
}
