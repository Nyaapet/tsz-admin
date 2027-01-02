import { useId, useState, type ReactNode } from "react";
import { BookOpen, ChevronDown, ChevronUp } from "lucide-react";
import { Button, Tag } from "@nyaapet/ui/admin/display";
import type { NextDetectionResult, NextDictionaryMatch } from "@tsz/types";
import { usePartOfSpeechCatalog } from "@/features/dictionary/part-of-speech/api";
import { usePartOfSpeechLabel } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { dictionaryMatchPosLabel } from "./dictionaryPosLabel";
import { dictionaryTags } from "./dictionaryLabels";
import { ComparisonReader } from "@nyaapet/ui/admin/editor";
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
    <>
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
    </>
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
  return (
    <ComparisonReader
      title={t("next_editor_dictionary")}
      comparison={draft}
      summary={t("next_editor_dictionary_match_count", {
        count: matches.length
      })}
      labels={{
        comparison: t("reader_draft"),
        note: t("reader_unsaved"),
        list: t("reader_matches"),
        previous: t("reader_prev"),
        next: t("reader_next"),
        back: t("reader_return"),
        compare: t("reader_compare")
      }}
      items={matches.map((match, i) => ({
        id: match.id,
        title: pos(match) || t("reader_match", { number: i + 1 }),
        prefix: match.term !== detection.surface && (
          <strong className="tsz-words">{match.term}</strong>
        ),
        count:
          match.glosses.length > 1 &&
          t("reader_count", { count: match.glosses.length }),
        excerpt:
          match.glosses[0] ||
          match.forms[0]?.text ||
          match.phonetics[0]?.ipa ||
          t("reader_no_gloss"),
        detail: <DictionaryDetail match={match} pos={pos(match)} />,
        footer: (
          <>
            <BookOpen aria-hidden size={15} />
            {snapshot && <Tag>{t("next_editor_creation_snapshot")}</Tag>}
            <span>
              {match.source_name} · {match.source_version}
            </span>
          </>
        )
      }))}
    />
  );
}
