import { DialectPreview } from "./DialectPairs";
import type { NextDialectSense } from "@tsz/types";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { RelationsPreview } from "./Relations";
import { PhraseComponentSummary } from "./PhraseComponentWords";
import { SentenceExamplesPreview } from "./SenseSentenceExamples";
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
import {
  FormTypeLabelsProvider,
  useFormTypeLabel
} from "@/features/dictionary/part-of-speech/FormTypeLabels";
import {
  PartOfSpeechLabelsProvider,
  usePartOfSpeechLabel
} from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { partOfSpeechLabel } from "@/features/dictionary/word-creation-v3/presentation";
import { Alert, Button, Card, Empty, Space } from "@tsz/ui/admin/display";
import { expandFormContents, regionalVariants } from "@tsz/shared";
import type {
  NextDefinition,
  NextDraft,
  NextEntryView,
  NextGrammarIssue,
  PartOfSpeechCatalogResponse,
  NextSense,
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
function PublishedExamples({
  texts,
  senseId,
  target,
  medium,
  heading
}: {
  texts: NonNullable<NextPublication["sentence_texts"]>;
  senseId: string;
  target: string;
  medium: string;
  heading: string;
}) {
  const group = texts.by_sense.find((item) => item.sense_id === senseId);
  if (!group) return null;
  const variants = group.example_indices.flatMap(
    (index) => texts.examples[index]?.filter((v) => v.locale === target) ?? []
  );
  if (!variants.length) return null;
  return (
    <div>
      <h3>{heading}</h3>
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

function ReviewForms({ rows }: { rows: NextEntryView["forms"] }) {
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
function PublishedFormQuestions({
  editor,
  settings
}: {
  editor: NonNullable<NextDraft["form_editor"]>;
  settings: NextDraft["form_question_eligibility"];
}) {
  const { t } = useLexiconEditorTranslation();
  const posLabel = usePartOfSpeechLabel();
  const formLabel = useFormTypeLabel();
  const excluded = new Set(
    settings
      ?.filter((setting) => !setting.eligible)
      .map((setting) => setting.form_id)
  );
  return (
    <Space direction="vertical">
      {expandFormContents(editor).pos.map((pos) => {
        const label = posLabel(pos.pos);
        const forms = new Map(pos.forms.map((form) => [form.id, form]));
        return (
          <section key={pos.pos_id} aria-label={label}>
            <strong>{label}</strong>
            {pos.form_groups.map((group, index) => {
              const heading = t("form_group_heading", { group: index + 1 });
              const members = group.members.flatMap(
                ({ form_id }) => forms.get(form_id) ?? []
              );
              const counts = new Map<string, number>();
              for (const form of members)
                counts.set(
                  form.form_type,
                  (counts.get(form.form_type) ?? 0) + 1
                );
              const seen = new Map<string, number>();
              return (
                <section key={group.id} aria-label={heading}>
                  <div className="lexicon-next-muted">{heading}</div>
                  <ul>
                    {members.map((form) => {
                      const ordinal = (seen.get(form.form_type) ?? 0) + 1;
                      seen.set(form.form_type, ordinal);
                      const repeats = (counts.get(form.form_type) ?? 0) > 1;
                      const spellings = [
                        ...new Set(
                          regionalVariants(form.regional_variants)
                            .map(({ spelling }) => spelling)
                            .filter(Boolean)
                        )
                      ].join(" / ");
                      return (
                        <li key={form.id}>
                          <Space wrap size="small">
                            <span>
                              {formLabel(form.form_type)}
                              {repeats && <sup>{ordinal}</sup>}
                            </span>
                            <strong className="tsz-words">{spellings}</strong>
                            <span>
                              {t(
                                excluded.has(form.id)
                                  ? "question_excluded"
                                  : "question_eligible"
                              )}
                            </span>
                          </Space>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </section>
        );
      })}
    </Space>
  );
}

function Definitions({
  rows,
  playbackLocale,
  missing,
  issues,
  grammarCatalogStatus
}: {
  rows: NextDefinition[];
  playbackLocale?: string;
  missing: string;
  issues?: NextGrammarIssue[];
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
            </span>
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
function SenseGroups({ groups }: { groups: NextDraft["sense_groups"] }) {
  const { t } = useLexiconEditorTranslation();
  return groups?.length ? (
    <section aria-label={t("sense_groups")}>
      <h4>{t("sense_groups")}</h4>
      <ul>
        {groups.map((group) => (
          <li key={group.id} className="lexicon-next-sense-group">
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
function senseGroupName(
  t: LexiconEditorTranslation,
  groups: NextDraft["sense_groups"],
  id?: string
) {
  const group = groups?.find((row) => row.id === id);
  return group
    ? ` · ${group.name_zh || group.name_en || t("next_editor_group_missing")}`
    : "";
}
function SenseMetadataSummary({
  sense
}: {
  sense: Pick<NextSense, "level" | "frequency" | "depends_on_context">;
}) {
  const { t } = useLexiconEditorTranslation();
  const items = [
    sense.level && t("next_editor_meaning_level", { level: sense.level }),
    sense.frequency !== undefined &&
      t("next_editor_frequency", { frequency: sense.frequency }),
    sense.depends_on_context !== undefined &&
      t("next_editor_context", {
        answer: t(
          sense.depends_on_context ? "next_editor_yes" : "next_editor_no"
        )
      })
  ].filter(Boolean);
  return items.length ? <p>{items.join(" · ")}</p> : null;
}
/** 滚动只更新目录，避免重绘正文和播放器。 */
function SenseIndex({
  headingId,
  senses,
  posBySense,
  focusSense
}: {
  headingId: string;
  senses: NextEntryView["senses"];
  posBySense: ReadonlyMap<string, string | null | undefined>;
  focusSense?: string | null;
}) {
  const { t } = useLexiconEditorTranslation();
  const [active, setActive] = useState(focusSense);
  const current = senses.some((s) => s.id === active) ? active : senses[0]?.id;
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const cards = senses.map((s) =>
      document.getElementById(`${headingId}-card-${s.id}`)
    );
    const first = cards[0];
    const last = cards.at(-1);
    if (!first || !last) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (!first.getClientRects().length) return;
      const line =
        (parseFloat(getComputedStyle(first).scrollMarginTop) || 0) + 1;
      // 按卡片纵向位置二分，长词条每帧只测量少量节点。
      let lo = 0,
        hi = cards.length - 1;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (cards[mid]!.getBoundingClientRect().top <= line) lo = mid;
        else hi = mid - 1;
      }
      // 页尾空间不足时，目录点击目标无法贴顶，优先保留仍在视口内的目标。
      if (
        last.getBoundingClientRect().bottom <= window.innerHeight &&
        first.getBoundingClientRect().top < line
      ) {
        const focused = cards.findIndex(
          (card) => card === document.activeElement
        );
        const rect = cards[focused]?.getBoundingClientRect();
        lo = rect && rect.top >= line - 2 ? focused : cards.length - 1;
      }
      setActive(senses[lo]?.id);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(schedule);
    if (first.parentElement) observer.observe(first.parentElement);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [senses, headingId]);
  useEffect(() => {
    const list = nav.current;
    const item = list?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!item || !list || list.scrollHeight <= list.clientHeight) return;
    const bounds = list.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    if (rect.top < bounds.top) list.scrollTop += rect.top - bounds.top;
    else if (rect.bottom > bounds.bottom)
      list.scrollTop += rect.bottom - bounds.bottom;
  }, [current]);
  return (
    <nav
      ref={nav}
      className="lexicon-review-index"
      aria-label={t("review_sense_index")}
    >
      <span>{t("review_sense_index")}</span>
      {senses.map((sense, index) => {
        const pos = posBySense.get(sense.id);
        const gloss =
          sense.equivalents.find((row) => row.text.trim())?.text ||
          sense.medium_definitions.find((row) => row.text.trim())?.text ||
          sense.target_definitions.find((row) => row.text.trim())?.text;
        return (
          <Button
            type="text"
            aria-label={t("review_sense", { index: index + 1 })}
            size="small"
            key={sense.id}
            aria-current={sense.id === current ? "location" : undefined}
            onClick={() => {
              setActive(sense.id);
              const card = document.getElementById(
                `${headingId}-card-${sense.id}`
              );
              card?.scrollIntoView({ block: "start" });
              card?.focus({ preventScroll: true });
            }}
          >
            <span className="lexicon-review-index-line">
              <strong>{t("review_sense", { index: index + 1 })}</strong>
              {pos && <span>{pos}</span>}
            </span>
            {gloss && (
              <span className="lexicon-review-index-gloss" title={gloss}>
                {gloss}
              </span>
            )}
          </Button>
        );
      })}
    </nav>
  );
}

export function Preview({
  relationTargets,
  dialectSenses,
  dialectDraft,
  published = false,
  formQuestionsAvailable = false,
  focusSense,
  view,
  requests,
  sentenceDetailsAvailable = false,
  sentenceResources,
  publishedSentenceTexts,
  heading,
  versionControl,
  catalog,
  grammarCatalogStatus,
  retryGrammarCatalog,
  headwordField,
  onEditSense,
  onEditSentenceLevel
}: {
  heading?: string;
  versionControl?: ReactNode;
  catalog?: PartOfSpeechCatalogResponse;
  grammarCatalogStatus?: "loading" | "error";
  retryGrammarCatalog?: () => void;
  headwordField?: ReactNode;
  onEditSense?: (id: string) => void;
  onEditSentenceLevel?: (senseId: string, variantId: string) => void;
  view: NextEntryView;
  dialectSenses?: NextDialectSense[];
  dialectDraft?: NextDraft;
  published?: boolean;
  formQuestionsAvailable?: boolean;
  focusSense?: string | null;
  sentenceDetailsAvailable?: boolean;
  sentenceResources?: Record<string, NextSentence>;
  publishedSentenceTexts?: NextPublication["sentence_texts"];
  relationTargets?: NextPublication["snapshot"]["relation_targets"];
  requests?: LexiconNextRequests;
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  const headingId = useId();
  const showIndex = Boolean(heading && view.senses.length > 1);
  const publishedFormEditor =
    published && formQuestionsAvailable ? dialectDraft?.form_editor : undefined;
  const invalidDefinitions = new Set(
    view.grammar_issues
      ?.filter((issue) => issue.field === "grammar_structure_id")
      .map((issue) => issue.node_id)
  );
  const warnings = [
    ...new Set(view.grammar_issues?.map((issue) => issue.message))
  ];
  const posBySense = new Map(
    dialectDraft?.senses.map((sense) => {
      const code = sense.part_of_speech;
      const item = catalog?.items.find((row) => row.code === code);
      return [
        sense.id,
        item
          ? localizedCatalogName(item, i18n.language)
          : code && partOfSpeechLabel(code, t, code)
      ];
    })
  );
  const focus = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusSense && focus.current) {
      focus.current.scrollIntoView({ block: "center" });
      focus.current.focus({ preventScroll: true });
    }
  }, [focusSense]);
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
            title={<h2 id={headingId}>{heading ?? t("review_draft")}</h2>}
            extra={versionControl}
          >
            <div className="lexicon-review-entry">
              <div>
                {headwordField ?? (
                  <>
                    <div className="lexicon-review-label">
                      {t("review_headword")}
                    </div>
                    <strong className="lexicon-review-headword tsz-words">
                      {dialectDraft?.headword || view.forms[0]?.text || "—"}
                    </strong>
                  </>
                )}
              </div>
              <div className="lexicon-review-entry-details">
                <div>
                  <h3>{t("form")}</h3>
                  <ReviewForms rows={view.forms} />
                  {publishedFormEditor?.pos.some(
                    (pos) => pos.form_groups.length
                  ) && (
                    <details>
                      <summary>{t("form_question_settings")}</summary>
                      <PartOfSpeechLabelsProvider items={catalog?.items}>
                        <FormTypeLabelsProvider items={catalog?.form_types}>
                          <PublishedFormQuestions
                            editor={publishedFormEditor}
                            settings={dialectDraft?.form_question_eligibility}
                          />
                        </FormTypeLabelsProvider>
                      </PartOfSpeechLabelsProvider>
                    </details>
                  )}
                </div>
                <SenseGroups groups={view.sense_groups} />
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
          <div
            className={
              showIndex
                ? "lexicon-review-reading has-index"
                : "lexicon-review-reading"
            }
          >
            {showIndex && (
              <SenseIndex
                headingId={headingId}
                senses={view.senses}
                posBySense={posBySense}
                focusSense={focusSense}
              />
            )}
            <div className="lexicon-review-senses">
              {!view.senses.length && (
                <Card>
                  <Empty description={t("panel_no_meanings_or_examples_yet")} />
                </Card>
              )}
              {view.senses.map((sense, index) => {
                const pos = posBySense.get(sense.id);
                const hasGlosses =
                  sense.target_definitions.length ||
                  sense.medium_definitions.length ||
                  sense.equivalents.length ||
                  sense.no_equivalents;
                const senseTitleId = `${headingId}-${sense.id}`;
                return (
                  <Card
                    className="lexicon-review-sense"
                    key={sense.id}
                    aria-labelledby={senseTitleId}
                    ref={sense.id === focusSense ? focus : undefined}
                    id={`${headingId}-card-${sense.id}`}
                    tabIndex={-1}
                    title={
                      <>
                        <h2 id={senseTitleId}>
                          {t("review_sense", { index: index + 1 })}
                          {pos && (
                            <span className="lexicon-review-pos">{pos}</span>
                          )}
                          <span className="lexicon-review-group">
                            {senseGroupName(
                              t,
                              view.sense_groups,
                              sense.sense_group_id
                            )}
                          </span>
                        </h2>
                        <SenseMetadataSummary sense={sense} />
                      </>
                    }
                    extra={
                      onEditSense && (
                        <Button
                          size="small"
                          type="link"
                          onClick={() => onEditSense(sense.id)}
                          aria-label={t("panel_edit_meaning", {
                            p0: index + 1
                          })}
                        >
                          {t("panel_edit")}
                        </Button>
                      )
                    }
                  >
                    {dialectDraft && (
                      <DialectPreview
                        row={(dialectSenses ?? view.dialect_senses)?.find(
                          (v) => v.sense_id === sense.id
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
                              rows={sense.target_definitions}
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
                              rows={sense.medium_definitions}
                              missing={t("snapshot_definition_zh")}
                              issues={view.grammar_issues}
                              grammarCatalogStatus={grammarCatalogStatus}
                            />
                          </div>
                        </div>
                        <div>
                          <h3>{t("eq_title")}</h3>
                          <EquivalentPreview
                            rows={sense.equivalents}
                            noEquivalents={sense.no_equivalents}
                          />
                        </div>
                      </>
                    ) : (
                      <p className="lexicon-next-muted">
                        {t("panel_no_definitions_yet")} · {t("eq_empty")}
                      </p>
                    )}
                    <PhraseComponentSummary
                      rows={sense.component_usages ?? []}
                    />
                    {publishedSentenceTexts && (
                      <PublishedExamples
                        texts={publishedSentenceTexts}
                        senseId={sense.id}
                        target={view.target_locale}
                        medium={view.medium_locale}
                        heading={t("panel_examples_2")}
                      />
                    )}
                    {requests && !!sense.sentence_ids?.length && (
                      <div>
                        <h3>{t("panel_examples_2")}</h3>
                        <SentenceExamplesPreview
                          onEditLevel={
                            onEditSentenceLevel
                              ? (variantId) =>
                                  onEditSentenceLevel(sense.id, variantId)
                              : undefined
                          }
                          detailsAvailable={
                            published || sentenceDetailsAvailable
                          }
                          senseLevel={sense.level}
                          resources={
                            sentenceResources ??
                            (view.sentence_resources
                              ? Object.fromEntries(
                                  view.sentence_resources.map((v) => [v.id, v])
                                )
                              : undefined)
                          }
                          ids={sense.sentence_ids}
                          target={view.target_locale}
                          medium={view.medium_locale}
                          requests={requests}
                        />
                      </div>
                    )}
                    {requests && sense.relations && (
                      <RelationsPreview
                        frozenTargets={relationTargets}
                        rows={sense.relations}
                        target={view.target_locale}
                        medium={view.medium_locale}
                        requests={requests}
                      />
                    )}
                    {[
                      ...new Set(
                        [
                          ...sense.target_definitions,
                          ...sense.medium_definitions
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
  dialectSenses,
  sentenceResources,
  requests,
  target = "en-GB",
  medium = "zh-Hans"
}: {
  draft: NextDraft;
  dialectSenses?: NextDialectSense[];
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
        <SenseGroups groups={draft.sense_groups} />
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
        {draft.senses.map((sense, index) => (
          <section key={sense.id}>
            <h4>
              {t("next_editor_meaning_pos", {
                index: index + 1,
                pos: sense.part_of_speech ?? t("next_editor_pos_unspecified")
              })}
              {senseGroupName(t, draft.sense_groups, sense.sense_group_id)}
            </h4>
            <SenseMetadataSummary sense={sense} />
            <DialectPreview
              row={dialectSenses?.find((s) => s.sense_id === sense.id)}
              draft={draft}
              medium={medium}
              locale={target}
            />
            <Definitions
              rows={sense.definitions}
              missing={t("next_editor_definition")}
            />
            <DraftEquivalentSummary sense={sense} />
            <PhraseComponentSummary rows={sense.component_usages ?? []} />
            {sense.sentence_ids?.flatMap(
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
            {requests && sense.relations && (
              <RelationsPreview
                rows={sense.relations}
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

function DraftEquivalentSummary({ sense }: { sense: NextSense }) {
  const { t } = useLexiconEditorTranslation();
  const locales = [
    ...new Set([
      ...sense.equivalents.map((row) => row.locale),
      ...(sense.no_equivalents ?? [])
    ])
  ];
  return locales.length ? (
    locales.map((locale) => (
      <div key={locale}>
        <span className="lexicon-next-muted">
          {lexiconLocaleLabel(locale, t)}
        </span>
        <EquivalentPreview
          rows={sense.equivalents.filter((row) => row.locale === locale)}
          noEquivalents={sense.no_equivalents?.includes(locale)}
        />
      </div>
    ))
  ) : (
    <EquivalentPreview rows={[]} />
  );
}
