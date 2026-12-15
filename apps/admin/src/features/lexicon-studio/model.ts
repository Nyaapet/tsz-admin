import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import { z } from "zod";

export const sections = [
  "all",
  "forms",
  "senses",
  "groups",
  "grammar",
  "definitions",
  "equivalents",
  "relations",
  "dialect",
  "examples",
  "translations"
] as const;
const section = z.enum(sections);
const reference = z.strictObject({
  name: z.string().trim().min(1).max(160),
  text: z.string().trim().min(1).max(12000)
});
const turn = z.strictObject({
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
const thread = z.strictObject({
  id: z.string().min(1),
  title: z.string().max(100),
  rules: z.string().max(4000),
  section,
  name: z.string().max(80),
  references: z.array(reference).max(8),
  graded: z.boolean().optional(),
  turns: z.array(turn)
});
const template = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  section,
  text: z.string().min(1).max(4000),
  version: z.number().int().positive()
});
const schema = z.strictObject({
  format: z.literal(1),
  threads: z.array(thread),
  templates: z.array(template),
  library: z.array(reference)
});
export type Studio = z.infer<typeof schema>;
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
  const doc = JSON.stringify(schema.parse(data));
  if (new TextEncoder().encode(doc).byteLength > 32 * 1024 * 1024)
    throw new RangeError("document");
  return doc;
}
export function decode(doc: string): Studio {
  return doc
    ? schema.parse(JSON.parse(doc))
    : { format: 1, threads: [], templates: [], library: [] };
}
export function history(current: Thread, batch = false) {
  return current.turns
    .filter(
      (t) =>
        t.status === "done" &&
        t.remember !== false &&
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
  return turn.remember ?? turn.mode !== "preview";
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
