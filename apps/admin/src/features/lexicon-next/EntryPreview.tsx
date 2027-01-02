import { Alert, Space, Tag } from "@nyaapet/ui/admin/display";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { PartOfSpeechLabelsProvider } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { FormTypeLabelsProvider } from "@/features/dictionary/part-of-speech/FormTypeLabels";
import { useFormGenerationTranslation } from "./formGenerationMessages";
import { GenerationResult } from "./GenerationResult";
import type { EntryGeneration, GenerationProps } from "./useEntryGeneration";
import type { QueryDictionary } from "./formChatReferences";

export function EntryPreview({
  generation,
  medium,
  catalog,
  refreshReference
}: {
  generation: EntryGeneration;
  medium: string;
  catalog: GenerationProps["catalog"];
  refreshReference?: QueryDictionary;
}) {
  const { t } = useLexiconEditorTranslation();
  const { t: tr } = useFormGenerationTranslation();
  const {
    run: { input },
    result: { steps, proposals, sources }
  } = generation;
  const statuses: Record<string, string> = {
    pending: tr("review_queued"),
    running: tr("review_generating"),
    failed: tr("review_generation_error"),
    completed: tr("review_completed")
  };
  const reasons: Record<string, string> = {
    result_unknown: tr("review_last_unknown"),
    provider_error: tr("review_incomplete"),
    invalid_output: tr("review_invalid_result"),
    missing_meanings: tr("review_missing_meanings"),
    missing_examples: tr("review_missing_examples")
  };
  const base = { headword: input.headword, sources, refreshReference };
  // Candidate indices count existing rows first, then the rows proposed by this same run.
  const meanings = [...input.meanings, ...proposals.meanings];
  const context = {
    ...input,
    meanings,
    examples: [...input.examples, ...proposals.examples.map((row) => row.text)]
  };
  return (
    <PartOfSpeechLabelsProvider items={catalog?.items}>
      <FormTypeLabelsProvider items={catalog?.form_types}>
        <div
          className="entry-studio-preview"
          role="region"
          aria-label={tr("entry_preview")}
          tabIndex={0}
        >
          <strong>
            {input.headword} · {tr("entry_preview")}
          </strong>
          <Space wrap size="small">
            {steps.map(({ section, state }) => {
              const empty = state === "completed" && !proposals[section].length;
              return (
                <Tag
                  key={section}
                  color={
                    empty
                      ? "default"
                      : state === "completed"
                        ? "success"
                        : state === "failed"
                          ? "error"
                          : state === "running"
                            ? "processing"
                            : "warning"
                  }
                >
                  {t(`entry_ai_${section}`)} ·{" "}
                  {empty
                    ? tr("entry_no_candidates")
                    : (statuses[state] ?? state)}
                </Tag>
              );
            })}
          </Space>
          {steps
            .filter((step) => step.state === "failed")
            .map(({ section, error }) => (
              <Alert
                key={section}
                type="warning"
                title={[
                  t(`entry_ai_${section}`),
                  reasons[error] ?? tr("review_no_generation")
                ].join(" · ")}
              />
            ))}
          {(proposals.forms.length > 0 || sources.length > 0) && (
            <GenerationResult
              {...base}
              section="forms"
              forms={proposals.forms.length ? proposals.forms : undefined}
            />
          )}
          {proposals.groups.length > 0 && (
            <GenerationResult
              {...base}
              candidatesOnly
              section="groups"
              groups={proposals.groups}
              meanings={meanings}
            />
          )}
          {proposals.grammar.length > 0 && (
            <GenerationResult
              {...base}
              candidatesOnly
              section="grammar"
              grammar={proposals.grammar}
              target={input.target}
            />
          )}
          {(
            [
              "meanings",
              "definitions",
              "equivalents",
              "relations",
              "examples",
              "translations"
            ] as const
          ).map(
            (section) =>
              (proposals[section].length > 0 ||
                (section === "meanings" && proposals.dialect.length > 0)) && (
                <GenerationResult
                  {...base}
                  candidatesOnly
                  key={section}
                  section={section}
                  sectionLabel={t(`entry_ai_${section}`)}
                  proposals={proposals}
                  input={section === "meanings" ? input : context}
                  medium={medium}
                />
              )
          )}
        </div>
      </FormTypeLabelsProvider>
    </PartOfSpeechLabelsProvider>
  );
}
