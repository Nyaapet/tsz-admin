import type {
  NextAgentDefinition,
  NextDefinition,
  NextDraft,
  PartOfSpeechCatalogResponse
} from "@tsz/types";
import { CEFR_LEVELS } from "@/features/dictionary/labels";
import { defaultDefinitionGrammar, grammarText } from "./model";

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
  grammarLocale: string,
  catalog?: PartOfSpeechCatalogResponse
) {
  const sense = draft.senses.find(({ id }) => id === senseId);
  if (
    !sense ||
    sense.definitions.some(
      (row) =>
        (row.locale === locale ||
          (locale.startsWith("en-") && row.locale === "en")) &&
        (row.text.trim() || row.grammar_structure_id || row.grammar_unbound)
    )
  )
    return undefined;

  const grammar = defaultDefinitionGrammar(
    draft.grammar_structures,
    sense,
    catalog
  );
  return grammar && grammarText(grammar, grammarLocale).trim();
}
