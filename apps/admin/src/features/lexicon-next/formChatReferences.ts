import { HttpError } from "@tsz/api-client";
import type { NextAgentSource, NextDictionarySource } from "@tsz/types";
import { builtInDictionary, dictionaries } from "./generationContext";

export type QueryDictionary = (
  source: NextDictionarySource,
  signal: AbortSignal
) => Promise<NextAgentSource>;
export const formDictionaries = [...dictionaries, builtInDictionary];

export function foundReferences(sources: NextAgentSource[] = []) {
  return sources.filter(
    (item) =>
      item.status === "found" &&
      item.excerpt.trim() &&
      formDictionaries.some((d) => d.source === item.source)
  );
}

// A discussion without a generation run needs just one usable reference.
// Stop at the first match, and never retry stale entries or authorization errors.
export async function queryDictionary(
  query: QueryDictionary,
  signal: AbortSignal
) {
  let failure: Error | undefined;
  let noMatch = false;
  for (const source of [
    "Oxford Learner’s Dictionaries",
    "Cambridge Dictionary",
    "Merriam-Webster",
    "有道"
  ] as const) {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    try {
      const row = await query(source, signal);
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      if (row.source === source && foundReferences([row]).length) return [row];
      if (row.status === "no_match") noMatch = true;
      if (row.status === "unavailable")
        failure = new Error("dictionary_unavailable");
    } catch (error) {
      if (signal.aborted || !(error instanceof HttpError) || error.status < 500)
        throw error;
      failure = error;
    }
  }
  if (failure && !noMatch) throw failure;
  return [];
}

export function dictionaryExcerpts(rows: NextAgentSource[]) {
  // Reserve the other 12,000 characters for the entry and its working copy.
  if (!rows.length) return [];
  const limit = Math.floor(12000 / rows.length);
  return rows.map((row) => ({
    name: row.source,
    text: Array.from(row.excerpt.trim()).slice(0, limit).join("")
  }));
}
