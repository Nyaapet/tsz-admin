import type {
  NextDraft,
  NextDialectMeaning,
  NextAgentResult,
  NextAgentGroup,
  NextGrammarStructure,
  NextMeaningGroup,
  NextSentence,
  NextDefinition,
  PartOfSpeechCatalogResponse
} from "@tsz/types";
import {
  equivalentBatch,
  equivalentRows,
  isEnglishDefinition,
  type GenerationTarget
} from "./generationContext";
import { isSharedForms } from "@tsz/shared";
import { planFormCandidates } from "@/features/dictionary/assistant/formCandidatesModel";
import { normalizeSentenceSurface } from "@/features/sentences/associationModel";
import { emptyFormEditor } from "./FormsStep";
import {
  defaultDefinitionGrammar,
  fillNewGrammarDefaults,
  generalMeaning,
  grammarSubPosValid,
  grammarSubPosCodes,
  grammarTagsValid,
  withGrammarSubPos,
  newMeaning,
  newGrammarStructure,
  withDefaultDefinitionGrammar
} from "./model";
import { newSentenceVariant } from "./sentenceDrafts";
import {
  emptyEquivalentMetadata,
  equivalentKey,
  setEquivalentScore,
  suggestedCommonness
} from "./equivalents";
import { generatedRelationCandidates } from "./generatedRelations";
import {
  englishDefinitionSuggestion,
  findDefinitionFillIndex
} from "./definitionSuggestion";

export function canFillSharedDefinition(rows: NextDefinition[]) {
  return !rows.some(
    (row) =>
      row.locale === "en-GB" ||
      row.locale === "en-US" ||
      (row.locale === "en" &&
        (row.text.trim() || row.content?.text || row.audio_assets?.length))
  );
}

function validGeneratedText(text: string, limit: number, multiline = false) {
  return (
    !!text.trim() &&
    [...text].length <= limit &&
    !/\p{Cc}/u.test(multiline ? text.replace(/[\r\n]/g, "") : text)
  );
}

export function generationMeanings(
  draft: NextDraft,
  medium: string,
  target?: GenerationTarget
) {
  if (target?.section === "forms") return [];
  return draft.meanings
    .filter((s) => {
      if (!s.part_of_speech || (target?.pos && s.part_of_speech !== target.pos))
        return false;
      if (target?.meaningId) return s.id === target.meaningId;
      if (target?.section === "groups") return true;
      return (
        s.definitions.some((d) => d.text.trim()) ||
        s.equivalents.some((e) => e.text.trim()) ||
        !!s.sentence_ids?.length ||
        !!s.relations?.length
      );
    })
    .map((s) => ({
      id: s.id,
      pos: s.part_of_speech!,
      gloss: Array.from(
        s.definitions.find((d) => d.locale === medium && d.text.trim())?.text ||
          s.definitions.find((d) => d.text.trim())?.text ||
          s.equivalents.find((e) => e.text.trim())?.text ||
          ""
      )
        .slice(0, 500)
        .join("")
    }));
}

