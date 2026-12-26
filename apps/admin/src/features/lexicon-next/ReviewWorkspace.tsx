import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type ComponentProps
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  Pencil,
  Search,
  SlidersHorizontal,
  VolumeX
} from "lucide-react";
import { Alert, Button, Card, Empty, Tag } from "@tsz/ui/admin/display";
import { Input } from "@tsz/ui/admin/forms";
import type {
  NextDraft,
  NextEntryView,
  NextPreparedFormAudio
} from "@tsz/types";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { localizedCatalogName } from "@/features/dictionary/part-of-speech/catalog";
import { partOfSpeechLabel } from "@/features/dictionary/word-creation-v3/presentation";
import { FormTypeLabelsProvider } from "@/features/dictionary/part-of-speech/FormTypeLabels";
import { PronunciationPreviewProvider } from "@/features/dictionary/word-creation/PronunciationPreview";
import { EntryDialectContext } from "@/features/settings/useDialectPreference";
import { cefrColor, CEFR_LEVELS } from "@/features/dictionary/labels";
import {
  isSentenceReviewIssue,
  type EntryAssistantIssue
} from "./entryAssistant";
import type { Preview } from "./Preview";
import {
  previewDraft,
  preferredLocaleRows,
  definitionRowsForLocale
} from "./model";
import { ReviewPronunciation } from "./ReviewPronunciation";
import { ReviewMeaning } from "./ReviewMeaning";
import "./review-workspace.css";

export interface ReviewFeedback {
  issues: EntryAssistantIssue[];
  warnings: EntryAssistantIssue[];
  formAudio?: NextPreparedFormAudio[];
  review: (issue: EntryAssistantIssue) => void;
}
export type ReviewProps = ComponentProps<typeof Preview> & {
  dialectDraft: NextDraft;
  playbackForms?: NextDraft["form_editor"];
  heading: string;
  versionControl?: ReactNode;
  onEditMeaning?: (id: string) => void;
  formQuestionsAvailable?: boolean;
  focusMeaning?: string | null;
  revision: number;
  initialChoice?: string;
  onChoose?: (id: string) => void;
  status: "published" | "draft" | "archived";
  dirty: boolean;
  unpublished: boolean;
  canReadSentences: boolean;
  spellingChanged: boolean;
  disabled: boolean;
  onHeadword?: (value: string) => void;
  onEditForms?: (pos: string) => void;
  feedback?: ReviewFeedback;
};
type MeaningView = NextEntryView["meanings"][number];
function reviewGloss(meaning: MeaningView, target: string) {
  return [
    ...meaning.equivalents,
    ...meaning.medium_definitions,
    ...preferredLocaleRows(meaning.target_definitions, target),
    ...meaning.target_definitions
  ].find((row) => row.text.trim())?.text;
}
export function ReviewGrade({ level }: { level?: string }) {
  const grade = CEFR_LEVELS.find((g) => g === level);
  return level ? (
    <Tag className="meaning-grade" color={grade ? cefrColor(grade) : undefined}>
      <span>{level}</span>
    </Tag>
  ) : null;
}
function forMeaning(
  m: NextDraft["meanings"][number],
  issue: EntryAssistantIssue
) {
  if (issue.meaning_id) return issue.meaning_id === m.id;
  return (
    m &&
    (m.id === issue.node_id ||
      m.definitions.some((row) => row.id === issue.node_id) ||
      m.relations?.some((row) => row.id === issue.node_id) ||
      m.sentence_ids?.includes(issue.sentence_id ?? issue.node_id))
  );
}

