import { localizedCatalogName } from "@/features/dictionary/part-of-speech/catalog";
import {
  lexiconLocaleLabel,
  useLexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import { ArrowLeftRight } from "lucide-react";
import {
  createContext,
  useContext,
  useReducer,
  useRef,
  useState,
  type ReactNode
} from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import type {
  NextSentence,
  NextSentenceTranslation,
  NextSentenceVariant
} from "@tsz/types";
import {
  Alert,
  Button,
  Empty,
  Flex,
  Skeleton,
  Space,
  Tag
} from "@tsz/ui/admin/display";
import { Select, Slider, Segmented } from "@tsz/ui/admin/forms";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import { toRichTextV2 } from "@tsz/voice-editor/core";
import { useAuthStore, usePermission } from "@/lib/auth";
import { canAdminResourceAction } from "@tsz/shared/auth";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import {
  PronunciationPreviewControls,
  PronunciationPreviewProvider
} from "@/features/dictionary/word-creation/PronunciationPreview";
import { EntryDialectContext } from "@/features/settings/useDialectPreference";
import {
  exampleLevelContext,
  examplePreviewLocale,
  nextTranslation,
  randomTranslation,
  sentenceLevels,
  sentenceStyles,
  sortExamples,
  translationStyle
} from "./sentenceModel";
import "./sentences.css";

type Session = {
  current?: string;
  seen: string[];
  clicks: number;
  missing?: keyof typeof sentenceStyles;
};
// One short-lived session per meaning and version, shared through the drawer portal.
const TranslationContext = createContext<{
  choices: Map<string, Session>;
  notify: () => void;
} | null>(null);

export function TranslationSessionProvider({
  children
}: {
  children: ReactNode;
}) {
  const [choices] = useState(() => new Map<string, Session>());
  const [, notify] = useReducer((n: number) => n + 1, 0);
  return (
    <TranslationContext.Provider value={{ choices, notify }}>
      {children}
    </TranslationContext.Provider>
  );
}

function TranslationChoice({
  rows,
  reading,
  sessions,
  compact,
  details,
  preferredTranslation,
  scope
}: {
  rows: NextSentenceTranslation[];
  reading: string;
  sessions: Map<string, Session>;
  compact?: boolean;
  details?: (row: NextSentenceTranslation) => React.ReactNode;
  preferredTranslation?: string;
  scope: string;
}) {
  const { t } = useLexiconEditorTranslation();
  const shared = useContext(TranslationContext);
  const memory = shared?.choices ?? sessions;
  const [initial, setState] = useState<Session>(() => {
    const saved = memory.get(scope);
    if (saved) return saved;
    const preferred = rows.filter(
      (row) => translationStyle(row) === "balanced_fluency"
    );
    const selected =
      rows.find((r) => r.id === preferredTranslation) ??
      randomTranslation(preferred.length ? preferred : rows);
    const initial = {
      current: selected?.id,
      seen: selected ? [selected.id] : [],
      clicks: 0,
      missing:
        selected && !preferred.length
          ? ("balanced_fluency" as const)
          : undefined
    };
    memory.set(scope, initial);
    return initial;
  });
  const state = memory.get(scope) ?? initial;
  const select = (next: Session) => {
    memory.set(scope, next);
    if (shared) shared.notify();
    else setState(next);
  };
  const row = rows.find((row) => row.id === state.current);
  if (!row)
    return (
      <span className="lexicon-next-muted">
        {t("next_sentence_no_translation")}
      </span>
    );
  const style = translationStyle(row);
  const freedom = row.metadata?.freedom ?? 0;
  const stops = [
    ...new Set(
      rows.flatMap((row) => (row.metadata ? [row.metadata.freedom ?? 0] : []))
    )
  ].sort((a, b) => a - b);
  const chooseFreedom = (requested: number) => {
    const direction = Math.sign(requested - freedom);
    const value = [...stops].sort(
      (a, b) =>
        Math.abs(a - requested) - Math.abs(b - requested) ||
        (direction > 0 ? b - a : a - b)
    )[0];
    const selected =
      rows.find(
        (candidate) =>
          candidate.id === state.current &&
          (candidate.metadata?.freedom ?? 0) === value
      ) ??
      rows.find((candidate) => (candidate.metadata?.freedom ?? 0) === value);
    if (selected)
      select({
        ...state,
        current: selected.id,
        seen: state.seen.includes(selected.id)
          ? state.seen
          : [...state.seen, selected.id],
        missing: undefined
      });
  };
  const cycle = () => {
    const next = nextTranslation(
      rows,
      state.current,
      state.seen,
      state.clicks,
      reading
    );
    select({
      current: next.row?.id,
      seen: next.seen,
      clicks: state.clicks + 1,
      missing: next.missing
    });
  };
  if (compact)
    return (
      <div className="review-translated">
        <RichTextReadOnly value={row.content} />
        {rows.length > 1 && (
          <Button
            type="text"
            size="small"
            aria-label={t("next_sentence_switch_translation")}
            onClick={cycle}
          >
            {style && t(sentenceStyles[style])}
            <ArrowLeftRight />
          </Button>
        )}
      </div>
    );
  return (
    <div>
      <div className="next-sentence-translation">
        <Button
          aria-label={t("next_sentence_switch_translation")}
          disabled={rows.length < 2}
          onClick={cycle}
        >
          <Tag>
            {style
              ? t(sentenceStyles[style])
              : t("next_sentence_translation_invalid_freedom")}
          </Tag>
          <RichTextReadOnly value={row.content} />
        </Button>
        {row.metadata && (
          <div
            className="next-sentence-freedom"
            onKeyDownCapture={(event) => {
              if (
                !(event.target instanceof HTMLElement) ||
                event.target.getAttribute("role") !== "slider" ||
                !stops.length ||
                ![
                  "ArrowRight",
                  "ArrowUp",
                  "ArrowLeft",
                  "ArrowDown",
                  "Home",
                  "End"
                ].includes(event.key)
              )
                return;
              event.preventDefault();
              const current = Math.max(0, stops.indexOf(freedom));
              const at =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? stops.length - 1
                    : Math.max(
                        0,
                        Math.min(
                          stops.length - 1,
                          current +
                            (["ArrowRight", "ArrowUp"].includes(event.key)
                              ? 1
                              : -1)
                        )
                      );
              chooseFreedom(stops[at]!);
            }}
          >
            <Slider
              ariaLabelForHandle={t("next_sentence_freedom_value", {
                value: freedom
              })}
              min={0}
              max={100}
              step={0.1}
              value={freedom}
              disabled={stops.length < 2}
              onChange={chooseFreedom}
              tooltip={{
                formatter: () => `${freedom}%`
              }}
            />
            <span>{`${freedom.toFixed(1)}%`}</span>
          </div>
        )}
      </div>
      {details?.(row)}
      {state.missing && (
        <p className="lexicon-next-muted">
          {t("next_sentence_style_missing", {
            style: t(sentenceStyles[state.missing])
          })}
        </p>
      )}
    </div>
  );
}

export function SentenceReadingPreview({
  ids,
  resources,
  target: defaultTarget,
  medium,
  meaningLevel,
  requests,
  onEditLevel,
  preferredVariant,
  preferredTranslation,
  headword,
  compact = false,
  review = false
}: {
  ids: string[];
  resources?: Record<string, NextSentence>;
  target: string;
  medium: string;
  meaningLevel?: string;
  requests: LexiconNextRequests;
  onEditLevel?: (variantId: string) => void;
  compact?: boolean;
  review?: boolean;
  preferredVariant?: string;
  preferredTranslation?: string;
  headword?: string;
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  const actor = useAuthStore((s) => s.profile);
  const canRead = usePermission("sentences.access");
  const canCreate = usePermission("sentences.create");
  const [dialect, setDialect] = useState<string>();
  const [reading, setReading] = useState("C2");
  const [selected, setSelected] = useState<{
    context: string;
    level: string;
  }>();
  const [registers, setRegisters] = useState<string[]>([]);
  const [domains, setDomains] = useState<string[]>([]);
  const [page, setPage] = useState<{ context: string; shown: number }>();
  const sessions = useRef(new Map<string, Session>());
  const queries = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["admin-lexicon-next", "sentence", actor?.id, id],
      queryFn: () => requests.sentence(id),
      enabled: canRead && !resources,
      retry: false
    }))
  });
  const catalog = useQuery({
    queryKey: ["admin-lexicon-next", "equivalent-catalog"],
    queryFn: requests.equivalentCatalog,
    enabled: canRead,
    staleTime: 5 * 60 * 1000,
    retry: false
  });
  if (!canRead)
    return <Alert type="warning" title={t("next_sentence_no_read")} />;
  if (!resources && queries.some((q) => q.isPending))
    return <Skeleton active paragraph={{ rows: 3 }} />;
  if (!resources && queries.some((q) => q.isError))
    return (
      <Alert
        type="error"
        title={t("next_sentence_preview_load_failed")}
        action={
          <Button
            onClick={() =>
              void Promise.all(
                queries.filter((q) => q.isError).map((q) => q.refetch())
              )
            }
          >
            {t("retry")}
          </Button>
        }
      />
    );
  const loaded = resources
    ? ids.flatMap((id) => (resources[id] ? [resources[id]!] : []))
    : queries.flatMap((q) => (q.data ? [q.data] : []));
  const sentenceByVariant = new Map(
    loaded.flatMap((sentence) =>
      sentence.draft.variants.map((variant) => [variant.id, sentence] as const)
    )
  );
  const allVariants = loaded.flatMap((sentence) => sentence.draft.variants);
  const target = review
    ? (dialect ?? examplePreviewLocale(defaultTarget, allVariants))
    : defaultTarget;
  const variants = allVariants.filter(
    (v) => v.locale === target && (!review || v.content.text.trim())
  );
  const rows = variants.filter(
    (row) =>
      (!registers.length ||
        registers.some((id) => row.metadata?.register_ids.includes(id))) &&
      (!domains.length ||
        domains.some((id) => row.metadata?.domain_ids.includes(id)))
  );
  const levels = exampleLevelContext(rows, reading, meaningLevel);
  const context = JSON.stringify([
    target,
    medium,
    reading,
    meaningLevel,
    registers,
    domains
  ]);
  const ungraded = rows.filter((row) => !sentenceLevels.includes(row.level));
  const canShowAll =
    review && (levels.selectable.length > 1 || ungraded.length > 0);
  const selectedGrade =
    selected?.context === context && levels.selectable.includes(selected.level)
      ? selected.level
      : undefined;
  const level = selectedGrade ?? (review ? undefined : levels.preferred);
  // 第 4 步按关联顺序列出阅读范围内的例句，只有主动选择等级才缩小范围。
  const examples =
    review && !level
      ? rows.filter(
          (row) =>
            levels.selectable.includes(row.level) ||
            !sentenceLevels.includes(row.level)
        )
      : sortExamples(rows.filter((row) => row.level === level));
  if (review && preferredVariant) {
    const index = examples.findIndex((row) => row.id === preferredVariant);
    if (index > 0) examples.unshift(...examples.splice(index, 1));
  }
  const firstEditable =
    onEditLevel &&
    ungraded.find((row) => {
      const source = sentenceByVariant.get(row.id);
      return (
        source &&
        (source.revision === 0
          ? canCreate
          : canAdminResourceAction(actor, "sentences", "edit", source.owner_id))
      );
    });
  const pageContext = JSON.stringify([
    context,
    level,
    examples.map((row) => row.id)
  ]);
  const shown = page?.context === pageContext ? page.shown : 3;
  const names = (row: NextSentenceVariant) =>
    (["register_ids", "domain_ids"] as const).flatMap(
      (field) =>
        row.metadata?.[field].map((id) => {
          const option = catalog.data?.[
            field === "register_ids" ? "registers" : "domains"
          ].find((item) => item.id === id);
          return {
            id,
            name: option
              ? localizedCatalogName(option, i18n.language)
              : catalog.isPending
                ? t("next_sentence_loading_tags")
                : catalog.isError
                  ? t("next_sentence_tags_unavailable")
                  : t("next_sentence_missing_option")
          };
        }) ?? []
    );
  const sources = (
    items: NonNullable<NextSentenceVariant["metadata"]>["sources"]
  ) =>
    items
      .map(({ title, url, locator, source_type }) =>
        [t(`review_source_${source_type}`), title, url, locator]
          .filter(Boolean)
          .join(" · ")
      )
      .join(" / ");
  function details(
    row: NextSentenceVariant,
    source: NextSentence,
    translation?: NextSentenceTranslation
  ) {
    const original = sources(row.metadata?.sources ?? []),
      translated = sources(translation?.metadata?.sources ?? []);
    const tags = row.metadata?.tag_ids
      ?.map((id) => catalog.data?.tags?.find((tag) => tag.id === id))
      .map((tag) =>
        tag
          ? localizedCatalogName(tag, i18n.language)
          : t("next_sentence_missing_option")
      );
    return (
      <details className="review-sources">
        <summary>{t("review_source_links")}</summary>
        {original && (
          <p>
            {t("review_original_source")} · {original}
          </p>
        )}
        {translated && (
          <p>
            {t("review_translation_source")} · {translated}
          </p>
        )}
        {!!tags?.length && (
          <p>
            {t("review_tag")} · {tags.join(" / ")}
          </p>
        )}
        {row.associations?.map((a) => (
          <p key={a.id}>
            {a.source_segments.map((s) => s.surface).join(" … ")} ·{" "}
            {a.target.state === "pending"
              ? [t("review_pending_link"), a.target.headword, a.target.gloss]
                  .filter(Boolean)
                  .join(" · ")
              : t("review_linked")}
          </p>
        ))}
        <p>
          {t("next_sentence_reference_count")} · {source.reference_count}　v
          {source.revision}
        </p>
      </details>
    );
  }
  const translationScope = (row: NextSentenceVariant) => {
    const source = sentenceByVariant.get(row.id)!;
    return JSON.stringify([
      actor?.id,
      source.id,
      source.revision,
      row.id,
      preferredTranslation,
      target,
      medium,
      reading,
      row.content,
      row.translations
    ]);
  };
  const compactRow = (row: NextSentenceVariant) => {
    const key = translationScope(row);
    return (
      <div className="review-sentence" key={row.id}>
        <PronunciationPreviewControls
          size="small"
          pronunciationId={row.id}
          recommendationArea="example"
          playbackOnly
          assetOnly
          dialect={target === "en-GB" ? "uk" : "us"}
          ariaLabelPrefix={t("next_sentence_example")}
          content={toRichTextV2(row.content)}
          voiceProfile={row.voice_profile}
          audioAssets={row.audio_assets}
        />
        <div>
          {headword && !toRichTextV2(row.content).annotations.length ? (
            <span className="lexicon-next-sentence-text is-reading-size">
              {row.content.text
                .split(/([\p{L}\p{M}’-]+)/u)
                .map((part, i) =>
                  part.toLowerCase() === headword.toLowerCase() ? (
                    <b key={i}>{part}</b>
                  ) : (
                    part
                  )
                )}
            </span>
          ) : (
            <RichTextReadOnly
              className="lexicon-next-sentence-text is-reading-size"
              value={row.content}
            />
          )}
          <TranslationChoice
            key={key}
            compact
            preferredTranslation={preferredTranslation}
            scope={key}
            sessions={sessions.current}
            reading={reading}
            rows={row.translations.filter(
              (r) => r.locale === medium && r.content.text.trim()
            )}
          />
        </div>
        <small>
          {[
            t(target === "en-GB" ? "dialect_uk" : "dialect_us"),
            ...names(row).map((x) => x.name)
          ].join(" · ")}{" "}
          <Tag>{row.level}</Tag>
        </small>
      </div>
    );
  };
  // 筛选掉未分级行也不能收起筛选器，否则无法取消筛选。
  const summary =
    compact &&
    variants.length > 0 &&
    variants.every((row) => sentenceLevels.includes(row.level));
  const summaryOnly = summary && target === defaultTarget && !dialect;
  const gradeOptions = review ? levels.available : sentenceLevels;
  const activeGrade = level ?? (canShowAll ? undefined : levels.preferred);
  const showAccent =
    review &&
    allVariants.some(
      (v) => v.locale !== defaultTarget && v.content.text.trim()
    );
  const fields = (
    <div className="next-sentence-fields">
      {showAccent && (
        <div className="review-example-accent">
          <span>{t("review_example_accent")}</span>
          <Segmented
            aria-label={t("review_example_accent")}
            value={target}
            onChange={setDialect}
            options={["en-GB", "en-US"].map((value) => ({
              value,
              label: t(value === "en-GB" ? "dialect_uk" : "dialect_us")
            }))}
          />
        </div>
      )}
      <label>
        {t("next_sentence_reading_level")}
        <Select
          aria-label={t("next_sentence_reading_level")}
          value={reading}
          options={sentenceLevels.map((value) => ({
            value,
            label: value
          }))}
          onChange={setReading}
        />
      </label>
      {(["registers", "domains"] as const).map((kind) => (
        <label key={kind}>
          {kind === "registers"
            ? t("next_sentence_register")
            : t("next_sentence_domain")}
          <Select
            mode="multiple"
            aria-label={t("next_sentence_filter_label", {
              label: t(
                kind === "registers"
                  ? "next_sentence_register"
                  : "next_sentence_domain"
              )
            })}
            value={kind === "registers" ? registers : domains}
            placeholder={t("next_sentence_all")}
            loading={catalog.isPending}
            disabled={!catalog.data}
            options={
              catalog.data?.[kind].map((row) => ({
                value: row.id,
                label: localizedCatalogName(row, i18n.language)
              })) ?? []
            }
            onChange={kind === "registers" ? setRegisters : setDomains}
          />
        </label>
      ))}
    </div>
  );
  const body = (
    <div aria-label={t("next_sentence_preview")}>
      {!summaryOnly && fields}
      {!summaryOnly && catalog.isError && (
        <Alert
          type="error"
          title={t("next_sentence_catalog_failed")}
          action={
            <Button onClick={() => void catalog.refetch()}>{t("retry")}</Button>
          }
        />
      )}
      {gradeOptions.length > 0 && (!summaryOnly || canShowAll) && (
        <Space
          className="next-sentence-grades"
          wrap
          role="group"
          aria-label={t("next_sentence_level")}
        >
          {canShowAll && (
            <Button
              aria-pressed={!level}
              onClick={() => setSelected(undefined)}
            >
              {t("next_sentence_all")}
            </Button>
          )}
          {gradeOptions.map((grade) => (
            <Button
              key={grade}
              aria-pressed={activeGrade === grade}
              disabled={!levels.selectable.includes(grade)}
              onClick={() => setSelected({ context, level: grade })}
            >
              {grade} · {rows.filter((row) => row.level === grade).length}
            </Button>
          ))}
        </Space>
      )}
      {levels.fallback && (
        <p className="lexicon-next-muted">
          {t("next_sentence_level_fallback")}
        </p>
      )}
      {ungraded.length > 0 && (
        <Alert
          type="info"
          title={t("next_sentence_ungraded", { count: ungraded.length })}
          action={
            onEditLevel &&
            firstEditable && (
              <Button onClick={() => onEditLevel(firstEditable.id)}>
                {t("next_sentence_set_level")}
              </Button>
            )
          }
        />
      )}
      {!examples.length && !ungraded.length && (
        <Empty
          description={
            variants.length
              ? t("next_sentence_no_filter_results")
              : review
                ? t("next_sentence_no_example_for_locale", {
                    locale: lexiconLocaleLabel(target, t)
                  })
                : t("next_sentence_no_target_examples")
          }
        />
      )}
      {examples.slice(0, shown).map((row) => {
        if (summary) return compactRow(row);
        const source = sentenceByVariant.get(row.id)!;
        const scope = translationScope(row);
        return (
          <div className="next-sentence-reading-row" key={row.id}>
            {review && (
              <div className="review-sentence-name">
                <strong>
                  {t(target === "en-US" ? "dialect_us" : "dialect_uk")} ·{" "}
                  {t("next_sentence_example")} {loaded.indexOf(source) + 1}
                </strong>
                <Tag>
                  {sentenceLevels.includes(row.level)
                    ? row.level
                    : t("panel_level_not_set")}
                </Tag>
                {names(row).map(({ id, name }) => (
                  <small key={id}>{name}</small>
                ))}
              </div>
            )}
            <Space wrap>
              {!review && <Tag>{row.level}</Tag>}
              <PronunciationPreviewControls
                pronunciationId={row.id}
                recommendationArea="example"
                playbackOnly
                assetOnly
                dialect={target === "en-GB" ? "uk" : "us"}
                ariaLabelPrefix={t("next_sentence_example")}
                content={toRichTextV2(row.content)}
                voiceProfile={row.voice_profile}
                audioAssets={row.audio_assets}
              />
              <RichTextReadOnly
                className="lexicon-next-sentence-text is-reading-size"
                value={row.content}
              />
            </Space>
            {!review && (
              <Flex gap={8} wrap>
                {names(row).map(({ id, name }) => (
                  <Tag key={id}>{name}</Tag>
                ))}
              </Flex>
            )}
            {review &&
              !row.translations.some(
                (r) => r.locale === medium && r.content.text.trim()
              ) &&
              details(row, source)}
            <TranslationChoice
              preferredTranslation={preferredTranslation}
              details={review ? (tr) => details(row, source, tr) : undefined}
              key={scope}
              scope={scope}
              sessions={sessions.current}
              reading={reading}
              rows={row.translations.filter(
                (t) => t.locale === medium && t.content.text.trim()
              )}
            />
          </div>
        );
      })}
      {examples.length > shown && (
        <Button
          onClick={() => setPage({ context: pageContext, shown: shown + 3 })}
        >
          {t("next_sentence_more")}
        </Button>
      )}
    </div>
  );
  // The Step 4 drawer shares the workspace's playback lock with the summary.
  return (
    <EntryDialectContext.Provider
      value={target === "en-GB" ? "en-GB" : "en-US"}
    >
      {review ? (
        body
      ) : (
        <PronunciationPreviewProvider readOnly>
          {body}
        </PronunciationPreviewProvider>
      )}
    </EntryDialectContext.Provider>
  );
}
