import { Space, Tag } from "@nyaapet/ui/admin/display";
import {
  lexiconLocaleLabel,
  useLexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import { useFormGenerationTranslation } from "../formGenerationMessages";
import type { ImportRow } from "./merge";

export function Candidate({ row }: { row: ImportRow }) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const content = row.content;
  if (!content) return <strong>{row.after}</strong>;
  switch (content.kind) {
    case "groups": {
      const { zh, en, subZh, subEn } = content.value;
      return (
        <div className="yuque-bilingual">
          <strong>{zh}</strong>
          <span>{subZh}</span>
          <strong lang="en">{en}</strong>
          <span lang="en">{subEn}</span>
        </div>
      );
    }
    case "forms": {
      const first = content.value[0]!;
      return (
        <>
          <Space>
            <strong>{first.spelling}</strong>
            <Tag>{first.pos}</Tag>
            {first.type}
          </Space>
          {content.value.map((reading, index) => (
            <div className="yuque-reading" key={index}>
              <strong>
                {reading.style === "weak"
                  ? editor("reading_weak")
                  : reading.style === "strong"
                    ? editor("reading_strong")
                    : first.spelling}
              </strong>
              <span>
                {t("y_dictionary")}　/{reading.ipa}/
              </span>
              <span>
                {t("y_actual")}　/{reading.actual}/
              </span>
            </div>
          ))}
        </>
      );
    }
    case "meanings": {
      const { label, number, pos, level, group, sub } = content.value;
      return (
        <>
          <Space wrap>
            <span className="yuque-secondary">{number}</span>
            <strong>{label}</strong>
            {level && <Tag>{level}</Tag>}
          </Space>
          <div className="yuque-secondary">
            {[pos, sub, group && t("y_group") + " · " + group]
              .filter(Boolean)
              .join("　")}
          </div>
        </>
      );
    }
    case "examples": {
      const { text, translation, level } = content.value;
      return (
        <>
          <div className="lexicon-next-sentence-text is-reading-size" lang="en">
            {level && <Tag>{level}</Tag>}
            {text}
          </div>
          <div className="yuque-secondary">{translation}</div>
        </>
      );
    }
    case "definitions": {
      const { lang, level, style, text } = content.value;
      return (
        <>
          <Space size="small">
            {level && <Tag>{level}</Tag>}
            <span className="yuque-secondary">
              {lexiconLocaleLabel(lang, editor)} ·{" "}
              {editor(
                style === "sentence"
                  ? "next_editor_style_sentence"
                  : "next_editor_definition_mode"
              )}
            </span>
          </Space>
          <div lang={lang} className="lexicon-next-sentence-text">
            {text}
          </div>
        </>
      );
    }
    case "equivalents": {
      const { word, score, usage } = content.value;
      return (
        <div className="yuque-metric">
          <strong>{word}</strong>
          <span className="yuque-secondary">{usage}</span>
          {score && (
            <span>
              {editor("eq_commonness")}　<b>{score}</b>
            </span>
          )}
        </div>
      );
    }
    case "relations": {
      const { word, score, kind, gloss } = content.value;
      const metric = {
        derivative: "panel_relatedness",
        synonym: "panel_similarity",
        antonym: "panel_difference"
      } as const;
      return (
        <>
          <div className="yuque-metric">
            <strong>{word}</strong>
            <span className="yuque-secondary">
              {editor(`next_editor_${kind}`)}
            </span>
            <span>
              {editor(metric[kind])}　<b>{score}</b>
            </span>
          </div>
          <div className="yuque-secondary">{gloss}</div>
        </>
      );
    }
  }
}
