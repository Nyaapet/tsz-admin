import { CEFR_LEVELS } from "@tsz/shared";
import {
  defaultLexiconEditorTranslation,
  type LexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import type {
  CEFRLevel,
  NextSentenceTranslation,
  NextSentenceVariant
} from "@tsz/types";

export const exampleLevels: CEFRLevel[] = [...CEFR_LEVELS];
export const sentenceLevels: string[] = exampleLevels;
export const legacySentenceStyles = {
  word_for_word: "next_sentence_style_literal",
  balanced_fluency: "next_sentence_style_fluent",
  adapted_creation: "next_sentence_style_adapted"
} as const;
export const sentenceStyles = {
  ...legacySentenceStyles,
  metaphrase: "next_sentence_style_metaphrase",
  paraphrase: "next_sentence_style_paraphrase",
  transcreation: "next_sentence_style_transcreation",
  transcreation_pro: "next_sentence_style_transcreation_pro",
  transcreation_max: "next_sentence_style_transcreation_max"
} as const;
export type TranslationFreedomBand =
  | "metaphrase"
  | "paraphrase"
  | "transcreation"
  | "transcreation_pro"
  | "transcreation_max";
export type LegacyTranslationStyle = keyof typeof legacySentenceStyles;
export function freedomCategory(
  value: number
): TranslationFreedomBand | undefined {
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100 ||
    Math.abs(value * 10 - Math.round(value * 10)) > 1e-8
  )
    return undefined;
  return value <= 30
    ? "metaphrase"
    : value <= 60
      ? "paraphrase"
      : value <= 80
        ? "transcreation"
        : value <= 94
          ? "transcreation_pro"
          : "transcreation_max";
}
export function legacyStyleForFreedom(
  value: number
): LegacyTranslationStyle | undefined {
  const category = freedomCategory(value);
  if (!category) return undefined;
  return category === "metaphrase"
    ? "word_for_word"
    : category === "paraphrase"
      ? "balanced_fluency"
      : "adapted_creation";
}
export function translationStyle(row: NextSentenceTranslation) {
  if (!row.metadata) return row.style;
  if (row.metadata.freedom == null) return "word_for_word";
  return freedomCategory(row.metadata.freedom) ?? row.style;
}
export function matchesTranslationBand(
  row: NextSentenceTranslation,
  band: TranslationFreedomBand
) {
  const style = translationStyle(row);
  if (band === "metaphrase")
    return style === "metaphrase" || style === "word_for_word";
  if (band === "paraphrase")
    return style === "paraphrase" || style === "balanced_fluency";
  if (band === "transcreation")
    return (
      style === "transcreation" ||
      style === "transcreation_pro" ||
      style === "transcreation_max" ||
      style === "adapted_creation"
    );
  return style === band;
}
export function normalizeTranslationFreedom(
  row: NextSentenceTranslation
): NextSentenceTranslation {
  const freedom = row.metadata?.freedom ?? 0;
  return {
    ...row,
    style: legacyStyleForFreedom(freedom) ?? row.style,
    metadata: { ...row.metadata, freedom, sources: row.metadata?.sources ?? [] }
  };
}
export const sentenceQueryKey = (actor: string | undefined, id: string) =>
  ["admin-lexicon-next", "sentence", actor, id] as const;

