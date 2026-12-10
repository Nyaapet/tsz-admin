import type {
  NextAgentDefinition,
  NextDefinition,
  NextDraft,
  PartOfSpeechCatalogResponse
} from "@tsz/types";
import { CEFR_LEVELS } from "@/features/dictionary/labels";
import { grammarMatchesSense, grammarText } from "./model";

export function englishDefinitionSuggestion(
  row: NextAgentDefinition
): Partial<Pick<NextDefinition, "level" | "style">> {
  // Older shared client versions only expose text and do not request suggestions.
  const candidateLevel = "english_level" in row ? row.english_level : undefined;
  const level = CEFR_LEVELS.find((value) => value === candidateLevel);
  const style = "english_style" in row ? row.english_style : undefined;
  return {
    ...(level && { level }),
    ...((style === "definition" || style === "sentence") && { style })
  };
}

export function recommendDefinitionGrammar(
  draft: NextDraft,
  senseId: string | undefined,
  locale: string,
  catalog?: PartOfSpeechCatalogResponse
) {
  const sense = draft.senses.find(({ id }) => id === senseId);
  if (
    !sense?.sub_pos ||
    sense.definitions.some(
      (row) =>
        (row.locale === locale || row.locale === "en") &&
        (row.text.trim() || row.grammar_structure_id || row.grammar_unbound)
    )
  )
    return undefined;

  let match: { id: string; text: string } | undefined;
  for (const grammar of draft.grammar_structures ?? []) {
    if (!grammarMatchesSense(grammar, sense, catalog)) continue;
    const text = grammarText(grammar, locale).trim();
    if (!text) continue;
    if (match) return undefined;
    match = { id: grammar.id, text };
  }
  return match;
}
