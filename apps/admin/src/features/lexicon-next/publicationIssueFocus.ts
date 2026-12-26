import {
  defaultLexiconEditorTranslation,
  lexiconLocaleLabel,
  type LexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import {
  partOfSpeechLabel,
  relationLabel
} from "@/features/dictionary/word-creation-v3/presentation";
import { definitionRowsForLocale, grammarNumbers } from "./model";
import { regionalVariants } from "@tsz/shared";
import type { NextDraft, NextSentence, WordCreationStep } from "@tsz/types";
import {
  isEntryAssistantLocale,
  isSentenceReviewIssue,
  type EntryAssistantIssue
} from "./entryAssistant";

import { sentenceStyles, translationStyle } from "./sentenceModel";

export interface ReviewDescription {
  label: string;
  original: string;
  translation?: string;
  translationInfo?: string;
  definition?: string;
  canLocate?: boolean;
}

function sentenceIssueLocation(
  draft: NextDraft,
  issue: EntryAssistantIssue,
  resources: Record<string, NextSentence>,
  canLocate: boolean,
  t: LexiconEditorTranslation
) {
  const review = isSentenceReviewIssue(issue);
  if (
    !review &&
    issue.field !== "audio_assets" &&
    issue.field !== "translations" &&
    issue.field !== "sentence_level"
  )
    return;
  if (
    review &&
    (!issue.meaning_id ||
      !issue.sentence_id ||
      !issue.variant_id ||
      !issue.target_locale)
  )
    return;
  const variantId = issue.variant_id ?? issue.node_id;
  const sentence = issue.sentence_id
    ? resources[issue.sentence_id]
    : Object.values(resources).find((resource) =>
        resource.draft.variants.some((variant) => variant.id === variantId)
      );
  const variant = sentence?.draft.variants.find((row) => row.id === variantId);
  if (
    !sentence ||
    !variant ||
    !isEntryAssistantLocale(variant.locale) ||
    (issue.target_locale && issue.target_locale !== variant.locale)
  )
    return;
  const meaning = draft.meanings.find(
    (row) =>
      row.sentence_ids?.includes(sentence.id) &&
      (!issue.meaning_id || row.id === issue.meaning_id)
  );
  if (!meaning) return;
  const translation = variant.translations.find(
    (row) => row.id === issue.translation_id
  );
  if (issue.field === "sentence_translation_review" && !translation) return;
  if (review && issue.node_id !== (translation?.id ?? variant.id)) return;
  const samePos = draft.meanings.filter(
    (row) => row.part_of_speech === meaning.part_of_speech
  );
  const name = [
    samePos.length !== draft.meanings.length &&
      meaning.part_of_speech &&
      partOfSpeechLabel(meaning.part_of_speech, t, meaning.part_of_speech),
    t("next_editor_issue_meaning", {
      index: draft.meanings.indexOf(meaning) + 1
    })
  ]
    .filter(Boolean)
    .join(" · ");
  const kind = translation
    ? t("next_sentence_translation_label")
    : review
      ? t("next_sentence_usage_label")
      : issue.field === "translations"
        ? t("next_sentence_translation_label")
        : "";
  const exampleLabel = t("next_sentence_reference_label", {
    locale: lexiconLocaleLabel(variant.locale, t),
    index: meaning.sentence_ids!.indexOf(sentence.id) + 1
  });
  const label = [name, exampleLabel, kind].filter(Boolean).join(" · ");
  const definition = (
    meaning.definitions.find((row) => row.locale === variant.locale) ??
    meaning.definitions.find((row) => row.locale === "en")
  )?.text;
  const style = translation && translationStyle(translation);
  const freedom = translation?.metadata?.freedom;
  const description: ReviewDescription | undefined = review
    ? {
        label,
        original: variant.content.text,
        translation: translation?.content.text,
        translationInfo: translation
          ? [
              style
                ? t(sentenceStyles[style])
                : t("next_sentence_translation_invalid_freedom"),
              freedom != null
                ? t("next_sentence_freedom") + " " + freedom + "%"
                : undefined
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined,
        definition,
        canLocate
      }
    : undefined;
  return {
    issue,
    focusNodeId: translation?.id ?? sentence.id,
    focusField:
      translation || issue.field === "translations"
        ? "translations"
        : issue.field === "sentence_level"
          ? "level"
          : "audio_assets",
    warning: { label, canLocate },
    review: description,
    step: "meanings" as const,
    pos: meaning.part_of_speech ?? "",
    meaningId: meaning.id,
    formId: undefined,
    sentenceVariantId: variant.id,
    locale: variant.locale
  };
}

export function publicationIssueLocation(
  draft: NextDraft,
  issue: EntryAssistantIssue,
  target: string,
  sentenceResources: Record<string, NextSentence> = {},
  editors?: {
    definitions: boolean;
    grammar: boolean;
    sentences: boolean;
    forms: boolean;
    relations: boolean;
  },
  t: LexiconEditorTranslation = defaultLexiconEditorTranslation
) {
  const example = sentenceIssueLocation(
    draft,
    issue,
    sentenceResources,
    editors?.sentences !== false,
    t
  );
  if (example) return example;
  const meaning = draft.meanings.find(
    (s) =>
      s.id === issue.node_id ||
      s.definitions.some((d) => d.id === issue.node_id) ||
      s.relations?.some((r) => r.id === issue.node_id)
  );
  const definition = meaning?.definitions.find((d) => d.id === issue.node_id);
  const grammar = draft.grammar_structures?.find(
    (g) =>
      g.id === issue.node_id || g.variants.some((v) => v.id === issue.node_id)
  );
  const matchedGrammarVariant = grammar?.variants.find(
    (v) => v.id === issue.node_id
  );
  const variant =
    matchedGrammarVariant ??
    (issue.field === "sub_pos"
      ? undefined
      : grammar?.variants.find((v) => !v.content.text.trim()));
  const editor = draft.form_editor;
  const pos = editor?.pos.find(
    (p) =>
      p.pos_id === issue.node_id ||
      p.form_groups.some(
        (g) =>
          g.id === issue.node_id ||
          g.members.some((m) => m.id === issue.node_id)
      ) ||
      p.forms.some(
        (f) =>
          f.id === issue.node_id ||
          regionalVariants(f.regional_bindings).some(
            (v) =>
              typeof v === "object" &&
              v &&
              (v.id === issue.node_id ||
                v.pronunciations.some((p) => p.id === issue.node_id))
          )
      )
  );
  const content = editor?.contents.find(
    (c) =>
      c.id === issue.node_id ||
      regionalVariants(c.regional_variants).some(
        (v) =>
          typeof v === "object" &&
          v &&
          (v.id === issue.node_id ||
            v.pronunciations.some((p) => p.id === issue.node_id))
      )
  );
  const form = editor?.pos
    .flatMap((p) => p.forms)
    .find(
      (f) =>
        f.id === issue.node_id ||
        f.content_id === content?.id ||
        regionalVariants(f.regional_bindings).some(
          (v) =>
            v.id === issue.node_id ||
            v.pronunciations.some((p) => p.id === issue.node_id)
        )
    );
  const binding =
    form &&
    regionalVariants(form.regional_bindings).find(
      (v) =>
        v.id === issue.node_id ||
        v.pronunciations.some((p) => p.id === issue.node_id)
    );
  const focusNodeId =
    binding?.pronunciations.find((p) => p.id === issue.node_id)
      ?.content_slot_id ??
    binding?.content_slot_id ??
    matchedGrammarVariant?.id ??
    issue.node_id;
  const formPos =
    pos ?? editor?.pos.find((p) => p.forms.some((f) => f.id === form?.id));
  const formIssue =
    !!formPos ||
    !!content ||
    ["forms", "form_editor", "form_groups", "members"].includes(issue.field);
  const formContent =
    content ?? editor?.contents.find((c) => c.id === form?.content_id);
  const matchesPronunciation = (v: { pronunciations: { id: string }[] }) =>
    v.pronunciations.some((p) => p.id === focusNodeId);
  const formVariant =
    formContent &&
    regionalVariants(formContent.regional_variants).find(matchesPronunciation);
  const formLocale =
    formVariant &&
    formContent &&
    (formContent.regional_variants.mode === "common"
      ? "en"
      : regionalVariants(formContent.regional_variants, "us").some(
            matchesPronunciation
          )
        ? "en-US"
        : "en-GB");
  const posMeanings = meaning
    ? draft.meanings.filter(
        (row) => row.part_of_speech === meaning.part_of_speech
      )
    : [];
  const meaningLabel =
    meaning &&
    [
      posMeanings.length !== draft.meanings.length &&
        meaning.part_of_speech &&
        partOfSpeechLabel(meaning.part_of_speech, t, meaning.part_of_speech),
      t("next_editor_issue_meaning", {
        index: draft.meanings.indexOf(meaning) + 1
      })
    ]
      .filter(Boolean)
      .join(" · ");
  const localized = (locale: string) => lexiconLocaleLabel(locale, t);
  const legacyForm = draft.forms.find((row) => row.id === issue.node_id);
  const relation = meaning?.relations?.find((row) => row.id === issue.node_id);
  let warningLabel: string | undefined;
  let canLocate = true;
  let definitionLocale = definition?.locale;
  let focusField = issue.field;
  if (issue.field === "follow_along_readiness" && issue.target_locale) {
    focusField =
      issue.target_locale === "en-US"
        ? "synthesis.us.source"
        : "synthesis.uk.source";
  }
  if (definition && meaning) {
    const number =
      definitionRowsForLocale(meaning.definitions, definition.locale).indexOf(
        definition
      ) + 1;
    const rowLabel = t(
      definition.locale.startsWith("zh")
        ? "next_editor_explanation_for_locale"
        : "next_editor_definition_for_locale",
      { locale: localized(definition.locale) }
    );
    warningLabel = `${meaningLabel} · ${rowLabel} ${number}`;
    if (issue.field === "associations") focusField = "audio_assets";
    if (definition.locale === "en") definitionLocale = target;
    canLocate = !!definitionLocale && editors?.definitions !== false;
  } else if (grammar) {
    const number = grammarNumbers(draft.grammar_structures).get(grammar.id)!;
    if (issue.field === "audio_assets") focusField = "variants";
    canLocate =
      (issue.field === "sub_pos" ||
        variant?.locale === "en-GB" ||
        variant?.locale === "en-US") &&
      editors?.grammar !== false;
    const region =
      matchedGrammarVariant ??
      (issue.field === "variants" ? variant : undefined);
    warningLabel = `${partOfSpeechLabel(grammar.part_of_speech, t, grammar.part_of_speech)} · ${t("next_editor_issue_grammar", { locale: region ? localized(region.locale) : "", index: number }).trim()}`;
  } else if (issue.field === "audio_assets") {
    if (formVariant && formLocale) {
      const number =
        formVariant.pronunciations.findIndex((row) => row.id === focusNodeId) +
        1;
      warningLabel = t("next_editor_issue_form_reading", {
        locale: localized(formLocale),
        spelling: formVariant.spelling,
        index: number
      });
      focusField = "actual_pron";
      canLocate = editors?.forms !== false;
    } else if (legacyForm) {
      canLocate = false;
      warningLabel = `${t("next_editor_forms_for_locale", { locale: localized(legacyForm.locale) })} · ${legacyForm.text}`;
    }
  } else if (issue.field === "relations" && relation) {
    const type = relationLabel(relation.relation, t);
    canLocate = editors?.relations !== false;
    warningLabel = `${meaningLabel} · ${type} · ${relation.pending_target_headword ?? t("related_words")}`;
  } else if (issue.field === "dialect_pairs" && meaning) {
    warningLabel = `${meaningLabel} · ${t("next_editor_issue_dialect_pair")}`;
  } else if (meaning?.id === issue.node_id) warningLabel = meaningLabel;
  else if (formPos)
    warningLabel = partOfSpeechLabel(formPos.pos, t, formPos.pos);
  const nodeLocale =
    definitionLocale ?? variant?.locale ?? formLocale ?? legacyForm?.locale;
  return {
    issue,
    focusNodeId,
    focusField,
    review: undefined,
    sentenceVariantId: undefined,
    warning: warningLabel ? { label: warningLabel, canLocate } : undefined,
    step: (formIssue || legacyForm
      ? "forms"
      : issue.field === "headword"
        ? "preview"
        : "meanings") as WordCreationStep,
    pos: meaning
      ? (meaning.part_of_speech ?? "")
      : (grammar?.part_of_speech ?? formPos?.pos),
    meaningId: meaning?.id,
    formId: form?.id,
    locale:
      issue.target_locale ??
      /en-(GB|US)/.exec(issue.message)?.[0] ??
      (nodeLocale?.startsWith("en-") ? nodeLocale : target)
  };
}

export type PublicationIssueLocation = ReturnType<
  typeof publicationIssueLocation
>;

export function focusPublicationIssue(
  location: PublicationIssueLocation,
  signal: AbortSignal,
  onDone: () => void
) {
  let frame = 0;
  let opened = false;
  const attempt = () => {
    if (signal.aborted) return;
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>("[data-v3-node-id]")
    );
    const matching = nodes.filter((node) => {
      if (node.dataset.v3NodeId !== location.focusNodeId) return false;
      if (!location.sentenceVariantId) return true;
      return (
        node.closest<HTMLElement>('[data-v3-field="meaning"]')?.dataset
          .v3NodeId === location.meaningId &&
        node.closest<HTMLElement>("[data-sentence-variant-id]")?.dataset
          .sentenceVariantId === location.sentenceVariantId
      );
    });
    const expand = matching
      .flatMap((node) => [
        node
          .closest('[role="region"]')
          ?.querySelector<HTMLElement>(
            '.word-meaning-section-title[aria-expanded="false"]'
          ),
        node
          .closest("[data-relation-type]")
          ?.querySelector<HTMLElement>(
            '.word-relation-collapse[aria-expanded="false"]'
          )
      ])
      .find((control) => control && !control.closest("[hidden], [inert]"));
    if (expand && frame++ < 10) {
      expand.click();
      requestAnimationFrame(attempt);
      return;
    }
    const scopes = matching.filter(
      (node) => !node.closest("[hidden], [inert]")
    );
    const scope =
      scopes.find((node) => node.dataset.v3Field === location.focusField) ??
      scopes[0];
    const controlSelector =
      'input:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [role="combobox"], button:not([disabled])';
    if (!opened && location.formId) {
      const trigger = Array.from(
        document.querySelectorAll<HTMLElement>("[data-v3-open-content]")
      ).find((node) => node.dataset.v3OpenContent === location.formId);
      if (trigger && !trigger.closest("[hidden], [inert]")) {
        trigger.click();
        opened = true;
        requestAnimationFrame(attempt);
        return;
      }
    }
    const region =
      location.issue.field === "definitions"
        ? Array.from(
            scope?.querySelectorAll<HTMLElement>("[data-definition-locale]") ??
              []
          ).find((node) => node.dataset.definitionLocale === location.locale)
        : undefined;
    const expandDefinition = region?.querySelector<HTMLElement>(
      '.word-meaning-section-title[aria-expanded="false"]'
    );
    if (expandDefinition && frame++ < 10) {
      expandDefinition.click();
      requestAnimationFrame(attempt);
      return;
    }
    const field =
      (region ?? scope)?.querySelector<HTMLElement>(
        `[data-v3-field="${location.focusField.replace(/[^a-z_]/g, "")}"]`
      ) ??
      scope ??
      (location.step === "forms" && !location.formId && !location.warning
        ? document.querySelector<HTMLElement>(
            ".word-add-basic-pos-select input:not([disabled]), button.word-add-basic-pos-button:not([disabled])"
          )
        : location.issue.field === "headword"
          ? document.querySelector<HTMLElement>(
              'input[data-v3-field="headword"]'
            )
          : undefined);
    // 没有精确字段锚点时聚焦词义本身，不能让任意首个字段因获焦改值。
    const control =
      (field?.matches('[tabindex="-1"]')
        ? field
        : field === scope && scope?.dataset.v3Field === "meaning"
          ? scope
          : field?.matches(controlSelector)
            ? field
            : field?.querySelector<HTMLElement>(controlSelector)) ??
      (location.sentenceVariantId
        ? scope?.closest<HTMLElement>("[data-sentence-variant-id]")
        : undefined);
    if (
      control &&
      !control.closest('[hidden], [inert], [aria-hidden="true"]')
    ) {
      control.scrollIntoView({ block: "center" });
      control.focus();
      onDone();
      return;
    }
    if (frame++ < 10) requestAnimationFrame(attempt);
    else onDone();
  };
  requestAnimationFrame(attempt);
}