export function sentenceError(
  variant: NextSentenceVariant,
  t: LexiconEditorTranslation = defaultLexiconEditorTranslation
) {
  if (!sentenceLevels.includes(variant.level))
    return t("next_sentence_level_required");
  for (const row of variant.translations) {
    if (!row.content.text.trim())
      return t("next_sentence_translation_required");
    if (row.metadata?.freedom != null && !freedomCategory(row.metadata.freedom))
      return t("next_sentence_freedom_invalid");
  }
}
export function exampleWordCount(text: string) {
  return (
    text.match(
      /(?:\p{N}+(?:[,.]\p{N}+)+|\p{L}(?:\.\p{L})+\.?|[\p{L}\p{N}]+)(?:['’\-\u2010\u2011](?:\p{L}(?:\.\p{L})+\.?|[\p{L}\p{N}]+))*/gu
    ) ?? []
  ).length;
}
function alphabeticKey(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export function compareExamples(
  a: { text: string; level: string },
  b: { text: string; level: string }
) {
  return (
    sentenceLevels.indexOf(a.level) - sentenceLevels.indexOf(b.level) ||
    exampleWordCount(a.text) - exampleWordCount(b.text) ||
    alphabeticKey(a.text).localeCompare(alphabeticKey(b.text), "en")
  );
}

export function sortExamples(rows: NextSentenceVariant[]) {
  return [...rows].sort(
    (a, b) =>
      compareExamples(
        { level: a.level, text: a.content.text },
        { level: b.level, text: b.content.text }
      ) || a.id.localeCompare(b.id)
  );
}
// 按词义下的原文决定默认口音。筛选无结果时不能自动切换到另一口音。
export function examplePreviewLocale(
  target: string,
  variants: (
    | Pick<NextSentenceVariant, "locale" | "content">
    | { locale: string; text: string }
  )[]
) {
  if (target !== "en-GB" && target !== "en-US") return target;
  const other = target === "en-GB" ? "en-US" : "en-GB";
  const hasText = (locale: string) =>
    variants.some(
      (row) =>
        row.locale === locale &&
        ("content" in row ? row.content.text : row.text).trim()
    );
  return !hasText(target) && hasText(other) ? other : target;
}

export function exampleLevelContext(
  rows: NextSentenceVariant[],
  reading: string,
  meaning?: string
) {
  const ceiling = sentenceLevels.indexOf(reading);
  const available = sentenceLevels.filter((level) =>
    rows.some((row) => row.level === level)
  );
  const readable = available.filter(
    (level) => sentenceLevels.indexOf(level) <= ceiling
  );
  const nearest = (levels: string[], to: number) =>
    [...levels].sort(
      (a, b) =>
        Math.abs(sentenceLevels.indexOf(a) - to) -
          Math.abs(sentenceLevels.indexOf(b) - to) ||
        sentenceLevels.indexOf(a) - sentenceLevels.indexOf(b)
    )[0];
  const selectable = readable.length
    ? readable
    : available.length
      ? [nearest(available, ceiling)!]
      : [];
  return {
    available,
    selectable,
    fallback: !readable.length && !!available.length,
    preferred: nearest(selectable, sentenceLevels.indexOf(meaning ?? reading))
  };
}
export function randomTranslation(
  rows: NextSentenceTranslation[],
  random = Math.random
) {
  return rows.length
    ? rows[Math.min(rows.length - 1, Math.floor(random() * rows.length))]
    : undefined;
}
export function nextTranslation(
  rows: NextSentenceTranslation[],
  current: string | undefined,
  seen: string[],
  clicks: number,
  reading: string,
  random = Math.random
) {
  const other = rows.filter((row) => row.id !== current);
  if (!other.length)
    return {
      row: rows.find((row) => row.id === current),
      seen,
      missing: undefined
    };
  const preferred: TranslationFreedomBand | undefined =
    clicks === 0
      ? sentenceLevels.indexOf(reading) >= sentenceLevels.indexOf("B1")
        ? "transcreation"
        : "metaphrase"
      : undefined;
  const group = preferred
    ? other.filter((row) => matchesTranslationBand(row, preferred))
    : [];
  let unseen = other.filter((row) => !seen.includes(row.id));
  const restart = !group.length && !unseen.length;
  if (restart) unseen = other;
  const row = randomTranslation(group.length ? group : unseen, random)!;
  return {
    row,
    seen: [...(restart ? (current ? [current] : []) : seen), row.id],
    missing:
      preferred && !rows.some((row) => matchesTranslationBand(row, preferred))
        ? preferred
        : undefined
  };
}