function fillMeaningGroups(
  draft: NextDraft,
  indexed: NextDraft["meanings"],
  proposals: NextAgentGroup[]
) {
  if (!proposals.length) return;
  const groups = draft.meaning_groups ?? [];
  const isBlank = (group: NextMeaningGroup) =>
    !group.name_en.trim() &&
    !group.name_zh.trim() &&
    !group.subtitle_en?.trim() &&
    !group.subtitle_zh?.trim();
  const namedGroup = (row: NextAgentGroup) =>
    groups.find((g) => g.name_en === row.name_en && g.name_zh === row.name_zh);
  const byMeaning = new Map<string, NextAgentGroup>();
  for (const row of proposals) {
    const meaning = indexed[row.meaning];
    if (
      !meaning ||
      byMeaning.has(meaning.id) ||
      !validGeneratedText(row.name_zh, 200) ||
      !validGeneratedText(row.name_en, 200)
    )
      continue;
    const original = groups.find((g) => g.id === meaning.meaning_group_id);
    if (!original || isBlank(original)) byMeaning.set(meaning.id, row);
  }
  if (!byMeaning.size) return;

  // Resolve shared placeholders before moving any meaning. An unselected owner keeps its group.
  const vacated = new Set<string>();
  const unused: NextMeaningGroup[] = [];
  for (const group of groups.filter(isBlank)) {
    const owners = draft.meanings.filter(
      (s) => s.meaning_group_id === group.id
    );
    if (!owners.length) {
      unused.push(group);
      continue;
    }
    if (!owners.every((s) => byMeaning.has(s.id))) continue;
    const target = owners
      .map((s) => byMeaning.get(s.id)!)
      .find((row) => !namedGroup(row));
    if (target) {
      group.name_en = target.name_en;
      group.name_zh = target.name_zh;
    } else vacated.add(group.id);
  }

  for (const meaning of draft.meanings) {
    const row = byMeaning.get(meaning.id);
    if (!row) continue;
    let group = namedGroup(row);
    if (!group) {
      // Preserve the existing empty-slot behavior for meanings without a group.
      group = !meaning.meaning_group_id ? unused.shift() : undefined;
      if (!group) {
        group = {
          id: crypto.randomUUID(),
          name_en: row.name_en,
          name_zh: row.name_zh
        };
        groups.push(group);
      } else {
        group.name_en = row.name_en;
        group.name_zh = row.name_zh;
      }
    }
    meaning.meaning_group_id = group.id;
  }
  draft.meaning_groups = groups.filter((g) => !vacated.has(g.id));
}

// Apply the same boundary to the preview, cached results and the final write.
// Dialect labels belong to the proposed meanings, translations to new examples.
export function scopedProposals(
  proposals: NextAgentResult["proposals"],
  binding: GenerationTarget,
  existingMeanings: number
): NextAgentResult["proposals"] {
  const { section, pos } = binding;
  if (section === "all") return proposals;
  const selected: NextAgentResult["proposals"] = {
    forms: [],
    meanings: [],
    groups: [],
    grammar: [],
    definitions: [],
    equivalents: [],
    relations: [],
    dialect: [],
    examples: [],
    translations: [],
    [section]: proposals[section]
  };
  if (section === "examples") selected.translations = proposals.translations;
  // A meaning-specific request numbers the single supplied meaning from zero.
  // Never label another index with the selected meaning's name in the preview.
  if (binding.meaningId) {
    selected.definitions = selected.definitions.filter(
      (row) => row.meaning === 0
    );
    selected.equivalents = selected.equivalents.filter(
      (row) => row.meaning === 0
    );
    selected.relations = selected.relations.filter((row) => row.meaning === 0);
  }
  if (section === "grammar" && pos)
    selected.grammar = selected.grammar.filter((row) => row.pos === pos);
  if (section === "meanings") {
    const indices = new Map<number, number>();
    selected.meanings = proposals.meanings.filter((row, index) => {
      if (pos && row.pos !== pos) return false;
      indices.set(existingMeanings + index, existingMeanings + indices.size);
      return true;
    });
    selected.dialect = proposals.dialect.flatMap((row) => {
      if (row.meaning < existingMeanings) return [row];
      const meaning = indices.get(row.meaning);
      return meaning === undefined ? [] : [{ ...row, meaning }];
    });
  }
  return selected;
}

