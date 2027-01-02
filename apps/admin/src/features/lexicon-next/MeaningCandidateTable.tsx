import type {
  NextAgentEquivalent,
  NextAgentInput,
  NextAgentProposals
} from "@tsz/types";
import { Empty, Space, Tag } from "@nyaapet/ui/admin/display";
import { englishDefinitionSuggestion } from "./definitionSuggestion";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { usePartOfSpeechLabel } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import {
  RELATION_TYPES,
  relationLabel,
  relationMetricLabel
} from "@/features/dictionary/word-creation-v3/presentation";
import {
  isEnglishDefinition,
  type MeaningGenerationSection
} from "./generationContext";
import { useFormGenerationTranslation } from "./formGenerationMessages";
import { suggestedCommonness } from "./equivalents";
import "./sentences.css";

export type MeaningCandidates = {
  section: MeaningGenerationSection;
  proposals: NextAgentProposals;
  input: NextAgentInput;
  locale?: string;
  meaningLabel?: string;
  definitionGrammar?: { text: string; action?: string };
  medium: string;
  sectionLabel: string;
};

type CandidateRow = {
  context: string;
  text: string;
  lang?: string;
  note?: string;
};

export function MeaningCandidateTable({
  section,
  proposals,
  input,
  locale,
  meaningLabel,
  definitionGrammar,
  medium,
  sectionLabel,
  titleId
}: MeaningCandidates & { titleId: string }) {
  const { t } = useLexiconEditorTranslation();
  const { t: generationText } = useFormGenerationTranslation();
  const posLabel = usePartOfSpeechLabel();
  const describeMeaning = (index: number) => {
    const meaning = input.meanings[index];
    const label = meaningLabel ?? t("review_meaning", { index: index + 1 });
    return [label, meaning?.gloss].filter(Boolean).join(" · ");
  };
  const dialectLabel = (usage: string) =>
    t(usage === "en-GB" ? "dialect_pair_gb" : "dialect_pair_us");
  let contextTitle = t("meaning");
  let rows: CandidateRow[];

  if (section === "equivalents") {
    const wordsByMeaning = new Map<number, Map<string, NextAgentEquivalent>>();
    for (const row of proposals.equivalents) {
      const words =
        wordsByMeaning.get(row.meaning) ??
        new Map<string, NextAgentEquivalent>();
      if (!words.has(row.word)) words.set(row.word, row);
      wordsByMeaning.set(row.meaning, words);
    }
    if (!wordsByMeaning.size) {
      return (
        <Empty description={generationText("entry_ai_no_content_proposals")} />
      );
    }
    return (
      <div aria-labelledby={titleId} role="group">
        {[...wordsByMeaning].map(([meaning, words]) => {
          const context = describeMeaning(meaning);
          return (
            <section
              className="lexicon-meaning-group"
              key={meaning}
              aria-label={context}
            >
              <h3>{context}</h3>
              <ul className="lexicon-equivalent-candidates">
                {[...words.values()].map(({ word, suggestion }) => {
                  const score = suggestedCommonness(suggestion?.commonness);
                  return (
                    <li className="lexicon-equivalent-candidate" key={word}>
                      <strong lang={medium}>{word}</strong>
                      {score && (
                        <div className="lexicon-equivalent-candidate-score">
                          <span>{t("eq_commonness")}</span>
                          <strong>{score}</strong>
                        </div>
                      )}
                      {suggestion &&
                        (suggestion.registers.length > 0 ||
                          suggestion.domains.length > 0) && (
                          <dl className="lexicon-equivalent-candidate-meta">
                            {(
                              [
                                ["eq_registers", suggestion.registers],
                                ["eq_domains", suggestion.domains]
                              ] as const
                            ).map(
                              ([label, options]) =>
                                options.length > 0 && (
                                  <div key={label}>
                                    <dt>{t(label)}</dt>
                                    <dd>
                                      {options.map(({ id, name }) => (
                                        <Tag key={id}>{name}</Tag>
                                      ))}
                                    </dd>
                                  </div>
                                )
                            )}
                          </dl>
                        )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    );
  }

  if (section === "definitions") {
    const englishDefinition = isEnglishDefinition({ section, locale });
    let hasSuggestion = false;
    const byMeaning = new Map<
      number,
      Map<
        string,
        {
          text: string;
          lang: string;
          suggestion?: ReturnType<typeof englishDefinitionSuggestion>;
        }
      >
    >();
    for (const row of proposals.definitions) {
      const { meaning, english, explanation } = row;
      const definitions = byMeaning.get(meaning) ?? new Map();
      for (const [lang, text] of [
        [input.target, english],
        [medium, explanation]
      ] as const) {
        if (locale && locale !== lang) continue;
        const suggestion =
          englishDefinition && lang === input.target
            ? englishDefinitionSuggestion(row)
            : undefined;
        hasSuggestion ||= Boolean(suggestion?.level || suggestion?.style);
        definitions.set(JSON.stringify([lang, text]), {
          text,
          lang,
          suggestion
        });
      }
      if (definitions.size) byMeaning.set(meaning, definitions);
    }
    if (!byMeaning.size) {
      const message = generationText("entry_ai_no_content_proposals");
      return englishDefinition ? (
        <Empty
          className="lexicon-scoped-empty"
          role="status"
          description={<h2 id={titleId}>{message}</h2>}
        />
      ) : (
        <Empty description={message} />
      );
    }
    return (
      <div aria-labelledby={titleId} role="group">
        {[...byMeaning].map(([meaning, definitions]) => (
          <section className="lexicon-meaning-group" key={meaning}>
            {(!englishDefinition || !meaningLabel) && (
              <h3>{describeMeaning(meaning)}</h3>
            )}
            <ul className="lexicon-definition-candidates" role="list">
              {[...definitions].map(([key, { text, lang, suggestion }]) => (
                <li key={key}>
                  <span
                    lang={lang}
                    className={
                      lang === input.target
                        ? "lexicon-next-sentence-text"
                        : undefined
                    }
                  >
                    {text}
                  </span>
                  {(suggestion?.level || suggestion?.style) && (
                    <div className="lexicon-definition-candidate-suggestions">
                      <Space wrap size="small">
                        {suggestion.level && (
                          <Tag>
                            {generationText(
                              "entry_ai_definition_level_suggestion",
                              { level: suggestion.level }
                            )}
                          </Tag>
                        )}
                        {suggestion.style && (
                          <Tag>
                            {generationText(
                              "entry_ai_definition_style_suggestion",
                              {
                                style: generationText(
                                  suggestion.style === "sentence"
                                    ? "entry_ai_definition_style_sentence"
                                    : "entry_ai_definition_style_definition"
                                )
                              }
                            )}
                          </Tag>
                        )}
                      </Space>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {definitionGrammar && (
          <div className="lexicon-definition-candidate-grammar">
            <span>
              {generationText("entry_ai_definition_grammar_suggestion")}
            </span>
            <strong lang={input.target}>{definitionGrammar.text}</strong>
            {definitionGrammar.action && <Tag>{definitionGrammar.action}</Tag>}
          </div>
        )}
        {englishDefinition && !hasSuggestion && (
          <p className="lexicon-definition-candidate-note" role="note">
            {generationText("entry_ai_definition_text_only")}
          </p>
        )}
      </div>
    );
  }

  if (section === "relations") {
    if (!proposals.relations.length)
      return (
        <Empty
          className="lexicon-scoped-empty"
          role="status"
          description={
            <h2 id={titleId}>{generationText("entry_ai_relation_empty")}</h2>
          }
        >
          {!input.meanings.some(({ gloss }) => gloss.trim()) && (
            <div>{generationText("entry_ai_relation_empty_needs_gloss")}</div>
          )}
        </Empty>
      );

    return (
      <div aria-labelledby={titleId} role="group">
        {RELATION_TYPES.map((kind) => {
          const candidates = proposals.relations
            .filter((row) => row.kind === kind)
            .sort(
              (left, right) => Number(!left.target) - Number(!right.target)
            );
          if (!candidates.length) return null;
          const label = relationLabel(kind, t);
          return (
            <section
              className="lexicon-meaning-group"
              key={kind}
              aria-label={label}
            >
              <h3>{label}</h3>
              <ul className="lexicon-relation-candidates" role="list">
                {candidates.map(({ meaning, word, gloss, score, target }) => (
                  <li
                    className="lexicon-relation-candidate"
                    key={JSON.stringify([meaning, word, gloss])}
                  >
                    <div>
                      <div className="lexicon-relation-word">
                        <strong lang={input.target}>{word}</strong>
                        <Tag color={target ? "success" : "warning"}>
                          {t(target ? "panel_published" : "panel_pending_link")}
                        </Tag>
                      </div>
                      <div lang={medium}>{gloss}</div>
                      {!meaningLabel && input.meanings.length > 1 && (
                        <span className="lexicon-proposal-secondary">
                          {describeMeaning(meaning)}
                        </span>
                      )}
                    </div>
                    <div className="lexicon-relation-score">
                      <span>{relationMetricLabel(kind, t)}</span>
                      <strong>{score.toFixed(2)}%</strong>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    );
  }

  switch (section) {
    case "meanings": {
      const existingCount = input.meanings.length;
      rows = proposals.meanings.map((meaning, index) => {
        const dialect = proposals.dialect.find(
          (row) => row.meaning === existingCount + index
        );
        return {
          context: [
            describeMeaning(existingCount + index),
            posLabel(meaning.pos)
          ].join(" · "),
          text: meaning.gloss,
          lang: medium,
          note: [meaning.level, dialect && dialectLabel(dialect.usage)]
            .filter(Boolean)
            .join(" · ")
        };
      });
      rows.push(
        ...proposals.dialect
          .filter((row) => row.meaning < existingCount)
          .map((row) => ({
            context: describeMeaning(row.meaning),
            text: dialectLabel(row.usage),
            note: row.evidence
          }))
      );
      break;
    }
    case "examples":
      rows = proposals.examples.map(({ meaning, text, level }) => ({
        context: describeMeaning(meaning),
        text,
        lang: input.target,
        note: level
      }));
      break;
    case "translations":
      contextTitle = t("entry_ai_examples");
      rows = proposals.translations.map(({ example, text }) => ({
        context: input.examples[example] ?? sectionLabel,
        text,
        lang: medium
      }));
      break;
  }

  if (!rows.length)
    return (
      <Empty description={generationText("entry_ai_no_content_proposals")} />
    );

  const distinctRows = new Map(rows.map((row) => [JSON.stringify(row), row]));
  return (
    <table
      className="lexicon-proposal-table lexicon-proposal-meaning"
      aria-labelledby={titleId}
    >
      <thead>
        <tr>
          <th scope="col">{contextTitle}</th>
          <th scope="col">{generationText("entry_ai_content_column")}</th>
        </tr>
      </thead>
      <tbody>
        {[...distinctRows].map(([key, { context, text, lang, note }]) => (
          <tr key={key}>
            <th
              scope="row"
              className={
                section === "translations"
                  ? "lexicon-next-sentence-text"
                  : undefined
              }
            >
              {context}
            </th>
            <td>
              <span
                lang={lang}
                className={
                  section === "examples"
                    ? "lexicon-next-sentence-text"
                    : undefined
                }
              >
                {text}
              </span>
              {note && <div className="lexicon-proposal-secondary">{note}</div>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
