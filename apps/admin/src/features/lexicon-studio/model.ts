import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import { z } from "zod";

export const sections = [
  "all",
  "forms",
  "meanings",
  "groups",
  "grammar",
  "definitions",
  "equivalents",
  "relations",
  "dialect",
  "examples",
  "translations"
] as const;
// Studio documents are opaque JSON strings. Keep their version 1/2 section
// values readable by previous editors, including nested version references.
const section = z.preprocess(
  (value) => (value === "senses" ? "meanings" : value),
  z.enum(sections)
);
export function stringifyStudioDocument(value: unknown) {
  return JSON.stringify(value, (key, item: unknown) =>
    key === "section" && item === "meanings" ? "senses" : item
  );
}
const reference = z.strictObject({
  name: z.string().trim().min(1).max(160),
  text: z.string().trim().min(1).max(12000)
});
const oldTurn = z.strictObject({
  question: z.string().min(1).max(4000),
  answer: z.string(),
  sources: z.array(z.string()),
  images: z
    .array(
      z.strictObject({
        id: z.string().uuid(),
        name: z.string().min(1).max(160)
      })
    )
    .max(8)
    .optional(),
  mode: z.enum(["chat", "preview", "template"]),
  status: z.enum(["done", "stopped", "failed"]),
  error: z
    .enum([
      "rateLimited",
      "invalidRequest",
      "outputLimit",
      "answerTooLong",
      "generationTimeout",
      "contextLimit",
      "incomplete",
      "providerFailed",
      "invalidOutput",
      "resultUnknown",
      "invalidPreview"
    ])
    .optional(),
  context: z
    .strictObject({
      type: z.literal("context"),
      input_tokens: z.number().int().nonnegative(),
      sent_tokens: z.number().int().nonnegative(),
      compressed: z.boolean()
    })
    .optional(),
  remember: z.boolean().optional(),
  graded: z.boolean().optional(),
  referenceHash: z.string().optional(),
  rating: z.enum(["good", "bad"]).optional(),
  rules: z.string().max(4000).optional()
});
const oldThread = z.strictObject({
  id: z.string().min(1),
  title: z.string().max(100),
  rules: z.string().max(4000),
  section,
  name: z.string().max(80),
  references: z.array(reference).max(8),
  graded: z.boolean().optional(),
  turns: z.array(oldTurn)
});
const oldTemplate = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  section,
  text: z.string().min(1).max(4000),
  version: z.number().int().positive()
});
const legacy = z.strictObject({
  format: z.literal(1),
  threads: z.array(oldThread),
  templates: z.array(oldTemplate),
  library: z.array(reference)
});
const versionRef = oldTemplate
  .omit({ text: true })
  .extend({ seriesId: z.string().min(1) });
const template = oldTemplate.extend({
  seriesId: z.string().min(1).optional(),
  highest: z.number().int().positive().optional()
});
const turn = oldTurn.extend({
  scope: z.enum(["history", "fixed", "exclude"]).optional(),
  instruction: z.string().trim().min(1).max(4000).optional(),
  draftId: z.string().min(1).optional(),
  runId: z.string().min(1).optional(),
  versionRef: versionRef.optional()
});
const thread = oldThread.extend({
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  parent: z
    .strictObject({
      id: z.string().min(1),
      count: z.number().int().nonnegative()
    })
    .optional(),
  draftId: z.string().min(1).optional(),
  origin: versionRef.optional(),
  turns: z.array(turn)
});
const schema = legacy.extend({
  format: z.literal(2),
  threads: z.array(thread),
  templates: z.array(template)
});
export type VersionRef = z.infer<typeof versionRef>;
export type Studio = Omit<z.infer<typeof schema>, "format"> & { format: 1 | 2 };
export type Turn = z.infer<typeof turn>;
export type Template = z.infer<typeof template>;
export type Thread = z.infer<typeof thread>;
export type Reference = z.infer<typeof reference>;

