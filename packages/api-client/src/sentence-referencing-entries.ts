import {
  ClientResponseError,
  validateRuntimeSchema
} from "@nyaapet/tsz-frontend-core/api-client";
import type {
  NextSentenceList,
  NextSentenceReferencingEntries,
  NextSentenceQuery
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
  entryId: string,
  query: NextSentenceQuery
) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined) params.set(name, String(value));
  }
  return http
    .get<unknown>(
      `/lexicon-next/sentences/by-referencing-entry/${encodeURIComponent(entryId)}?${params}`
    )
    .then((result) => {
      if (!validateRuntimeSchema("NextSentenceList", result).valid) {
        throw new ClientResponseError("智能词库列表响应不符合接口契约");
      }
      return result as NextSentenceList;
    });
}
