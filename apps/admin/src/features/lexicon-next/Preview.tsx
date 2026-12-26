import { DialectPreview } from "./DialectPairs";
import type { NextDialectMeaning } from "@tsz/types";
import { useId } from "react";
import { RelationsPreview } from "./Relations";
import { PhraseComponentSummary } from "./PhraseComponentWords";
import { SentenceExamplesPreview } from "./MeaningSentenceExamples";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import { EquivalentPreview } from "./EquivalentPreview";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import { toRichTextV2 } from "@tsz/voice-editor/core";
import {
  PronunciationPreviewControls,
  PronunciationPreviewProvider
} from "@/features/dictionary/word-creation/PronunciationPreview";
import { EntryDialectContext } from "@/features/settings/useDialectPreference";
import {
  lexiconLocaleLabel,
  type LexiconEditorTranslation,
  useLexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import { localizedCatalogName } from "@/features/dictionary/part-of-speech/catalog";
import { partOfSpeechLabel } from "@/features/dictionary/word-creation-v3/presentation";
import { Alert, Button, Card, Empty } from "@tsz/ui/admin/display";
import type {
  NextDefinition,
  NextDraft,
  NextEntryView,
  NextGrammarIssue,
  PartOfSpeechCatalogResponse,
  NextMeaning,
  NextPublication,
  NextSentence
} from "@tsz/types";
import { draftForms, grammarNumbers } from "./model";
import "./preview.css";
import "./sentences.css";

function Lines({
  rows,
  missing,
  textClassName
}: {
  rows: { id: string; locale: string; text: string }[];
  missing: string;
  textClassName?: string;
}) {
  const { t } = useLexiconEditorTranslation();
  return rows.length ? (
    <ul>
      {rows.map((row) => (
        <li key={row.id}>
          <span className="lexicon-next-muted">
            {lexiconLocaleLabel(row.locale, t)}：
          </span>
          <span className={textClassName}>
            {row.text || t("next_editor_empty_brackets")}
          </span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="lexicon-next-muted">
      {t("next_editor_missing_section", { section: missing })}
    </p>
  );
}
export function PublishedExamples({
  texts,
  meaningId,
  target,
  medium,
  heading
}: {
  texts: NonNullable<NextPublication["sentence_texts"]>;
  meaningId: string;
  target: string;
  medium: string;
  heading?: string;
}) {
  const group = texts.by_meaning.find((item) => item.meaning_id === meaningId);
  if (!group) return null;
  const variants = group.example_indices.flatMap(
    (index) => texts.examples[index]?.filter((v) => v.locale === target) ?? []
  );
  if (!variants.length) return null;
  return (
    <div>
      {heading && <h3>{heading}</h3>}
      <ul className="lexicon-review-sentence-texts">
        {variants.map((variant, i) => (
          <li key={i}>
            <span className="lexicon-next-sentence-text" lang={variant.locale}>
              {variant.text}
            </span>
            {variant.translations
              .filter((row) => row.locale === medium)
              .map((row, j) => (
                <p key={j} lang={row.locale}>
                  {row.text}
                </p>
              ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReviewForms({ rows }: { rows: NextEntryView["forms"] }) {
  const { t } = useLexiconEditorTranslation();
  return rows.length ? (
    <dl className="lexicon-review-forms">
      {[...new Set(rows.map((row) => row.locale))].map((locale) => (
        <div key={locale}>
          <dt>{lexiconLocaleLabel(locale, t)}</dt>
          <dd>
            <ul>
              {rows
                .filter((row) => row.locale === locale)
                .map((row) => (
                  <li key={row.id} className="tsz-words">
                    {row.text || t("next_editor_empty_brackets")}
                  </li>
                ))}
            </ul>
          </dd>
        </div>
      ))}
    </dl>
  ) : (
    <p className="lexicon-next-muted">
      {t("next_editor_missing_section", { section: t("next_editor_forms") })}
    </p>
  );
}
export function Definitions({
  rows,
  playbackLocale,
  missing,
  issues,
  grammarTitle,
  grammarCatalogStatus
}: {
  rows: NextDefinition[];
  playbackLocale?: string;
  missing: string;
  issues?: NextGrammarIssue[];
  grammarTitle?: (id: string) => string;
  grammarCatalogStatus?: "loading" | "error";
}) {
  const { t } = useLexiconEditorTranslation();
  return rows.length ? (
    <ul className="lexicon-review-definitions">
      {rows.map((row) => {
        const audioLocale = playbackLocale ?? row.locale;
        const english = row.locale === "en" || row.locale.startsWith("en-");
        const content = row.content ?? {
          version: 2 as const,
          text: row.text,
          annotations: []
        };
        return (
          <li key={row.id}>
            <div className="lexicon-review-definition-text">
              {english ? (
                <>
                  <PronunciationPreviewControls
                    pronunciationId={row.id}
                    recommendationArea="meaning"
                    playbackOnly
                    assetOnly
                    dialect={
                      audioLocale === "en-GB"
                        ? "uk"
                        : audioLocale === "en-US"
                          ? "us"
                          : "common"
                    }
                    ariaLabelPrefix={missing}
                    content={toRichTextV2(content)}
                    voiceProfile={row.voice_profile}
                    audioAssets={row.audio_assets}
                  />
                  <RichTextReadOnly
                    className="lexicon-next-sentence-text is-reading-size"
                    value={content}
                    emptyText={t("next_editor_empty_brackets")}
                  />
                </>
              ) : (
                <span>{row.text || t("next_editor_empty_brackets")}</span>
              )}
            </div>
            <span className="lexicon-next-muted">
              {lexiconLocaleLabel(row.locale, t)} ·{" "}
              {row.level ?? t("next_editor_preview_no_level")} ·{" "}
              {row.style === "sentence"
                ? t("next_editor_style_sentence")
                : t("next_editor_definition_mode")}{" "}
              ·{" "}
              {row.grammar_unbound
                ? t("next_editor_grammar_unbound")
                : row.grammar_structure_id
                  ? issues?.some(
                      (issue) =>
                        issue.node_id === row.id &&
                        issue.field === "grammar_structure_id"
                    )
                    ? t("next_editor_grammar_broken")
                    : grammarCatalogStatus === "loading"
                      ? t("next_editor_grammar_checking")
                      : grammarCatalogStatus === "error"
                        ? t("next_editor_grammar_unchecked")
                        : t("next_editor_grammar_linked")
                  : t("next_editor_grammar_unselected")}
              {grammarTitle && row.grammar_structure_id && (
                <> · {grammarTitle(row.grammar_structure_id)}</>
              )}
            </span>
            {grammarTitle &&
              row.associations?.map((a) => (
                <div key={a.id}>
                  {a.source_segments.map((s) => s.surface).join(" … ")} ·{" "}
                  {a.target.state === "pending"
                    ? [
                        t("review_pending_link"),
                        a.target.headword,
                        a.target.gloss
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : t("review_linked")}
                </div>
              ))}
          </li>
        );
      })}
    </ul>
  ) : (
    <p className="lexicon-next-muted">
      {t("next_editor_missing_section", { section: missing })}
    </p>
  );
}
function MeaningGroups({ groups }: { groups: NextDraft["meaning_groups"] }) {
  const { t } = useLexiconEditorTranslation();
  return groups?.length ? (
    <section aria-label={t("meaning_groups")}>
      <h4>{t("meaning_groups")}</h4>
      <ul>
        {groups.map((group) => (
          <li key={group.id} className="lexicon-next-meaning-group">
            <div>
              {group.name_zh || t("next_editor_blank_chinese")}
              {group.subtitle_zh?.trim() && (
                <div className="lexicon-next-muted">{group.subtitle_zh}</div>
              )}
            </div>
            <div className="tsz-words">
              {group.name_en || t("next_editor_blank_english")}
              {group.subtitle_en?.trim() && (
                <div className="lexicon-next-muted">{group.subtitle_en}</div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  ) : null;
}
function meaningGroupName(
  t: LexiconEditorTranslation,
  groups: NextDraft["meaning_groups"],
  id?: string
) {
  const group = groups?.find((row) => row.id === id);
  return group
    ? ` · ${group.name_zh || group.name_en || t("next_editor_group_missing")}`
    : "";
}
function MeaningMetadataSummary({
  meaning
}: {
  meaning: Pick<NextMeaning, "level" | "frequency" | "depends_on_context">;
}) {
  const { t } = useLexiconEditorTranslation();
  const items = [
    meaning.level && t("next_editor_meaning_level", { level: meaning.level }),
    meaning.frequency !== undefined &&
      t("next_editor_frequency", { frequency: meaning.frequency }),
    meaning.depends_on_context !== undefined &&
      t("next_editor_context", {
        answer: t(
          meaning.depends_on_context ? "next_editor_yes" : "next_editor_no"
        )
      })
  ].filter(Boolean);
  return items.length ? <p>{items.join(" · ")}</p> : null;
}
export function Preview({
  relationTargets,
  dialectMeanings,
  dialectDraft,
  published = false,
  view,
  requests,
  sentenceDetailsAvailable = false,
  sentenceResources,
  publishedSentenceTexts,
  catalog,
  grammarCatalogStatus,
  retryGrammarCatalog,
  onEditSentenceLevel
}: {
  catalog?: PartOfSpeechCatalogResponse;
  grammarCatalogStatus?: "loading" | "error";
  retryGrammarCatalog?: () => void;
  onEditSentenceLevel?: (meaningId: string, variantId: string) => void;
  view: NextEntryView;
  dialectMeanings?: NextDialectMeaning[];
  dialectDraft?: NextDraft;
  published?: boolean;
  sentenceDetailsAvailable?: boolean;
  sentenceResources?: Record<string, NextSentence>;
  publishedSentenceTexts?: NextPublication["sentence_texts"];
  relationTargets?: NextPublication["snapshot"]["relation_targets"];
  requests?: LexiconNextRequests;
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  const headingId = useId();
  const invalidDefinitions = new Set(
    view.grammar_issues
      ?.filter((issue) => issue.field === "grammar_structure_id")
      .map((issue) => issue.node_id)
  );
  const warnings = [
    ...new Set(view.grammar_issues?.map((issue) => issue.message))
  ];
  const posByMeaning = new Map(
    dialectDraft?.meanings.map((meaning) => {
      const code = meaning.part_of_speech;
      const item = catalog?.items.find((row) => row.code === code);
      return [
        meaning.id,
        item
          ? localizedCatalogName(item, i18n.language)
          : code && partOfSpeechLabel(code, t, code)
      ];
    })
  );
  return (
    <EntryDialectContext.Provider
      value={view.target_locale === "en-US" ? "en-US" : "en-GB"}
    >
      <PronunciationPreviewProvider readOnly>
        <section
          className="lexicon-next-preview lexicon-review-content"
          aria-labelledby={headingId}
        >
          <Card
            className="lexicon-review-overview"
            aria-labelledby={headingId}
            title={<h2 id={headingId}>{t("review_draft")}</h2>}
          >
            <div className="lexicon-review-entry">
              <div>
                <div className="lexicon-review-label">{t("review_entry")}</div>
                <strong className="lexicon-review-headword tsz-words">
                  {dialectDraft?.headword || view.forms[0]?.text || "—"}
                </strong>
              </div>
              <div className="lexicon-review-entry-details">
                <div>
                  <h3>{t("form")}</h3>
                  <ReviewForms rows={view.forms} />
                </div>
                <MeaningGroups groups={view.meaning_groups} />
              </div>
            </div>
          </Card>
          {view.grammar_structures && grammarCatalogStatus === "error" && (
            <Alert
              type="error"
              title={t("next_editor_grammar_catalog_failed")}
              action={
                <Button onClick={retryGrammarCatalog}>{t("retry")}</Button>
              }
            />
          )}
          {warnings.length > 0 && (
            <Alert
              type="warning"
              showIcon
              title={
                warnings.length === 1 ? (
                  t("next_editor_grammar_incomplete")
                ) : (
                  <details className="lexicon-review-warning">
                    <summary>
                      <span>{t("next_editor_grammar_incomplete")}</span>{" "}
                      <span>
                        {t("summary_items_count", { count: warnings.length })}
                      </span>
                    </summary>
                    <ul>
                      {warnings.map((message) => (
                        <li key={message}>{message}</li>
                      ))}
                    </ul>
                  </details>
                )
              }
              description={warnings.length === 1 ? warnings[0] : undefined}
            />
          )}
          <div className="lexicon-review-reading">
            <div className="lexicon-review-meanings">
              {!view.meanings.length && (
                <Card>
                  <Empty description={t("panel_no_meanings_or_examples_yet")} />
                </Card>
              )}
              {view.meanings.map((meaning, index) => {
                const pos = posByMeaning.get(meaning.id);
                const hasGlosses =
                  meaning.target_definitions.length ||
                  meaning.medium_definitions.length ||
                  meaning.equivalents.length ||
                  meaning.no_equivalents;
                const meaningTitleId = `${headingId}-${meaning.id}`;
                return (
                  <Card
                    className="lexicon-review-meaning"
                    key={meaning.id}
                    aria-labelledby={meaningTitleId}
                    title={
                      <>
                        <h2 id={meaningTitleId}>
                          {t("review_meaning", { index: index + 1 })}
                          {pos && (
                            <span className="lexicon-review-pos">{pos}</span>
                          )}
                          <span className="lexicon-review-group">
                            {meaningGroupName(
                              t,
                              view.meaning_groups,
                              meaning.meaning_group_id
                            )}
                          </span>
                        </h2>
                        <MeaningMetadataSummary meaning={meaning} />
                      </>
                    }
                  >
                    {dialectDraft && (
                      <DialectPreview
                        row={(dialectMeanings ?? view.dialect_meanings)?.find(
                          (v) => v.meaning_id === meaning.id
                        )}
                        locale={view.target_locale}
                        medium={view.medium_locale}
                        draft={dialectDraft}
                        published={published}
                      />
                    )}

                    {hasGlosses ? (
                      <>
                        <div className="lexicon-review-bilingual">
                          <div>
                            <h3>{t("snapshot_definition_en")}</h3>
                            <Definitions
                              rows={meaning.target_definitions}
                              playbackLocale={
                                published ? undefined : view.target_locale
                              }
                              missing={t("snapshot_definition_en")}
                              issues={view.grammar_issues}
                              grammarCatalogStatus={grammarCatalogStatus}
                            />
                          </div>
                          <div>
                            <h3>{t("snapshot_definition_zh")}</h3>
                            <Definitions
                              rows={meaning.medium_definitions}
                              missing={t("snapshot_definition_zh")}
                              issues={view.grammar_issues}
                              grammarCatalogStatus={grammarCatalogStatus}
                            />
                          </div>
                        </div>
                        <div>
                          <h3>{t("eq_title")}</h3>
                          <EquivalentPreview
                            rows={meaning.equivalents}
                            noEquivalents={meaning.no_equivalents}
                          />
                        </div>
                      </>
                    ) : (
                      <p className="lexicon-next-muted">
                        {t("panel_no_definitions_yet")} · {t("eq_empty")}
                      </p>
                    )}
                    <PhraseComponentSummary
                      rows={meaning.component_usages ?? []}
                    />
                    {publishedSentenceTexts && (
                      <PublishedExamples
                        texts={publishedSentenceTexts}
                        meaningId={meaning.id}
                        target={view.target_locale}
                        medium={view.medium_locale}
                        heading={t("panel_examples_2")}
                      />
                    )}
                    {requests && !!meaning.sentence_ids?.length && (
                      <div>
                        <h3>{t("panel_examples_2")}</h3>
                        <SentenceExamplesPreview
                          onEditLevel={
                            onEditSentenceLevel
                              ? (variantId) =>
                                  onEditSentenceLevel(meaning.id, variantId)
                              : undefined
                          }
                          detailsAvailable={
                            published || sentenceDetailsAvailable
                          }
                          meaningLevel={meaning.level}
                          resources={
                            sentenceResources ??
                            (view.sentence_resources
                              ? Object.fromEntries(
                                  view.sentence_resources.map((v) => [v.id, v])
                                )
                              : undefined)
                          }
                          ids={meaning.sentence_ids}
                          target={view.target_locale}
                          medium={view.medium_locale}
                          requests={requests}
                        />
                      </div>
                    )}
                    {requests && meaning.relations && (
                      <RelationsPreview
                        frozenTargets={relationTargets}
                        rows={meaning.relations}
                        target={view.target_locale}
                        medium={view.medium_locale}
                        requests={requests}
                      />
                    )}
                    {[
                      ...new Set(
                        [
                          ...meaning.target_definitions,
                          ...meaning.medium_definitions
                        ]
                          .filter((d) => !invalidDefinitions.has(d.id))
                          .map((d) => d.grammar_structure_id)
                          .filter(Boolean)
                      )
                    ].map((id) => {
                      const grammar = view.grammar_structures?.find(
                        (g) => g.id === id
                      );
                      return grammar ? (
                        <div
                          key={id}
                          aria-label={t("next_editor_grammar_structure")}
                        >
                          <h3>{t("grammar")}</h3>
                          {grammar.variants.map((variant) => (
                            <RichTextReadOnly
                              className="tsz-words"
                              key={variant.id}
                              value={variant.content}
                              emptyText={t("next_editor_grammar_not_entered")}
                            />
                          ))}
                        </div>
                      ) : null;
                    })}
                  </Card>
                );
              })}
            </div>
          </div>
        </section>
      </PronunciationPreviewProvider>
    </EntryDialectContext.Provider>
  );
}
export function DraftSummary({
  draft,
  dialectMeanings,
  sentenceResources,
  requests,
  target = "en-GB",
  medium = "zh-Hans"
}: {
  draft: NextDraft;
  dialectMeanings?: NextDialectMeaning[];
  sentenceResources?: Record<string, NextSentence>;
  requests?: LexiconNextRequests;
  target?: string;
  medium?: string;
}) {
  const { t } = useLexiconEditorTranslation();
  const numbers = grammarNumbers(draft.grammar_structures);
  return (
    <PronunciationPreviewProvider readOnly>
      <div className="lexicon-next-preview">
        <h4 className="tsz-words">{draft.headword}</h4>
        <MeaningGroups groups={draft.meaning_groups} />
        <Lines
          rows={draftForms(draft)}
          missing={t("next_editor_forms")}
          textClassName="tsz-words"
        />
        {draft.grammar_structures?.map((grammar) => (
          <section key={grammar.id}>
            <h4>
              {partOfSpeechLabel(
                grammar.part_of_speech,
                t,
                grammar.part_of_speech
              )}{" "}
              · {t("grammar_index", { index: numbers.get(grammar.id)! })}
            </h4>
            {grammar.variants.map((variant) => (
              <div key={variant.id}>
                {lexiconLocaleLabel(variant.locale, t)}：
                <RichTextReadOnly
                  className="tsz-words"
                  value={variant.content}
                />
              </div>
            ))}
          </section>
        ))}
        {draft.meanings.map((meaning, index) => (
          <section key={meaning.id}>
            <h4>
              {t("next_editor_meaning_pos", {
                index: index + 1,
                pos: meaning.part_of_speech ?? t("next_editor_pos_unspecified")
              })}
              {meaningGroupName(
                t,
                draft.meaning_groups,
                meaning.meaning_group_id
              )}
            </h4>
            <MeaningMetadataSummary meaning={meaning} />
            <DialectPreview
              row={dialectMeanings?.find((s) => s.meaning_id === meaning.id)}
              draft={draft}
              medium={medium}
              locale={target}
            />
            <Definitions
              rows={meaning.definitions}
              missing={t("next_editor_definition")}
            />
            <DraftEquivalentSummary meaning={meaning} />
            <PhraseComponentSummary rows={meaning.component_usages ?? []} />
            {meaning.sentence_ids?.flatMap(
              (id) =>
                sentenceResources?.[id]?.draft.variants.map((variant) => (
                  <div key={`${id}:${variant.locale}`}>
                    <span>
                      {lexiconLocaleLabel(variant.locale, t)} · {variant.level}{" "}
                      ·
                      {t("next_editor_example_revision", {
                        revision: sentenceResources![id]!.revision
                      })}
                    </span>
                    <RichTextReadOnly
                      className="lexicon-next-sentence-text is-reading-size"
                      value={variant.content}
                    />
                    {variant.translations.map((row) => (
                      <div key={row.id}>
                        <span>
                          {lexiconLocaleLabel(row.locale, t)} ·
                          {t("next_editor_freedom", {
                            value: row.metadata?.freedom ?? 0
                          })}
                          ：
                        </span>
                        <RichTextReadOnly value={row.content} />
                      </div>
                    ))}
                  </div>
                )) ?? []
            )}
            {requests && meaning.relations && (
              <RelationsPreview
                rows={meaning.relations}
                target={target}
                medium={medium}
                requests={requests}
              />
            )}
          </section>
        ))}
      </div>
    </PronunciationPreviewProvider>
  );
}

function DraftEquivalentSummary({ meaning }: { meaning: NextMeaning }) {
  const { t } = useLexiconEditorTranslation();
  const locales = [
    ...new Set([
      ...meaning.equivalents.map((row) => row.locale),
      ...(meaning.no_equivalents ?? [])
    ])
  ];
  return locales.length ? (
    locales.map((locale) => (
      <div key={locale}>
        <span className="lexicon-next-muted">
          {lexiconLocaleLabel(locale, t)}
        </span>
        <EquivalentPreview
          rows={meaning.equivalents.filter((row) => row.locale === locale)}
          noEquivalents={meaning.no_equivalents?.includes(locale)}
        />
      </div>
    ))
  ) : (
    <EquivalentPreview rows={[]} />
  );
}
