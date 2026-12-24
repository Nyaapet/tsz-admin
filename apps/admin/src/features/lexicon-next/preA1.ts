import { createContext, useContext } from "react";
import { CEFR_LEVELS } from "@tsz/shared";
import type { NextCapabilities, NextEntry } from "@tsz/types";

export const PreA1Context = createContext<
  Pick<NextCapabilities, "pre_a1_editing" | "pre_a1_publishing"> | undefined
>(undefined);

export function useEditableLevels() {
  const enabled = useContext(PreA1Context)?.pre_a1_editing === true;
  return CEFR_LEVELS.filter((level) => enabled || level !== "Pre-A1");
}

export function hasPreA1(entry: NextEntry) {
  return (
    entry.draft.meanings.some(
      (s) =>
        s.level === "Pre-A1" || s.definitions.some((d) => d.level === "Pre-A1")
    ) ||
    entry.sentence_resources?.some((sentence) =>
      sentence.draft.variants.some((v) => v.level === "Pre-A1")
    ) === true
  );
}
