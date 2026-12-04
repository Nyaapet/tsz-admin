const LEGACY_GRAMMAR_LEVEL = "strong";

/** 把任意来源的 level 归一到三分类之一，历史 "strong" 落到核心词。 */
export function normalizeGrammarLevel(raw: unknown): string | undefined {
  const level = String(raw ?? "");
  if (!level) return undefined;
  return level === LEGACY_GRAMMAR_LEVEL ? "core" : level;
}
