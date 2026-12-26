import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Alert, Button, Tag } from "@tsz/ui/admin/display";
import { Segmented } from "@tsz/ui/admin/forms";
import { Drawer } from "@tsz/ui/admin/overlays";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import { toRichTextV2 } from "@tsz/voice-editor/core";
import type { NextEntryView, NextMeaning, NextDefinition } from "@tsz/types";
import {
  preferredLocaleRows,
  definitionRowsForLocale,
  grammarNumbers,
  grammarSubPosCodes
} from "./model";
import {
  lexiconLocaleLabel,
  useLexiconEditorTranslation
} from "../dictionary/i18n/editor";
import { localizedCatalogName } from "../dictionary/part-of-speech/catalog";
import { PronunciationPreviewControls } from "../dictionary/word-creation/PronunciationPreview";
import { Definitions, PublishedExamples } from "./Preview";
import { examplePreviewLocale } from "./sentenceModel";
import { SentenceExamplesPreview } from "./MeaningSentenceExamples";
import {
  SentenceReadingPreview,
  TranslationSessionProvider
} from "./SentenceReadingPreview";
import { DialectPreview } from "./DialectPairs";
import { EquivalentPreview } from "./EquivalentPreview";
import { RelationsPreview } from "./Relations";
import { PhraseComponentSummary } from "./PhraseComponentWords";
import type { ReviewProps } from "./ReviewWorkspace";
import type { EntryAssistantIssue } from "./entryAssistant";
import { appliesToMeaning } from "./reviewForms";
import "./review-meaning.css";

type Panel =
  | "groups"
  | "attributes"
  | "grammar"
  | "definitions"
  | "equivalents"
  | "examples"
  | "relations"
  | "components";
