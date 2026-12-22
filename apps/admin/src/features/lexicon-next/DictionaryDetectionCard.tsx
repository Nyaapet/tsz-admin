import { useState } from "react";
import { EmptyState, Button, Card, Space, Tag } from "@tsz/ui/admin/display";
import type { NextDetectionResult, PartOfSpeechCatalogItem } from "@tsz/types";
import { usePartOfSpeechLabel } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { usePartOfSpeechCatalog } from "@/features/dictionary/part-of-speech/api";
import { dictionaryMatchPosLabel } from "./dictionaryPosLabel";

export function DictionaryDetectionCard({
  detection,
  snapshot = false
}: {
  snapshot?: boolean;
  detection: NextDetectionResult;
}) {
  const { t } = useLexiconEditorTranslation();
  const partOfSpeechCatalog = usePartOfSpeechCatalog();

  return (
    <Card
      className="word-detection-result-card"
      title={<h2>{t("next_editor_dictionary")}</h2>}
      extra={
        <Space wrap>
          {snapshot && <Tag>{t("next_editor_creation_snapshot")}</Tag>}
          <Tag>
            {detection.kind === "word"
              ? t("next_editor_word")
              : t("next_editor_phrase")}
          </Tag>
          <span>
            {t("next_editor_dictionary_match_count", {
              count: detection.matches.length
            })}
          </span>
        </Space>
      }
    >
      {detection.matches.length ? (
        <DictionaryDetectionMatches
          detection={detection}
          catalog={partOfSpeechCatalog.data?.items}
        />
      ) : (
        <EmptyState description={t("next_editor_dictionary_no_match")} />
      )}
    </Card>
  );
}

export function DictionaryDetectionMatches({
  detection,
  catalog
}: {
  detection: NextDetectionResult;
  catalog?: readonly PartOfSpeechCatalogItem[];
}) {
  const posLabel = usePartOfSpeechLabel();
  const { t, i18n } = useLexiconEditorTranslation();
  const [expandedGlosses, setExpandedGlosses] = useState<Set<string>>(
    new Set()
  );
  return (
    <div className="lexicon-next-matches">
      {detection.matches.map((match) => (
        <article key={match.id} className="lexicon-next-match">
          <Space wrap>
            <strong className="tsz-words">{match.term}</strong>
            <Tag>
              {dictionaryMatchPosLabel(
                match.part_of_speech,
                catalog,
                posLabel,
                i18n.language,
                detection.part_of_speech_mappings?.find(
                  (mapping) => mapping.source_code === match.part_of_speech
                )
              )}
            </Tag>
          </Space>
          {match.phonetics.length > 0 && (
            <ul className="lexicon-next-phonetics">
              {match.phonetics.map((phonetic, index) => (
                <li key={index}>
                  <span className="tsz-phonetics">{phonetic.ipa}</span>
                  {phonetic.tags.length > 0 && ` · ${phonetic.tags.join("、")}`}
                </li>
              ))}
            </ul>
          )}
          {match.glosses.length > 0 && (
            <ul>
              {match.glosses
                .slice(0, expandedGlosses.has(match.id) ? undefined : 3)
                .map((gloss, index) => (
                  <li key={index}>{gloss}</li>
                ))}
            </ul>
          )}
          {match.glosses.length > 3 && (
            <Button
              type="link"
              size="small"
              aria-expanded={expandedGlosses.has(match.id)}
              onClick={() => {
                setExpandedGlosses((previous) => {
                  const next = new Set(previous);
                  if (next.has(match.id)) next.delete(match.id);
                  else next.add(match.id);
                  return next;
                });
              }}
            >
              {expandedGlosses.has(match.id)
                ? t("collapse")
                : t("next_editor_dictionary_expand", {
                    count: match.glosses.length
                  })}
            </Button>
          )}
          {match.forms.length > 0 && (
            <dl>
              <dt>{t("next_editor_forms")}</dt>
              <dd>
                {match.forms.map((form, index) => (
                  <span key={index} className="lexicon-next-dictionary-form">
                    <span className="tsz-words">{form.text}</span>
                    {form.tags.length > 0 && `（${form.tags.join("、")}）`}
                  </span>
                ))}
              </dd>
            </dl>
          )}
          <p className="lexicon-next-muted">
            {match.source_name} · {match.source_version}
          </p>
        </article>
      ))}
    </div>
  );
}
