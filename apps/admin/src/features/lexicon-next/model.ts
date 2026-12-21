import { cefrRank } from "@tsz/shared";
import { toRichTextV2 } from "@tsz/voice-editor/core";
import {
  displayDefinition,
  type DefinitionSpelling
} from "./definitionSpelling";
import {
  defaultLexiconEditorTranslation,
  lexiconLocaleLabel,
  type LexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import { regionalVariants, speechAccentGroup } from "@tsz/shared";
import { commonnessUnits, equivalentKey } from "./equivalents";
import type {
  NextDefinition,
  NextDraft,
  NextDialectSense,
  NextGrammarStructure,
  NextSense,
  NextGrammarIssue,
  PartOfSpeechCatalogResponse,
  FormContentV3,
  NextEntryView,
  NextForm,
  SharedFormsStepContentV3,
  VoiceProfileV3
} from "@tsz/types";

export const localeLabels: Record<string, string> = {
  "en-GB": "英式英语",
  "en-US": "美式英语",
  en: "通用英语",
  "zh-Hans": "简体中文",
  "zh-Hant": "繁体中文"
};

export function hasDefinitionLinks(sense: NextSense) {
  return sense.definitions.some((row) => !!row.associations?.length);
}

export function newGrammarStructure(
  pos: string,
  idFactory: () => string = () => crypto.randomUUID()
): NextGrammarStructure {
  return {
    id: idFactory(),
    part_of_speech: pos,
    variants: ["en-GB", "en-US"].map((locale) => ({
      id: idFactory(),
      locale,
      content: { version: 2, text: "", annotations: [] }
    }))
  };
}

export function normalizeGrammarVariants(draft: NextDraft): NextDraft {
  if (!draft.grammar_structures?.length) return draft;
  let changed = false;
  const grammar_structures = draft.grammar_structures.map((grammar) => {
    const common = grammar.variants.find((variant) => variant.locale === "en");
    if (!common) return grammar;
    changed = true;
    const variants = grammar.variants.filter(
      (variant) => variant.locale !== "en"
    );
    for (const locale of ["en-GB", "en-US"] as const) {
      if (variants.some((variant) => variant.locale === locale)) continue;
      variants.push({
        id: crypto.randomUUID(),
        locale,
        content: structuredClone(common!.content)
      });
    }
    return {
      ...grammar,
      variants
    };
  });
  return changed ? { ...draft, grammar_structures } : draft;
}

function* readingSpellingSettings(content: FormContentV3) {
  for (const variant of regionalVariants(content.regional_variants)) {
    for (const row of variant.pronunciations) {
      for (const side of ["uk", "us"] as const) {
        const speech = row.synthesis?.[side]?.spelling_speech;
        if (speech) yield { speech, side };
      }
    }
  }
}

function repairReadingSpellingProfile(
  profile: VoiceProfileV3,
  side: "uk" | "us"
): VoiceProfileV3 {
  const other = side === "uk" ? "us" : "uk";
  const dubbing = profile.dubbing;
  const opposite = dubbing?.[other];
  if (
    !dubbing ||
    opposite?.mode !== "local" ||
    !opposite.recommendations?.some((entry) => entry.contribution_id) ||
    profile.voices.some(
      (voice) => speechAccentGroup(voice.locale, voice.accent) !== side
    )
  )
    return profile;

  // Older Admin builds could keep the opposite pool's recommendations after
  // discarding its voices. A versioned reference there cannot resolve.
  const recommendations = opposite.recommendations.filter(
    (entry) => !entry.contribution_id
  );
  return {
    ...profile,
    dubbing: {
      ...dubbing,
      [other]: recommendations.length
        ? { ...opposite, recommendations }
        : { mode: "inherit" }
    }
  };
}

export function repairReadingSpellingDraft(draft: NextDraft): NextDraft {
  const editor = draft.form_editor;
  if (!editor) return draft;
  let changed = false;
  const contents = editor.contents.map((content) => {
    for (const { speech, side } of readingSpellingSettings(content)) {
      if (
        repairReadingSpellingProfile(speech.voice_profile, side) ===
        speech.voice_profile
      )
        continue;
      const next = structuredClone(content);
      for (const settings of readingSpellingSettings(next)) {
        const profile = settings.speech.voice_profile;
        settings.speech.voice_profile = repairReadingSpellingProfile(
          profile,
          settings.side
        );
      }
      changed = true;
      return next;
    }
    return content;
  });
  return changed ? { ...draft, form_editor: { ...editor, contents } } : draft;
}

export function newSense(
  pos: string,
  groupId: string | undefined,
  metadataAvailable: boolean,
  idFactory: () => string = () => crypto.randomUUID()
): NextSense {
  return {
    id: idFactory(),
    part_of_speech: pos || null,
    ...(groupId ? { sense_group_id: groupId } : {}),
    ...(metadataAvailable
      ? { level: "A1", frequency: "0", depends_on_context: false }
      : {}),
    definitions: [],
    equivalents: []
  };
}

export function ensureMeaningTemplates(
  draft: NextDraft,
  capabilities: {
    grammarAvailable: boolean;
    senseGroupsAvailable: boolean;
    senseMetadataAvailable: boolean;
  },
  idFactory: () => string = () => crypto.randomUUID()
): NextDraft {
  const codes = draft.form_editor?.pos.map((pos) => pos.pos) ?? [];
  const missingSenses = codes.filter(
    (code) => !draft.senses.some((sense) => sense.part_of_speech === code)
  );
  const missingGrammars = capabilities.grammarAvailable
    ? codes.filter(
        (code) =>
          !draft.grammar_structures?.some((row) => row.part_of_speech === code)
      )
    : [];
  if (!missingSenses.length && !missingGrammars.length) return draft;
  const groups =
    capabilities.senseGroupsAvailable && missingSenses.length
      ? draft.sense_groups?.length
        ? draft.sense_groups
        : [{ id: idFactory(), name_zh: "", name_en: "" }]
      : undefined;
  return {
    ...draft,
    ...(groups ? { sense_groups: groups } : {}),
    senses: [
      ...draft.senses,
      ...missingSenses.map((code) =>
        newSense(
          code,
          groups?.[0]?.id,
          capabilities.senseMetadataAvailable,
          idFactory
        )
      )
    ],
    ...(missingGrammars.length
      ? {
          grammar_structures: [
            ...(draft.grammar_structures ?? []),
            ...missingGrammars.map((code) =>
              newGrammarStructure(code, idFactory)
            )
          ]
        }
      : {})
  };
}

export function withFormQuestionSettings(
  draft: NextDraft,
  updated: NextDraft,
  types: PartOfSpeechCatalogResponse["form_types"]
): NextDraft {
  if (
    !updated.form_editor ||
    (!types && !draft.form_question_eligibility?.length)
  )
    return updated;
  const before = new Set(
    draft.form_editor?.pos.flatMap((p) => p.forms.map((f) => f.id))
  );
  const defaults = new Map(
    types?.map((type) => [type.code, type.default_question_eligible])
  );
  const previous = new Map(
    draft.form_question_eligibility?.map((row) => [row.form_id, row.eligible])
  );
  const settings: NonNullable<NextDraft["form_question_eligibility"]> = [];
  for (const pos of updated.form_editor.pos) {
    for (const form of pos.forms) {
      const enabled =
        previous.get(form.id) ??
        (before.has(form.id) ? undefined : defaults.get(form.form_type));
      if (enabled !== undefined)
        settings.push({ form_id: form.id, eligible: enabled });
    }
  }
  if (settings.length)
    return { ...updated, form_question_eligibility: settings };
  if (!updated.form_question_eligibility) return updated;
  const clean = { ...updated };
  delete clean.form_question_eligibility;
  return clean;
}

export function replaceFormEditor(
  draft: NextDraft,
  form_editor: SharedFormsStepContentV3,
  types?: PartOfSpeechCatalogResponse["form_types"]
): NextDraft {
  const newBaseContents = new Set(
    form_editor.pos
      .filter(
        (pos) =>
          !draft.form_editor?.pos.some((saved) => saved.pos_id === pos.pos_id)
      )
      .flatMap((pos) =>
        pos.forms
          .filter((form) => form.form_type === "base")
          .map((form) => form.content_id)
      )
  );
  if (draft.headword.trim() && newBaseContents.size) {
    form_editor = {
      ...form_editor,
      contents: form_editor.contents.map((content) => {
        if (!newBaseContents.has(content.id)) return content;
        const next = structuredClone(content);
        for (const variant of regionalVariants(next.regional_variants)) {
          if (!variant.spelling.trim()) variant.spelling = draft.headword;
        }
        return next;
      })
    };
  }
  const removed = new Set(
    draft.form_editor?.pos
      .filter((pos) => !form_editor.pos.some((next) => next.pos === pos.pos))
      .map((pos) => pos.pos)
  );
  return withFormQuestionSettings(
    draft,
    {
      ...draft,
      form_editor,
      ...(draft.grammar_structures
        ? {
            grammar_structures: draft.grammar_structures.filter(
              (grammar) => !removed.has(grammar.part_of_speech)
            )
          }
        : {}),
      senses: draft.senses
        .filter((sense) => !removed.has(sense.part_of_speech ?? ""))
        .map((sense: NextSense & { form_group_ids?: string[] }) => {
          if (!sense.form_group_ids?.length) return sense;
          const pos = form_editor.pos.find(
            (pos) => pos.pos === sense.part_of_speech
          );
          const form_group_ids = sense.form_group_ids.filter((id) =>
            pos?.form_groups.some(
              (group) => group.id === id && group.scope === "dedicated"
            )
          );
          return form_group_ids.length === sense.form_group_ids.length
            ? sense
            : { ...sense, form_group_ids };
        })
    },
    types
  );
}

export function draftForms(draft: NextDraft): NextForm[] {
  return [
    ...draft.forms,
    ...(
      draft.form_editor?.contents.flatMap((content) => {
        const regional = content.regional_variants;
        const row = (
          variant: { id: string; spelling: string },
          locale: string
        ): NextForm => ({ id: variant.id, locale, text: variant.spelling });
        if (regional.mode === "common") return [row(regional.common, "en")];
        return (["uk", "us"] as const).flatMap((side) =>
          (regional.mode === "uk_us_many"
            ? regional[side]
            : [regional[side]]
          ).map((variant) => row(variant, side === "uk" ? "en-GB" : "en-US"))
        );
      }) ?? []
    ).filter((row) => row.text.trim())
  ];
}

/** Local preview only; never replaces the complete editable draft. */
export function dialectHeadword(
  draft: NextDraft,
  senseId: string,
  locale: string,
  order: "forms" | "group-members" = "forms"
) {
  const editor = draft.form_editor;
  if (!editor)
    return (
      draft.forms.find((f) => f.locale === locale)?.text ||
      draft.forms.find((f) => f.locale === "en")?.text ||
      draft.headword
    );
  const code = draft.senses.find((s) => s.id === senseId)?.part_of_speech;
  const pos = editor.pos.find((p) => p.pos === code);
  if (!pos) return draft.headword;
  let forms = pos.forms;
  if (order === "group-members") {
    const byId = new Map(forms.map((form) => [form.id, form]));
    const firstBase = pos.form_groups
      .flatMap((group) => group.members)
      .map((member) => byId.get(member.form_id))
      .find((form) => form?.form_type === "base");
    if (firstBase) forms = [firstBase];
  }
  for (const form of forms) {
    if (form.form_type !== "base") continue;
    const variants = editor.contents.find(
      (v) => v.id === form.content_id
    )?.regional_variants;
    if (!variants) continue;
    const side = locale === "en-US" ? "us" : "uk";
    const rows =
      variants.mode === "common"
        ? [variants.common]
        : variants.mode === "uk_us_many"
          ? variants[side]
          : [variants[side]];
    const word = rows.find((r) => r.spelling.trim())?.spelling;
    if (word) return word;
  }
  return draft.headword;
}

/** 口音专属内容优先；仅无专属记录时使用该语言的通用内容。 */
export function preferredLocaleRows<T extends { locale: string }>(
  rows: T[],
  target: string
) {
  const exact = rows.filter((row) => row.locale === target);
  return exact.length
    ? exact
    : rows.filter((row) => row.locale === target.split("-")[0]);
}

export function definitionSpelling(
  draft: NextDraft,
  senseId: string,
  target: string
) {
  if (target !== "en-GB" && target !== "en-US") return;
  const other = target === "en-US" ? "en-GB" : "en-US";
  if (
    !draft.form_editor &&
    ![target, other].every((locale) =>
      draft.forms.some((row) => row.locale === locale && row.text.trim())
    )
  )
    return;
  const from = dialectHeadword(draft, senseId, other).trim();
  const to = dialectHeadword(draft, senseId, target).trim();
  if (!from || !to || from === to) return;
  return { from, to };
}

export function definitionRowsForLocale(
  rows: NextDefinition[],
  locale: string
) {
  if (locale !== "en" && !locale.startsWith("en-"))
    return rows.filter((row) => row.locale === locale);
  return rows.filter(
    (row) => row.locale === "en" || row.locale.startsWith("en-")
  );
}

export function senseSummary(
  sense: NextSense,
  target: string,
  medium: string,
  spelling?: DefinitionSpelling
) {
  const translation =
    sense.equivalents.find((row) => row.locale === medium && row.text.trim())
      ?.text ||
    sense.definitions.find((row) => row.locale === medium && row.text.trim())
      ?.text;
  if (translation) return translation;
  const text = definitionRowsForLocale(sense.definitions, target).find((row) =>
    row.text.trim()
  )?.text;
  return text && spelling
    ? displayDefinition({ version: 2, text, annotations: [] }, spelling).text
    : text;
}

function previewSharedDefinitions(
  draft: NextDraft,
  sense: NextSense,
  target: string
) {
  const spelling = definitionSpelling(draft, sense.id, target);
  const rows = definitionRowsForLocale(sense.definitions, target);
  if (!spelling) return rows;
  return rows.map((row) => {
    const content = displayDefinition(
      toRichTextV2(
        row.content ?? { version: 2, text: row.text, annotations: [] }
      ),
      spelling
    );
    return { ...row, text: content.text, ...(row.content && { content }) };
  });
}

export function previewDraft(
  draft: NextDraft,
  target: string,
  medium: string,
  catalog?: PartOfSpeechCatalogResponse,
  { sharedDefinitions = false } = {}
): NextEntryView {
  const forms = preferredLocaleRows(draftForms(draft), target);
  return {
    ...(draft.sense_groups !== undefined
      ? { sense_groups: draft.sense_groups }
      : {}),
    ...(draft.grammar_structures !== undefined
      ? {
          grammar_structures: draft.grammar_structures
            .filter((grammar) => !catalog || grammarTagsValid(grammar, catalog))
            .map((grammar) => ({
              ...grammar,
              variants: preferredLocaleRows(grammar.variants, target)
            })),
          grammar_issues: grammarBindingIssues(draft, catalog)
        }
      : {}),
    entry_id: "",
    revision: 0,
    target_locale: target,
    medium_locale: medium,
    forms,
    missing_forms: !forms.length,
    senses: draft.senses.map((sense) => {
      const target_definitions = sharedDefinitions
        ? previewSharedDefinitions(draft, sense, target)
        : preferredLocaleRows(sense.definitions, target);
      const medium_definitions = sense.definitions.filter(
        (row) => row.locale === medium
      );
      const equivalents = sense.equivalents.filter(
        (row) => row.locale === medium
      );
      return {
        ...(sense.component_usages !== undefined
          ? { component_usages: sense.component_usages }
          : {}),
        ...(sense.relations !== undefined
          ? { relations: sense.relations }
          : {}),
        id: sense.id,
        ...(sense.level !== undefined ? { level: sense.level } : {}),
        ...(sense.frequency !== undefined
          ? { frequency: sense.frequency }
          : {}),
        ...(sense.depends_on_context !== undefined
          ? { depends_on_context: sense.depends_on_context }
          : {}),
        ...(sense.sense_group_id
          ? { sense_group_id: sense.sense_group_id }
          : {}),
        ...(sense.sentence_ids !== undefined
          ? { sentence_ids: sense.sentence_ids }
          : {}),
        target_definitions,
        medium_definitions,
        equivalents,
        no_equivalents: sense.no_equivalents?.includes(medium) ?? false,
        missing_target_definitions: !target_definitions.length,
        missing_medium_definitions: !medium_definitions.length,
        missing_equivalents:
          !equivalents.length && !sense.no_equivalents?.includes(medium)
      };
    })
  };
}

export function draftNodeCount(draft: NextDraft) {
  return (
    (draft.grammar_structures?.reduce(
      (count, row) => count + 1 + row.variants.length,
      0
    ) ?? 0) +
    (draft.sense_groups?.length ?? 0) +
    draft.forms.length +
    draft.senses.length +
    draft.senses.reduce(
      (count, sense) =>
        count +
        sense.definitions.length +
        sense.equivalents.length +
        (sense.relations?.length ?? 0) +
        (sense.component_usages?.length ?? 0),
      0
    )
  );
}

export function remainingComponentUsages(
  remainingNodes: number,
  sense: NextSense
) {
  return Math.min(remainingNodes, 100 - (sense.component_usages?.length ?? 0));
}

export function draftProblem(
  draft: NextDraft,
  equivalentMetadataAvailable = false,
  t: LexiconEditorTranslation = defaultLexiconEditorTranslation
): string | null {
  if (draftNodeCount(draft) > 500) return t("next_editor_draft_over_limit");
  if (equivalentMetadataAvailable) {
    for (const sense of draft.senses) {
      const keys = new Set<string>();
      for (const row of sense.equivalents) {
        const key = row.locale + ":" + equivalentKey(row.text);
        if (keys.has(key)) return t("next_editor_duplicate_equivalent");
        keys.add(key);
        if (
          row.metadata?.commonness.some(
            (score) => commonnessUnits(score.score) === undefined
          )
        )
          return t("next_editor_commonness_invalid");
        if (sense.no_equivalents?.includes(row.locale))
          return t("next_editor_no_equivalents_conflict");
      }
    }
  }

  for (const [index, sense] of draft.senses.entries()) {
    if (sense.level !== undefined && cefrRank(sense.level) === undefined)
      return t("next_editor_invalid_meaning_level", { index: index + 1 });
    if (
      sense.frequency !== undefined &&
      (!/^\d+(?:\.\d{1,2})?$/u.test(sense.frequency) ||
        Number(sense.frequency) > 100)
    )
      return t("next_editor_invalid_frequency", { index: index + 1 });
  }
  for (const group of draft.sense_groups ?? []) {
    if (
      [group.name_zh, group.name_en].some(
        (name) => [...name].length > 200 || /\p{Cc}/u.test(name)
      )
    )
      return t("next_editor_sense_group_name_invalid");
    if (
      [group.subtitle_zh, group.subtitle_en].some(
        (subtitle) =>
          subtitle !== undefined &&
          ([...subtitle].length > 200 || /\p{Cc}/u.test(subtitle))
      )
    )
      return t("next_editor_sense_group_subtitle_invalid");
  }
  const texts: {
    text: string;
    label: string;
    max: number;
    multiline?: boolean;
  }[] = [
    { text: draft.headword, label: t("review_headword"), max: 200 },
    ...draft.forms.map((row) => ({
      ...row,
      label: t("next_editor_forms_for_locale", {
        locale: lexiconLocaleLabel(row.locale, t)
      }),
      max: 200
    })),
    ...draft.senses.flatMap((sense, index) => [
      ...sense.definitions.map((row) => ({
        ...row,
        label: t("next_editor_meaning_field", {
          index: index + 1,
          field: t("next_editor_definition_for_locale", {
            locale: lexiconLocaleLabel(row.locale, t)
          })
        }),
        max: 5000,
        multiline: true
      })),
      ...sense.equivalents.map((row) => ({
        ...row,
        label: t("next_editor_meaning_field", {
          index: index + 1,
          field: t("next_editor_equivalent_for_locale", {
            locale: lexiconLocaleLabel(row.locale, t)
          })
        }),
        max: 200
      }))
    ])
  ];
  const invalid = texts.find(
    (row) => !row.text.trim() || [...row.text].length > row.max
  );
  if (invalid)
    return t("next_editor_text_required", {
      label: invalid.label,
      max: invalid.max
    });
  const control = texts.find((row) =>
    /\p{Cc}/u.test(row.multiline ? row.text.replace(/[\r\n]/g, "") : row.text)
  );
  if (control)
    return t(
      control.multiline
        ? "next_editor_multiline_control"
        : "next_editor_singleline_control",
      { label: control.label }
    );
  if (
    texts.length - 1 + draft.senses.length + (draft.sense_groups?.length ?? 0) >
    500
  )
    return t("next_editor_node_limit");
  return null;
}

export function grammarSubPosValid(
  pos: string | null,
  subPos: string | undefined,
  catalog: PartOfSpeechCatalogResponse | undefined
): boolean {
  const part = catalog?.items.find((item) => item.code === pos);
  if (!part) return false;
  return subPos
    ? part.sub_parts.some((item) => item.code === subPos)
    : part.sub_parts.length === 0;
}

export function grammarSubPosCodes(grammar: NextGrammarStructure): string[] {
  return grammar.sub_pos_codes ?? (grammar.sub_pos ? [grammar.sub_pos] : []);
}

export function withGrammarSubPos(
  grammar: NextGrammarStructure,
  codes: string[],
  multiSubPos: boolean
): NextGrammarStructure {
  const next = { ...grammar };
  delete next.sub_pos;
  delete next.sub_pos_codes;
  if (multiSubPos) next.sub_pos_codes = codes;
  else if (codes[0]) next.sub_pos = codes[0];
  return next;
}

export function grammarDraftForSave(
  draft: NextDraft,
  multiSubPos: boolean,
  t: LexiconEditorTranslation,
  saved: NextDraft["grammar_structures"]
): NextDraft {
  if (
    !multiSubPos &&
    [saved, draft.grammar_structures].some((rows) =>
      rows?.some((row) => grammarSubPosCodes(row).length > 1)
    )
  )
    throw new Error(t("next_editor_multi_subpos_unsupported"));
  if (!draft.grammar_structures?.length) return draft;
  return {
    ...draft,
    grammar_structures: draft.grammar_structures.map((grammar) =>
      withGrammarSubPos(grammar, grammarSubPosCodes(grammar), multiSubPos)
    )
  };
}

export function grammarTagsValid(
  grammar: NextGrammarStructure,
  catalog: PartOfSpeechCatalogResponse
) {
  const codes = grammarSubPosCodes(grammar);
  return codes.length
    ? codes.every((code) =>
        grammarSubPosValid(grammar.part_of_speech, code, catalog)
      )
    : grammarSubPosValid(grammar.part_of_speech, undefined, catalog);
}

export function grammarMatchesSense(
  grammar: NextGrammarStructure,
  sense: NextSense,
  catalog?: PartOfSpeechCatalogResponse
): boolean {
  return (
    grammarSelectMatchesSense(grammar, sense) &&
    grammarSubPosValid(sense.part_of_speech, sense.sub_pos, catalog)
  );
}

/** 编辑态下拉按草稿词性精确匹配；目录合法性留给发布校验。 */
export function grammarSelectMatchesSense(
  grammar: NextGrammarStructure,
  sense: NextSense
): boolean {
  if (grammar.part_of_speech !== sense.part_of_speech) return false;
  const codes = grammarSubPosCodes(grammar);
  return sense.sub_pos ? codes.includes(sense.sub_pos) : !codes.length;
}

export function grammarNumbers(rows: NextGrammarStructure[] = []) {
  const counts = new Map<string, number>();
  const numbers = new Map<string, number>();
  for (const { id, part_of_speech } of rows) {
    const number = (counts.get(part_of_speech) ?? 0) + 1;
    counts.set(part_of_speech, number);
    numbers.set(id, number);
  }
  return numbers;
}

export function grammarText(
  grammar: NextGrammarStructure,
  locale: string
): string {
  return (
    (
      grammar.variants.find((variant) => variant.locale === locale) ??
      grammar.variants.find((variant) => variant.locale === "en")
    )?.content.text ?? ""
  );
}

function grammarContentComplete(grammar: NextGrammarStructure): boolean {
  const locales = new Set(grammar.variants.map((variant) => variant.locale));
  const hasRegionalVariants = locales.has("en-GB") || locales.has("en-US");
  const validLocales = hasRegionalVariants
    ? locales.size === 2 && locales.has("en-GB") && locales.has("en-US")
    : locales.size === 1 && locales.has("en");
  return validLocales && grammar.variants.every((v) => v.content.text.trim());
}

export function defaultDefinitionGrammar(
  grammars: NextDraft["grammar_structures"],
  sense: NextSense,
  catalog?: PartOfSpeechCatalogResponse
) {
  if (
    !sense.sub_pos ||
    (catalog &&
      !grammarSubPosValid(sense.part_of_speech, sense.sub_pos, catalog))
  )
    return undefined;
  return grammars?.find(
    (grammar) =>
      grammarSelectMatchesSense(grammar, sense) &&
      (!catalog || grammarTagsValid(grammar, catalog)) &&
      grammarContentComplete(grammar)
  );
}

export function withDefaultDefinitionGrammar(
  definition: NextDefinition,
  grammarId: string | undefined
): NextDefinition {
  return grammarId &&
    !definition.grammar_structure_id &&
    !definition.grammar_unbound
    ? { ...definition, grammar_structure_id: grammarId }
    : definition;
}

export function fillNewGrammarDefaults(
  sense: NextSense,
  previous: NextDraft["grammar_structures"],
  grammars: NextDraft["grammar_structures"],
  catalog?: PartOfSpeechCatalogResponse
): NextSense {
  if (!sense.definitions.length) return sense;
  const grammar = defaultDefinitionGrammar(grammars, sense, catalog);
  // A new first choice after reordering must not refill a cleared selection.
  if (!grammar || defaultDefinitionGrammar(previous, sense, catalog))
    return sense;
  return {
    ...sense,
    definitions: sense.definitions.map((row) =>
      withDefaultDefinitionGrammar(row, grammar.id)
    )
  };
}

export function grammarBindingIssues(
  draft: NextDraft,
  catalog?: PartOfSpeechCatalogResponse
): NextGrammarIssue[] {
  if (draft.grammar_structures === undefined) return [];
  const issues: NextGrammarIssue[] = [];
  for (const grammar of draft.grammar_structures) {
    if (catalog && !grammarTagsValid(grammar, catalog))
      issues.push({
        node_id: grammar.id,
        field: "sub_pos",
        message: "语法结构需要绑定当前基本词性下有效的细分词性"
      });
    if (!grammarContentComplete(grammar))
      issues.push({
        node_id: grammar.id,
        field: "variants",
        message: "请完整填写语法结构的英美内容"
      });
  }
  for (const sense of draft.senses) {
    if (
      catalog &&
      !grammarSubPosValid(sense.part_of_speech, sense.sub_pos, catalog)
    )
      issues.push({
        node_id: sense.id,
        field: "sub_pos",
        message: "请选择词义的细分词性"
      });
    for (const definition of sense.definitions) {
      if (definition.grammar_unbound) continue;
      const grammar = draft.grammar_structures.find(
        (row) => row.id === definition.grammar_structure_id
      );
      if (
        !grammar ||
        !grammarSelectMatchesSense(grammar, sense) ||
        (catalog && !grammarMatchesSense(grammar, sense, catalog))
      )
        issues.push({
          node_id: definition.id,
          field: "grammar_structure_id",
          message: "请选择与词义细分词性匹配的语法结构"
        });
    }
  }
  return issues;
}

export function generalSense(sense_id: string): NextDialectSense {
  return {
    sense_id,
    usage: "general",
    no_equivalent: false,
    note: "",
    paired: false,
    target: null
  };
}
