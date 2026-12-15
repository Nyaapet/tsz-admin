import { expandFormContents, regionalVariants } from "@tsz/shared";
import type {
  AssistantCandidatePos,
  NextAgentProposals,
  NextDraft,
  NextAgentSource,
  NextStudioChatInput
} from "@tsz/types";
import {
  equivalentBatch,
  equivalentWords,
  type GenerationTarget
} from "./generationContext";
import type { ConfiguredExample } from "./useExampleReview";
import { generationSenses } from "./generatedDraft";
import { preferredLocaleRows } from "./model";
import { clipStudioText } from "../lexicon-studio/text";
import { dictionaryExcerpts } from "./formChatReferences";
import type { Reference, Turn } from "../lexicon-studio/model";
import { command, planRequest } from "../lexicon-studio/studioAgent";

// Keep unrelated senses, audio assets and internal IDs out of the conversation.
export function formReference(
  draft: NextDraft,
  target: string,
  candidates?: AssistantCandidatePos[]
) {
  const lines = [JSON.stringify({ headword: draft.headword, target })];
  if (draft.form_editor) {
    for (const part of expandFormContents(draft.form_editor).pos) {
      for (const form of part.forms) {
        function readings(side: "uk" | "us") {
          return regionalVariants(form.regional_variants, side).map((v) => ({
            spelling: v.spelling,
            ipa: v.pronunciations.map((p) => p.dict_phonetic)
          }));
        }
        lines.push(
          JSON.stringify({
            draft: part.pos,
            form_type: form.form_type,
            uk: readings("uk"),
            us: readings("us")
          })
        );
      }
    }
  }
  for (const group of candidates ?? []) {
    for (const { form_type, uk, us } of group.forms) {
      lines.push(JSON.stringify({ candidate: group.pos, form_type, uk, us }));
    }
  }
  const text = lines.join("\n");
  return text.length <= 12000
    ? text
    : text.slice(0, 11980).replace(/\n[^\n]*$/, "") + "\n…（其余词形已省略）";
}

export interface SectionContext {
  binding: GenerationTarget;
  draft: NextDraft;
  target: string;
  medium: string;
  examples: { id: string; text: string }[];
  configuredExamples: ConfiguredExample[];
  sectionCandidates?: Partial<NextAgentProposals>;
}

// Only project text the editor needs to discuss. In particular, never serialize
// a sentence resource, a relation target, a media asset or an entire draft.
export function sectionReference({
  binding,
  draft,
  target,
  medium,
  examples,
  configuredExamples,
  sectionCandidates: rows
}: SectionContext) {
  const { section, pos, locale, sentenceId } = binding;
  const senses = generationSenses(draft, medium, binding);
  const lines: unknown[] = [
    { headword: draft.headword, section, target, medium, pos, locale }
  ];
  if (section === "translations") {
    for (const example of examples
      .filter((e) => !sentenceId || sentenceId === e.id)
      .slice(0, 50))
      lines.push({ sentence: example.text });
  } else {
    for (const { id, pos, gloss } of senses) {
      const sense = draft.senses.find((s) => s.id === id)!;
      lines.push({
        pos,
        gloss,
        definitions:
          section === "definitions"
            ? (locale?.startsWith("en-")
                ? preferredLocaleRows(sense.definitions, locale)
                : sense.definitions.filter(
                    (d) => !locale || d.locale === locale
                  )
              ).map(({ locale, text }) => ({ locale, text }))
            : undefined,
        equivalents:
          section === "equivalents"
            ? equivalentBatch(
                equivalentWords(draft, id, medium),
                binding.equivalentBatch
              )
            : undefined,
        relations:
          section === "relations"
            ? sense.relations?.map((r) => ({
                kind: r.relation,
                word: r.pending_target_headword,
                gloss: r.pending_target_gloss
              }))
            : undefined
      });
    }
  }
  if (section === "examples")
    for (const { text, level, translation } of configuredExamples)
      lines.push({ text, level, translation });
  if (section === "grammar")
    for (const grammar of draft.grammar_structures ?? []) {
      if (pos && pos !== grammar.part_of_speech) continue;
      for (const variant of grammar.variants)
        if (variant.locale === target || variant.locale === "en")
          lines.push({ pattern: variant.content.text });
    }
  if (rows && section !== "all") {
    const candidates =
      section === "translations" && sentenceId
        ? rows.translations?.filter(({ example }) => example === 0)
        : section === "relations"
          ? rows.relations?.map(({ kind, word, gloss, score, sense }) => ({
              kind,
              word,
              gloss,
              score,
              sense
            }))
          : section === "equivalents"
            ? rows.equivalents?.map(({ sense, word }) => ({ sense, word }))
            : section === "definitions"
              ? rows.definitions?.map(({ sense, english, explanation }) => ({
                  sense,
                  english: !locale || locale === target ? english : undefined,
                  explanation:
                    !locale || locale === medium ? explanation : undefined
                }))
              : rows[section];
    for (const candidate of candidates ?? []) lines.push({ candidate });
    if (section === "examples")
      for (const translation of rows.translations ?? [])
        lines.push({ translation });
    if (section === "senses")
      for (const { sense, usage } of rows.dialect ?? [])
        lines.push({ sense, usage });
  }
  const text = lines.map((row) => JSON.stringify(row)).join("\n");
  return text.length <= 12000
    ? text
    : clipStudioText(text, 11980) + "\n…（其余内容已省略）";
}

export const sectionSkills = ["chat", "template", "preview"] as const;

// A command can change the conversation mode, never the generation binding.
export function sectionPrompt(value: string, mode: Turn["mode"]) {
  const text = value.trim();
  const explicit = command(text);
  const action = sectionSkills.find((key) => key === explicit);
  if (action) return { mode: action, text: text.replace(/^\/\S+\s*/, "") };
  if (mode === "chat" && text && !text.startsWith("/")) {
    // Keep the editor's current entry as the target, including when a preview
    // has no headword. Never turn a read-only trial into a formal candidate.
    const plan = planRequest(text);
    if (plan.skill === "template") return { mode: "template" as const, text };
    if (
      plan.skill === "preview" ||
      (plan.skill === "clarify" && plan.why === "missingWords")
    )
      return { mode: "preview" as const, text };
  }
  return { mode, text };
}

export function sectionInput(
  request: NextStudioChatInput,
  rules: string,
  context: Reference,
  sources: NextAgentSource[]
): NextStudioChatInput {
  const refs = [context, ...request.references];
  const remaining = 24000 - refs.reduce((total, r) => total + r.text.length, 0);
  const excerpts = dictionaryExcerpts(
    sources.slice(0, 8 - refs.length),
    remaining
  );
  return {
    ...request,
    references: [...refs, ...excerpts],
    ...(rules ? { requirements: [rules, ...(request.requirements ?? [])] } : {})
  };
}
