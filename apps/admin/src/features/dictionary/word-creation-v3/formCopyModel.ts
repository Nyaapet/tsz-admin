import { spellingVoiceProfileForSide } from "./spellingSpeech";
import { lexiconEditorPanelMessages } from "../i18n/editor-panel-messages";

export class FormCopyError extends Error {
  constructor(
    readonly messageKey: keyof typeof lexiconEditorPanelMessages,
    readonly sharedSpellingConflict?: {
      variantId: string;
      side: FormCopySide;
      sourceIds: string[];
      target?: FormCopyPronunciationReference;
    }
  ) {
    super(lexiconEditorPanelMessages[messageKey][0]);
  }
}
export class FormCopyVoiceCatalogueRequired extends FormCopyError {
  constructor() {
    super("copy_voice_accent_unknown");
  }
}

import { regionalVariants } from "@tsz/shared";
import type {
  AdminSpeechVoice,
  AudioAssetV3,
  FormContentV3,
  FormContentVariantV3,
  PronunciationSynthesisCandidateV3,
  RichTextV2V3,
  SharedFormsStepContentV3,
  SpellingSpeechV3,
  VoiceProfileV3,
  WordPronunciationV3
} from "@tsz/types";
import {
  pronunciationSynthesisOrDefault,
  pronunciationLocale,
  pronunciationPlaybackSource,
  speechAccentGroup,
  spellingSpeechContent,
  synthesisForLocale
} from "@tsz/shared";
import {
  clearVoiceAudio,
  localVoiceProfile,
  newVoiceVersionId,
  voiceEffectKey,
  withDefaultVoiceProfile
} from "@tsz/voice-editor/core";
import { sharedContentForForm } from "./sharedFormsModel";

export type FormCopyKind = "phonetics" | "voices";
export type FormCopySide = "uk" | "us";

/** Keys are pronunciation content-slot IDs; null explicitly skips a target. */
export type FormCopyMapping = Partial<
  Record<FormCopySide, Record<string, string | null>>
>;

export interface FormCopyPronunciationReference {
  region: "common" | FormCopySide;
  variantId: string;
  pronunciationId: string;
  index: number;
  spelling: string;
  style?: WordPronunciationV3["style"];
}

type VoiceCopySource = {
  side: FormCopySide;
  source: FormCopyPronunciationReference | null;
};

type SharedSpellingCopy = {
  variantId: string;
  sides: {
    side: FormCopySide;
    sources: FormCopyPronunciationReference[];
    targets: FormCopyPronunciationReference[];
    preferredSources: FormCopyPronunciationReference[];
    explicit?: boolean;
    preserveSharedRecording?: boolean;
  }[];
};

export interface FormCopyPlan {
  kind: FormCopyKind;
  source: {
    formId: string;
    contentId: string;
    contentSnapshot: FormContentV3;
  };
  target: {
    formId: string;
    contentId: string;
    contentSnapshot: FormContentV3;
  };
  matches: (VoiceCopySource & {
    target: FormCopyPronunciationReference;
    requiresMapping: boolean;
    skipped?: boolean;
    explicitSource?: boolean;
  })[];
  sharedSpellings: SharedSpellingCopy[];
  counts: { source: number; target: number; matched: number; skipped: number };
  sameContent: boolean;
  needsMapping: boolean;
  warnings: string[];
}

/** Effective profiles are resolved by the caller against source.contentSnapshot. */
export interface ResolvedFormCopyProfile {
  side: FormCopySide;
  sourcePronunciationId: string;
  channel: "ipa" | "ups" | "fallback";
  profile: VoiceProfileV3;
  /** Profile entries have already been scoped using the current voice catalogue. */
  sideScoped?: boolean;
  catalogue?: ReadonlyMap<string, AdminSpeechVoice>;
}

const SIDES = ["uk", "us"] as const;
const ALPHABETS = ["ipa", "ups"] as const;

export function variantForCopyReference(
  content: FormContentV3,
  ref: FormCopyPronunciationReference
) {
  const variant = regionalVariants(content.regional_variants).find(
    (row) => row.id === ref.variantId
  );
  if (!variant) throw new FormCopyError("copy_spelling_changed");
  return variant;
}

function reference(
  region: "common" | FormCopySide,
  variant: FormContentVariantV3,
  index: number
): FormCopyPronunciationReference {
  const pronunciation = variant.pronunciations[index]!;
  return {
    region,
    variantId: variant.id,
    pronunciationId: pronunciation.id,
    index,
    spelling: variant.spelling,
    style: pronunciation.style
  };
}

