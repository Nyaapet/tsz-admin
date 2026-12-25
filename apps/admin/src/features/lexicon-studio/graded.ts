import { CEFR_LEVELS } from "@tsz/shared";
import irregular from "english-verbs-irregular/dist/verbs.json";
import doubled from "english-verbs-irregular/resources/consonantDoubled.json";
import type { EnglishVerbsIrregular } from "english-verbs-irregular";
import { z } from "zod";

export const levels = CEFR_LEVELS;
const text = z.string().trim().min(1);
const example = z.strictObject({
  level: z.enum(levels).optional(),
  id: text,
  ref: text,
  scene: text,
  en: text,
  zh: text
});
const meaning = z.strictObject({
  level: z.enum(levels).optional(),
  id: text,
  kind: z.enum(["core", "derived"]),
  zh: text,
  definitions: z.partialRecord(z.enum(levels), z.string()),
  examples: z.array(example)
});
const group = z.preprocess(
  (value) => {
    if (
      !value ||
      typeof value !== "object" ||
      !("senses" in value) ||
      "meanings" in value
    )
      return value;
    const { senses, ...rest } = value;
    return { ...rest, meanings: senses };
  },
  z.strictObject({
    id: text,
    pos: text,
    zh: text,
    en: text,
    pending: z.array(text).optional(),
    meanings: z.array(meaning)
  })
);
const entry = z.strictObject({
  word: text,
  groups: z.array(group).min(1),
  pending: z.array(text)
});
export type GradedEntry = z.infer<typeof entry>;
type Issue = {
  code:
    | "missingRating"
    | "badFormat"
    | "wordMismatch"
    | "missingPos"
    | "missingCore"
    | "missingLevel"
    | "repeatLevel"
    | "wordLeak"
    | "duplicateId"
    | "missingExample"
    | "badRef"
    | "duplicateExample"
    | "duplicateMeaning"
    | "noTarget";
  at: string;
};
const posNames = [
  ["名词", "noun"],
  ["形容词", "adjective"],
  ["动词", "verb"],
  ["副词", "adverb"]
] as const;

export function gradedRequest(rules: string, question: string) {
  const combined = rules + "\n" + question;
  return (
    /(?:六|6)\s*(?:个|個)?\s*(?:级|級|档|檔|等级|等級)|A1[\s\S]*?C2|(?:分级|分級)(?:英文)?(?:释义|釋義)|six (?:CEFR )?levels/i.test(
      combined
    ) && /释义|釋義|定义|定義|definitions?|词义|詞義/i.test(combined)
  );
}

