import { createContext } from "react";
import type { NextAgentSection, NextDraft } from "@tsz/types";

const meaningGenerationSections = [
  "senses",
  "definitions",
  "examples",
  "translations",
  "equivalents",
  "relations"
] as const;
export type MeaningGenerationSection =
  (typeof meaningGenerationSections)[number];

export function isMeaningGenerationSection(
  section: NextAgentSection | "all"
): section is MeaningGenerationSection {
  return meaningGenerationSections.some((item) => item === section);
}

export interface GenerationTarget {
  section: NextAgentSection | "all";
  /** 只在编辑确认回填时指定，生成请求仍使用当前地区。 */
  shareDefinition?: boolean;
  pos?: string;
  senseId?: string;
  equivalentBatch?: number;
  sentenceId?: string;
  locale?: string;
  label?: string;
  senseLabel?: string;
}

export function isEnglishDefinition({
  section,
  locale
}: Pick<GenerationTarget, "section" | "locale">): boolean {
  return (
    section === "definitions" && (locale === "en-GB" || locale === "en-US")
  );
}

interface GenerationActions {
  openAssistant: () => void;
  generateSection: (target: GenerationTarget) => void;
  available: boolean;
  disabled: boolean;
  sections: NextAgentSection[];
  exampleIds: readonly string[];
}
export const GenerationContext = createContext<GenerationActions | null>(null);
export const GenerationSense = createContext<
  { id: string; label: string } | undefined
>(undefined);

export const builtInDictionary = {
  source: "内置词典",
  label: "entry_ai_source_builtin"
} as const;

export const dictionaries = [
  { source: "有道", label: "entry_ai_source_youdao" },
  { source: "Oxford Learner’s Dictionaries", label: "entry_ai_source_oxford" },
  { source: "Merriam-Webster", label: "entry_ai_source_merriam" },
  { source: "Cambridge Dictionary", label: "entry_ai_source_cambridge" }
] as const;

export const externalDictionaries: ReadonlySet<string> = new Set(
  dictionaries.map(({ source }) => source)
);

export const equivalentBatchSize = 24;

export function equivalentRows(
  draft: NextDraft,
  senseId: string,
  medium: string
) {
  return (
    draft.senses.find(({ id }) => id === senseId)?.equivalents ?? []
  ).filter(
    ({ locale, text }) =>
      locale === medium &&
      text.trim() &&
      [...text.trim()].length <= 200 &&
      !/\p{Cc}/u.test(text)
  );
}

export function equivalentWords(
  draft: NextDraft,
  senseId: string,
  medium: string
) {
  return equivalentRows(draft, senseId, medium).map(({ text }) => text.trim());
}

export function equivalentBatch<T>(words: T[], batch = 0) {
  const offset = batch * equivalentBatchSize;
  return words.slice(offset, offset + equivalentBatchSize);
}