export function ReviewWorkspace({
  targetLocale,
  mediumLocale,
  sharedDefinitions,
  ...input
}: Omit<ReviewProps, "view"> & {
  targetLocale: string;
  mediumLocale: string;
  sharedDefinitions: boolean;
}) {
  const [accent, setAccent] = useState<"en-GB" | "en-US">();
  const view = previewDraft(
    input.dialectDraft,
    accent ?? targetLocale,
    mediumLocale,
    input.catalog,
    { sharedDefinitions }
  );
  const props = { ...input, view };
  const { t, i18n } = useLexiconEditorTranslation();
  const {
    dialectDraft: draft,
    heading,
    catalog,
    focusMeaning,
    published,
    dirty,
    disabled,
    unpublished,
    status,
    feedback
  } = props;
  const [choice, select] = useState(props.initialChoice ?? focusMeaning);
  const [posOverride, setPos] = useState<string>();
  const [search, filter] = useState("");
  const [attrs, showAttrs] = useState(false);
  const current =
    view.meanings.find((m) => m.id === choice) ?? view.meanings[0];
  const selected = current && draft.meanings.find((m) => m.id === current.id);
  const activePos =
    posOverride ?? selected?.part_of_speech ?? draft.form_editor?.pos[0]?.pos;
  const detail = useRef<HTMLDivElement>(null);
  const wordInput = useRef<ComponentRef<typeof Input>>(null);
  const nav = useRef<HTMLElement>(null);
  const focusCard = () => {
    const el = detail.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (
      el.getBoundingClientRect().top < 70 ||
      el.getBoundingClientRect().top > window.innerHeight - 80
    )
      el.scrollIntoView?.({ block: "start" });
  };
  useEffect(() => {
    if (focusMeaning && choice === focusMeaning) focusCard();
  }, [focusMeaning, choice]);
  const choose = (id: string, clear = true) => {
    if (clear) filter("");
    select(id);
    props.onChoose?.(id);
    setPos(undefined);
    showAttrs(false);
    requestAnimationFrame(focusCard);
  };
  const selectPos = (code: string) => {
    const first = draft.meanings.find((m) => m.part_of_speech === code);
    if (first) choose(first.id);
    else setPos(code);
  };
  const posName = (code: string) => {
    const item = catalog?.items.find((row) => row.code === code);
    return item
      ? localizedCatalogName(item, i18n.language)
      : partOfSpeechLabel(code, t, code);
  };
  const term = search.trim().toLocaleLowerCase();
  const publicCounts = new Map(
    props.publishedSentenceTexts?.by_meaning.map((row) => [
      row.meaning_id,
      row.example_indices.length
    ])
  );
  const items = view.meanings.map((m, index) => {
    const row = draft.meanings[index]!;
    const pos = row?.part_of_speech
      ? posName(row.part_of_speech)
      : t("next_editor_pos_unspecified");
    const gloss =
      reviewGloss(m, view.target_locale) ?? t("next_editor_empty_brackets");
    const matches = (issue: EntryAssistantIssue) => forMeaning(row, issue);
    const problem = feedback?.issues.find(
      (issue) => !isSentenceReviewIssue(issue) && matches(issue)
    );
    const pendingItems = feedback?.issues.filter(
      (issue) => isSentenceReviewIssue(issue) && matches(issue)
    );
    const pending =
      pendingItems?.find(
        (issue) => issue.target_locale === view.target_locale
      ) ?? pendingItems?.[0];
    const warn = feedback?.warnings.find(matches);
    const label = problem
      ? t("review_fill")
      : pending
        ? t("review_check")
        : warn
          ? t(
              warn.field === "audio_assets"
                ? "review_audio_missing"
                : "review_warning"
            )
          : undefined;
    const count =
      props.canReadSentences && m.sentence_ids?.length
        ? m.sentence_ids.length
        : props.publishedSentenceTexts
          ? (publicCounts.get(m.id) ?? 0)
          : props.canReadSentences
            ? 0
            : undefined;
    return { m, index, gloss, pos, label, problem, pending, warn, count };
  });
  const matches = items.filter(
    ({ m, index, pos, gloss, label }) =>
      !term ||
      [
        String(index + 1),
        gloss,
        pos,
        label,
        view.meaning_groups?.find((g) => g.id === m.meaning_group_id)?.name_zh,
        ...[
          ...definitionRowsForLocale(
            draft.meanings[index]!.definitions,
            view.target_locale
          ),
          ...m.medium_definitions,
          ...m.equivalents
        ].map((row) => row.text)
      ].some((x) => x?.toLocaleLowerCase().includes(term))
  );
  const active = current ? items[view.meanings.indexOf(current)] : undefined;
  const k = matches.findIndex((row) => row === active);
  useEffect(() => {
    const list = nav.current,
      button = list?.querySelector("[aria-current]");
    if (!list || !button) return;
    const r = button.getBoundingClientRect(),
      b = list.getBoundingClientRect();
    if (r.top < b.top) list.scrollTop += r.top - b.top;
    else if (r.bottom > b.bottom) list.scrollTop += r.bottom - b.bottom;
  }, [k, term]);
  const errors = [...new Set(view.grammar_issues?.map((x) => x.message))];
  const statusText = published
    ? t("review_frozen")
    : status === "archived"
      ? t("next_editor_archived_status")
      : dirty
        ? t("review_unsaved")
        : status === "published"
          ? t(
              unpublished
                ? "next_editor_unpublished_changes"
                : "panel_published"
            )
          : t("next_editor_unpublished_status");
  const single = items.length < 2;
  const target = view.target_locale === "en-US" ? "en-US" : "en-GB";
  return (
    <EntryDialectContext.Provider value={target}>
      <PronunciationPreviewProvider readOnly>
        <section className="review-workspace" aria-label={heading}>
          <Card className="review-scope">
            <div className="review-identity">
              <div className="review-word">
                {props.onHeadword ? (
                  <>
                    <Input
                      ref={wordInput}
                      aria-label={t("review_entry")}
                      title={draft.headword}
                      className="tsz-words"
                      data-v3-field="headword"
                      value={draft.headword}
                      disabled={disabled}
                      onChange={(e) => props.onHeadword?.(e.target.value)}
                    />
                    {!disabled && (
                      <Button
                        type="text"
                        size="small"
                        aria-label={t("next_editor_edit_entry")}
                        icon={<Pencil />}
                        onClick={() => wordInput.current?.focus()}
                      />
                    )}
                  </>
                ) : (
                  <strong className="tsz-words">{draft.headword}</strong>
                )}
              </div>
              <Tag
                className="review-status"
                color={
                  published
                    ? "success"
                    : dirty || (unpublished && status === "published")
                      ? "warning"
                      : status === "published"
                        ? "success"
                        : "default"
                }
              >
                {statusText}
              </Tag>
              <div className="review-versions">
                {props.versionControl ?? (
                  <span>
                    {t("review_current")} v{props.revision}
                  </span>
                )}
              </div>
            </div>
            <FormTypeLabelsProvider items={catalog?.form_types}>
              <ReviewPronunciation
                {...props}
                activePos={activePos}
                glosses={items.map(({ gloss }) => gloss)}
                selectAccent={setAccent}
                selectPos={selectPos}
                selectMeaning={choose}
                posName={posName}
                meaning={selected}
              />
            </FormTypeLabelsProvider>
          </Card>
          {props.grammarCatalogStatus === "error" && (
            <Alert
              type="error"
              title={t("next_editor_grammar_catalog_failed")}
              action={
                <Button onClick={props.retryGrammarCatalog}>
                  {t("retry")}
                </Button>
              }
            />
          )}
          {!!errors.length && (
            <Alert
              type="warning"
              title={t("next_editor_grammar_incomplete")}
              description={
                <ul>
                  {errors.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              }
            />
          )}
          <div className={"review-columns" + (single ? " is-single" : "")}>
            {!single && (
              <Card className="review-directory">
                <h2>
                  {t("review_meaning_index")}{" "}
                  <small>
                    {term ? matches.length + " / " : ""}
                    {items.length}
                  </small>
                </h2>
                {items.length >= 8 && (
                  <Input
                    type="search"
                    prefix={<Search size={15} />}
                    placeholder={t("meaning_search")}
                    aria-label={t("meaning_search")}
                    allowClear
                    value={search}
                    onChange={(e) => filter(e.target.value)}
                  />
                )}
                <nav ref={nav} aria-label={t("review_meaning_index")}>
                  <ol>
                    {matches.map(
                      ({
                        m,
                        index,
                        pos,
                        gloss,
                        problem,
                        pending,
                        count,
                        warn,
                        label
                      }) => (
                        <li key={m.id}>
                          <Button
                            type="text"
                            aria-label={t("review_meaning", {
                              index: index + 1
                            })}
                            title={[gloss, pos, m.level, label]
                              .filter(Boolean)
                              .join(" · ")}
                            aria-current={
                              m === current ? "location" : undefined
                            }
                            onClick={() => choose(m.id, false)}
                          >
                            <span className="review-ordinal">{index + 1}</span>
                            <strong>{gloss}</strong>
                            <ReviewGrade level={m.level} />
                            <span className="review-note">
                              {pos} ·{" "}
                              {count === undefined
                                ? t("review_restricted_examples")
                                : t("meaning_example_count", { count })}
                            </span>
                            {label && (
                              <span
                                className={
                                  "review-flag " +
                                  (problem
                                    ? "needs"
                                    : pending
                                      ? "wait"
                                      : "notice")
                                }
                              >
                                {warn?.field === "audio_assets" &&
                                !problem &&
                                !pending ? (
                                  <VolumeX />
                                ) : pending && !problem ? (
                                  <Clock3 />
                                ) : (
                                  <CircleAlert />
                                )}
                                {label}
                              </span>
                            )}
                          </Button>
                        </li>
                      )
                    )}
                  </ol>
                  {!matches.length && (
                    <Empty description={t("meaning_no_match")} />
                  )}
                </nav>
                <div className="review-dir-foot">
                  <Button
                    type="text"
                    disabled={k <= 0}
                    aria-label={t("review_prev_meaning")}
                    onClick={() => choose(matches[k - 1]!.m.id, false)}
                  >
                    <ChevronLeft />
                    {t("review_previous")}
                  </Button>
                  <span>
                    {k < 0 ? "—" : k + 1} / {matches.length}
                  </span>
                  <Button
                    type="text"
                    disabled={k < 0 || k >= matches.length - 1}
                    aria-label={t("review_next_meaning")}
                    onClick={() => choose(matches[k + 1]!.m.id, false)}
                  >
                    {t("review_next")}
                    <ChevronRight />
                  </Button>
                </div>
              </Card>
            )}
            {active && selected ? (
              <Card
                ref={detail}
                className="review-detail"
                tabIndex={-1}
                aria-label={t("review_meaning", { index: active.index + 1 })}
                title={
                  <h2>
                    <span>
                      {t("review_meaning", { index: active.index + 1 })}
                    </span>
                    <strong>{active.gloss}</strong>
                    <span className="sr-only">{active.pos}</span>
                    <ReviewGrade level={active.m.level} />
                    {active.problem && <Tag color="error">{active.label}</Tag>}
                  </h2>
                }
                extra={
                  <>
                    <Button
                      type="text"
                      size="small"
                      icon={<SlidersHorizontal />}
                      onClick={() => showAttrs(true)}
                    >
                      {t("review_meaning_attrs")}
                    </Button>
                    {props.onEditMeaning && (
                      <Button
                        type="text"
                        size="small"
                        icon={<Pencil />}
                        aria-label={t("panel_edit_meaning", {
                          p0: active.index + 1
                        })}
                        onClick={() => props.onEditMeaning?.(selected.id)}
                      >
                        {t("panel_edit")}
                      </Button>
                    )}
                  </>
                }
              >
                <ReviewMeaning
                  key={selected.id + ":" + target}
                  {...props}
                  meaning={active.m}
                  count={active.count}
                  source={selected}
                  pos={active.pos}
                  index={active.index}
                  attrs={attrs}
                  closeAttrs={() => showAttrs(false)}
                  select={choose}
                  reviewIssue={active.pending}
                  posName={posName}
                />
              </Card>
            ) : (
              <Card>
                <Empty description={t("panel_no_meanings_or_examples_yet")} />
              </Card>
            )}
          </div>
        </section>
      </PronunciationPreviewProvider>
    </EntryDialectContext.Provider>
  );
}