function norm(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function targetWord(input: string) {
  const q = input.replace(/[‘’]/gu, "'");
  const quoted = q.match(
    /(?:单词|單詞|词头为|詞頭為|target_word\s*[:=])\s*[「“"'`]([a-z][a-z' -]{0,199})[」”"'`]/i
  );
  if (quoted?.[1]) return norm(quoted[1]);
  const match = q.match(
    /(?:单词|單詞|词头为|詞頭為|target_word\s*[:=])\s*[`「“‘"']?([a-z][\w'-]*)/i
  );
  if (match?.[1]) return norm(match[1]);
  if (/^[a-z][a-z'-]*$/i.test(q.trim())) return norm(q);
  return "";
}
// Word boundaries matter: a target such as "art" must not match "party".
// Inflections are lexical checks only; meaning and CEFR still need editorial review.
function formsOf(word: string, parts: string[]) {
  const base = norm(word);
  const forms = new Set([base]);
  const verbs: EnglishVerbsIrregular = irregular;
  const stem = base.replace(/e$/, "");
  if (parts.includes("noun") || parts.includes("verb")) {
    forms.add(
      /[^aeiou]y$/.test(base)
        ? base.slice(0, -1) + "ies"
        : base + (/(s|x|z|ch|sh)$/.test(base) ? "es" : "s")
    );
  }
  const doubles =
    doubled.includes(base) || /^[^aeiou]*[aeiou][bdgmnprt]$/.test(base);
  const doubledStem = doubles ? base + base.slice(-1) : base;
  if (parts.includes("verb") || Object.hasOwn(verbs, base)) {
    if (Object.hasOwn(verbs, base))
      for (const v of verbs[base]!.flat()) forms.add(norm(v));
    else
      forms.add(
        /[^aeiou]y$/.test(base)
          ? base.slice(0, -1) + "ied"
          : base + (/e$/.test(base) ? "d" : "ed")
      );
    forms.add(
      (/ie$/.test(base)
        ? base.slice(0, -2) + "y"
        : /[^e]e$/.test(base)
          ? stem
          : doubledStem) + "ing"
    );
    if (base === "be")
      for (const v of ["am", "is", "are", "being"]) forms.add(v);
    if (base === "have") forms.add("has");
    if (base === "do" || base === "go") forms.add(base + "es");
  }
  if (parts.includes("adjective")) {
    const root = /[^aeiou]y$/.test(base)
      ? base.slice(0, -1) + "i"
      : base.endsWith("e")
        ? stem
        : doubledStem;
    forms.add(root + "er");
    forms.add(root + "est");
  }
  return [...forms].filter(Boolean);
}
export function wordGuard(question: string) {
  const word = targetWord(question);
  if (!word || word.length > 200) return;
  const forms = word.includes(" ")
    ? [word]
    : formsOf(
        word,
        /形容[词詞]|adjective/i.test(question)
          ? ["noun", "adjective", "verb"]
          : ["noun", "verb"]
      );
  return (
    "自动校验提示（只针对本轮英文释义）：definitions 内任何位置不得出现以下独立单词或词组（不分大小写）：" +
    forms.join(", ") +
    "。每条需改写至完全避开，目标词与词形只放在例句等其他字段。"
  );
}
function includesForm(forms: string[]) {
  return (text: string) => {
    const full = " " + norm(text) + " ";
    return [...forms].some((form) => form && full.includes(" " + form + " "));
  };
}
export function auditPreview(raw: string, question: string) {
  const issues: Issue[] = [];
  const problem = (code: Issue["code"], at: string) =>
    issues.push({ code, at });
  const counts = { groups: 0, meanings: 0, definitions: 0, examples: 0 };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    /* malformed responses are displayed read-only */
  }
  const parsed = entry.safeParse(json);
  let data: GradedEntry | undefined;
  if (!parsed.success) {
    for (const item of parsed.error.issues.slice(0, 8))
      problem("badFormat", item.path.join(".") || "JSON");
  } else {
    data = parsed.data;
    // Some providers place editorial notes on the relevant group.
    // Surface these alongside top-level notes, without relaxing unknown fields.
    data.pending = [
      ...data.pending,
      ...data.groups.flatMap((g) =>
        (g.pending ?? []).map((note) => g.id + " · " + note)
      )
    ];
    const hasTarget = includesForm(
      formsOf(
        data.word,
        data.groups.map((g) => norm(g.pos))
      )
    );
    const target = targetWord(question);
    if (target && target !== norm(data.word)) problem("wordMismatch", target);
    const requested = question
      .replace(/形容詞/g, "形容词")
      .replace(/名詞/g, "名词")
      .replace(/動詞/g, "动词")
      .replace(/副詞/g, "副词");
    for (const [name, pos] of posNames) {
      if (
        (requested.includes(name) ||
          new RegExp("\\b" + pos + "s?\\b", "i").test(requested)) &&
        !data.groups.some((g) => norm(g.pos) === pos)
      )
        problem("missingPos", pos);
    }
    const ids = new Set<string>(),
      examples = new Set<string>(),
      meanings = new Set<string>();
    function register(id: string) {
      if (ids.has(id)) problem("duplicateId", id);
      ids.add(id);
    }
    for (const g of data.groups) {
      counts.groups++;
      register(g.id);
      if (!g.meanings.some((s) => s.kind === "core"))
        problem("missingCore", g.id);
      for (const s of g.meanings) {
        counts.meanings++;
        if (!s.level) problem("missingRating", s.id);
        register(s.id);
        const meaningKey = norm(g.pos) + "|" + norm(s.zh);
        if (meanings.has(meaningKey)) problem("duplicateMeaning", s.id);
        meanings.add(meaningKey);
        const definitions = new Set<string>();
        for (const level of levels) {
          if (level === "Pre-A1" && s.definitions[level] === undefined)
            continue;
          const at = s.id + " · " + level;
          const def = s.definitions[level] ?? "";
          const normalized = norm(def);
          if (!normalized) {
            problem("missingLevel", at);
            continue;
          }
          counts.definitions++;
          if (hasTarget(def)) problem("wordLeak", at);
          if (definitions.has(normalized)) problem("repeatLevel", at);
          definitions.add(normalized);
        }
        if (!s.examples.length) problem("missingExample", s.id);
        for (const ex of s.examples) {
          counts.examples++;
          if (!ex.level) problem("missingRating", ex.id);
          register(ex.id);
          if (!hasTarget(ex.en)) problem("noTarget", ex.id);
          if (ex.ref !== s.id) problem("badRef", ex.id);
          const normalized = norm(ex.en);
          if (examples.has(normalized)) problem("duplicateExample", ex.id);
          examples.add(normalized);
        }
      }
    }
  }
  return { valid: issues.length === 0, counts, issues, data };
}

export function previewText(raw: string, question: string) {
  const { data } = auditPreview(raw, question);
  if (!data) return raw;
  const lines = [data.word];
  for (const group of data.groups) {
    lines.push([group.id, group.pos, group.zh, group.en].join(" · "));
    for (const s of group.meanings) {
      lines.push([s.id, s.kind, s.zh, s.level ?? "—"].join(" · "));
      for (const level of levels)
        if (level !== "Pre-A1" || s.definitions[level])
          lines.push(level + " " + (s.definitions[level] || "—"));
      for (const e of s.examples)
        lines.push(
          e.id + " → " + e.ref + " · " + e.scene + " · " + (e.level ?? "—"),
          e.en,
          e.zh
        );
    }
  }
  return [...lines, ...data.pending].join("\n");
}
