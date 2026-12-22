import {
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type ReactNode
} from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  List
} from "lucide-react";
import { Button, Card, Tag } from "@tsz/ui/admin/display";
import type { NextDetectionResult, NextDictionaryMatch } from "@tsz/types";
import { usePartOfSpeechCatalog } from "@/features/dictionary/part-of-speech/api";
import { usePartOfSpeechLabel } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { dictionaryMatchPosLabel } from "./dictionaryPosLabel";
import { dictionaryTags } from "./dictionaryLabels";
import "./dictionary-reader.css";

const initialCount = 3;

function Definitions({ glosses }: { glosses: string[] }) {
  const { t } = useLexiconEditorTranslation();
  const [raw, setRaw] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  // 先按原始条数截取，折叠重复文本不能改变剩余条数或原始顺序。
  const visible = expanded ? glosses : glosses.slice(0, initialCount);
  const unique = Array.from(new Set(visible));
  const counts = new Map<string, number>();
  for (const text of glosses) counts.set(text, (counts.get(text) ?? 0) + 1);
  return (
    <div className="dictionary-section">
      <div className="dictionary-bar">
        <h3>{t("reader_glosses")}</h3>
        {unique.length < visible.length && (
          <Button
            size="small"
            type="link"
            aria-controls={id}
            onClick={() => setRaw(!raw)}
          >
            {t(raw ? "reader_merge" : "reader_original")}
          </Button>
        )}
      </div>
      {visible.length ? (
        <ol id={id}>
          {(raw ? visible : unique).map((text, i) => (
            <li key={i}>
              {text}
              {!raw && counts.get(text)! > 1 && (
                <span className="dictionary-repeat">
                  {t("reader_repeat", { count: counts.get(text)! })}
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <span className="dictionary-muted">{t("reader_no_gloss")}</span>
      )}
      {glosses.length > initialCount && (
        <Button
          type="link"
          size="small"
          aria-controls={id}
          aria-expanded={expanded}
          iconPlacement="end"
          icon={
            expanded ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />
          }
          onClick={() => setExpanded(!expanded)}
        >
          {expanded
            ? t("collapse")
            : t("next_editor_dictionary_expand", {
                count: glosses.length - initialCount
              })}
        </Button>
      )}
    </div>
  );
}

function DictionaryDetail({
  match,
  pos
}: {
  match: NextDictionaryMatch;
  pos: string;
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  return (
    <div className="dictionary-detail" tabIndex={0}>
      <div className="dictionary-term">
        <strong className="tsz-words">{match.term}</strong>
        <Tag>{pos}</Tag>
      </div>
      {match.phonetics.length > 0 && (
        <ul className="dictionary-pronunciations">
          {match.phonetics.map(({ ipa, tags }, i) => (
            <li key={i} title={tags.join(", ")}>
              <span className="tsz-phonetics">{ipa}</span>{" "}
              {dictionaryTags(tags, i18n.language)}
            </li>
          ))}
        </ul>
      )}
      <Definitions glosses={match.glosses} />
      {match.forms.length > 0 && (
        <div className="dictionary-section">
          <h3>{t("next_editor_forms")}</h3>
          <dl>
            {match.forms.map(({ text, tags }, i) => (
              <div key={i}>
                <dt className="tsz-words">{text}</dt>
                <dd title={tags.join(", ")}>
                  {dictionaryTags(tags, i18n.language)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

export function DictionaryReader({
  detection,
  snapshot,
  draft
}: {
  detection: NextDetectionResult;
  snapshot: boolean;
  draft: ReactNode;
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  const catalog = usePartOfSpeechCatalog();
  const label = usePartOfSpeechLabel();
  const { matches } = detection;
  const [selected, select] = useState<string>();
  const [compare, setCompare] = useState(false);
  const uid = useId();
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const index = Math.max(
    0,
    matches.findIndex((m) => m.id === selected)
  );
  const current = matches[index];
  const pos = (m: NextDictionaryMatch) =>
    dictionaryMatchPosLabel(
      m.part_of_speech,
      catalog.data?.items,
      label,
      i18n.language,
      detection.part_of_speech_mappings?.find(
        (item) => item.source_code === m.part_of_speech
      )
    );
  // 只调整目录自己的滚动位置，避免把整个编辑页面带走。
  const list = useRef<HTMLDivElement>(null);
  const scrollTop = useRef(0);
  useLayoutEffect(() => {
    const container = list.current;
    const tab = tabs.current[index];
    if (!container || !tab) return;
    container.scrollTop = scrollTop.current;
    const bottom = tab.offsetTop + tab.offsetHeight;
    if (tab.offsetTop < container.scrollTop)
      container.scrollTop = tab.offsetTop;
    else if (bottom > container.scrollTop + container.clientHeight)
      container.scrollTop = bottom - container.clientHeight;
    scrollTop.current = container.scrollTop;
  }, [compare, index]);
  const move = (to: number, focus = false) => {
    const n = (to + matches.length) % matches.length;
    select(matches[n]!.id);
    if (focus) tabs.current[n]?.focus({ preventScroll: true });
  };
  if (!current) return null;
  return (
    <Card className="dictionary-reader">
      <div className="dictionary-sidebar">
        <div className="dictionary-bar">
          <h2>{t(compare ? "reader_draft" : "next_editor_dictionary")}</h2>
          <span className="dictionary-muted">
            {compare
              ? t("reader_unsaved")
              : t("next_editor_dictionary_match_count", {
                  count: matches.length
                })}
          </span>
        </div>
        {compare ? (
          <div key="draft" className="dictionary-draft">
            {draft}
          </div>
        ) : (
          <div
            className="dictionary-tabs"
            ref={list}
            onScroll={(e) => {
              scrollTop.current = e.currentTarget.scrollTop;
            }}
            role="tablist"
            aria-label={t("reader_matches")}
            aria-orientation="vertical"
          >
            {matches.map((match, i) => {
              const title = pos(match) || t("reader_match", { number: i + 1 });
              const excerpt =
                match.glosses[0] ||
                match.forms[0]?.text ||
                match.phonetics[0]?.ipa ||
                t("reader_no_gloss");
              return (
                <Button
                  ref={(el) => {
                    tabs.current[i] = el;
                  }}
                  key={match.id}
                  type="text"
                  role="tab"
                  id={uid + i}
                  tabIndex={i === index ? 0 : -1}
                  aria-selected={i === index}
                  aria-controls={uid + "-panel"}
                  title={excerpt}
                  onClick={() => select(match.id)}
                  onKeyDown={(e) => {
                    const to = {
                      ArrowDown: i + 1,
                      ArrowUp: i - 1,
                      Home: 0,
                      End: matches.length - 1
                    }[e.key];
                    if (to === undefined) return;
                    e.preventDefault();
                    move(to, true);
                  }}
                >
                  <span className="dictionary-item-label">
                    {match.term !== detection.surface && (
                      <strong className="tsz-words">{match.term}</strong>
                    )}
                    <b>{title}</b>
                    {match.glosses.length > 1 && (
                      <small>
                        {t("reader_count", { count: match.glosses.length })}
                      </small>
                    )}
                    {i === index && <ChevronRight size={14} aria-hidden />}
                  </span>
                  <span className="dictionary-excerpt">{excerpt}</span>
                </Button>
              );
            })}
          </div>
        )}
      </div>
      <div
        className="dictionary-pane"
        role={compare ? "region" : "tabpanel"}
        id={uid + "-panel"}
        aria-label={compare ? t("next_editor_dictionary") : undefined}
        aria-labelledby={compare ? undefined : uid + index}
      >
        <div className="dictionary-bar">
          <div className="dictionary-pager">
            <Button
              size="small"
              aria-label={t("reader_prev")}
              icon={<ChevronLeft aria-hidden />}
              onClick={() => move(index - 1)}
            />
            <span aria-live="polite">
              {index + 1} / {matches.length}
            </span>
            <Button
              size="small"
              aria-label={t("reader_next")}
              icon={<ChevronRight aria-hidden />}
              onClick={() => move(index + 1)}
            />
          </div>
          <Button
            className="dictionary-compare"
            aria-pressed={compare}
            icon={compare ? <List aria-hidden /> : <FileText aria-hidden />}
            onClick={() => setCompare(!compare)}
          >
            {t(compare ? "reader_return" : "reader_compare")}
          </Button>
        </div>
        <DictionaryDetail key={current.id} match={current} pos={pos(current)} />
      </div>
      <footer className="dictionary-source">
        <BookOpen aria-hidden size={15} />
        {snapshot && <Tag>{t("next_editor_creation_snapshot")}</Tag>}
        <span>
          {current.source_name} · {current.source_version}
        </span>
      </footer>
    </Card>
  );
}
