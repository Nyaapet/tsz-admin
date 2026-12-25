import {
  lexiconLocaleLabel,
  type LexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import { localizedCatalogName } from "@/features/dictionary/part-of-speech/catalog";
import { countV3PosFormIncomplete } from "@/features/dictionary/word-creation-v3/posCompletion";
import {
  languageSummary,
  partOfSpeechLabel
} from "@/features/dictionary/word-creation-v3/presentation";
import type {
  V3ProductProgressDetail,
  V3ProductProgressKey
} from "@/features/dictionary/word-creation-v3/readiness";
import { expandFormContents } from "@tsz/shared";
import type {
  NextDialectUsage,
  NextDraft,
  NextForm,
  NextSentence,
  PartOfSpeechCatalogResponse,
  WordConcreteFormV3
} from "@tsz/types";
import {
  definitionSpelling,
  grammarBindingIssues,
  grammarSubPosCodes,
  grammarText,
  preferredLocaleRows,
  meaningSummary
} from "./model";
import { sentenceError } from "./sentenceModel";

export interface EntryOverviewOptions {
  language?: string;
  target?: string;
  medium?: string;
  catalog?: PartOfSpeechCatalogResponse;
  sentenceResources?: Readonly<Record<string, NextSentence>>;
  examplesLoading?: boolean;
  dialectUsageFor?: (meaningId: string) => NextDialectUsage;
}

type ProgressItem = Omit<
  V3ProductProgressDetail,
  "items" | "count" | "dialect"
>;
type ProgressRow = {
  key: V3ProductProgressKey;
  completed: boolean;
  value: string | number;
  details: V3ProductProgressDetail[];
};

function spellings(form: WordConcreteFormV3): NextForm[] {
  const variants = form.regional_variants;
  if (variants.mode === "common") {
    return [
      { id: variants.common.id, locale: "en", text: variants.common.spelling }
    ];
  }
  return (["uk", "us"] as const).flatMap((side) =>
    (variants.mode === "uk_us_many" ? variants[side] : [variants[side]]).map(
      (variant) => ({
        id: variant.id,
        locale: side === "uk" ? "en-GB" : "en-US",
        text: variant.spelling
      })
    )
  );
}

function filledForms(rows: NextForm[]): NextForm[] {
  return [
    ...new Map(
      rows.filter((row) => row.text.trim()).map((row) => [row.id, row])
    ).values()
  ];
}

export function entryOverviewRows(
  draft: NextDraft | undefined,
  {
    language = "en",
    target = "en-GB",
    medium = "zh-Hans",
    catalog,
    sentenceResources,
    examplesLoading = false,
    dialectUsageFor
  }: EntryOverviewOptions,
  t: LexiconEditorTranslation,
  interfaceLocale: string
): ProgressRow[] {
  const languageInfo = languageSummary(language, t, interfaceLocale);
  const languageIdentified =
    Boolean(draft?.headword.trim()) && languageInfo.identified;
  const positions = draft?.form_editor
    ? expandFormContents(draft.form_editor).pos
    : [];
  const meanings = draft?.meanings ?? [];
  const groups = draft?.meaning_groups ?? [];
  const grammars = draft?.grammar_structures ?? [];
  const posCatalog = new Map(catalog?.items.map((item) => [item.code, item]));
  const labelFor = (code: string) => {
    const item = posCatalog.get(code);
    if (item) return localizedCatalogName(item, interfaceLocale);
    return code ? partOfSpeechLabel(code, t) : t("next_editor_pos_unspecified");
  };
  const posCodes = [
    ...new Set(
      draft?.form_editor
        ? positions.map((pos) => pos.pos)
        : meanings.flatMap((meaning) =>
            meaning.part_of_speech ? [meaning.part_of_speech] : []
          )
    )
  ];
  const detailCodes = [
    ...new Set([
      ...posCodes,
      ...grammars.map((grammar) => grammar.part_of_speech),
      ...meanings.map((meaning) => meaning.part_of_speech ?? "")
    ])
  ];
  const groupByPos = (
    items: { pos: string; detail: ProgressItem }[]
  ): V3ProductProgressDetail[] =>
    detailCodes.flatMap((pos) => {
      const details = items
        .filter((item) => item.pos === pos)
        .map((item) => item.detail);
      return details.length
        ? [{ key: pos, label: labelFor(pos), items: details }]
        : [];
    });

  const legacyForms = filledForms(draft?.forms ?? []);
  const formsByPos = positions.map((pos) => ({
    pos,
    rows: filledForms(pos.forms.flatMap(spellings))
  }));
  const forms = filledForms([
    ...legacyForms,
    ...formsByPos.flatMap(({ rows }) => rows)
  ]);
  const formLabel = (form: NextForm) => ({
    key: form.id,
    label: t("next_editor_locale_details", {
      locale: lexiconLocaleLabel(form.locale, t),
      text: form.text.trim()
    })
  });
  const formsComplete = draft?.form_editor
    ? formsByPos.length > 0 &&
      formsByPos.every(
        ({ pos, rows }) =>
          rows.length > 0 && countV3PosFormIncomplete(pos) === 0
      )
    : ["en-GB", "en-US"].every(
        (locale) => preferredLocaleRows(legacyForms, locale).length > 0
      );
  const groupDetails = groups.map((group) => {
    const names = [group.name_zh.trim(), group.name_en.trim()].filter(Boolean);
    return {
      key: group.id,
      label: names.join(" · ") || t("next_editor_group_missing"),
      pending: names.length < 2
    };
  });
  const namedGroups = new Set(
    groupDetails.filter((group) => !group.pending).map(({ key }) => key)
  );
  const grammarIssues = new Set(
    draft
      ? grammarBindingIssues(draft, catalog).map((issue) => issue.node_id)
      : []
  );
  const grammarDetails = grammars.map((grammar) => {
    const text = grammarText(grammar, target).trim();
    const subParts = posCatalog.get(grammar.part_of_speech)?.sub_parts;
    const subLabels = grammarSubPosCodes(grammar).map((code) => {
      const part = subParts?.find((item) => item.code === code);
      return part ? localizedCatalogName(part, interfaceLocale) : code;
    });
    return {
      pos: grammar.part_of_speech,
      detail: {
        key: grammar.id,
        label: [...subLabels, text || t("entry_overview_pending_content")]
          .filter(Boolean)
          .join(" · "),
        pending: grammarIssues.has(grammar.id)
      }
    };
  });
  const meaningDetails = meanings.map((meaning) => {
    const summary = meaningSummary(
      meaning,
      target,
      medium,
      draft && definitionSpelling(draft, meaning.id, target)
    );
    const usage = dialectUsageFor?.(meaning.id) ?? "general";
    const locales = usage === "general" ? ["en-GB", "en-US"] : [usage];
    const englishFilled = locales.every((locale) =>
      preferredLocaleRows(meaning.definitions, locale).some((row) =>
        row.text.trim()
      )
    );
    const mediumFilled =
      meaning.no_equivalents?.includes(medium) ||
      [...meaning.definitions, ...meaning.equivalents].some(
        (row) => row.locale === medium && row.text.trim()
      );
    const complete = Boolean(
      meaning.part_of_speech &&
      englishFilled &&
      mediumFilled &&
      !grammarIssues.has(meaning.id) &&
      !meaning.definitions.some(({ id }) => grammarIssues.has(id)) &&
      (!draft?.meaning_groups ||
        namedGroups.has(meaning.meaning_group_id ?? ""))
    );
    return {
      pos: meaning.part_of_speech ?? "",
      detail: {
        key: meaning.id,
        label: summary || t("dialect_pair_missing"),
        pending: !complete
      }
    };
  });
  const exampleDetails = sentenceResources
    ? [
        ...new Set(meanings.flatMap((meaning) => meaning.sentence_ids ?? []))
      ].map((id) => {
        const resource = sentenceResources[id];
        const variant = resource?.draft.variants.find(
          (row) => row.locale === target
        );
        const text = variant?.content.text.trim();
        const label = resource
          ? t("next_sentence_no_example_for_locale", {
              locale: lexiconLocaleLabel(target, t)
            })
          : t(
              examplesLoading
                ? "entry_overview_examples_loading"
                : "next_sentence_linked_not_loaded"
            );
        return {
          key: id,
          label: text || label,
          pending: !text || !variant || Boolean(sentenceError(variant, t))
        };
      })
    : [];

  return [
    {
      key: "dialect",
      value: languageIdentified ? "完成" : "未完成",
      completed: languageIdentified,
      details: [{ key: "language", label: languageInfo.label }]
    },
    {
      key: "parts_of_speech",
      value: posCodes.length,
      completed: posCodes.length > 0,
      details: posCodes.map((code) => ({ key: code, label: labelFor(code) }))
    },
    {
      key: "forms",
      value: forms.length,
      completed: formsComplete,
      details: [
        ...groupByPos(
          formsByPos.flatMap(({ pos, rows }) =>
            rows.map((row) => ({ pos: pos.pos, detail: formLabel(row) }))
          )
        ),
        ...legacyForms.map(formLabel)
      ]
    },
    {
      key: "meaning_groups",
      value: groups.length,
      completed:
        groupDetails.length > 0 &&
        groupDetails.every((group) => !group.pending),
      details: groupDetails
    },
    {
      key: "grammar_structures",
      value: grammarDetails.length,
      completed:
        grammarDetails.length > 0 &&
        grammarDetails.every(({ detail }) => !detail.pending),
      details: groupByPos(grammarDetails)
    },
    {
      key: "meanings",
      value: meaningDetails.length,
      completed:
        meaningDetails.length > 0 &&
        meaningDetails.every(({ detail }) => !detail.pending),
      details: groupByPos(meaningDetails)
    },
    {
      key: "sentences",
      value: sentenceResources ? exampleDetails.length : "—",
      completed:
        exampleDetails.length > 0 &&
        exampleDetails.every((example) => !example.pending),
      details: sentenceResources
        ? exampleDetails
        : [
            {
              key: "unavailable",
              label: t("entry_overview_examples_unavailable")
            }
          ]
    }
  ];
}
