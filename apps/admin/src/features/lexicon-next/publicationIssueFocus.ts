import { localeLabels } from "./model";
import { regionalVariants } from "@tsz/shared";
import type {
  NextDraft,
  NextPublicationIssue,
  NextSentence,
  WordCreationStep
} from "@tsz/types";

export function publicationIssueLocation(
  draft: NextDraft,
  issue: NextPublicationIssue,
  target: string,
  sentenceResources: Record<string, NextSentence> = {},
  editors?: {
    definitions: boolean;
    grammar: boolean;
    sentences: boolean;
    forms: boolean;
    relations: boolean;
  }
) {
  const sentence =
    issue.field === "audio_assets"
      ? Object.values(sentenceResources).find((resource) =>
          resource.draft.variants.some(
            (variant) => variant.id === issue.node_id
          )
        )
      : undefined;
  const sentenceVariant = sentence?.draft.variants.find(
    (v) => v.id === issue.node_id
  );
  const sense = draft.senses.find(
    (s) =>
      s.id === issue.node_id ||
      s.definitions.some((d) => d.id === issue.node_id) ||
      s.relations?.some((r) => r.id === issue.node_id) ||
      (sentence && s.sentence_ids?.includes(sentence.id))
  );
  const definition = sense?.definitions.find((d) => d.id === issue.node_id);
  const grammar = draft.grammar_structures?.find(
    (g) =>
      g.id === issue.node_id || g.variants.some((v) => v.id === issue.node_id)
  );
  const matchedGrammarVariant = grammar?.variants.find(
    (v) => v.id === issue.node_id
  );
  const variant =
    matchedGrammarVariant ??
    grammar?.variants.find((v) => !v.content.text.trim());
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
    (sense ? sentence?.id : undefined) ??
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
  const posSenses = sense
    ? draft.senses.filter((row) => row.part_of_speech === sense.part_of_speech)
    : [];
  const senseLabel =
    sense &&
    [
      posSenses.length !== draft.senses.length && sense.part_of_speech,
      `词义 ${posSenses.indexOf(sense) + 1}`
    ]
      .filter(Boolean)
      .join(" · ");
  const localized = (locale: string) => localeLabels[locale] ?? locale;
  const legacyForm = draft.forms.find((row) => row.id === issue.node_id);
  const relation = sense?.relations?.find((row) => row.id === issue.node_id);
  let warningLabel: string | undefined;
  let canLocate = true;
  let definitionLocale = definition?.locale;
  let focusField = issue.field;
  if (issue.field === "audio_assets") {
    if (definition && sense) {
      const number =
        sense.definitions
          .filter((row) => row.locale === definition.locale)
          .indexOf(definition) + 1;
      warningLabel = `${senseLabel} · ${localized(definition.locale)}释义 ${number}`;
      if (definition.locale === "en") {
        const regionalLocales = new Set(
          sense.definitions.map((row) => row.locale)
        );
        definitionLocale = [target, "en-GB", "en-US"].find(
          (locale) =>
            (locale === "en-GB" || locale === "en-US") &&
            !regionalLocales.has(locale)
        );
      }
      canLocate = !!definitionLocale && editors?.definitions !== false;
    } else if (grammar && matchedGrammarVariant) {
      const number =
        draft
          .grammar_structures!.filter(
            (row) => row.part_of_speech === grammar.part_of_speech
          )
          .indexOf(grammar) + 1;
      focusField = "variants";
      canLocate =
        (matchedGrammarVariant.locale === "en-GB" ||
          matchedGrammarVariant.locale === "en-US") &&
        editors?.grammar !== false;
      warningLabel = `${grammar.part_of_speech} · ${localized(matchedGrammarVariant.locale)}语法结构 ${number}`;
    } else if (sentence && sentenceVariant && sense) {
      const number = sense.sentence_ids!.indexOf(sentence.id) + 1;
      canLocate = editors?.sentences !== false;
      warningLabel = `${senseLabel} · ${localized(sentenceVariant.locale)}例句 ${number}`;
    } else if (formVariant && formLocale) {
      const number =
        formVariant.pronunciations.findIndex((row) => row.id === focusNodeId) +
        1;
      warningLabel = `${localized(formLocale)}词形发音 · ${formVariant.spelling} · 读法 ${number}`;
      focusField = "actual_pron";
      canLocate = editors?.forms !== false;
    } else if (legacyForm) {
      canLocate = false;
      warningLabel = `${localized(legacyForm.locale)}词形 · ${legacyForm.text}`;
    }
  } else if (issue.field === "relations" && relation) {
    const type = { derivative: "派生词", synonym: "近义词", antonym: "反义词" }[
      relation.relation
    ];
    canLocate = editors?.relations !== false;
    warningLabel = `${senseLabel} · ${type} · ${relation.pending_target_headword ?? "拓展词"}`;
  } else if (issue.field === "dialect_pairs" && sense) {
    warningLabel = `${senseLabel} · 英美配对`;
  }
  const nodeLocale =
    definitionLocale ??
    variant?.locale ??
    sentenceVariant?.locale ??
    formLocale ??
    legacyForm?.locale;
  return {
    issue,
    focusNodeId,
    focusField,
    warning: warningLabel ? { label: warningLabel, canLocate } : undefined,
    step: (formIssue || legacyForm
      ? "forms"
      : issue.field === "headword"
        ? "preview"
        : "meanings") as WordCreationStep,
    pos: sense
      ? (sense.part_of_speech ?? "")
      : (grammar?.part_of_speech ?? formPos?.pos),
    senseId: sense?.id,
    formId: form?.id,
    locale:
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
    const matching = nodes.filter(
      (node) => node.dataset.v3NodeId === location.focusNodeId
    );
    const expand = matching
      .flatMap((node) => [
        node
          .closest('[role="region"]')
          ?.querySelector<HTMLElement>(
            '.word-sense-section-title[aria-expanded="false"]'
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
            scope?.querySelectorAll<HTMLElement>('[role="region"]') ?? []
          ).find(
            (node) =>
              node.getAttribute("aria-label") ===
              `${localeLabels[location.locale]}释义`
          )
        : undefined;
    region
      ?.querySelector<HTMLElement>(
        '.word-sense-section-title[aria-expanded="false"]'
      )
      ?.click();
    const field =
      (region ?? scope)?.querySelector<HTMLElement>(
        `[data-v3-field="${location.focusField.replace(/[^a-z_]/g, "")}"]`
      ) ??
      scope ??
      (location.step === "forms" && !location.formId && !location.warning
        ? document.querySelector<HTMLElement>('[aria-label="添加基本词性"]')
        : location.issue.field === "headword"
          ? document.querySelector<HTMLElement>(
              'input[data-v3-field="headword"]'
            )
          : undefined);
    // 没有精确字段锚点时聚焦词义本身，不能让任意首个字段因获焦改值。
    const control = field?.matches('[tabindex="-1"]')
      ? field
      : field === scope && scope?.dataset.v3Field === "sense"
        ? scope
        : field?.matches(controlSelector)
          ? field
          : field?.querySelector<HTMLElement>(controlSelector);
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
