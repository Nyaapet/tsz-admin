import type { NextSentenceQuery } from "@nyaapet/tsz-frontend-core/types";

export interface NextSentenceReferencingEntry {
  sentence_id: string;
  entry_id: string;
  headword: string;
  kind: "word" | "phrase";
  medium_locale: "zh-Hans" | "zh-Hant";
}

export interface NextSentenceReferencingEntries {
  items: NextSentenceReferencingEntry[];
}

export type NextSentenceReferencingEntryQuery = NextSentenceQuery & {
  referencing_entry: string;
};
