import { LocalLexiconError } from "../i18n/local-error-messages";
import type { LexiconEditorKey } from "../i18n/editor";
import { primaryRegionalVariant, regionalVariants } from "@tsz/shared";
import type {
  AssistantCandidateForm,
  AssistantCandidatePos,
  AssistantCandidateVariant,
  Dialect,
  PronunciationStyle,
  DraftFormsStepContentV3,
  FormsStepRepresentationV3,
  PartOfSpeechCatalogItem,
  WordConcreteFormV3,
  WordPronunciationV3,
  FormContentVariantV3,
  DialectRulesV3
} from "@tsz/types";
import {
  convertDictionaryToUnified,
  convertDictionaryToAzureIpa,
  DEFAULT_SPELLING_SYNTHESIS,
  expandFormContents,
  isSharedForms
} from "@tsz/shared";
import {
  addPartOfSpeech,
  applyVariantSpelling,
  addConcreteForm,
  createStableVariantIdFactory
} from "../word-creation-v3/operations";
import {
  applyFormsStructure,
  contentEditorForms,
  contentFromEditor,
  createSharedContentDialectNormalizer,
  detachSharedFormContent,
  replaceSharedContent,
  createPronunciationReferenceIds
} from "../word-creation-v3/sharedFormsModel";
import { isEmptyTemplate } from "../word-creation-v3/defaultFormSharing";
import { newWordNodeId } from "../word-model/primitives";
import { editRichText } from "@tsz/voice-editor/core";

export interface CandidateImportRow {
  conflicts?: {
    key: string;
    dialect: Dialect;
    before: string;
    after: string;
    replaceable: boolean;
    split?: boolean;
  }[];
  key: string;
  pos: string;
  form_type: string;
  message: LexiconEditorKey | "";
  changed: boolean;
  uk: AssistantCandidateVariant;
  us: AssistantCandidateVariant;
  uk_actual: string;
  us_actual: string;
}

export function candidatePronunciation(
  value: AssistantCandidateVariant,
  dialect: Dialect,
  style: PronunciationStyle = "citation"
): WordPronunciationV3 {
  const actual = convertDictionaryToUnified(
    value.dict_phonetic,
    value.spelling,
    dialect,
    style
  );
  const uk = convertDictionaryToAzureIpa(
    value.dict_phonetic,
    value.spelling,
    "en-GB",
    style
  );
  const us = convertDictionaryToAzureIpa(
    value.dict_phonetic,
    value.spelling,
    "en-US",
    style
  );
  return {
    id: newWordNodeId(),
    dict_phonetic: value.dict_phonetic,
    actual_pron: actual.ok ? actual.value : "",
    style,
    synthesis: {
      ...DEFAULT_SPELLING_SYNTHESIS,
      // Candidate IPA stays available for review. Use the same source as a new manual reading.
      uk: {
        ipa: uk.ok ? uk.value : "",
        ups: "",
        ...(dialect !== "us" && { source: "spelling" })
      },
      us: {
        ipa: us.ok ? us.value : "",
        ups: "",
        ...(dialect !== "uk" && { source: "spelling" })
      }
    }
  };
}

function rulesFor(forms: readonly AssistantCandidateForm[]): DialectRulesV3 {
  const spellings = forms.some((form) => form.uk.spelling !== form.us.spelling);
  const sounds =
    spellings ||
    forms.some((form) => form.uk.dict_phonetic !== form.us.dict_phonetic);
  return {
    spelling_mode: spellings ? "distinguish" : "unified",
    phonetic_mode: sounds ? "distinguish" : "unified"
  };
}

function compatible(form: AssistantCandidateForm, rules: DialectRulesV3) {
  return (
    (rules.spelling_mode === "distinguish" ||
      form.uk.spelling === form.us.spelling) &&
    (rules.phonetic_mode === "distinguish" ||
      form.uk.dict_phonetic === form.us.dict_phonetic)
  );
}

function newVariants(
  form: AssistantCandidateForm,
  rules: DialectRulesV3
): WordConcreteFormV3["regional_variants"] {
  const variant = (value: AssistantCandidateVariant, dialect: Dialect) => ({
    id: newWordNodeId(),
    dialect,
    spelling: value.spelling,
    is_regular: form.is_regular,
    origin: "manual" as const,
    pronunciations: [candidatePronunciation(value, dialect)]
  });
  if (rules.spelling_mode === "unified" && rules.phonetic_mode === "unified")
    return {
      mode: "common",
      common: { ...variant(form.uk, "common"), dialect: "common" }
    };
  return {
    mode: "uk_us",
    uk: { ...variant(form.uk, "uk"), dialect: "uk" },
    us: { ...variant(form.us, "us"), dialect: "us" }
  };
}

