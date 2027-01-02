import type {
  NextDefinition,
  NextEquivalentCatalog,
  NextSentence,
  NextSentenceTranslation,
  RichTextV3
} from "@tsz/types";
import { App } from "@nyaapet/ui/admin/overlays";
import {
  displayDefinition,
  type DefinitionSpelling
} from "./definitionSpelling";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import type { SentenceDraftWorkspace } from "./sentenceDrafts";

function hasMarks(value?: RichTextV3) {
  if (!value) return false;
  return value.version === 1
    ? value.spans.length > 0 || value.liaisons.length > 0
    : value.annotations.length > 0;
}

function hasTranslation(row: NextSentenceTranslation) {
  return !!(
    row.content.text.trim() ||
    hasMarks(row.content) ||
    row.metadata?.freedom ||
    row.metadata?.sources.length
  );
}

function hasExample(source: NextSentence, catalog?: NextEquivalentCatalog) {
  // Newly added examples start with all registers and domains selected.
  const changed = (ids: string[], options: { id: string }[] = []) =>
    ids.length !== options.length ||
    options.some(({ id }) => !ids.includes(id));
  return (
    source.revision > 0 ||
    source.draft.variants.some(
      (v) =>
        v.content.text.trim() ||
        hasMarks(v.content) ||
        v.level ||
        v.translations.some(hasTranslation) ||
        v.associations?.length ||
        v.voice_profile ||
        v.audio_assets?.length ||
        v.metadata?.sources.length ||
        v.metadata?.tag_ids?.length ||
        changed(v.metadata?.register_ids ?? [], catalog?.registers) ||
        changed(v.metadata?.domain_ids ?? [], catalog?.domains)
    )
  );
}

export function useMeaningRemoval() {
  const { modal } = App.useApp();
  const { t } = useLexiconEditorTranslation();

  function confirm(
    title: string,
    message: string,
    action: string,
    lines: string[],
    remove: () => void
  ) {
    const preview = lines.map((text) => text.trim()).filter(Boolean);
    modal.confirm({
      title,
      centered: true,
      width: 440,
      className: "meaning-removal-dialog",
      autoFocusButton: "cancel",
      cancelText: t("cancel"),
      okText: action,
      okButtonProps: { danger: true },
      content: (
        <>
          <div>{message}</div>
          {preview.length > 0 && (
            <div className="meaning-removal-preview">
              {preview.map((text, index) => (
                <div key={index}>{text}</div>
              ))}
            </div>
          )}
        </>
      ),
      onOk: remove
    });
  }

  function definition({
    row,
    index,
    label,
    remove,
    defaultStyle = "definition",
    automaticGrammar,
    spelling
  }: {
    row: NextDefinition;
    index: number;
    label: string;
    remove: () => void;
    defaultStyle?: NextDefinition["style"];
    automaticGrammar?: boolean;
    spelling?: DefinitionSpelling;
  }) {
    const text = row.text.trim() || row.content?.text.trim();
    if (
      !text &&
      !row.level &&
      row.style === defaultStyle &&
      (!row.grammar_structure_id || automaticGrammar) &&
      !row.grammar_unbound &&
      !row.associations?.length &&
      !row.audio_assets?.length &&
      !row.voice_profile &&
      !hasMarks(row.content)
    )
      return remove();
    confirm(
      t("meaning_remove_definition_title", { label, index: index + 1 }),
      t(
        row.grammar_structure_id
          ? "meaning_remove_bound_definition"
          : "meaning_remove_definition_help"
      ),
      t("meaning_remove_definition"),
      [
        displayDefinition(
          { version: 2, text: text ?? "", annotations: [] },
          spelling
        ).text
      ],
      remove
    );
  }

  function example({
    source,
    index,
    target,
    medium,
    remove,
    catalog,
    workspace
  }: {
    source: NextSentence;
    index: number;
    target: string;
    medium: string;
    remove: () => void;
    catalog?: NextEquivalentCatalog;
    workspace?: SentenceDraftWorkspace;
  }) {
    if (!hasExample(source, catalog)) return remove();
    const variant =
      source.draft.variants.find((v) => v.locale === target) ??
      source.draft.variants[0];
    const shared = workspace?.hasOtherReference(source.id);
    const saved = source.revision > 0;
    const message = shared
      ? t("meaning_unlink_shared")
      : !saved
        ? t("meaning_remove_new_example")
        : workspace?.changes.some((c) => c.id === source.id)
          ? t("meaning_unlink_edited")
          : t("meaning_unlink_example");
    confirm(
      t("meaning_remove_example_title", { index: index + 1 }),
      message,
      t(
        saved || shared ? "next_sentence_unreference" : "meaning_remove_example"
      ),
      variant
        ? [
            variant.content.text,
            ...variant.translations
              .filter((v) => v.locale === medium)
              .map((v) => v.content.text)
          ]
        : [],
      remove
    );
  }

  function translation(
    row: NextSentenceTranslation,
    index: number,
    remove: () => void
  ) {
    if (!hasTranslation(row)) return remove();
    confirm(
      t("meaning_remove_translation_title", { index: index + 1 }),
      t("meaning_remove_translation_help"),
      t("next_sentence_remove_translation"),
      [row.content.text],
      remove
    );
  }

  return { definition, example, translation };
}
