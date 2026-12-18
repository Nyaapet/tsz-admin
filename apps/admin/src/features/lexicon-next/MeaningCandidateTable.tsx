import type {
  NextAgentEquivalent,
  NextAgentInput,
  NextAgentProposals
} from "@tsz/types";
import { Empty, Space, Tag } from "@tsz/ui/admin/display";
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
  senseLabel?: string;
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
  senseLabel,
  definitionGrammar,
  medium,
  sectionLabel,
  titleId
}: MeaningCandidates & { titleId: string }) {
  const { t } = useLexiconEditorTranslation();
  const { t: generationText } = useFormGenerationTranslation();
  const posLabel = usePartOfSpeechLabel();
  const describeSense = (index: number) => {
    const sense = input.senses[index];
    const label = senseLabel ?? t("review_sense", { index: index + 1 });
    return [label, sense?.gloss].filter(Boolean).join(" · ");
  };
  const dialectLabel = (usage: string) =>
    t(usage === "en-GB" ? "dialect_pair_gb" : "dialect_pair_us");
  let contextTitle = t("sense");
  let rows: CandidateRow[];

  if (section === "equivalents") {
    const wordsBySense = new Map<number, Map<string, NextAgentEquivalent>>();
    for (const row of proposals.equivalents) {
      const words =
        wordsBySense.get(row.sense) ?? new Map<string, NextAgentEquivalent>();
      if (!words.has(row.word)) words.set(row.word, row);
      wordsBySense.set(row.sense, words);
    }
    if (!wordsBySense.size) {
      return (
        <Empty description={generationText("entry_ai_no_content_proposals")} />
      );
    }
    return (
      <div aria-labelledby={titleId} role="group">
        {[...wordsBySense].map(([sense, words]) => {
          const context = describeSense(sense);
          return (
            <section
              className="lexicon-meaning-group"
              key={sense}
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
    const bySense = new Map<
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
      const { sense, english, explanation } = row;
      const definitions = bySense.get(sense) ?? new Map();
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
      if (definitions.size) bySense.set(sense, definitions);
    }
    if (!bySense.size) {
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
        {[...bySense].map(([sense, definitions]) => (
          <section className="lexicon-meaning-group" key={sense}>
            {(!englishDefinition || !senseLabel) && (
              <h3>{describeSense(sense)}</h3>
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
          {!input.senses.some(({ gloss }) => gloss.trim()) && (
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
                {candidates.map(({ sense, word, gloss, score, target }) => (
                  <li
                    className="lexicon-relation-candidate"
                    key={JSON.stringify([sense, word, gloss])}
                  >
                    <div>
                      <div className="lexicon-relation-word">
                        <strong lang={input.target}>{word}</strong>
                        <Tag color={target ? "success" : "warning"}>
                          {t(target ? "panel_published" : "panel_pending_link")}
                        </Tag>
                      </div>
                      <div lang={medium}>{gloss}</div>
                      {!senseLabel && input.senses.length > 1 && (
                        <span className="lexicon-proposal-secondary">
                          {describeSense(sense)}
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
    case "senses": {
      const existingCount = input.senses.length;
      rows = proposals.senses.map((sense, index) => {
        const dialect = proposals.dialect.find(
          (row) => row.sense === existingCount + index
        );
        return {
          context: [
            describeSense(existingCount + index),
            posLabel(sense.pos)
          ].join(" · "),
          text: sense.gloss,
          lang: medium,
          note: [sense.level, dialect && dialectLabel(dialect.usage)]
            .filter(Boolean)
            .join(" · ")
        };
      });
      rows.push(
        ...proposals.dialect
          .filter((row) => row.sense < existingCount)
          .map((row) => ({
            context: describeSense(row.sense),
            text: dialectLabel(row.usage),
            note: row.evidence
          }))
      );
      break;
    }
    case "examples":
      rows = proposals.examples.map(({ sense, text, level }) => ({
        context: describeSense(sense),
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
