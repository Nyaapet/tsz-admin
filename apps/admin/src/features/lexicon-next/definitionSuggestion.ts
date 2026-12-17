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

export function findDefinitionFillIndex(
  rows: NextDefinition[],
  locale: string
) {
  // A regional definition also inherits the common English row.
  const hasText = rows.some(
    (row) =>
      (row.locale === locale ||
        (locale.startsWith("en-") && row.locale === "en")) &&
      row.text.trim()
  );
  if (hasText) return null;
  return rows.findIndex(
    (row) =>
      row.locale === locale && !row.content?.text && !row.audio_assets?.length
  );
}

export function recommendDefinitionGrammar(
  draft: NextDraft,
  senseId: string | undefined,
  locale: string,
  grammarLocale: string,
  catalog?: PartOfSpeechCatalogResponse
) {
  const sense = draft.senses.find(({ id }) => id === senseId);
  if (!sense) return undefined;
  const index = findDefinitionFillIndex(sense.definitions, locale);
  if (index === null) return undefined;
  const row = sense.definitions[index];
  if (row?.grammar_structure_id || row?.grammar_unbound) return undefined;

  const grammar = defaultDefinitionGrammar(
    draft.grammar_structures,
    sense,
    catalog
  );
  return grammar && grammarText(grammar, grammarLocale).trim();
}
