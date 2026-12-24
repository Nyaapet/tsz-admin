import { expandFormContents, regionalVariants } from "@tsz/shared";
import type {
  NextDraft,
  NextAgentSource,
  NextStudioChatInput
} from "@tsz/types";
import { clipStudioText } from "../lexicon-studio/text";
import { dictionaryExcerpts } from "./formChatReferences";
import type { Reference, Turn } from "../lexicon-studio/model";
import { command, planRequest } from "../lexicon-studio/studioAgent";

export type ConfiguredExample = {
  id: string;
  text: string;
  level: string;
  translation: string;
};

// Only readable content belongs in a chat. Never send the draft, media, or internal identifiers.
export function entryReference(
  draft: NextDraft,
  target: string,
  medium: string,
  examples: ConfiguredExample[] = []
) {
  const sentences = new Map(examples.map(({ id, ...row }) => [id, row]));
  const forms = draft.form_editor
    ? expandFormContents(draft.form_editor).pos.flatMap((part) =>
        part.forms.map((form) => {
          function readings(side: "uk" | "us") {
            return regionalVariants(form.regional_variants, side).map((v) => ({
              spelling: v.spelling,
              ipa: v.pronunciations.map((p) => p.dict_phonetic)
            }));
          }
          return {
            pos: part.pos,
            form_type: form.form_type,
            uk: readings("uk"),
            us: readings("us")
          };
        })
      )
    : draft.forms.map(({ locale, text }) => ({ locale, text }));
  const lines = [
    { headword: draft.headword, target, medium },
    ...forms.map((form) => ({ form })),
    ...(draft.grammar_structures ?? []).map((g) => ({
      pos: g.part_of_speech,
      grammar: g.variants.map((v) => ({
        locale: v.locale,
        pattern: v.content.text
      }))
    })),
    ...(draft.meaning_groups ?? []).map(({ name_en, name_zh }) => ({
      group: [name_en, name_zh]
    })),
    ...draft.meanings.map((meaning, index) => ({
      meaning: index + 1,
      pos: meaning.part_of_speech,
      level: meaning.level,
      definitions: meaning.definitions.map(({ locale, text }) => ({
        locale,
        text
      })),
      equivalents: meaning.equivalents.map(({ locale, text }) => ({
        locale,
        text
      })),
      relations: meaning.relations?.map((r) => ({
        kind: r.relation,
        word: r.pending_target_headword,
        gloss: r.pending_target_gloss
      })),
      examples: meaning.sentence_ids?.flatMap((id) => sentences.get(id) ?? [])
    }))
  ];
  const text = lines.map((row) => JSON.stringify(row)).join("\n");
  return text.length <= 12000
    ? text
    : clipStudioText(text, 11980) + "\n…（其余内容已省略）";
}

export const entrySkills = ["chat", "template", "preview"] as const;

// Chat commands never start a generation run.
export function entryPrompt(value: string, mode: Turn["mode"]) {
  const text = value.trim();
  const explicit = command(text);
  const action = entrySkills.find((key) => key === explicit);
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

export function entryInput(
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
