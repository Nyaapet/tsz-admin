import type { NextEntry } from "@tsz/types";
import type { RelatedWordChoice } from "@/features/dictionary/relatedSuggestions";
import { draftForms } from "./model";

export function entryMeaningChoice(
  entry: NextEntry,
  target: string,
  medium: string
): RelatedWordChoice {
  const forms = draftForms(entry.draft);
  const headword =
    forms.find((row) => row.locale === target)?.text ||
    forms.find((row) => row.locale === "en")?.text ||
    entry.draft.headword;
  const meanings = entry.draft.meanings.map((meaning) => ({
    meaning_id: meaning.id,
    gloss:
      meaning.definitions.find((row) => row.locale === medium)?.text ||
      meaning.equivalents.find((row) => row.locale === medium)?.text ||
      "",
    status: "draft" as const
  }));
  return {
    word_id: entry.id,
    headword,
    matchedHeadword: headword,
    status: "draft",
    meanings,
    meaningCount: meanings.length,
    preview: meanings
      .map((meaning) => meaning.gloss)
      .filter(Boolean)
      .join("；")
  };
}