export function freshThread(): Thread {
  return {
    id: newWordNodeId(),
    title: "",
    rules: "",
    section: "all",
    name: "",
    references: [],
    turns: []
  };
}
export function encode(data: Studio) {
  const doc = stringifyStudioDocument(
    data.format === 1 ? legacy.parse(data) : schema.parse(data)
  );
  if (new TextEncoder().encode(doc).byteLength > 32 * 1024 * 1024)
    throw new RangeError("document");
  return doc;
}
export function decode(doc: string): Studio {
  if (!doc) return { format: 1, threads: [], templates: [], library: [] };
  const parsed = JSON.parse(doc);
  const data: Studio =
    parsed?.format === 1 ? legacy.parse(parsed) : schema.parse(parsed);
  for (const rows of [data.threads, data.templates]) {
    if (new Set(rows.map((r) => r.id)).size !== rows.length)
      throw new Error("duplicate id");
  }
  return data;
}
const legacyTurnFields = oldTurn.strip();
const legacyThreadFields = oldThread.strip();
const legacyTemplateFields = oldTemplate.strip();
export function legacyCopy(data: Studio): Studio {
  return legacy.parse({
    format: 1,
    library: data.library,
    templates: data.templates.map((v) => legacyTemplateFields.parse(v)),
    threads: data.threads.map((c) =>
      legacyThreadFields.parse({
        ...c,
        turns: c.turns.map((r) => {
          // A previous reader must not send the entire original question for an edited excerpt.
          const remember =
            r.scope === undefined
              ? r.remember
              : r.scope === "fixed"
                ? !r.instruction || r.instruction === r.question
                : r.scope === "history"
                  ? undefined
                  : false;
          return legacyTurnFields.parse({ ...r, remember });
        })
      })
    )
  });
}
export function scopeOf(r: Turn): NonNullable<Turn["scope"]> {
  return (
    r.scope ??
    (r.remember === true
      ? "fixed"
      : r.remember === false || r.status !== "done" || r.mode === "preview"
        ? "exclude"
        : "history")
  );
}
export function fixedRequirements(c: Thread) {
  return [
    ...new Set(
      c.turns
        .filter((r) => scopeOf(r) === "fixed")
        .map((r) => r.instruction ?? r.question)
    )
  ];
}
export function studioContext(c: Thread, independent: boolean) {
  return {
    requirements: fixedRequirements(c),
    history: independent
      ? []
      : history({
          ...c,
          turns: c.turns.filter((r) => scopeOf(r) === "history")
        })
  };
}
export function history(current: Thread, batch = false) {
  return current.turns
    .filter(
      (t) =>
        t.status === "done" &&
        (t.scope ? t.scope === "history" : t.remember !== false) &&
        (!batch || t.mode !== "preview")
    )
    .flatMap((t) => [
      { role: "user" as const, content: t.question },
      {
        role: "assistant" as const,
        content: t.answer
      }
    ]);
}
export function remembered(turn: Turn) {
  return turn.scope
    ? turn.scope === "fixed"
    : (turn.remember ?? turn.mode !== "preview");
}
export function requirements(thread: Thread) {
  return thread.turns.filter(remembered).map((t) => t.question);
}
export function memoryOverflow(items: string[]) {
  return (
    items.length > 4096 ||
    items.reduce((sum, q) => sum + Array.from(q).length, 0) > 1_048_576
  );
}
export function baseName(name: string) {
  return name.trim().replace(/\s+v[0-9]+$/i, "");
}
export function templateLabel(name: string, version: number) {
  return baseName(name) + " V" + version;
}
export function addVersion(
  templates: Template[],
  name: string,
  scope: Template["section"],
  text: string
) {
  const version =
    1 +
    templates.reduce(
      (latest, v) =>
        v.name === name.trim() && v.section === scope
          ? Math.max(v.version, latest)
          : latest,
      0
    );
  const next = template.parse({
    id: newWordNodeId(),
    version,
    section: scope,
    name: name.trim(),
    text: text.trim()
  });
  return [next, ...templates];
}
export function effectiveRules(selected: Template[], note: string) {
  return [
    ...selected.map((v) =>
      v.section === "all" ? v.text : "[" + v.section + "] " + v.text
    ),
    note.trim()
  ]
    .filter(Boolean)
    .join("\n\n");
}
export function words(input: string) {
  const entries = [
    ...new Set(
      input
        .split(/[,，;；\n]/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ];
  if (
    !entries.length ||
    entries.length > 10 ||
    entries.some((s) => s.length > 200)
  )
    throw new RangeError("words");
  return entries;
}
export function accepts(list: Reference[]) {
  return (
    list.length <= 8 &&
    list.reduce((n, r) => n + r.text.length, 0) <= 24000 &&
    list.every((r) => reference.safeParse(r).success)
  );
}

export function decodeThread(document: string): Thread {
  return thread.parse(JSON.parse(document));
}
export function encodeThread(value: Thread) {
  return stringifyStudioDocument(thread.parse(value));
}