function spellings(form: WordConcreteFormV3) {
  const value = form.regional_variants;
  return value.mode === "common"
    ? [value.common.spelling, value.common.spelling]
    : [
        primaryRegionalVariant(value, "uk").spelling,
        primaryRegionalVariant(value, "us").spelling
      ];
}

function fillVariant(
  current: FormContentVariantV3,
  proposal: AssistantCandidateVariant,
  dialect: Dialect
) {
  if (current.pronunciations.some((row) => row.audio_assets?.length)) return;
  if (!current.spelling.trim())
    applyVariantSpelling(current, proposal.spelling);
  if (current.pronunciations.length > 1) return;
  if (current.pronunciations.length === 0) {
    current.pronunciations.push(candidatePronunciation(proposal, dialect));
    current.origin = "manual";
    return;
  }
  const old = current.pronunciations[0]!;
  const dict =
    old.dict_phonetic.trim() ||
    old.dict_phonetic_rich?.text.trim() ||
    proposal.dict_phonetic;
  if (!dict.trim()) return;
  const derived = candidatePronunciation(
    { spelling: current.spelling, dict_phonetic: dict },
    dialect,
    old.style ?? "normal"
  );
  if (!old.dict_phonetic.trim() && !old.dict_phonetic_rich?.text.trim()) {
    old.dict_phonetic = proposal.dict_phonetic;
    if (old.dict_phonetic_rich)
      old.dict_phonetic_rich = editRichText(
        old.dict_phonetic_rich,
        old.dict_phonetic
      );
    current.origin = "manual";
  }
  if (!old.actual_pron.trim() && !old.actual_pron_rich?.text.trim()) {
    old.actual_pron = derived.actual_pron;
    if (old.actual_pron_rich)
      old.actual_pron_rich = editRichText(
        old.actual_pron_rich,
        old.actual_pron
      );
  }
  if (!old.synthesis) old.synthesis = derived.synthesis;
}

// JSONB does not preserve object key order. Retain every field in the comparison,
// including optional speech and voice settings we must not overwrite.
function synthesisKey(value: WordPronunciationV3["synthesis"]) {
  return JSON.stringify(value, (_, node: unknown) =>
    node && typeof node === "object" && !Array.isArray(node)
      ? Object.fromEntries(
          Object.entries(node).sort(([a], [b]) => a.localeCompare(b))
        )
      : node
  );
}

// Only replace an unannotated reading whose derived fields still match the original IPA.
function reviewVariant(
  row: CandidateImportRow,
  variant: FormContentVariantV3,
  dialect: Dialect,
  proposal: AssistantCandidateVariant,
  selected: ReadonlySet<string> | undefined,
  referenced: boolean,
  split = false
) {
  const old = variant.pronunciations[0];
  const before = old?.dict_phonetic || old?.dict_phonetic_rich?.text;
  if (
    old &&
    before &&
    proposal.dict_phonetic &&
    before !== proposal.dict_phonetic
  ) {
    const key = row.key + ":" + dialect;
    const previous = candidatePronunciation(
      { spelling: variant.spelling, dict_phonetic: before },
      split ? "common" : dialect,
      old.style ?? "normal"
    );
    const next = candidatePronunciation(
      proposal,
      dialect,
      old.style ?? "normal"
    );
    const replaceable =
      !referenced &&
      variant.pronunciations.length === 1 &&
      !variant.spelling_speech &&
      !old.voice_profile &&
      !old.audio_assets?.length &&
      !old.dict_phonetic_rich &&
      !old.actual_pron_rich &&
      (!old.actual_pron || old.actual_pron === previous.actual_pron) &&
      !!next.actual_pron &&
      (!old.synthesis ||
        synthesisKey(old.synthesis) === synthesisKey(previous.synthesis));
    (row.conflicts ??= []).push({
      key,
      dialect,
      before,
      after: proposal.dict_phonetic,
      replaceable,
      ...(split ? { split: true } : {})
    });
    if (replaceable && selected?.has(key)) {
      old.dict_phonetic = proposal.dict_phonetic;
      old.actual_pron = next.actual_pron;
      old.synthesis = next.synthesis;
      variant.origin = "manual";
    }
  }
  if (!split) fillVariant(variant, proposal, dialect);
}

