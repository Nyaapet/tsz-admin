import type {
  NextSentenceList,
  NextSentenceReferencingEntries,
  NextSentenceReferencingEntryQuery
} from "@tsz/types";
import type { HttpClient } from "./http";

export function getSentenceReferencingEntries(
  http: HttpClient,
  sentenceIds: readonly string[]
) {
  const query = new URLSearchParams({ sentence_ids: sentenceIds.join(",") });
  return http.get<NextSentenceReferencingEntries>(
    `/lexicon-next/sentence-referencing-entries?${query}`
  );
}

export function getSentencesByReferencingEntry(
  http: HttpClient,
  query: NextSentenceReferencingEntryQuery
) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined) params.set(name, String(value));
  }
  return http.get<NextSentenceList>(
    `/lexicon-next/sentences/by-referencing-entry?${params}`
  );
}
