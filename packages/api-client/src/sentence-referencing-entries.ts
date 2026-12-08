import type { NextSentenceReferencingEntries } from "@tsz/types";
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