/** A local snapshot only. Recheck each explicitly selected conflict against the current draft. */
export function planFormCandidates(
  current: FormsStepRepresentationV3,
  candidates: readonly AssistantCandidatePos[],
  catalog: readonly PartOfSpeechCatalogItem[],
  selected?: ReadonlySet<string>
) {
  let result: FormsStepRepresentationV3 = structuredClone(current);
  const rows: CandidateImportRow[] = [];
  if (!isSharedForms(result)) return { forms: current, rows, changed: 0 };
  for (const candidate of candidates) {
    const item = catalog.find((value) => value.code === candidate.pos);
    if (
      !item ||
      candidate.forms.some(
        (form) =>
          form.form_type !== "base" &&
          !item.allowed_form_types?.includes(form.form_type)
      )
    )
      throw new LocalLexiconError("local_candidate_catalog_changed");
    let inline: DraftFormsStepContentV3 = structuredClone(
      expandFormContents(result)
    );
    const isNew = !inline.pos.some((pos) => pos.pos === candidate.pos);
    if (isNew) {
      const added = addPartOfSpeech(inline, item);
      if (!added.ok) throw new LocalLexiconError("local_candidate_add_pos");
      inline = added.value;
      const pos = inline.pos.find((pos) => pos.pos === candidate.pos)!;
      pos.form_groups[0]!.dialect_rules = rulesFor(candidate.forms);
      pos.form_groups[0]!.is_regular = candidate.forms.every(
        (form) => form.is_regular
      );
    }
    for (const proposal of [...candidate.forms].sort(
      (a, b) => Number(b.form_type === "base") - Number(a.form_type === "base")
    )) {
      let pos = inline.pos.find((pos) => pos.pos === candidate.pos)!;
      const row: CandidateImportRow = {
        key: `${candidate.pos}:${proposal.form_type}`,
        pos: candidate.pos,
        form_type: proposal.form_type,
        message: "",
        changed: false,
        uk: proposal.uk,
        us: proposal.us,
        uk_actual: candidatePronunciation(proposal.uk, "uk").actual_pron,
        us_actual: candidatePronunciation(proposal.us, "us").actual_pron
      };
      rows.push(row);
      if (
        (proposal.uk.dict_phonetic.trim() && !row.uk_actual) ||
        (proposal.us.dict_phonetic.trim() && !row.us_actual)
      ) {
        row.message = "candidate_invalid_phonetic";
        continue;
      }
      if (pos.form_groups.length !== 1) {
        row.message = "candidate_multiple_groups";
        continue;
      }
      const group = pos.form_groups[0]!;
      if (
        pos.forms.some(
          (form) => !group.members.some((member) => member.form_id === form.id)
        )
      ) {
        row.message = "candidate_ungrouped";
        continue;
      }
      const sameType = pos.forms.filter(
        (form) => form.form_type === proposal.form_type
      );
      const matching = sameType.filter((form) => {
        const [uk, us] = spellings(form);
        return uk === proposal.uk.spelling && us === proposal.us.spelling;
      });
      const blank = sameType.filter((form) => {
        const [uk, us] = spellings(form);
        return (
          (!uk?.trim() || uk === proposal.uk.spelling) &&
          (!us?.trim() || us === proposal.us.spelling)
        );
      });
      if (matching.length > 1 || (!matching.length && blank.length > 1)) {
        row.message = "candidate_multiple_targets";
        continue;
      }
      let target =
        isNew && proposal.form_type === "base"
          ? sameType[0]
          : (matching[0] ?? blank[0]);
      if (!target && proposal.form_type === "base" && sameType.length) {
        row.message = "candidate_base_kept";
        continue;
      }
      let layout = inline;
      const addedForm = !target;
      if (!target) {
        const added = addConcreteForm(
          inline,
          pos.pos_id,
          group.id,
          proposal.form_type
        );
        if (!added.ok) throw new LocalLexiconError("local_candidate_add_form");
        layout = added.value;
        pos = layout.pos.find((value) => value.pos_id === pos.pos_id)!;
        target = pos.forms.at(-1)!;
      }
      if (isNew || (addedForm && compatible(proposal, group.dialect_rules))) {
        target.regional_variants = newVariants(proposal, group.dialect_rules);
        result = applyFormsStructure(result, layout);
        row.changed = true;
        row.message = isNew ? "candidate_add_pos" : "candidate_add_form";
      } else {
        if (addedForm)
          for (const variant of regionalVariants(target.regional_variants))
            variant.is_regular = proposal.is_regular;
        let prepared = applyFormsStructure(result, layout);
        if (!isSharedForms(prepared))
          throw new LocalLexiconError("local_candidate_shared_forms");
        let binding = prepared.pos
          .flatMap((value) => value.forms)
          .find((form) => form.id === target!.id)!;
        let content = structuredClone(
          prepared.contents.find((value) => value.id === binding.content_id)!
        );
        const canAdaptEmptyContent =
          !content.pronunciation_slots?.length &&
          !regionalVariants(binding.regional_bindings).some(
            (variant) => variant.component_usages?.length
          ) &&
          isEmptyTemplate(content) &&
          regionalVariants(content.regional_variants).every(
            (variant) => !variant.spelling.trim()
          );
        if (
          prepared.pos
            .flatMap((value) => value.forms)
            .filter((form) => form.content_id === binding.content_id).length > 1
        ) {
          if (!canAdaptEmptyContent) {
            row.message = "candidate_shared_kept";
            continue;
          }
          prepared = detachSharedFormContent(prepared, target.id, {
            preserveBindingIds: true
          });
          binding = prepared.pos
            .flatMap((value) => value.forms)
            .find((form) => form.id === target!.id)!;
          content = prepared.contents.find(
            (value) => value.id === binding.content_id
          )!;
        }
        const referenced =
          !!content.pronunciation_slots?.length ||
          regionalVariants(binding.regional_bindings).some(
            (v) => v.component_usages?.length
          );
        const before = JSON.stringify(content);
        let splitting = false;
        if (!compatible(proposal, content.dialect_rules)) {
          const regions = content.regional_variants;
          if (
            !canAdaptEmptyContent &&
            regions.mode === "common" &&
            proposal.uk.spelling === proposal.us.spelling &&
            regions.common.spelling === proposal.uk.spelling &&
            proposal.uk.dict_phonetic &&
            proposal.us.dict_phonetic
          ) {
            // Split only after explicit consent. Check the common reading before
            // normalizing so annotations, speech caches and references stay intact.
            for (const side of ["uk", "us"] as const)
              reviewVariant(
                row,
                regions.common,
                side,
                proposal[side],
                undefined,
                referenced,
                true
              );
            splitting = !!row.conflicts?.some(
              (c) => c.replaceable && selected?.has(c.key)
            );
            if (!splitting && row.conflicts?.length) {
              const original = {
                spelling: regions.common.spelling,
                dict_phonetic: row.conflicts[0]!.before
              };
              row.uk = original;
              row.us = original;
              row.message = "candidate_filled";
              continue;
            }
          }
          if (
            (!canAdaptEmptyContent && !splitting) ||
            content.regional_variants.mode === "uk_us_many"
          ) {
            row.message = "candidate_dialect_mismatch";
            continue;
          }
          const rules = rulesFor([proposal]);
          const regional = createSharedContentDialectNormalizer(content, [])(
            contentEditorForms(content),
            {
              spelling_mode:
                content.dialect_rules.spelling_mode === "distinguish"
                  ? "distinguish"
                  : rules.spelling_mode,
              phonetic_mode:
                content.dialect_rules.phonetic_mode === "distinguish"
                  ? "distinguish"
                  : rules.phonetic_mode
            },
            "uk"
          );
          if (!regional.ok) {
            row.message = "candidate_dialect_mismatch";
            continue;
          }
          content = contentFromEditor(regional.value);
        }
        if (content.regional_variants.mode === "uk_us_many") {
          row.message = "candidate_many_spellings";
          continue;
        }
        if (splitting && content.regional_variants.mode === "uk_us") {
          for (const change of row.conflicts ?? []) {
            if (
              !change.replaceable ||
              change.dialect === "common" ||
              !selected?.has(change.key)
            )
              continue;
            const variant = content.regional_variants[change.dialect];
            const reading = variant.pronunciations[0]!;
            const replacement = candidatePronunciation(
              proposal[change.dialect],
              change.dialect,
              reading.style ?? "normal"
            );
            variant.pronunciations = [{ ...replacement, id: reading.id }];
            variant.origin = "manual";
          }
        } else if (content.regional_variants.mode === "common")
          reviewVariant(
            row,
            content.regional_variants.common,
            "common",
            proposal.uk,
            selected,
            referenced
          );
        else {
          reviewVariant(
            row,
            content.regional_variants.uk,
            "uk",
            proposal.uk,
            selected,
            referenced
          );
          reviewVariant(
            row,
            content.regional_variants.us,
            "us",
            proposal.us,
            selected,
            referenced
          );
        }
        row.changed = before !== JSON.stringify(content);
        row.message = row.changed
          ? addedForm
            ? "candidate_add_form"
            : "candidate_fill"
          : "candidate_filled";
        if (row.changed)
          result = replaceSharedContent(
            prepared,
            content,
            createStableVariantIdFactory(expandFormContents(prepared), []),
            createPronunciationReferenceIds(prepared)
          );
        const regions = content.regional_variants;
        const uk = primaryRegionalVariant(regions, "uk");
        const us = primaryRegionalVariant(regions, "us");
        row.uk = {
          spelling: uk.spelling,
          dict_phonetic: uk.pronunciations[0]?.dict_phonetic ?? ""
        };
        row.us = {
          spelling: us.spelling,
          dict_phonetic: us.pronunciations[0]?.dict_phonetic ?? ""
        };
        row.uk_actual = uk.pronunciations[0]?.actual_pron ?? "";
        row.us_actual = us.pronunciations[0]?.actual_pron ?? "";
      }
      inline = structuredClone(expandFormContents(result));
    }
  }
  return {
    forms: result,
    rows,
    changed: rows.filter((row) => row.changed).length
  };
}