export function fillGeneratedDraft(
  current: NextDraft,
  result: NextAgentResult,
  catalog: PartOfSpeechCatalogResponse,
  target: string,
  medium: string,
  owner: string,
  existingExamples: NextSentence[] = [],
  sentenceResources: Record<string, NextSentence> = {},
  existingDialect: NextDialectMeaning[] = [],
  binding?: GenerationTarget,
  sourceRunId = result.run_id,
  selectedPronunciations?: ReadonlySet<string>,
  multiSubPos = false
) {
  const draft = structuredClone(current);
  const originals = generationMeanings(current, medium, binding);
  const proposals = binding
    ? scopedProposals(result.proposals, binding, originals.length)
    : result.proposals;
  const ids = originals.map((s) => s.id);
  const resources: NextSentence[] = [];
  const forms = planFormCandidates(
    draft.form_editor ?? emptyFormEditor(),
    proposals.forms,
    catalog.items,
    selectedPronunciations
  );
  if (forms.changed && isSharedForms(forms.forms))
    draft.form_editor = forms.forms;
  const definition = (locale: string, text: string): NextDefinition => ({
    id: crypto.randomUUID(),
    locale,
    text,
    style: "definition"
  });
  const fillDefinition = (
    meaning: NextDraft["meanings"][number],
    locale: string,
    text: string,
    suggestion: ReturnType<typeof englishDefinitionSuggestion> = {}
  ) => {
    if (!validGeneratedText(text, 5000, true)) return;
    const blankIndex = findDefinitionFillIndex(meaning.definitions, locale);
    if (blankIndex === null) return;
    const grammarId = defaultDefinitionGrammar(
      draft.grammar_structures,
      meaning,
      catalog
    )?.id;
    // Fill an existing blank row without changing its editor-owned style.
    const blank = meaning.definitions[blankIndex];
    if (blank) {
      const filled = {
        ...blank,
        text,
        ...(!blank.level && suggestion.level
          ? { level: suggestion.level }
          : {}),
        ...(blank.content
          ? { content: { version: 2 as const, text, annotations: [] } }
          : {})
      };
      meaning.definitions[blankIndex] = withDefaultDefinitionGrammar(
        filled,
        grammarId
      );
    } else
      meaning.definitions.push(
        withDefaultDefinitionGrammar(
          { ...definition(locale, text), ...suggestion },
          grammarId
        )
      );
  };
  for (const row of proposals.meanings) {
    if (binding?.pos && row.pos !== binding.pos) continue;
    const matching = originals.find(
      (s) => s.pos === row.pos && s.gloss.trim() === row.gloss.trim()
    );
    if (matching) {
      ids.push(matching.id);
      continue;
    }
    // Preserve editor-owned IDs and metadata on placeholders created from detected POS.
    const existing = draft.meanings.find(
      (s) =>
        s.part_of_speech === row.pos &&
        !ids.includes(s.id) &&
        !s.definitions.some((d) => d.text.trim()) &&
        !s.equivalents.some((e) => e.text.trim())
    );
    const meaning = existing ?? newMeaning(row.pos, undefined, true);
    if (!existing) {
      meaning.level = row.level;
      draft.meanings.push(meaning);
    }
    ids.push(meaning.id);
    // Keep the identifying gloss when the separate definition agent has no explanation.
    if (!proposals.definitions.some((d) => d.meaning === ids.length - 1))
      fillDefinition(meaning, medium, row.gloss);
  }
  const indexed = ids.map((id) => draft.meanings.find((s) => s.id === id)!);
  fillMeaningGroups(draft, indexed, proposals.groups);
  for (const row of proposals.grammar) {
    const pattern = row.pattern.trim();
    if (
      !validGeneratedText(pattern, 500) ||
      (binding?.pos && row.pos !== binding.pos)
    )
      continue;
    const grammars = (draft.grammar_structures ??= []);
    const samePos = grammars.filter((g) => g.part_of_speech === row.pos);
    const subPos = grammarSubPosValid(row.pos, row.sub_pos, catalog)
      ? row.sub_pos
      : undefined;
    const compatible = samePos.filter((grammar) => {
      const codes = grammarSubPosCodes(grammar);
      return (
        !codes.length ||
        ((!subPos || codes.includes(subPos)) &&
          grammarTagsValid(grammar, catalog))
      );
    });
    const fillMissingTag = (grammar: NextGrammarStructure) => {
      if (subPos && !grammarSubPosCodes(grammar).length)
        grammars[grammars.indexOf(grammar)] = withGrammarSubPos(
          grammar,
          [subPos],
          multiSubPos
        );
    };
    const existing = (multiSubPos ? compatible : samePos).find((grammar) =>
      grammar.variants.some(
        (v) =>
          (v.locale === target || v.locale === "en") &&
          v.content.text.trim() === pattern
      )
    );
    if (existing) {
      fillMissingTag(existing);
      continue;
    }

    const writable = compatible.flatMap((grammar) => {
      const variant = grammar.variants.find((v) => v.locale === target);
      if (
        !variant ||
        variant.content.text.trim() ||
        variant.audio_assets?.length ||
        variant.form_links?.length
      )
        return [];
      const { content } = variant;
      const annotated =
        content.version === 2
          ? content.annotations.length
          : content.spans.length || content.liaisons.length;
      return annotated ? [] : [{ grammar, variant }];
    });
    // Prefer the matching regional row before using a completely blank placeholder.
    const placeholder =
      writable.find(({ grammar }) =>
        grammar.variants.some((v) => v.content.text.trim() === pattern)
      ) ??
      writable.find(({ grammar }) =>
        grammar.variants.every((v) => !v.content.text.trim())
      );
    const content = { version: 2 as const, text: pattern, annotations: [] };
    if (placeholder) {
      placeholder.variant.content = content;
      fillMissingTag(placeholder.grammar);
    } else {
      const grammar = newGrammarStructure(row.pos);
      const variant = grammar.variants.find((v) => v.locale === target);
      if (!variant) continue;
      variant.content = content;
      grammars.push(
        withGrammarSubPos(grammar, subPos ? [subPos] : [], multiSubPos)
      );
    }
  }
  for (const row of proposals.definitions) {
    const meaning = indexed[row.meaning];
    if (meaning) {
      if (!binding?.locale || binding.locale === target) {
        const share =
          binding?.shareDefinition &&
          isEnglishDefinition(binding) &&
          binding.meaningId === meaning.id;
        if (
          share &&
          (!canFillSharedDefinition(meaning.definitions) ||
            existingDialect.some(
              (row) => row.meaning_id === meaning.id && row.usage !== "general"
            ))
        )
          continue;
        fillDefinition(
          meaning,
          share ? "en" : target,
          row.english,
          englishDefinitionSuggestion(row)
        );
      }
      if (!binding?.locale || binding.locale === medium)
        fillDefinition(meaning, medium, row.explanation);
    }
  }
  // The wire format names words by text. Preserve the exact rows of this
  // batch even if an unsaved edit duplicates a word in a different batch.
  const batchRowIds =
    binding?.section === "equivalents" &&
    binding.meaningId &&
    binding.equivalentBatch !== undefined
      ? new Set(
          equivalentBatch(
            equivalentRows(draft, binding.meaningId, medium),
            binding.equivalentBatch
          ).map(({ id }) => id)
        )
      : undefined;
  for (const row of proposals.equivalents) {
    const meaning = indexed[row.meaning];
    if (
      !meaning ||
      !validGeneratedText(row.word, 200) ||
      (binding?.section !== "equivalents" &&
        meaning.no_equivalents?.includes(medium))
    )
      continue;
    let index = meaning.equivalents.findIndex(
      (e) =>
        (!batchRowIds || batchRowIds.has(e.id)) &&
        e.locale === medium &&
        equivalentKey(e.text) === equivalentKey(row.word)
    );
    if (batchRowIds && index === -1) continue;
    if (meaning.no_equivalents?.includes(medium)) {
      meaning.no_equivalents = meaning.no_equivalents.filter(
        (locale) => locale !== medium
      );
    }
    if (index === -1) {
      index = meaning.equivalents.findIndex(
        (e) => e.locale === medium && !e.text.trim()
      );
      if (index === -1) {
        index = meaning.equivalents.length;
        meaning.equivalents.push({
          id: crypto.randomUUID(),
          locale: medium,
          text: row.word
        });
      } else {
        meaning.equivalents[index]!.text = row.word;
      }
    }
    if (row.suggestion) {
      const existing = meaning.equivalents[index]!;
      const metadata = existing.metadata ?? emptyEquivalentMetadata();
      const score = suggestedCommonness(row.suggestion.commonness);
      const registerIds = row.suggestion.registers.map(({ id }) => id);
      const domainIds = row.suggestion.domains.map(({ id }) => id);
      if (!score && !registerIds.length && !domainIds.length) continue;
      const updated = {
        ...existing,
        metadata: {
          ...metadata,
          register_ids: metadata.register_ids.length
            ? metadata.register_ids
            : registerIds,
          domain_ids: metadata.domain_ids.length
            ? metadata.domain_ids
            : domainIds
        }
      };
      meaning.equivalents[index] =
        score && !metadata.commonness.some((item) => !item.domain_id)
          ? setEquivalentScore(updated, undefined, score)
          : updated;
    }
  }
  for (const row of generatedRelationCandidates(
    draft,
    proposals.relations,
    indexed.length
  )) {
    const meaning = indexed[row.meaning]!;
    const rels = (meaning.relations ??= []);
    const key = normalizeSentenceSurface(row.word);
    const existing = rels.filter(
      (r) =>
        r.relation === row.kind &&
        ((row.target && r.target_word_id === row.target.entry_id) ||
          normalizeSentenceSurface(r.pending_target_headword ?? "") === key)
    );
    if (
      existing.length &&
      (row.kind !== "derivative" ||
        existing.some(
          (r) =>
            (row.target && r.target_meaning_id === row.target.meaning_id) ||
            r.pending_target_gloss?.trim() === row.gloss
        ))
    )
      continue;
    rels.push({
      id: crypto.randomUUID(),
      relation: row.kind,
      ...(row.target
        ? {
            target_word_id: row.target.entry_id,
            target_meaning_id: row.target.meaning_id
          }
        : {
            pending_target_headword:
              existing[0]?.pending_target_headword ?? row.word,
            pending_target_gloss: row.gloss
          }),
      score: existing[0]?.score ?? String(row.score)
    });
  }
  const translationsFor = (index: number) =>
    proposals.translations
      .filter((t) => t.example === index)
      .map((t) => ({
        id: crypto.randomUUID(),
        locale: medium,
        style: "balanced_fluency" as const,
        content: { version: 2 as const, text: t.text, annotations: [] },
        metadata: { freedom: 50, sources: [] }
      }));
  for (const [i, source] of existingExamples.entries()) {
    const variant = source.draft.variants.find((v) => v.locale === target);
    const additions = translationsFor(i);
    if (
      !variant ||
      !additions.length ||
      variant.translations.some(
        (t) => t.locale === medium && t.content.text.trim()
      )
    )
      continue;
    let consumed = 0;
    const translations = variant.translations.map((row) => {
      if (row.locale !== medium || consumed >= additions.length) return row;
      const candidate = additions[consumed++]!;
      return { ...row, content: candidate.content };
    });
    resources.push({
      ...source,
      draft: {
        ...source.draft,
        variants: [
          {
            ...variant,
            translations: [...translations, ...additions.slice(consumed)]
          }
        ]
      }
    });
  }
  for (const [i, row] of proposals.examples.entries()) {
    const meaning = indexed[row.meaning];
    if (!meaning) continue;
    const duplicate = meaning.sentence_ids?.some((id) =>
      (
        sentenceResources[id] ?? resources.find((s) => s.id === id)
      )?.draft.variants.some(
        (v) => v.locale === target && v.content.text.trim() === row.text.trim()
      )
    );
    if (duplicate) continue;
    const variant = newSentenceVariant(target);
    if (variant.metadata)
      variant.metadata.sources = [
        {
          id: crypto.randomUUID(),
          source_type: "ai_composed",
          title: "智能词库 Agent",
          url: "",
          locator: sourceRunId
        }
      ];
    variant.level = row.level;
    variant.content.text = row.text;
    variant.translations = translationsFor(existingExamples.length + i);
    const resource: NextSentence = {
      id: crypto.randomUUID(),
      target_language: "en",
      owner_id: owner,
      revision: 0,
      updated_at: "",
      reference_count: 0,
      draft: { schema_version: 1, variants: [variant] }
    };
    resources.push(resource);
    (meaning.sentence_ids ??= []).push(resource.id);
  }
  const dialect: Record<string, NextDialectMeaning> = {};
  for (const row of proposals.dialect) {
    const id = ids[row.meaning];
    if (
      id &&
      row.usage !== "general" &&
      !existingDialect.some((s) => s.meaning_id === id) &&
      !dialect[id]
    ) {
      dialect[id] = { ...generalMeaning(id), usage: row.usage };
    }
  }
  const skippedForms = forms.rows.filter(
    (row) => !row.changed && row.message && row.message !== "candidate_filled"
  );
  if (proposals.grammar.length) {
    draft.meanings = draft.meanings.map((meaning) =>
      fillNewGrammarDefaults(
        meaning,
        current.grammar_structures,
        draft.grammar_structures,
        catalog
      )
    );
  }
  return { draft, resources, dialect, skippedForms };
}