function styleCounts(
  references: readonly FormCopyPronunciationReference[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const reference of references) {
    const key = reference.style ?? "__missing__";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function copyReferences(content: FormContentV3, side: FormCopySide) {
  const region = content.regional_variants.mode === "common" ? "common" : side;
  return regionalVariants(content.regional_variants, side).flatMap((variant) =>
    variant.pronunciations.map((_, index) => reference(region, variant, index))
  );
}

function correspondingSpelling(
  source: readonly FormContentVariantV3[],
  target: readonly FormContentVariantV3[],
  variant: FormContentVariantV3
) {
  if (source.length === 1 && target.length === 1) return source[0];
  if (
    !variant.spelling ||
    target.filter((item) => item.spelling === variant.spelling).length !== 1
  )
    return undefined;
  const matches = source.filter((item) => item.spelling === variant.spelling);
  return matches.length === 1 ? matches[0] : undefined;
}

export function usesSharedSpelling(
  variant: FormContentVariantV3,
  row: WordPronunciationV3,
  side: FormCopySide,
  region: FormCopyPronunciationReference["region"]
) {
  const selected = sourceForVoiceCopy(variant, row, side, region);
  return (
    selected.use_spelling &&
    selected.source !== "none" &&
    selected.source !== "upload" &&
    !row.synthesis?.[side]?.spelling_speech
  );
}

function planSharedSpellingCopies(
  source: FormContentV3,
  target: FormContentV3,
  from: Record<FormCopySide, FormCopyPronunciationReference[]>,
  to: Record<FormCopySide, FormCopyPronunciationReference[]>,
  mapping: FormCopyMapping,
  sharedMapping: FormCopyMapping,
  matches: FormCopyPlan["matches"]
): SharedSpellingCopy[] {
  const spellingRecordings = { uk: new Set<string>(), us: new Set<string>() };
  const rowRecordings = new Set<FormCopyPronunciationReference>();
  const configuredSpellings = new Set<FormCopyPronunciationReference>();
  const sourcesBySide = new Map<
    FormCopySide,
    FormCopyPronunciationReference[]
  >();
  for (const side of SIDES) {
    const spellingVariants = new Set<string>();
    const sources = from[side].filter((ref) => {
      const variant = variantForCopyReference(source, ref);
      const row = variant.pronunciations[ref.index]!;
      const selected = sourceForVoiceCopy(variant, row, side, ref.region);
      if (selected.use_spelling && row.synthesis?.[side]?.spelling_speech)
        return true;
      if (selected.source === "upload" && audioAssetsForSide(row, side).length)
        rowRecordings.add(ref);
      if (
        selected.source === "none" ||
        selected.source === "upload" ||
        !selected.use_spelling
      )
        return true;
      if (audioAssetsForSide(variant.spelling_speech, side).length)
        spellingRecordings[side].add(variant.id);
      // All spelling readings on this variant resolve the same profile.
      if (spellingVariants.has(variant.id)) return false;
      spellingVariants.add(variant.id);
      const { profile } = spellingCopyInput(variant, side);
      if (profile?.voices.length || profile?.dubbing?.[side].mode === "inherit")
        configuredSpellings.add(ref);
      return true;
    });
    sourcesBySide.set(side, sources);
  }
  const assignedRecordings = new Set<FormCopyPronunciationReference>();
  for (const match of matches) {
    if (!match.source || !rowRecordings.has(match.source)) continue;
    const selected = voiceCopySynthesisForSide(
      pronunciationAt(target, match.target),
      match.side,
      match.target.region
    );
    if (selected.source !== "none" && !selected.use_spelling)
      assignedRecordings.add(match.source);
  }
  const copies: SharedSpellingCopy[] = [];
  for (const variant of regionalVariants(target.regional_variants)) {
    const sides = SIDES.flatMap((side) => {
      const readings = to[side]
        .filter((ref) => ref.variantId === variant.id)
        .map((ref) => ({
          ref,
          selected: voiceCopySynthesisForSide(
            variant.pronunciations[ref.index]!,
            side,
            ref.region
          )
        }));
      const targets = readings
        .filter(({ ref }) =>
          usesSharedSpelling(
            variant,
            variant.pronunciations[ref.index]!,
            side,
            ref.region
          )
        )
        .map(({ ref }) => ref);
      const explicit = sharedMapping[side]?.[variant.id];
      if (explicit !== undefined) {
        const recordingTargets = matches
          .filter(
            (match) =>
              match.side === side &&
              match.target.variantId === variant.id &&
              writesSharedSpellingRecording(source, target, match)
          )
          .map(({ target }) => target);
        const covered = recordingTargets.length ? recordingTargets : targets;
        if (!covered.length) return [];
        const preserveSharedRecording =
          recordingTargets.length > 0 &&
          matches.some((match) => {
            if (
              match.side !== side ||
              !targets.includes(match.target) ||
              recordingTargets.includes(match.target)
            )
              return false;
            if (match.skipped) return true;
            if (!match.source) return false;
            const origin = variantForCopyReference(source, match.source);
            const selection = sourceForVoiceCopy(
              origin,
              pronunciationAt(source, match.source),
              side,
              match.source.region
            );
            return selection.source !== "none" && selection.source !== "upload";
          });
        const chosen = explicit
          ? from[side].find((ref) => ref.pronunciationId === explicit)
          : undefined;
        if (explicit && !chosen)
          throw new FormCopyError("copy_source_pronunciation_missing");
        return [
          {
            side,
            sources: chosen ? [chosen] : [],
            targets: covered,
            preferredSources: [],
            explicit: true,
            preserveSharedRecording
          }
        ];
      }
      if (!targets.length) return [];
      const sourceVariants = regionalVariants(source.regional_variants, side);
      const targetVariants = regionalVariants(target.regional_variants, side);
      const corresponding = correspondingSpelling(
        sourceVariants,
        targetVariants,
        variant
      );
      if (!corresponding) return [];
      if (
        variant.pronunciations.some(
          (row) => row.synthesis?.[side]?.spelling_speech
        ) ||
        corresponding?.pronunciations.some(
          (row) => row.synthesis?.[side]?.spelling_speech
        )
      )
        return [];
      const sources = sourcesBySide
        .get(side)!
        .filter((ref) => ref.variantId === corresponding?.id);
      if (!sources.length && from[side].length) return [];
      const hasIndependentReading = readings.some(
        ({ selected }) =>
          selected.source === "upload" ||
          (!selected.use_spelling && selected.source !== "none")
      );
      const preferredSources = hasIndependentReading
        ? sources.filter((ref) => configuredSpellings.has(ref))
        : [];
      return [{ side, sources, targets, preferredSources, explicit: false }];
    });
    const readingIds = new Set(
      sides.flatMap(({ targets }) =>
        targets.map(({ pronunciationId }) => pronunciationId)
      )
    );
    if (readingIds.size < 2 && !sides.some(({ explicit }) => explicit))
      continue;
    const automatic = sides.filter(
      ({ side, sources, targets, explicit }) =>
        explicit ||
        (!sources.some((ref) => spellingRecordings[side].has(ref.variantId)) &&
          !sources.some(
            (ref) => rowRecordings.has(ref) && !assignedRecordings.has(ref)
          ) &&
          !targets.some(
            (ref) => mapping[side]?.[ref.pronunciationId] !== undefined
          ))
    );
    if (automatic.length)
      copies.push({ variantId: variant.id, sides: automatic });
  }
  return copies;
}

export function planFormCopy(
  forms: SharedFormsStepContentV3,
  sourceFormId: string,
  targetFormId: string,
  kind: FormCopyKind,
  mapping: FormCopyMapping = {},
  sharedMapping: FormCopyMapping = {}
): FormCopyPlan {
  const source = sharedContentForForm(forms, sourceFormId);
  const target = sharedContentForForm(forms, targetFormId);
  if (!source || !target) throw new FormCopyError("copy_form_missing");
  const sourceBySide = {
    uk: copyReferences(source, "uk"),
    us: copyReferences(source, "us")
  };
  const targetBySide = {
    uk: copyReferences(target, "uk"),
    us: copyReferences(target, "us")
  };
  const readingMatches: FormCopyPlan["matches"] = [];
  let sourceCount = 0;
  for (const side of SIDES) {
    const sourceRows = sourceBySide[side];
    const to = targetBySide[side];
    const sourceVariants = regionalVariants(source.regional_variants, side);
    const targetVariants = regionalVariants(target.regional_variants, side);
    sourceCount += sourceRows.length;
    for (const targetVariant of targetVariants) {
      const corresponding = correspondingSpelling(
        sourceVariants,
        targetVariants,
        targetVariant
      );
      const targets = to.filter((row) => row.variantId === targetVariant.id);
      const from = corresponding
        ? sourceRows.filter((row) => row.variantId === corresponding.id)
        : sourceRows;
      const needsChoice =
        sourceRows.length > 0 &&
        (!corresponding || from.length !== targets.length);
      const sourceStyleCounts = styleCounts(from);
      const targetStyleCounts = styleCounts(targets);
      for (const pronunciation of targets) {
        const explicit = mapping[side]?.[pronunciation.pronunciationId];
        const styleKey = pronunciation.style ?? "__missing__";
        const automatic = !needsChoice
          ? from[pronunciation.index]
          : corresponding &&
              pronunciation.style !== undefined &&
              sourceStyleCounts.get(styleKey) === 1 &&
              targetStyleCounts.get(styleKey) === 1
            ? from.find((row) => row.style === pronunciation.style)
            : undefined;
        const chosen = explicit
          ? sourceRows.find((row) => row.pronunciationId === explicit)
          : undefined;
        if (explicit != null && !chosen)
          throw new FormCopyError("copy_source_pronunciation_missing");
        readingMatches.push({
          side,
          source: (explicit === undefined ? automatic : chosen) ?? null,
          target: pronunciation,
          requiresMapping: needsChoice && explicit === undefined && !automatic,
          ...(explicit === null
            ? { skipped: true }
            : explicit
              ? { explicitSource: true }
              : {})
        });
      }
    }
  }
  const sharedSpellings =
    kind === "voices"
      ? planSharedSpellingCopies(
          source,
          target,
          sourceBySide,
          targetBySide,
          mapping,
          sharedMapping,
          readingMatches
        )
      : [];
  const sharedTargets = sharedSpellings.flatMap(({ sides }) =>
    sides.flatMap(({ targets }) => targets)
  );
  const automaticTargets = new Set(sharedTargets);
  const matches = readingMatches.filter(
    ({ target }) => !automaticTargets.has(target)
  );
  // A dedicated IPA/UPS source already assigned to an independent reading
  // of this variant should not compete with its shared spelling profile.
  for (const { variantId, sides } of sharedSpellings) {
    for (const sideCopy of sides) {
      if (sideCopy.explicit) continue;
      const assigned = new Set<string>();
      for (const match of matches) {
        if (
          !match.source ||
          match.side !== sideCopy.side ||
          match.target.variantId !== variantId
        )
          continue;
        const destination = voiceCopySynthesisForSide(
          pronunciationAt(target, match.target),
          match.side,
          match.target.region
        );
        const origin = sourceForVoiceCopy(
          variantForCopyReference(source, match.source),
          pronunciationAt(source, match.source),
          match.side,
          match.source.region
        );
        if (
          !destination.use_spelling &&
          destination.source !== "none" &&
          destination.source !== "upload" &&
          !origin.use_spelling &&
          origin.source !== "none" &&
          origin.source !== "upload"
        )
          assigned.add(match.source.pronunciationId);
      }
      const unassigned = sideCopy.sources.filter(
        (ref) => !assigned.has(ref.pronunciationId)
      );
      if (unassigned.length) sideCopy.sources = unassigned;
    }
  }
  const sharedMatched = sharedSpellings
    .flatMap(({ sides }) => sides)
    .reduce(
      (count, { sources, targets }) =>
        count + (sources.length ? targets.length : 0),
      0
    );

  const sameContent = source.id === target.id;
  const hasRecordings = matches.some((match) => {
    const variant = variantForCopyReference(target, match.target);
    return (
      match.source &&
      variant.pronunciations[match.target.index]?.audio_assets?.length
    );
  });
  return {
    kind,
    source: {
      formId: sourceFormId,
      contentId: source.id,
      contentSnapshot: structuredClone(source)
    },
    target: {
      formId: targetFormId,
      contentId: target.id,
      contentSnapshot: structuredClone(target)
    },
    matches,
    sharedSpellings,
    counts: {
      source: sourceCount,
      target: matches.length + sharedTargets.length,
      matched: matches.filter((match) => match.source).length + sharedMatched,
      skipped:
        matches.filter((match) => !match.source && !match.requiresMapping)
          .length +
        sharedTargets.length -
        sharedMatched
    },
    sameContent,
    needsMapping:
      !sameContent && matches.some((match) => match.requiresMapping),
    warnings:
      !sameContent && kind === "phonetics" && hasRecordings
        ? ["目标真人录音将保留；复制音标后请重新审听，确认录音与新音标一致。"]
        : []
  };
}

function pronunciationAt(
  content: FormContentV3,
  ref: FormCopyPronunciationReference
) {
  const variant = variantForCopyReference(content, ref);
  const row = variant?.pronunciations.find(
    (item) => item.id === ref.pronunciationId
  );
  if (!row || variant?.id !== ref.variantId)
    throw new FormCopyError("copy_pronunciation_changed");
  return row;
}

function candidateForSide(
  row: WordPronunciationV3,
  region: FormCopyPronunciationReference["region"],
  side: FormCopySide
): PronunciationSynthesisCandidateV3 | undefined {
  if (!row.synthesis) return undefined;
  const synthesis = row.synthesis;
  if (synthesis[side]) return structuredClone(synthesis[side]);
  const locale = pronunciationLocale(side, "uk");
  const selected = synthesisForLocale(synthesis, locale, region);
  const ipaMatches = !selected.ipa_locale || selected.ipa_locale === locale;
  const upsMatches = !selected.ups_locale || selected.ups_locale === locale;
  const result: PronunciationSynthesisCandidateV3 = {
    ipa: ipaMatches ? selected.ipa : "",
    ups: upsMatches ? selected.ups : "",
    ...(upsMatches && selected.ups_words !== undefined
      ? { ups_words: selected.ups_words }
      : {}),
    ...(ipaMatches && selected.ipa_speech
      ? { ipa_speech: structuredClone(selected.ipa_speech) }
      : {}),
    ...(upsMatches && selected.ups_speech
      ? { ups_speech: structuredClone(selected.ups_speech) }
      : {})
  };
  return synthesis.use_spelling ||
    result.ipa ||
    result.ups ||
    result.ipa_speech ||
    result.ups_speech ||
    result.ups_words
    ? result
    : undefined;
}

export function hasCopyablePhonetics(
  row: WordPronunciationV3,
  region: FormCopyPronunciationReference["region"],
  side: FormCopySide
): boolean {
  if (hasDictionaryPhonetics(row) || hasActualPronunciation(row)) return true;

  const candidate = candidateForSide(row, region, side);
  return Boolean(
    candidate?.ipa.trim() ||
    candidate?.ups.trim() ||
    candidate?.ipa_speech?.content.annotations.length ||
    candidate?.ups_speech?.content.annotations.length
  );
}

/** Offsets are Unicode code points; only explicit word boundaries are transferable. */
function rebindSpeechContent(
  content: RichTextV2V3,
  source: string,
  target: string
): RichTextV2V3 {
  if (content.text !== source)
    throw new FormCopyError("copy_source_text_mismatch");
  const words = (text: string) =>
    [...text.matchAll(/\S+/gu)].map((match) => ({
      start: Array.from(text.slice(0, match.index)).length,
      end: Array.from(text.slice(0, match.index + match[0].length)).length
    }));
  const from = words(source);
  const to = words(target);
  const fail = () => new FormCopyError("copy_annotation_boundary_mismatch");
  if (
    source !== target &&
    content.annotations.length &&
    from.length !== to.length
  )
    throw fail();
  const annotations = content.annotations.map((mark) => {
    if (!["pause", "say_as", "sub"].includes(mark.type)) throw fail();
    if (mark.type === "pause") {
      if (mark.at === 0) return { ...mark, at: 0 };
      if (mark.at === Array.from(source).length)
        return { ...mark, at: Array.from(target).length };
      const index = from.findIndex((word) => word.end === mark.at);
      if (index < 0) throw fail();
      return { ...mark, at: to[index]!.end };
    }
    if (mark.type !== "say_as" && mark.type !== "sub") throw fail();
    const first = from.findIndex((word) => word.start === mark.start);
    const last = from.findIndex((word) => word.end === mark.end);
    if (first < 0 || last < first) throw fail();
    return { ...mark, start: to[first]!.start, end: to[last]!.end };
  });
  return { version: 2, text: target, annotations };
}

function rebindUpsWords(
  candidate: PronunciationSynthesisCandidateV3,
  source: string,
  target: string
) {
  const from = source.match(/\S+/gu) ?? [];
  const to = target.match(/\S+/gu) ?? [];
  const words = candidate.ups_words;
  if (words == null)
    return {
      words,
      compatible: !candidate.ups.trim() || (from.length <= 1 && to.length <= 1)
    };
  if (
    words.length !== from.length ||
    words.length !== to.length ||
    words.some(
      (word, index) => word.text !== from[index] || !word.phoneme.trim()
    ) ||
    words.map((word) => word.phoneme).join(" ") !== candidate.ups.trim()
  )
    return { words: structuredClone(words), compatible: false };
  return {
    words: words.map((word, index) => ({ ...word, text: to[index]! })),
    compatible: true
  };
}

function hasDictionaryPhonetics(row: WordPronunciationV3) {
  return Boolean(
    row.dict_phonetic.trim() || row.dict_phonetic_rich?.text.trim()
  );
}

function hasActualPronunciation(row: WordPronunciationV3) {
  return Boolean(row.actual_pron.trim() || row.actual_pron_rich?.text.trim());
}

function phoneticFields(
  row: WordPronunciationV3,
  previous: WordPronunciationV3
) {
  const dictionary = hasDictionaryPhonetics(row) ? row : previous;
  const actual = hasActualPronunciation(row) ? row : previous;
  return {
    ...(row.style === undefined ? {} : { style: row.style }),
    dict_phonetic: dictionary.dict_phonetic,
    ...(dictionary.dict_phonetic_rich
      ? { dict_phonetic_rich: dictionary.dict_phonetic_rich }
      : {}),
    actual_pron: actual.actual_pron,
    ...(actual.actual_pron_rich
      ? { actual_pron_rich: actual.actual_pron_rich }
      : {})
  };
}

function voiceCopySynthesisForSide(
  row: WordPronunciationV3,
  side: FormCopySide,
  region: FormCopyPronunciationReference["region"]
) {
  const locale = pronunciationLocale(side, "uk");
  const selected = synthesisForLocale(
    pronunciationSynthesisOrDefault(row),
    locale,
    region
  );
  // A legacy candidate with an explicit locale belongs only to that side.
  return {
    ...selected,
    ipa_speech:
      !selected.ipa_locale || selected.ipa_locale === locale
        ? selected.ipa_speech
        : undefined,
    ups_speech:
      !selected.ups_locale || selected.ups_locale === locale
        ? selected.ups_speech
        : undefined
  };
}

export function spellingCopyInput(
  variant: FormContentVariantV3,
  side: FormCopySide,
  reading?: WordPronunciationV3
) {
  const speech =
    reading?.synthesis?.[side]?.spelling_speech ?? variant.spelling_speech;
  const content = spellingSpeechContent(speech, side) ?? {
    version: 2 as const,
    text: variant.spelling,
    annotations: []
  };
  const stored = speech?.voice_profile;
  const profile = content.text.trim()
    ? withDefaultVoiceProfile(stored, "word")
    : stored;
  const usesDefault = profile !== stored;
  return {
    content,
    profile,
    usesDefault
  };
}

function copyPhonetics(
  target: WordPronunciationV3,
  matches: FormCopyPlan["matches"],
  source: FormContentV3,
  targetVariant: FormContentVariantV3,
  spellingCopies: Map<string, SpellingProfileCopy>,
  protectedSpellings: ReadonlySet<string>,
  catalogue: ResolvedFormCopyProfile["catalogue"],
  versions: Map<string, string>
) {
  const before = structuredClone(target);
  const previousCandidates = Object.fromEntries(
    SIDES.map((side) => [
      side,
      candidateForSide(before, matches[0]!.target.region, side)
    ])
  ) as Record<FormCopySide, PronunciationSynthesisCandidateV3 | undefined>;
  const rows = matches.map((match) =>
    match.source ? pronunciationAt(source, match.source) : before
  );
  const fields = rows.map((row) => phoneticFields(row, before));
  if (
    fields.some((value) => JSON.stringify(value) !== JSON.stringify(fields[0]))
  )
    throw new FormCopyError("copy_transcriptions_differ");
  delete target.style;
  delete target.dict_phonetic_rich;
  delete target.actual_pron_rich;
  Object.assign(target, structuredClone(fields[0]));
  if (target.voice_profile)
    target.voice_profile = clearVoiceAudio(target.voice_profile);
  if (!targetVariant.spelling.trim()) {
    delete target.synthesis;
    return;
  }
  const candidates = matches.map((match, index) =>
    match.source
      ? candidateForSide(rows[index]!, match.source.region, match.side)
      : undefined
  );
  const selections = rows.flatMap((row, index) =>
    candidates[index]?.source
      ? []
      : [candidates[index] ? row.synthesis : before.synthesis]
  );
  const selected =
    selections.find((value) => value !== undefined) ?? before.synthesis;
  if (
    selections.some(
      (value) =>
        value !== undefined &&
        (value.alphabet !== selected?.alphabet ||
          Boolean(value.use_spelling) !== Boolean(selected?.use_spelling))
    )
  )
    throw new FormCopyError("copy_synthesis_sources_differ");
  if (before.synthesis && candidates.some(Boolean)) {
    target.synthesis = {
      alphabet: before.synthesis.alphabet,
      use_spelling: before.synthesis.use_spelling,
      ipa: "",
      ups: "",
      ...(previousCandidates.uk ? { uk: previousCandidates.uk } : {}),
      ...(previousCandidates.us ? { us: previousCandidates.us } : {})
    };
  }
  for (const [index, match] of matches.entries()) {
    if (!match.source) continue;
    const previous = previousCandidates[match.side];
    for (const alphabet of ALPHABETS) {
      const speech = previous?.[`${alphabet}_speech`];
      if (speech) speech.voice_profile = clearVoiceAudio(speech.voice_profile);
    }
    const candidate = candidates[index];
    if (!candidate) {
      for (const alphabet of ALPHABETS) {
        const speech = target.synthesis?.[match.side]?.[`${alphabet}_speech`];
        if (speech)
          speech.voice_profile = clearVoiceAudio(speech.voice_profile);
      }
      continue;
    }
    const previousSelection =
      before.synthesis &&
      synthesisForLocale(
        before.synthesis,
        match.side === "uk" ? "en-GB" : "en-US",
        match.target.region
      );
    const copiedSource =
      candidate.source === "upload"
        ? (previousSelection?.source ??
          (previousSelection?.use_spelling
            ? "spelling"
            : previousSelection?.alphabet))
        : candidate.source;
    const upsWords = rebindUpsWords(
      candidate,
      match.source.spelling,
      match.target.spelling
    );
    const next: PronunciationSynthesisCandidateV3 = {
      ...(copiedSource ? { source: copiedSource } : {}),
      ipa: candidate.ipa,
      ups: candidate.ups,
      ...(candidate.ups_words !== undefined
        ? { ups_words: upsWords.words }
        : {})
    };
    if (!upsWords.compatible) next.source = "spelling";
    if (previous?.spelling_speech) {
      next.spelling_speech = previous.spelling_speech;
      next.source ??= selected?.use_spelling
        ? "spelling"
        : (selected?.alphabet ?? "spelling");
    }
    for (const alphabet of ALPHABETS) {
      const key = `${alphabet}_speech` as const;
      const voice = previous?.[key]?.voice_profile ?? target.voice_profile;
      const speech = candidate[key];
      if (speech || previous?.[key]) {
        next[key] = {
          content: speech
            ? rebindSpeechContent(
                speech.content,
                match.source.spelling,
                match.target.spelling
              )
            : { version: 2, text: match.target.spelling, annotations: [] },
          voice_profile: clearVoiceAudio(voice ?? { voices: [] })
        };
      }
    }
    target.synthesis ??= { ...pronunciationSynthesisOrDefault(target) };
    target.synthesis[match.side] = next;
  }
  if (target.synthesis && candidates.some(Boolean)) {
    if (selected) {
      target.synthesis.alphabet = selected.alphabet;
      target.synthesis.use_spelling = selected.use_spelling;
    }
    const spellingChanges: {
      match: FormCopyPlan["matches"][number];
      profile: VoiceProfileV3;
    }[] = [];
    for (const match of matches) {
      if (!match.source) continue;
      const locale = match.side === "uk" ? "en-GB" : "en-US";
      const previous = voiceCopySynthesisForSide(
        before,
        match.side,
        match.target.region
      );
      const next = synthesisForLocale(
        target.synthesis,
        locale,
        match.target.region
      );
      const previousSource =
        previous.source ??
        (previous.use_spelling ? "spelling" : previous.alphabet);
      const nextSource =
        next.source ?? (next.use_spelling ? "spelling" : next.alphabet);
      if (
        (previousSource === nextSource &&
          (before.synthesis || previousSource === "spelling")) ||
        nextSource === "none" ||
        nextSource === "upload"
      )
        continue;
      const previousAlphabet =
        previousSource === "ipa" || previousSource === "ups"
          ? previousSource
          : next.alphabet;
      const retained =
        previousSource === "spelling"
          ? (previousCandidates[match.side]?.spelling_speech?.voice_profile ??
            targetVariant.spelling_speech?.voice_profile ??
            before.voice_profile)
          : (previousCandidates[match.side]?.[`${previousAlphabet}_speech`]
              ?.voice_profile ?? before.voice_profile);
      const profile = clearVoiceAudio(retained ?? { voices: [] });
      const area = nextSource === "spelling" ? "word" : "azure";
      if (profile.dubbing && profile.dubbing.area !== area) {
        profile.dubbing = {
          area,
          uk: { mode: profile.dubbing.uk.mode },
          us: { mode: profile.dubbing.us.mode }
        };
      }
      if (nextSource === "spelling") {
        const candidate = target.synthesis[match.side];
        if (candidate?.spelling_speech) continue;
        if (
          candidate &&
          protectedSpellings.has(`${targetVariant.id}:${match.side}`)
        ) {
          const voices = profile.voices.flatMap((setting) => {
            const side = profileSide(setting.locale, setting.accent);
            if (side && setting.locale)
              return side === match.side ? [setting] : [];
            if (side && side !== match.side) return [];
            if (!catalogue) throw new FormCopyVoiceCatalogueRequired();
            const voice = catalogue.get(setting.voice_id);
            const locale = setting.locale ?? voice?.locale;
            const accent = setting.accent ?? voice?.accent;
            const resolvedSide = profileSide(locale, accent);
            if (!locale || !/^en-[A-Z]{2}$/.test(locale) || !resolvedSide)
              throw new FormCopyError("copy_voice_accent_unknown");
            return resolvedSide === match.side
              ? [
                  {
                    ...setting,
                    locale: locale as typeof setting.locale,
                    ...(accent ? { accent } : {})
                  }
                ]
              : [];
          });
          const legacy = new Set(voices.filter((voice) => !voice.version_id));
          candidate.spelling_speech = {
            content: {
              version: 2,
              text: targetVariant.spelling,
              annotations: []
            },
            voice_profile: spellingVoiceProfileForSide(
              {
                ...profile,
                voices: legacy.size
                  ? materializeLegacyPoolVoices(
                      voices,
                      legacy,
                      catalogue,
                      versions
                    )
                  : voices
              },
              match.side
            )
          };
          continue;
        }
        spellingChanges.push({ match, profile });
        continue;
      }
      const candidate = target.synthesis[match.side];
      if (!candidate) continue;
      const key = `${next.alphabet}_speech` as const;
      candidate[key] = {
        content: candidate[key]?.content ?? {
          version: 2,
          text: match.target.spelling,
          annotations: []
        },
        voice_profile: {
          ...profile,
          voices: profile.voices.map((voice) => {
            const side = profileSide(voice.locale, voice.accent);
            return side == null || side === match.side
              ? voice
              : { ...voice, enabled: false };
          })
        }
      };
    }
    if (spellingChanges.length) {
      // 迁移自己的配置保留继承模式；音色复制的局部快照规则不适用于此处。
      const previousProfile = targetVariant.spelling_speech?.voice_profile;
      let profile: VoiceProfileV3 = structuredClone(
        previousProfile ?? { voices: [] }
      );
      const previousMode = previousProfile
        ? ("local" as const)
        : ("inherit" as const);
      const complete =
        spellingChanges.length === matches.length &&
        spellingChanges.every(
          (item) =>
            JSON.stringify(item.profile) ===
            JSON.stringify(spellingChanges[0]!.profile)
        );
      if (complete) profile = spellingChanges[0]!.profile;
      else
        for (const { match, profile: incoming } of spellingChanges) {
          if (
            match.target.region === "common" &&
            [...profile.voices, ...incoming.voices].some(
              (voice) => !profileSide(voice.locale, voice.accent)
            )
          )
            throw new FormCopyError("copy_voice_accent_unknown");
          const sideVoices = incoming.voices.filter(
            (voice) =>
              match.target.region !== "common" ||
              profileSide(voice.locale, voice.accent) === match.side
          );
          const dubbing = profile.dubbing ?? {
            area: "word" as const,
            uk: { mode: previousMode },
            us: { mode: previousMode }
          };
          profile = {
            ...profile,
            voices: [
              ...profile.voices.filter(
                (voice) =>
                  profileSide(voice.locale, voice.accent) !== match.side
              ),
              ...sideVoices
            ],
            dubbing: {
              ...dubbing,
              [match.side]: incoming.dubbing?.[match.side] ?? {
                mode: "local" as const
              }
            }
          };
        }
      spellingCopies.set(target.id, {
        profile,
        sides: spellingChanges.map(({ match }) => match.side)
      });
      if (
        matches.every(
          (match) =>
            synthesisForLocale(
              target.synthesis!,
              match.side === "uk" ? "en-GB" : "en-US",
              match.target.region
            ).use_spelling
        )
      )
        target.voice_profile = profile;
    }
  }
}

function copiedVoiceVersionId(
  setting: VoiceProfileV3["voices"][number],
  versions: Map<string, string>
): string {
  const key = JSON.stringify([setting.voice_id, setting.version_id]);
  const existing = versions.get(key);
  if (existing) return existing;
  const id = newVoiceVersionId();
  versions.set(key, id);
  return id;
}

function effectiveCopyProfile(
  profile: VoiceProfileV3 | undefined,
  match: VoiceCopySource,
  channel: ResolvedFormCopyProfile["channel"],
  resolved: readonly ResolvedFormCopyProfile[]
): Pick<ResolvedFormCopyProfile, "profile" | "sideScoped"> | undefined {
  const effective = resolved.find(
    (item) =>
      item.side === match.side &&
      item.sourcePronunciationId === match.source!.pronunciationId &&
      item.channel === channel
  );
  if (profile?.dubbing && !effective)
    throw new FormCopyError("copy_source_voice_unresolved");
  return effective ?? (profile && { profile });
}

function copyEffectiveProfile(
  value: VoiceProfileV3 | undefined,
  versions: Map<string, string>
): VoiceProfileV3 | undefined {
  if (!value?.voices.length) return undefined;
  const local = localVoiceProfile(value.voices, [], value.dubbing?.area, value);
  return clearVoiceAudio({
    ...local,
    voices: local.voices.map((setting) => {
      if (!setting.version_id) return setting;
      return {
        ...setting,
        version_id: copiedVoiceVersionId(setting, versions)
      };
    }),
    ...(local.dubbing
      ? {
          dubbing: {
            ...local.dubbing,
            uk: { mode: "local" },
            us: { mode: "local" }
          }
        }
      : {})
  });
}

function copiedProfile(
  profile: VoiceProfileV3 | undefined,
  match: VoiceCopySource,
  channel: ResolvedFormCopyProfile["channel"],
  resolved: readonly ResolvedFormCopyProfile[],
  versions: Map<string, string>
) {
  return copyEffectiveProfile(
    effectiveCopyProfile(profile, match, channel, resolved)?.profile,
    versions
  );
}

function materializeLegacyPoolVoices(
  voices: VoiceProfileV3["voices"],
  legacyVoices: ReadonlySet<VoiceProfileV3["voices"][number]>,
  catalogue: ResolvedFormCopyProfile["catalogue"],
  versions: Map<string, string>
): VoiceProfileV3["voices"] {
  const identities = new Set<string>();
  return voices.map((setting) => {
    const voice = catalogue?.get(setting.voice_id);
    const officialId =
      voice?.capability_evidence?.provider_voice_id ??
      voice?.metadata?.provider_voice_id;
    const identity = JSON.stringify(
      officialId ? ["azure", officialId] : ["alias", setting.voice_id]
    );
    if (identities.has(identity))
      throw new FormCopyError("copy_legacy_voice_pool_conflict");
    identities.add(identity);
    if (!legacyVoices.has(setting)) return setting;
    const locale = setting.locale ?? voice?.locale;
    if (!locale && !catalogue) throw new FormCopyVoiceCatalogueRequired();
    if (!locale || !/^en-[A-Z]{2}$/.test(locale))
      throw new FormCopyError("copy_voice_accent_unknown");
    const accent = voice?.accent ?? setting.accent;
    return {
      ...setting,
      locale: locale as VoiceProfileV3["voices"][number]["locale"],
      version_id: setting.version_id ?? copiedVoiceVersionId(setting, versions),
      version_name:
        setting.version_name ??
        Array.from(voice?.display_name?.trim() || setting.voice_id)
          .slice(0, 40)
          .join(""),
      ...(accent &&
      (setting.accent ||
        speechAccentGroup(locale) !== speechAccentGroup(locale, accent))
        ? { accent }
        : {})
    };
  });
}

function profileSide(
  locale: string | undefined,
  accent?: VoiceProfileV3["voices"][number]["accent"]
): FormCopySide | undefined {
  const group = speechAccentGroup(locale, accent);
  return group === "uk" || group === "us" ? group : undefined;
}

function audioAssetsForSide(
  value: { audio_assets?: readonly AudioAssetV3[] } | undefined,
  side: FormCopySide
) {
  return (
    value?.audio_assets?.filter(
      (asset) => speechAccentGroup(asset.locale) === side
    ) ?? []
  );
}

/** 兼容旧读法：只有实际播放的行级录音才能把目标切换到上传来源。 */
export function sourceForVoiceCopy(
  variant: FormContentVariantV3,
  row: WordPronunciationV3,
  side: FormCopySide,
  region: FormCopyPronunciationReference["region"]
) {
  const selected = voiceCopySynthesisForSide(row, side, region);
  if (selected.source || !row.audio_assets?.length) return selected;
  const { assetId } = pronunciationPlaybackSource(
    variant.spelling,
    row,
    variant.spelling_speech,
    pronunciationLocale(side, "uk"),
    region
  );
  return assetId && row.audio_assets.some((asset) => asset.id === assetId)
    ? { ...selected, source: "upload" as const, use_spelling: false }
    : selected;
}

export function voiceCopySpeech(
  selection: ReturnType<typeof sourceForVoiceCopy>,
  alphabet: (typeof ALPHABETS)[number]
) {
  if (
    selection.use_spelling ||
    (alphabet !== selection.alphabet && !selection[alphabet].trim())
  )
    return undefined;
  return selection[`${alphabet}_speech`];
}

function replaceAudioAssetsForSide(
  target: { audio_assets?: AudioAssetV3[] },
  side: FormCopySide,
  assets: AudioAssetV3[],
  activeRecordingId?: string
) {
  const incoming = structuredClone(assets);
  const active = incoming.find((asset) => asset.id === activeRecordingId);
  if (active && active.is_default === undefined) active.is_default = true;
  const current = target.audio_assets ?? [];
  const firstIndex = current.findIndex(
    (asset) => speechAccentGroup(asset.locale) === side
  );
  const next = current.flatMap((asset, index) => {
    if (speechAccentGroup(asset.locale) !== side) return [asset];
    return index === firstIndex ? incoming : [];
  });
  if (firstIndex < 0) next.push(...incoming);
  target.audio_assets = next;
}

function selectTargetSource(
  target: WordPronunciationV3,
  before: WordPronunciationV3,
  match: Pick<FormCopyPlan["matches"][number], "side" | "target">,
  source: "upload" | "spelling"
) {
  const synthesis = prepareSideCandidates(target, before, match.target.region);
  const candidate = synthesis[match.side] ??
    candidateForSide(target, match.target.region, match.side) ?? {
      ipa: "",
      ups: ""
    };
  synthesis[match.side] = { ...candidate, source };
}

function prepareSideCandidates(
  target: WordPronunciationV3,
  before: WordPronunciationV3,
  region: FormCopyPronunciationReference["region"]
) {
  const synthesis = (target.synthesis ??= {
    ...pronunciationSynthesisOrDefault(before)
  });
  if (!synthesis.uk && !synthesis.us) {
    for (const side of region === "common" ? SIDES : [region]) {
      const candidate = candidateForSide(before, region, side);
      if (candidate) synthesis[side] = candidate;
    }
  }
  return synthesis;
}

type SideVoiceCopy = {
  side: FormCopySide;
  profile: VoiceProfileV3;
  sideScoped?: boolean;
};

type SpellingProfileCopy = {
  profile: VoiceProfileV3;
  sides: FormCopySide[];
};

function reconcileSpellingProfiles(
  variant: FormContentVariantV3,
  region: FormCopyPronunciationReference["region"],
  sides: readonly FormCopySide[],
  copies: ReadonlyMap<string, SpellingProfileCopy>,
  kind: FormCopyKind
): VoiceProfileV3 {
  const previous = variant.spelling_speech?.voice_profile;
  const active = (row: WordPronunciationV3, side: FormCopySide) =>
    usesSharedSpelling(variant, row, side, region);
  const rows = variant.pronunciations.filter((row) =>
    sides.some((side) => active(row, side))
  );
  const profiles = rows.map((row) => copies.get(row.id)?.profile ?? previous);
  const allMapped =
    kind === "voices" &&
    rows.every((row) =>
      sides.every(
        (side) => !active(row, side) || copies.get(row.id)?.sides.includes(side)
      )
    );
  const signature = (profile: VoiceProfileV3 | undefined) =>
    JSON.stringify(
      profile && allMapped
        ? {
            ...profile,
            voices: spellingVoiceParameters(profile.voices)
          }
        : profile
    );
  const first = profiles[0];
  const firstSignature = signature(first);
  if (
    first &&
    (kind !== "phonetics" ||
      region !== "common" ||
      sides.every((side) =>
        rows.some((row) => copies.get(row.id)?.sides.includes(side))
      )) &&
    profiles.every((profile) => signature(profile) === firstSignature)
  )
    return first;

  if (region !== "common")
    throw new FormCopyError("copy_shared_spelling_mapping_conflict");

  const changes = sides.flatMap((side) => {
    const requests = variant.pronunciations
      .filter((row) => active(row, side))
      .map((row) => {
        const copy = copies.get(row.id);
        return copy?.sides.includes(side) ? copy : undefined;
      });
    if (!requests.some(Boolean)) return [];
    const settings = requests.map((copy) => {
      const profile = copy?.profile ?? previous;
      const voices = profile?.voices ?? [];
      if (voices.some((voice) => !profileSide(voice.locale, voice.accent)))
        throw new FormCopyError("copy_voice_accent_unknown");
      return {
        voices: voices.filter(
          (voice) => profileSide(voice.locale, voice.accent) === side
        ),
        selection: profile?.dubbing?.[side] ?? {
          mode: profile ? ("local" as const) : ("inherit" as const)
        }
      };
    });
    const next = settings[0]!;
    const allMappedOnSide = kind === "voices" && requests.every(Boolean);
    const signatureForSide = (value: typeof next) =>
      JSON.stringify(
        allMappedOnSide
          ? { ...value, voices: spellingVoiceParameters(value.voices) }
          : value
      );
    const nextSignature = signatureForSide(next);
    if (settings.some((value) => signatureForSide(value) !== nextSignature))
      throw new FormCopyError("copy_shared_spelling_mapping_conflict");
    return [{ side, ...next }];
  });
  if (!changes.length)
    throw new FormCopyError("copy_shared_spelling_mapping_conflict");

  const replaced = new Set(changes.map(({ side }) => side));
  const selection = (side: FormCopySide) =>
    changes.find((change) => change.side === side)?.selection ??
    previous?.dubbing?.[side] ?? {
      mode: previous ? ("local" as const) : ("inherit" as const)
    };
  return {
    ...previous,
    voices: [
      ...(previous?.voices ?? []).filter((voice) => {
        const side = profileSide(voice.locale, voice.accent);
        return !side || !replaced.has(side);
      }),
      ...changes.flatMap((change) => change.voices)
    ],
    dubbing: {
      area: "word" as const,
      uk: selection("uk"),
      us: selection("us")
    }
  };
}

function mergeFallbacks(
  target: VoiceProfileV3 | undefined,
  sideCount: number,
  values: SideVoiceCopy[]
): VoiceProfileV3 {
  if (sideCount === 1) return values[0]!.profile;
  const complete = values.length === sideCount;
  if (
    complete &&
    values.every(
      (item) =>
        JSON.stringify(item.profile) === JSON.stringify(values[0]!.profile)
    )
  )
    return values[0]!.profile;
  const replacedSides = new Set(values.map((item) => item.side));
  const unchanged = complete ? [] : (target?.voices ?? []);
  if (
    values.some(
      (item) =>
        !item.sideScoped &&
        (item.profile.dubbing?.uk.mode === "inherit" ||
          item.profile.dubbing?.us.mode === "inherit" ||
          item.profile.voices.some(
            (voice) => !profileSide(voice.locale, voice.accent)
          ))
    ) ||
    unchanged.some((voice) => !profileSide(voice.locale, voice.accent))
  )
    throw new FormCopyError("copy_voice_accent_unknown");
  const voices = values.flatMap(({ side, profile, sideScoped }) =>
    sideScoped
      ? profile.voices
      : profile.voices.filter(
          (voice) => profileSide(voice.locale, voice.accent) === side
        )
  );
  voices.push(
    ...unchanged.filter(
      (voice) => !replacedSides.has(profileSide(voice.locale, voice.accent)!)
    )
  );
  const seen = new Set<string>();
  return {
    ...values[0]!.profile,
    ...(target?.dubbing
      ? {
          dubbing: {
            ...target.dubbing,
            ...Object.fromEntries(
              values.map(({ side }) => [side, { mode: "local" as const }])
            )
          }
        }
      : {}),
    voices: voices.filter((voice) => {
      const key = voice.version_id ?? voice.voice_id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
  };
}

function mergeSpellingProfiles(
  previous: VoiceProfileV3 | undefined,
  sideCount: number,
  values: SideVoiceCopy[],
  resolved: readonly ResolvedFormCopyProfile[],
  versions: Map<string, string>
) {
  const spelling = mergeFallbacks(
    values.length < sideCount
      ? withDefaultVoiceProfile(previous, "word")
      : previous,
    sideCount,
    values
  );
  if (!spelling.dubbing) return spelling;
  const legacyVoices = new Set(
    values.flatMap(({ profile }) => (profile.dubbing ? [] : profile.voices))
  );
  return {
    ...spelling,
    dubbing: { ...spelling.dubbing, area: "word" as const },
    voices: legacyVoices.size
      ? materializeLegacyPoolVoices(
          spelling.voices,
          legacyVoices,
          resolved.find((item) => item.catalogue)?.catalogue,
          versions
        )
      : spelling.voices
  };
}

function activeProfileForSharedSpelling(
  source: FormContentV3,
  ref: FormCopyPronunciationReference,
  side: FormCopySide,
  resolved: readonly ResolvedFormCopyProfile[]
) {
  const variant = variantForCopyReference(source, ref);
  const row = pronunciationAt(source, ref);
  const selected = sourceForVoiceCopy(variant, row, side, ref.region);
  if (selected.source === "none" || selected.source === "upload") return;
  const onSide = (
    profile: VoiceProfileV3 | undefined,
    channel: ResolvedFormCopyProfile["channel"]
  ) => {
    const value = effectiveCopyProfile(
      profile,
      { side, source: ref },
      channel,
      resolved
    );
    if (!value?.profile.voices.length) return;
    if (value.sideScoped) return value.profile;
    const voices = value.profile.voices.filter((voice) => {
      const accent = profileSide(voice.locale, voice.accent);
      if (!accent) throw new FormCopyError("copy_voice_accent_unknown");
      return accent === side;
    });
    return voices.length ? { ...value.profile, voices } : undefined;
  };
  if (selected.use_spelling)
    return onSide(variant.spelling_speech?.voice_profile, "fallback");
  return (
    onSide(
      selected[`${selected.alphabet}_speech`]?.voice_profile,
      selected.alphabet
    ) ?? onSide(row.voice_profile, "fallback")
  );
}

function spellingVoiceParameters(voices: VoiceProfileV3["voices"]) {
  return voices.map((voice) => [
    voiceEffectKey(voice),
    voice.enabled,
    voice.version_name
  ]);
}

function spellingRecordingId(
  variant: FormContentVariantV3,
  row: WordPronunciationV3,
  ref: FormCopyPronunciationReference,
  side: FormCopySide,
  assets: readonly AudioAssetV3[]
) {
  const id = pronunciationPlaybackSource(
    variant.spelling,
    row,
    variant.spelling_speech,
    pronunciationLocale(side, "uk"),
    ref.region
  ).assetId;
  return assets.some((asset) => asset.id === id) ? id : undefined;
}

export function writesSharedSpellingRecording(
  source: FormContentV3,
  target: FormContentV3,
  match: FormCopyPlan["matches"][number]
) {
  if (!match.source) return false;
  const from = variantForCopyReference(source, match.source);
  const row = pronunciationAt(source, match.source);
  const selection = sourceForVoiceCopy(
    from,
    row,
    match.side,
    match.source.region
  );
  return (
    selection.use_spelling &&
    selection.source !== "upload" &&
    !row.synthesis?.[match.side]?.spelling_speech &&
    !pronunciationAt(target, match.target).synthesis?.[match.side]
      ?.spelling_speech &&
    audioAssetsForSide(from.spelling_speech, match.side).length > 0
  );
}

function assertSharedRecordingCompatibility(plan: FormCopyPlan) {
  const source = plan.source.contentSnapshot;
  const target = plan.target.contentSnapshot;
  const groups = new Map<
    string,
    {
      signatures: Set<string>;
      sourceIds: Set<string>;
      match: FormCopyPlan["matches"][number];
    }
  >();
  for (const match of plan.matches) {
    if (!match.source || !writesSharedSpellingRecording(source, target, match))
      continue;
    const from = variantForCopyReference(source, match.source);
    const row = pronunciationAt(source, match.source);
    const assets = audioAssetsForSide(from.spelling_speech, match.side);
    const signature = JSON.stringify([
      spellingRecordingId(from, row, match.source, match.side, assets),
      assets.map(({ id }) => id).sort()
    ]);
    const key = `${match.target.variantId}:${match.side}`;
    const group = groups.get(key) ?? {
      signatures: new Set<string>(),
      sourceIds: new Set<string>(),
      match
    };
    group.signatures.add(signature);
    group.sourceIds.add(match.source.pronunciationId);
    groups.set(key, group);
  }
  for (const { signatures, sourceIds, match } of groups.values()) {
    if (signatures.size < 2) continue;
    throw new FormCopyError("copy_shared_spelling_recording_conflict", {
      variantId: match.target.variantId,
      side: match.side,
      sourceIds: [...sourceIds],
      target: match.target
    });
  }
}

function copySharedSpelling(
  variant: FormContentVariantV3,
  sides: SharedSpellingCopy["sides"],
  sideCount: number,
  source: FormContentV3,
  resolved: readonly ResolvedFormCopyProfile[],
  versions: Map<string, string>
): boolean {
  const incoming: SideVoiceCopy[] = [];
  let recordingsCopied = false;
  for (const {
    side,
    sources,
    targets,
    preferredSources,
    explicit,
    preserveSharedRecording
  } of sides) {
    const selected = explicit ? sources[0] : undefined;
    if (selected) {
      const from = variantForCopyReference(source, selected);
      const row = pronunciationAt(source, selected);
      const active = sourceForVoiceCopy(from, row, side, selected.region);
      if (
        active.use_spelling &&
        active.source !== "none" &&
        active.source !== "upload"
      ) {
        const assets = audioAssetsForSide(
          row.synthesis?.[side]?.spelling_speech ?? from.spelling_speech,
          side
        );
        if (assets.length) {
          const activeRecordingId = spellingRecordingId(
            from,
            row,
            selected,
            side,
            assets
          );
          const content =
            variant.spelling_speech?.content.text === variant.spelling
              ? variant.spelling_speech.content
              : {
                  version: 2 as const,
                  text: variant.spelling,
                  annotations: []
                };
          if (preserveSharedRecording) {
            const profile = copyEffectiveProfile(
              activeProfileForSharedSpelling(source, selected, side, resolved),
              versions
            );
            const accentContent = spellingSpeechContent(
              variant.spelling_speech,
              side
            );
            for (const ref of targets) {
              const reading = variant.pronunciations[ref.index]!;
              const before = structuredClone(reading);
              if (activeRecordingId) {
                selectTargetSource(
                  reading,
                  before,
                  { side, target: ref },
                  "spelling"
                );
              }
              const synthesis = prepareSideCandidates(
                reading,
                before,
                ref.region
              );
              const candidate = synthesis[side] ??
                candidateForSide(before, ref.region, side) ?? {
                  ipa: "",
                  ups: ""
                };
              const dedicated: SpellingSpeechV3 = {
                content: structuredClone(
                  accentContent?.text === variant.spelling
                    ? accentContent
                    : content
                ),
                voice_profile: profile
                  ? mergeSpellingProfiles(
                      undefined,
                      1,
                      [{ side, profile, sideScoped: true }],
                      resolved,
                      versions
                    )
                  : { voices: [] }
              };
              replaceAudioAssetsForSide(
                dedicated,
                side,
                assets,
                activeRecordingId
              );
              synthesis[side] = { ...candidate, spelling_speech: dedicated };
            }
            recordingsCopied = true;
            continue;
          }
          const holder = (variant.spelling_speech ??= {
            content,
            voice_profile: { voices: [] }
          });
          replaceAudioAssetsForSide(holder, side, assets, activeRecordingId);
          if (activeRecordingId) {
            for (const ref of targets) {
              const reading = variant.pronunciations[ref.index]!;
              if (
                !voiceCopySynthesisForSide(reading, side, ref.region)
                  .use_spelling
              ) {
                selectTargetSource(
                  reading,
                  structuredClone(reading),
                  { side, target: ref },
                  "spelling"
                );
              }
            }
          }
          recordingsCopied = true;
        }
      }
    }
    const readProfiles = (refs: FormCopyPronunciationReference[]) =>
      refs.flatMap((ref) => {
        const profile = activeProfileForSharedSpelling(
          source,
          ref,
          side,
          resolved
        );
        return profile ? [{ ref, profile }] : [];
      });
    const spellingProfiles = readProfiles(preferredSources);
    const profiles = spellingProfiles.length
      ? spellingProfiles
      : readProfiles(sources);
    let candidate: { profile: VoiceProfileV3; signature: string } | undefined;
    for (const { profile } of profiles) {
      const signature = JSON.stringify(spellingVoiceParameters(profile.voices));
      if (candidate && candidate.signature !== signature)
        throw new FormCopyError(
          side === "uk"
            ? "copy_shared_spelling_voice_conflict_uk"
            : "copy_shared_spelling_voice_conflict_us",
          {
            variantId: variant.id,
            side,
            sourceIds: profiles.map(({ ref }) => ref.pronunciationId)
          }
        );
      candidate ??= { profile, signature };
    }
    const profile = copyEffectiveProfile(candidate?.profile, versions);
    if (profile) incoming.push({ side, profile, sideScoped: true });
  }
  if (!incoming.length) return recordingsCopied;
  const previous = variant.spelling_speech;
  variant.spelling_speech = {
    ...previous,
    content:
      previous?.content.text === variant.spelling
        ? previous.content
        : { version: 2, text: variant.spelling, annotations: [] },
    voice_profile: mergeSpellingProfiles(
      previous?.voice_profile,
      sideCount,
      incoming,
      resolved,
      versions
    )
  };
  return true;
}

function copyVoices(
  target: WordPronunciationV3,
  targetVariant: FormContentVariantV3,
  matches: FormCopyPlan["matches"],
  source: FormContentV3,
  resolved: readonly ResolvedFormCopyProfile[],
  versions: Map<string, string>,
  spellingCopies: Map<string, SpellingProfileCopy>
): boolean {
  let copied = false;
  const before = structuredClone(target);
  const fallbacks: SideVoiceCopy[] = [];
  const spellingFallbacks: typeof fallbacks = [];
  for (const match of matches) {
    if (!match.source) continue;
    const from = pronunciationAt(source, match.source);
    const fromVariant = variantForCopyReference(source, match.source);
    const sourceSelection = sourceForVoiceCopy(
      fromVariant,
      from,
      match.side,
      match.source.region
    );
    const targetSelection = voiceCopySynthesisForSide(
      before,
      match.side,
      match.target.region
    );
    if (sourceSelection.source === "upload") {
      const recordings = audioAssetsForSide(from, match.side);
      if (recordings.length) {
        replaceAudioAssetsForSide(target, match.side, recordings);
        selectTargetSource(target, before, match, "upload");
        copied = true;
      }
      continue;
    }
    let targetSpelling = targetSelection.use_spelling;
    const fromDedicated = from.synthesis?.[match.side]?.spelling_speech;
    const targetDedicated = before.synthesis?.[match.side]?.spelling_speech;
    const sourceSpelling = fromDedicated ?? fromVariant.spelling_speech;
    const spellingAudio = sourceSelection.use_spelling
      ? audioAssetsForSide(sourceSpelling, match.side)
      : [];
    const activeSpellingAsset = spellingAudio.length
      ? spellingRecordingId(
          fromVariant,
          from,
          match.source,
          match.side,
          spellingAudio
        )
      : undefined;
    const activeSpellingRecording = activeSpellingAsset !== undefined;
    if (
      sourceSelection.use_spelling &&
      (fromDedicated || targetDedicated) &&
      (targetSpelling || activeSpellingRecording)
    ) {
      const profile = copiedProfile(
        sourceSpelling?.voice_profile,
        match,
        "fallback",
        resolved,
        versions
      );
      const scopedProfile =
        profile && spellingVoiceProfileForSide(profile, match.side);
      if (scopedProfile?.voices.length || spellingAudio.length) {
        selectTargetSource(target, before, match, "spelling");
        const spellingSpeech: SpellingSpeechV3 = {
          content: targetDedicated?.content ??
            spellingSpeechContent(
              targetVariant.spelling_speech,
              match.side
            ) ?? {
              version: 2,
              text: targetVariant.spelling,
              annotations: []
            },
          voice_profile: scopedProfile?.voices.length
            ? scopedProfile
            : (targetDedicated?.voice_profile ?? { voices: [] }),
          ...(targetDedicated?.audio_assets
            ? { audio_assets: targetDedicated.audio_assets }
            : {})
        };
        if (spellingAudio.length) {
          replaceAudioAssetsForSide(
            spellingSpeech,
            match.side,
            spellingAudio,
            activeSpellingAsset
          );
        }
        target.synthesis![match.side]!.spelling_speech = spellingSpeech;
        copied = true;
      }
      continue;
    }
    if (spellingAudio.length && !fromDedicated && !targetDedicated) {
      const spellingSpeech: SpellingSpeechV3 =
        targetVariant.spelling_speech ?? {
          content: {
            version: 2,
            text: targetVariant.spelling,
            annotations: []
          },
          voice_profile: { voices: [] }
        };
      replaceAudioAssetsForSide(
        spellingSpeech,
        match.side,
        spellingAudio,
        activeSpellingAsset
      );
      targetVariant.spelling_speech = spellingSpeech;
      if (!targetSpelling && activeSpellingRecording) {
        selectTargetSource(target, before, match, "spelling");
        targetSpelling = true;
      }
      copied = true;
    }
    if (sourceSelection.source === "none") continue;
    const fromSpelling = sourceSelection.use_spelling;
    const fallback = copiedProfile(
      fromSpelling ? sourceSpelling?.voice_profile : from.voice_profile,
      match,
      "fallback",
      resolved,
      versions
    );
    const sourceAlphabet = sourceSelection.alphabet;
    const sourceSpeech = (alphabet: (typeof ALPHABETS)[number]) =>
      voiceCopySpeech(sourceSelection, alphabet);
    const copyCandidateProfile = (alphabet: (typeof ALPHABETS)[number]) =>
      copiedProfile(
        sourceSpeech(alphabet)?.voice_profile,
        match,
        alphabet,
        resolved,
        versions
      );
    const selectedProfile = copyCandidateProfile(sourceAlphabet);
    const activeProfile = selectedProfile ?? fallback;
    const effectiveFallback = targetSpelling ? activeProfile : fallback;
    if (effectiveFallback) {
      const channel =
        targetSpelling && selectedProfile ? sourceAlphabet : "fallback";
      if (targetSpelling && targetDedicated) {
        const profile = spellingVoiceProfileForSide(
          effectiveFallback,
          match.side
        );
        if (profile.voices.length) {
          selectTargetSource(target, before, match, "spelling");
          target.synthesis![match.side]!.spelling_speech = {
            ...targetDedicated,
            voice_profile: profile.dubbing
              ? { ...profile, dubbing: { ...profile.dubbing, area: "word" } }
              : profile
          };
          copied = true;
        }
        continue;
      }
      (targetSpelling ? spellingFallbacks : fallbacks).push({
        side: match.side,
        profile: effectiveFallback,
        sideScoped: resolved.some(
          (item) =>
            item.side === match.side &&
            item.sourcePronunciationId === match.source!.pronunciationId &&
            item.channel === channel &&
            item.sideScoped
        )
      });
    }
    const previous = candidateForSide(before, match.target.region, match.side);
    for (const alphabet of ALPHABETS) {
      const key = `${alphabet}_speech` as const;
      const candidateProfile =
        alphabet === sourceAlphabet
          ? selectedProfile
          : copyCandidateProfile(alphabet);
      const isActive =
        !targetSpelling &&
        targetSelection.source !== "none" &&
        targetSelection.source !== "upload" &&
        targetSelection.alphabet === alphabet;
      // The target keeps its own source and spelling. Only the active voice
      // settings come from the source's active channel instead of its cache.
      const profile =
        (isActive ? activeProfile : undefined) ??
        candidateProfile ??
        (!sourceSpeech(alphabet) ? fallback : undefined);
      if (!profile) continue;
      const candidate = target.synthesis?.[match.side] ??
        previous ?? { ipa: "", ups: "" };
      const content = candidate[key]?.content ?? {
        version: 2 as const,
        text: match.target.spelling,
        annotations: []
      };
      if (content.text !== match.target.spelling)
        throw new FormCopyError("copy_target_text_mismatch");
      const synthesis = prepareSideCandidates(
        target,
        before,
        match.target.region
      );
      synthesis[match.side] = {
        ...candidate,
        [key]: {
          content: structuredClone(content),
          voice_profile: profile.dubbing
            ? { ...profile, dubbing: { ...profile.dubbing, area: "azure" } }
            : profile
        }
      };
      copied = true;
    }
  }
  const sideCount = matches[0]!.target.region === "common" ? SIDES.length : 1;
  if (fallbacks.length) {
    target.voice_profile = mergeFallbacks(
      before.voice_profile,
      sideCount,
      fallbacks
    );
    copied = true;
  }
  if (spellingFallbacks.length) {
    const spelling = mergeSpellingProfiles(
      targetVariant.spelling_speech?.voice_profile,
      sideCount,
      spellingFallbacks,
      resolved,
      versions
    );
    spellingCopies.set(target.id, {
      profile: spelling,
      sides: spellingFallbacks.map(({ side }) => side)
    });
    if (
      !fallbacks.length &&
      target.synthesis &&
      matches.length === sideCount &&
      matches.every(
        (match) =>
          voiceCopySynthesisForSide(before, match.side, match.target.region)
            .use_spelling
      )
    )
      target.voice_profile = spelling;
    copied = true;
  }
  return copied;
}

export function applyFormCopy(
  forms: SharedFormsStepContentV3,
  plan: FormCopyPlan,
  resolvedProfiles: readonly ResolvedFormCopyProfile[] = [],
  catalogue = resolvedProfiles.find((item) => item.catalogue)?.catalogue
): SharedFormsStepContentV3 {
  for (const ref of [plan.source, plan.target]) {
    const current = sharedContentForForm(forms, ref.formId);
    if (
      current?.id !== ref.contentId ||
      JSON.stringify(current) !== JSON.stringify(ref.contentSnapshot)
    )
      throw new FormCopyError("copy_content_changed");
  }
  if (plan.sameContent) return forms;
  if (plan.needsMapping) throw new FormCopyError("copy_mapping_required");
  if (
    plan.kind === "phonetics" &&
    plan.matches.some(
      ({ side, source }) =>
        source &&
        !hasCopyablePhonetics(
          pronunciationAt(plan.source.contentSnapshot, source),
          source.region,
          side
        )
    )
  )
    throw new FormCopyError("copy_source_phonetics_empty");
  if (
    !plan.matches.some((match) => match.source) &&
    !plan.sharedSpellings.some(({ sides }) =>
      sides.some(({ sources }) => sources.length)
    )
  )
    return forms;
  if (plan.kind === "voices") assertSharedRecordingCompatibility(plan);
  const target = structuredClone(plan.target.contentSnapshot);
  const grouped = new Map<string, FormCopyPlan["matches"]>();
  for (const match of plan.matches) {
    const group = grouped.get(match.target.pronunciationId) ?? [];
    group.push(match);
    grouped.set(match.target.pronunciationId, group);
  }
  let copiedVoices = false;
  const versions = new Map<string, string>();
  const spellingCopies = new Map<string, SpellingProfileCopy>();
  const protectedSpellings = new Set<string>();
  if (plan.kind === "phonetics")
    for (const match of plan.matches) {
      const { side, target } = match;
      const variant = variantForCopyReference(
        plan.target.contentSnapshot,
        target
      );
      const row = variant.pronunciations[target.index]!;
      if (!usesSharedSpelling(variant, row, side, target.region)) continue;
      if (!match.skipped) {
        if (variant.spelling_speech || row.synthesis || row.voice_profile)
          continue;
        if (match.source) {
          const from = pronunciationAt(
            plan.source.contentSnapshot,
            match.source
          );
          const selection = voiceCopySynthesisForSide(
            from,
            side,
            match.source.region
          );
          if (!selection.use_spelling && selection.source !== "upload")
            continue;
        }
      }
      protectedSpellings.add(`${variant.id}:${side}`);
    }
  const regions = target.regional_variants;
  for (const { variantId, sides } of plan.sharedSpellings) {
    const variant = regionalVariants(regions).find(
      (row) => row.id === variantId
    )!;
    copiedVoices =
      copySharedSpelling(
        variant,
        sides,
        regions.mode === "common" ? SIDES.length : 1,
        plan.source.contentSnapshot,
        resolvedProfiles,
        versions
      ) || copiedVoices;
  }
  for (const matches of grouped.values()) {
    if (!matches.some((match) => match.source)) continue;
    const row = pronunciationAt(target, matches[0]!.target);
    if (plan.kind === "phonetics")
      copyPhonetics(
        row,
        matches,
        plan.source.contentSnapshot,
        variantForCopyReference(target, matches[0]!.target),
        spellingCopies,
        protectedSpellings,
        catalogue,
        versions
      );
    else
      copiedVoices =
        copyVoices(
          row,
          variantForCopyReference(target, matches[0]!.target),
          matches,
          plan.source.contentSnapshot,
          resolvedProfiles,
          versions,
          spellingCopies
        ) || copiedVoices;
  }
  if (plan.kind === "voices" && !copiedVoices) {
    const sides = plan.sharedSpellings.flatMap((group) => group.sides);
    // If execution produced nothing, only an explicit remaining source warrants an error.
    if (
      sides.some(({ explicit, sources }) => explicit && !sources.length) &&
      !sides.some(({ explicit, sources }) => explicit && sources.length) &&
      !plan.matches.some(
        ({ source, explicitSource }) => source && explicitSource
      )
    )
      return forms;
    throw new FormCopyError("copy_source_voice_missing");
  }
  for (const variant of regionalVariants(regions)) {
    if (!variant.pronunciations.some((row) => spellingCopies.has(row.id)))
      continue;
    const region =
      regions.mode === "common"
        ? "common"
        : regionalVariants(regions, "uk").includes(variant)
          ? "uk"
          : "us";
    const automaticSides = plan.sharedSpellings.find(
      ({ variantId }) => variantId === variant.id
    )?.sides;
    const availableSides: readonly FormCopySide[] =
      region === "common" ? SIDES : [region];
    const sides = availableSides.filter(
      (side) =>
        !automaticSides?.some((copy) => copy.side === side) ||
        variant.pronunciations.some((row) =>
          spellingCopies.get(row.id)?.sides.includes(side)
        )
    );
    let profile = reconcileSpellingProfiles(
      variant,
      region,
      sides,
      spellingCopies,
      plan.kind
    );
    const legacy = new Set(profile.voices.filter((voice) => !voice.version_id));
    if (profile.dubbing && legacy.size) {
      profile = {
        ...profile,
        voices: materializeLegacyPoolVoices(
          profile.voices,
          legacy,
          catalogue,
          versions
        )
      };
    }
    const content = variant.spelling_speech?.content;
    variant.spelling_speech = {
      ...variant.spelling_speech,
      content:
        content?.text === variant.spelling
          ? content
          : { version: 2, text: variant.spelling, annotations: [] },
      voice_profile: structuredClone(profile)
    };
  }
  if (
    plan.kind === "voices" &&
    voiceCopySignature(target) ===
      voiceCopySignature(plan.target.contentSnapshot)
  )
    return forms;
  return {
    ...forms,
    contents: forms.contents.map((content) =>
      content.id === target.id ? target : content
    )
  };
}

function comparableVoiceSettings(voices: VoiceProfileV3["voices"]) {
  return voices.map(({ version_id, audio_asset_id: _asset, ...voice }) => ({
    ...voice,
    version_id: version_id ? "versioned" : undefined
  }));
}

function voiceCopySignature(content: FormContentV3) {
  return JSON.stringify(content, (key, value: unknown) => {
    if (key === "voice_profile") {
      const profile = value as VoiceProfileV3;
      return {
        ...profile,
        voices: comparableVoiceSettings(profile.voices)
      };
    }
    if (value && typeof value === "object" && !Array.isArray(value))
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((name) => [name, (value as Record<string, unknown>)[name]])
      );
    return value;
  });
}