type Props = ReviewProps & {
  meaning: NextEntryView["meanings"][number];
  count?: number;
  source: NextMeaning;
  pos: string;
  posName: (code: string) => string;
  index: number;
  attrs: boolean;
  closeAttrs: () => void;
  select: (id: string) => void;
  reviewIssue?: EntryAssistantIssue;
};
export function ReviewMeaning({
  view,
  meaning: m,
  count,
  canReadSentences,
  source,
  pos,
  posName,
  index,
  attrs,
  closeAttrs,
  select,
  reviewIssue,
  feedback,
  dialectDraft: draft,
  dialectMeanings,
  requests,
  catalog,
  grammarCatalogStatus,
  published,
  relationTargets,
  sentenceDetailsAvailable,
  sentenceResources,
  publishedSentenceTexts,
  onEditSentenceLevel,
  onEditMeaning,
  revision
}: Props) {
  const { t, i18n } = useLexiconEditorTranslation();
  const [section, setSection] = useState<Panel>();
  const panel = section ?? (attrs ? "attributes" : undefined);
  function show(next?: Panel) {
    closeAttrs();
    setSection(next);
  }
  const titles = {
    groups: t("meaning_groups"),
    attributes: t("review_meaning_attrs"),
    grammar: t("next_editor_grammar_structure"),
    definitions: t("review_all_defs"),
    equivalents: t("review_equivalents"),
    examples: t("review_sentences"),
    relations: t("related_words"),
    components: t("component_words")
  };
  const link = (item: Panel, label = titles[item]) => (
    <Button type="link" size="small" onClick={() => show(item)}>
      {label}
      <ChevronRight />
    </Button>
  );
  const target = view.target_locale,
    medium = view.medium_locale;
  const otherAccent =
    reviewIssue?.target_locale && reviewIssue.target_locale !== target
      ? t(reviewIssue.target_locale === "en-US" ? "dialect_us" : "dialect_uk")
      : undefined;
  const usageReview = reviewIssue?.field === "sentence_usage_review";
  const dialect = dialectMeanings?.find((d) => d.meaning_id === m.id);
  const groups = view.meaning_groups ?? [];
  const group = groups.find((g) => g.id === m.meaning_group_id);
  const grammars = view.grammar_structures ?? [];
  const numbers = grammarNumbers(draft.grammar_structures);
  const valid = (d: NextDefinition) =>
    !view.grammar_issues?.some(
      (v) => v.node_id === d.id && v.field === "grammar_structure_id"
    );
  // The full list follows the editor's original order and audio ownership,
  // including dialect rows omitted from the projected snapshot.
  const englishDefinitions = definitionRowsForLocale(
    source.definitions,
    target
  );
  const related = grammars.filter((g) =>
    [...m.target_definitions, ...m.medium_definitions].some(
      (d) => valid(d) && d.grammar_structure_id === g.id
    )
  );
  const groupName = group?.name_zh || group?.name_en || t("no_meaning_group");
  const sub = (code: string, p = source.part_of_speech) => {
    const value = catalog?.items
      .find((i) => i.code === p)
      ?.sub_parts.find((i) => i.code === code);
    return value ? localizedCatalogName(value, i18n.language) : code;
  };
  const tags = useQuery({
    queryKey: ["admin-lexicon-next", "equivalent-catalog"],
    queryFn: requests?.equivalentCatalog,
    enabled:
      !!requests && !!(source.tag_ids?.length || source.relation_tags?.length),
    staleTime: 300000,
    retry: false
  });
  const names = new Map(
    tags.data?.tags?.map((tag) => [
      tag.id,
      localizedCatalogName(tag, i18n.language)
    ])
  );
  const tagNames = source.tag_ids?.map(
    (id) => names.get(id) ?? t("eq_unavailable_tag")
  );
  const context =
    source.depends_on_context === undefined
      ? undefined
      : t(
          source.depends_on_context
            ? "review_dependent"
            : "review_independent_context"
        );
  const equivalents = m.equivalents.filter((e) => e.text.trim());
  const dialectView = (
    <DialectPreview
      row={dialect}
      locale={target}
      medium={medium}
      draft={draft}
      published={published}
    />
  );
  const resources =
    sentenceResources ??
    (view.sentence_resources
      ? Object.fromEntries(view.sentence_resources.map((r) => [r.id, r]))
      : undefined);
  const ids = canReadSentences ? (m.sentence_ids ?? []) : [];
  const [publicLocale, setPublicLocale] = useState<string>();
  const publicVariants =
    publishedSentenceTexts?.by_meaning
      .find((r) => r.meaning_id === m.id)
      ?.example_indices.flatMap(
        (i) => publishedSentenceTexts.examples[i] ?? []
      ) ?? [];
  const examples = (compact: boolean) =>
    requests && ids.length > 0 ? (
      sentenceDetailsAvailable || published ? (
        <SentenceReadingPreview
          review
          compact={compact}
          preferredVariant={reviewIssue?.variant_id}
          preferredTranslation={reviewIssue?.translation_id}
          headword={draft.headword}
          meaningLevel={m.level}
          resources={resources}
          target={target}
          medium={medium}
          ids={ids}
          requests={requests}
          onEditLevel={
            onEditSentenceLevel
              ? (id) => {
                  show();
                  onEditSentenceLevel(m.id, id);
                }
              : undefined
          }
        />
      ) : (
        <SentenceExamplesPreview
          review
          ids={ids}
          resources={resources}
          target={target}
          medium={medium}
          requests={requests}
        />
      )
    ) : null;
  const frozenExamples = (compact: boolean) => {
    if (!publishedSentenceTexts || ids.length || !publicVariants.length)
      return null;
    const locale =
      !compact && publicLocale
        ? publicLocale
        : examplePreviewLocale(target, publicVariants);
    return (
      <>
        {compact && locale !== target && (
          <Tag>{lexiconLocaleLabel(locale, t)}</Tag>
        )}
        {!compact && publicVariants.some((row) => row.locale !== target) && (
          <Segmented
            aria-label={t("review_example_accent")}
            options={[
              { value: "en-GB", label: t("dialect_uk") },
              { value: "en-US", label: t("dialect_us") }
            ]}
            value={locale}
            onChange={setPublicLocale}
          />
        )}
        {publicVariants.some((v) => v.locale === locale) ? (
          <PublishedExamples
            texts={publishedSentenceTexts}
            meaningId={m.id}
            target={locale}
            medium={medium}
          />
        ) : (
          <p className="review-muted">
            {t("next_sentence_no_example_for_locale", {
              locale: lexiconLocaleLabel(locale, t)
            })}
          </p>
        )}
      </>
    );
  };
  const relation = (compact: boolean) =>
    requests &&
    !!m.relations?.length && (
      <RelationsPreview
        compact={compact}
        frozenTargets={relationTargets}
        rows={m.relations}
        assignments={source.relation_tags}
        tagNames={names}
        target={target}
        medium={medium}
        requests={requests}
      />
    );
  const defs = (rows: NextDefinition[], english: boolean) => {
    const first =
        (english ? preferredLocaleRows(rows, target)[0] : undefined) ?? rows[0],
      label = t(english ? "snapshot_definition_en" : "snapshot_definition_zh");
    return (
      <div className="review-row">
        <span>{label}</span>
        {!first ? (
          <span className="review-muted">
            {t("next_editor_missing_section", { section: label })}
          </span>
        ) : (
          <>
            <div className="review-text">
              <RichTextReadOnly
                value={
                  first.content ?? {
                    version: 2,
                    text: first.text,
                    annotations: []
                  }
                }
                className={english ? "review-en" : undefined}
                emptyText={t("next_editor_empty_brackets")}
              />
              {english && (
                <PronunciationPreviewControls
                  size="small"
                  pronunciationId={first.id}
                  recommendationArea="meaning"
                  playbackOnly
                  assetOnly
                  dialect={
                    published && first.locale === "en"
                      ? "common"
                      : target === "en-US"
                        ? "us"
                        : "uk"
                  }
                  ariaLabelPrefix={label}
                  content={toRichTextV2(
                    first.content ?? {
                      version: 2,
                      text: first.text,
                      annotations: []
                    }
                  )}
                  voiceProfile={first.voice_profile}
                  audioAssets={first.audio_assets}
                />
              )}
            </div>
            <small>
              {[
                lexiconLocaleLabel(first.locale, t),
                first.level ?? t("next_editor_preview_no_level"),
                t(
                  first.style === "sentence"
                    ? "next_editor_style_sentence"
                    : "next_editor_definition_mode"
                )
              ].join(" · ")}
            </small>
          </>
        )}
      </div>
    );
  };
  const goto = (id: string) => {
    show();
    select(id);
  };
  const grammarTitle = (id: string) =>
    t("review_grammar_nr", { index: numbers.get(id) ?? "—" });
  const boundGroups = draft.form_editor?.pos.find(
    (p) => p.pos === source.part_of_speech
  )?.form_groups;
  return (
    <TranslationSessionProvider>
      <div className="review-facts">
        {groups.length > 0 && (
          <span>
            {t("meaning_groups")}
            <Button type="text" size="small" onClick={() => show("groups")}>
              {groupName}
              <ChevronDown />
            </Button>
          </span>
        )}
        <span>
          {t(source.sub_pos ? "sub_pos" : "pos")}{" "}
          <b>{source.sub_pos ? sub(source.sub_pos) : pos}</b>
        </span>
        {m.frequency !== undefined && (
          <span>
            {t("frequency")} <b>{m.frequency}%</b>
          </span>
        )}
        {context && (
          <span>
            {t("review_context")} <b>{context}</b>
          </span>
        )}
        {tagNames?.slice(0, 2).map((label, i) => (
          <Tag key={i}>{label}</Tag>
        ))}
      </div>
      {dialectView}
      {!!m.component_usages?.length && (
        <div className="review-row">
          <span>{t("component_words")}</span>
          <span className="tsz-words">
            {m.component_usages.map((c) => c.usage.literal).join(" · ")}
          </span>
          {link("components")}
        </div>
      )}
      <section className="review-part">
        <div className="review-part-heading">
          <h3>{t("review_definitions")}</h3>
          <small>
            {t("review_defs_counts", {
              en: englishDefinitions.length,
              zh: m.medium_definitions.length
            })}
          </small>
          {link("definitions")}
        </div>
        {defs(m.target_definitions, true)}
        {defs(m.medium_definitions, false)}
        <div className="review-row">
          <span>{t("review_equivalents")}</span>
          <span>
            {equivalents.length
              ? equivalents.map((e) => e.text).join("、")
              : t(m.no_equivalents ? "eq_no_suitable" : "eq_empty")}
          </span>
          {equivalents.length > 0
            ? link("equivalents", t("review_common_score"))
            : !m.no_equivalents &&
              !m.medium_definitions.length &&
              onEditMeaning && (
                <Button
                  type="link"
                  size="small"
                  onClick={() => onEditMeaning(m.id)}
                >
                  {t("review_fix")}
                </Button>
              )}
        </div>
        {(grammars.length > 0 || !!grammarCatalogStatus) && (
          <div className="review-row">
            <span>{t("next_editor_grammar_structure")}</span>
            <div className="review-grammar">
              {related.length
                ? related.map((g) => (
                    <div
                      key={g.id}
                      aria-label={t("next_editor_grammar_structure")}
                    >
                      {g.variants.map((v) => (
                        <RichTextReadOnly
                          key={v.id}
                          className="tsz-words"
                          value={v.content}
                          emptyText={t("next_editor_grammar_not_entered")}
                        />
                      ))}
                    </div>
                  ))
                : t(
                    [...m.target_definitions, ...m.medium_definitions].some(
                      (d) => d.grammar_unbound
                    )
                      ? "next_editor_grammar_unbound"
                      : "next_editor_grammar_unselected"
                  )}
            </div>
            {!!grammars.length &&
              link(
                "grammar",
                t("review_grammar_count", { count: grammars.length })
              )}
          </div>
        )}
      </section>
      <section className="review-part">
        <div className="review-part-heading">
          <h3>{t("next_sentence_section_title")}</h3>
          {count !== undefined && (
            <small>{t("review_sentence_count", { count })}</small>
          )}
          {reviewIssue && feedback && (
            <Button
              className="review-check-example"
              size="small"
              onClick={() => feedback.review(reviewIssue)}
            >
              {otherAccent
                ? t(
                    usageReview
                      ? "review_usage_accent"
                      : "review_translation_accent",
                    { accent: otherAccent }
                  )
                : t(
                    usageReview
                      ? "review_review_usage"
                      : "review_review_translation"
                  )}
            </Button>
          )}
          {!!count && link("examples")}
        </div>
        {frozenExamples(true)}
        {examples(true)}
        {!count && (
          <p className="review-muted">
            {t(
              count === undefined
                ? "next_sentence_no_read"
                : "panel_no_linked_examples_yet"
            )}
          </p>
        )}
      </section>
      <div className="review-part review-relation-line">
        {m.relations?.length ? (
          <>
            {relation(true)}
            {link("relations", t("review_links"))}
          </>
        ) : (
          <h3>
            {t("related_words")} <small>0</small>
          </h3>
        )}
      </div>
      <Drawer
        open={!!panel}
        title={panel ? titles[panel] : undefined}
        titleNote={[
          t("review_meaning", { index: index + 1 }),
          t(published ? "review_frozen" : "review_current") + " v" + revision
        ].join(" · ")}
        rootClassName="review-drawer"
        size={panel === "examples" ? 800 : 640}
        destroyOnHidden
        onClose={() => show()}
        footer={
          onEditMeaning && (
            <Button
              onClick={() => {
                show();
                onEditMeaning(m.id);
              }}
            >
              {t("review_meaning_edit")}
            </Button>
          )
        }
      >
        {tags.isError && (
          <Alert
            type="error"
            title={t("eq_catalog_error")}
            action={
              <Button onClick={() => void tags.refetch()}>{t("retry")}</Button>
            }
          />
        )}
        {panel === "attributes" && (
          <>
            <div className="review-links">
              {groups.length > 0 && link("groups")}
              {grammars.length > 0 && link("grammar")}
            </div>
            <dl className="review-properties">
              {[
                [t("pos"), pos],
                [t("sub_pos"), source.sub_pos && sub(source.sub_pos)],
                [t("meaning_level"), m.level],
                [
                  t("frequency"),
                  m.frequency !== undefined ? m.frequency + "%" : undefined
                ],
                [t("context_dependent"), context],
                [t("lex_meaning_tags"), tagNames?.join(" · ")],
                [t("meaning_groups"), groupName],
                [
                  t("dialect_pair_usage"),
                  dialect?.usage && dialect.usage !== "general"
                    ? lexiconLocaleLabel(dialect.usage, t)
                    : t("common")
                ],
                [
                  t("review_group_scope"),
                  boundGroups
                    ?.flatMap((g, i) =>
                      appliesToMeaning(g, source.form_group_ids)
                        ? [t("review_group_name", { index: i + 1 })]
                        : []
                    )
                    .join(" · ")
                ]
              ].map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value || "—"}</dd>
                </div>
              ))}
            </dl>
            {dialectView}
          </>
        )}
        {panel === "groups" &&
          groups.map((g) => (
            <section key={g.id} className="review-resource">
              <h3>
                {g.name_zh} · {g.name_en}
              </h3>
              <p>
                {[g.subtitle_zh, g.subtitle_en].filter(Boolean).join(" · ")}
              </p>
              {draft.meanings.map(
                (row, j) =>
                  row.meaning_group_id === g.id && (
                    <Button
                      key={row.id}
                      size="small"
                      type="link"
                      onClick={() => goto(row.id)}
                    >
                      {t("review_meaning", { index: j + 1 })}
                    </Button>
                  )
              )}
            </section>
          ))}
        {panel === "definitions" && (
          <div className="lexicon-review-content">
            {[englishDefinitions, m.medium_definitions].map((rows, i) => (
              <section className="review-resource" key={i}>
                <h3>
                  {t(i ? "snapshot_definition_zh" : "snapshot_definition_en")}
                </h3>
                <Definitions
                  rows={rows}
                  missing={t(
                    i ? "snapshot_definition_zh" : "snapshot_definition_en"
                  )}
                  issues={view.grammar_issues}
                  grammarCatalogStatus={grammarCatalogStatus}
                  grammarTitle={grammarTitle}
                />
              </section>
            ))}
          </div>
        )}
        {panel === "grammar" &&
          grammars.map((g) => (
            <section key={g.id} className="review-resource">
              <h3>
                {[
                  grammarTitle(g.id),
                  posName(g.part_of_speech),
                  ...grammarSubPosCodes(g).map((c) => sub(c, g.part_of_speech))
                ].join(" · ")}
              </h3>
              {(
                draft.grammar_structures?.find((r) => r.id === g.id)
                  ?.variants ?? []
              ).map((v) => (
                <div key={v.id}>
                  <div className="review-text">
                    <small>{lexiconLocaleLabel(v.locale, t)}</small>
                    <RichTextReadOnly
                      value={v.content}
                      className="tsz-words"
                      emptyText={t("next_editor_grammar_not_entered")}
                    />
                    <PronunciationPreviewControls
                      size="small"
                      pronunciationId={v.id}
                      recommendationArea="grammar"
                      assetOnly
                      playbackOnly
                      dialect={
                        v.locale === "en"
                          ? "common"
                          : v.locale === "en-GB"
                            ? "uk"
                            : "us"
                      }
                      content={toRichTextV2(v.content)}
                      voiceProfile={v.voice_profile}
                      audioAssets={v.audio_assets}
                    />
                  </div>
                  {v.form_links?.map((a) => (
                    <small key={a.id}>
                      {t("review_linked")} ·{" "}
                      {a.source_segments.map((s) => s.surface).join(" … ")}
                    </small>
                  ))}
                </div>
              ))}
              {draft.meanings.map(
                (row, j) =>
                  row.definitions.some(
                    (d) => d.grammar_structure_id === g.id && valid(d)
                  ) && (
                    <Button
                      key={row.id}
                      size="small"
                      type="link"
                      onClick={() => goto(row.id)}
                    >
                      {t("review_meaning", { index: j + 1 })}
                    </Button>
                  )
              )}
            </section>
          ))}
        {panel === "equivalents" && (
          <EquivalentPreview
            rows={m.equivalents}
            noEquivalents={m.no_equivalents}
          />
        )}
        {panel === "examples" && (
          <>
            {frozenExamples(false)}
            {examples(false)}
          </>
        )}
        {panel === "components" && (
          <PhraseComponentSummary rows={m.component_usages ?? []} />
        )}
        {panel === "relations" && relation(false)}
      </Drawer>
    </TranslationSessionProvider>
  );
}
