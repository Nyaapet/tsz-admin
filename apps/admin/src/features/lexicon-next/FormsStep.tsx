import { useLayoutEffect, useRef, useState } from "react";
import { expandFormContents, isSharedForms } from "@tsz/shared";
import type {
  SharedFormsStepContentV3,
  DraftMeaningsStepContentWritableV3,
  NextSense,
  PhonemeLocaleV3,
  V3DraftValidationIssue
} from "@tsz/types";
import { V3FormsAndPronunciationStep } from "@/features/dictionary/word-creation-v3/components/V3FormsAndPronunciationStep";
import {
  applyFormsStructure,
  createPronunciationReferenceIds
} from "@/features/dictionary/word-creation-v3/sharedFormsModel";
import { createStableVariantIdFactory } from "@/features/dictionary/word-creation-v3/operations";
import { FormTypeLabelsProvider } from "@/features/dictionary/part-of-speech/FormTypeLabels";
import { usePartOfSpeechCatalog } from "@/features/dictionary/part-of-speech/api";
import { EntryDialectContext } from "@/features/settings/useDialectPreference";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { SpeechSettingsProvider } from "@/features/dictionary/word-creation-v3/speechSettingsContext";
import type { RegisterFormContentLeaveGuard } from "@/features/dictionary/word-creation-v3/voiceSaveContext";

export const emptyFormEditor = (): SharedFormsStepContentV3 => ({
  forms_format: "shared_v1",
  contents: [],
  pos: []
});

export function FormsStep({
  headword,
  status,
  value,
  saved,
  kind,
  locale,
  issues,
  onChange,
  registerLeaveGuard,
  selectedPos,
  deletePosDisabledReason,
  onSelectedPosChange,
  bindings
}: {
  headword: string;
  status: "published" | "archived" | "draft";
  value: SharedFormsStepContentV3;
  saved?: SharedFormsStepContentV3;
  kind: "word" | "phrase";
  locale: PhonemeLocaleV3;
  issues: readonly V3DraftValidationIssue[];
  onChange: (next: SharedFormsStepContentV3) => void;
  registerLeaveGuard: RegisterFormContentLeaveGuard;
  selectedPos?: string;
  deletePosDisabledReason?: (code: string) => string | undefined;
  onSelectedPosChange?: (code: string) => void;
  bindings?: {
    senses: readonly (NextSense & { form_group_ids?: string[] })[];
    savedSenses: readonly NextSense[];
    onChange: (
      forms: SharedFormsStepContentV3,
      bindings: ReadonlyMap<string, string[] | undefined>
    ) => void;
    onGoToMeanings: () => void;
  };
}) {
  const { t } = useLexiconEditorTranslation();
  const partOfSpeechCatalog = usePartOfSpeechCatalog();
  const [activePosId, setActivePosId] = useState<string>();
  // 新增词性先回写结构，再报告选中 ID；此时父级 props 可能尚未更新。
  const latestForms = useRef(value);
  useLayoutEffect(() => {
    latestForms.current = value;
  }, [value]);
  const applyForms = (next: SharedFormsStepContentV3) => {
    latestForms.current = next;
    onChange(next);
  };
  const [stableVariantIds] = useState(() =>
    createStableVariantIdFactory(expandFormContents(value), [])
  );
  const [pronunciationIds] = useState(() =>
    createPronunciationReferenceIds(value, [])
  );
  useLayoutEffect(() => {
    stableVariantIds.seed(expandFormContents(value), []);
    pronunciationIds.seed(value);
  }, [value, stableVariantIds, pronunciationIds]);
  const meanings: DraftMeaningsStepContentWritableV3 | undefined = bindings && {
    sense_groups: [],
    pos: value.pos.map((pos) => ({
      pos_id: pos.pos_id,
      grammar_structures: [],
      senses: bindings.senses
        .filter((sense) => sense.part_of_speech === pos.pos)
        .map((sense) => ({
          id: sense.id,
          sub_pos: sense.sub_pos ?? "",
          level: sense.level ?? "",
          form_group_ids: sense.form_group_ids,
          depends_on_context: sense.depends_on_context ?? false,
          definitions: [],
          sentences: [],
          relations: []
        }))
    }))
  };
  return (
    <EntryDialectContext.Provider value={locale}>
      <FormTypeLabelsProvider items={partOfSpeechCatalog.data?.form_types}>
        <SpeechSettingsProvider onlineDraft loadVoiceCatalogOnMount={false}>
          <V3FormsAndPronunciationStep
            entryHeading={
              <div className="forms-heading">
                <h2 className="tsz-words" title={headword}>
                  {headword}
                </h2>
                <span className="forms-status" data-status={status}>
                  {t(
                    status === "published"
                      ? "panel_published"
                      : status === "archived"
                        ? "next_editor_archived_status"
                        : "panel_draft"
                  )}
                </span>
              </div>
            }
            value={expandFormContents(value)}
            issues={issues}
            sharedForms={value}
            onSharedFormsChange={applyForms}
            onChange={(next) => {
              const updated = applyFormsStructure(value, next);
              if (isSharedForms(updated)) applyForms(updated);
            }}
            entryKind={kind}
            partOfSpeechCatalog={partOfSpeechCatalog}
            showEmptyPosHint={false}
            emptyAddPosButton
            showPronunciationGuide={false}
            deletePosDescription={t("next_editor_remove_pos")}
            deletePosDisabledReason={deletePosDisabledReason}
            activePosId={
              value.pos.find((pos) => pos.pos === selectedPos)?.pos_id ??
              (!onSelectedPosChange &&
              value.pos.some((pos) => pos.pos_id === activePosId)
                ? activePosId
                : value.pos[0]?.pos_id)
            }
            onActivePosChange={(id) => {
              if (!onSelectedPosChange) {
                setActivePosId(id);
                return;
              }
              const pos = latestForms.current.pos.find(
                (pos) => pos.pos_id === id
              );
              if (pos) onSelectedPosChange(pos.pos);
            }}
            stableVariantIds={stableVariantIds}
            pronunciationReferenceIds={pronunciationIds}
            multipleSpellingsAvailable
            contentReassignmentAvailable
            savedContentIds={new Set(saved?.contents.map((row) => row.id))}
            bindingEditingAvailable={!!bindings}
            meanings={meanings}
            labelForBindingSense={
              bindings &&
              ((sense, fallback) => {
                const rows = bindings.senses.find(
                  (row) => row.id === sense.id
                )?.definitions;
                return (
                  rows?.find((row) => row.locale === locale && row.text.trim())
                    ?.text ||
                  rows?.find((row) => row.text.trim())?.text ||
                  fallback
                );
              })
            }
            savedSenseIds={
              bindings && new Set(bindings.savedSenses.map((sense) => sense.id))
            }
            onGoToMeanings={bindings?.onGoToMeanings}
            onFormGroupBindingsChange={
              bindings &&
              ((next, nextMeanings) => {
                const updated = applyFormsStructure(value, next);
                if (!isSharedForms(updated)) return;
                latestForms.current = updated;
                bindings.onChange(
                  updated,
                  new Map(
                    nextMeanings.pos.flatMap((pos) =>
                      pos.senses.map((sense) => [
                        sense.id,
                        sense.form_group_ids
                      ])
                    )
                  )
                );
              })
            }
            loadVoiceCatalogOnMount={false}
            registerLeaveGuard={registerLeaveGuard}
          />
        </SpeechSettingsProvider>
      </FormTypeLabelsProvider>
    </EntryDialectContext.Provider>
  );
}
