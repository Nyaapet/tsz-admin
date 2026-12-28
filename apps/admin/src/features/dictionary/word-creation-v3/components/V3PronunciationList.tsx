import { useOnlineVoiceDraft } from "@tsz/voice-editor/online-draft";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import {
  DEFAULT_SPELLING_SYNTHESIS,
  regionalVariants,
  spellingSpeechContent
} from "@tsz/shared";
import { clearVoiceAudio } from "@tsz/voice-editor/core";
import { env } from "@/lib/env";
import { V3SynthesisInputs } from "./V3SynthesisInputs";
import { V3ActualPronunciationCopy } from "./V3ActualPronunciationCopy";
import { V3PronunciationConvertAll } from "./V3PronunciationConvertAll";
import { V3VoiceTextField } from "./V3VoiceTextField";
import {
  GripVerticalIcon,
  CircleMinusIcon,
  CirclePlusIcon
} from "lucide-react";
import { EmptyState, Button, Flex, Typography } from "@tsz/ui/admin/display";
import { Form, Select } from "@tsz/ui/admin/forms";
import { useAdminDisabled } from "@tsz/ui/admin/context";
import type {
  DraftFormsStepContentV3,
  V3DraftValidationIssue,
  WordCommonFormVariantV3,
  WordPronunciationV3,
  WordUkFormVariantV3,
  WordUsFormVariantV3
} from "@tsz/types";
import {
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent
} from "react";
import { ReadingSpellingSpeechContext } from "../speechSettingsContext";
import type { SpellingSettingsOpener } from "./V3VoiceTextField";
import {
  spellingEditorValue,
  spellingVoiceProfileForSide
} from "../spellingSpeech";
import { issuesForPronunciation } from "../model";
import {
  reorderPronunciations,
  updatePronunciation,
  type V3IdFactory
} from "../operations";
import { v3IssueMessage } from "../presentationErrors";

const PRONUNCIATION_DRAG_TYPE = "application/x-tsz-pronunciation";

function pronunciationFieldMessage(
  issue: V3DraftValidationIssue,
  field: "style" | "dict_phonetic" | "actual_pron",
  t: ReturnType<typeof useLexiconEditorTranslation>["t"]
) {
  if (issue.code !== "pronunciation_required") return v3IssueMessage(issue);
  if (field === "style") return t("choose_reading");
  if (field === "dict_phonetic") return t("dictionary_phonetic_required");
  return t("actual_pronunciation_required");
}

function updateVariantPronunciations(
  content: DraftFormsStepContentV3,
  variantId: string,
  update: (items: WordPronunciationV3[]) => WordPronunciationV3[]
) {
  const next = structuredClone(content);
  for (const pos of next.pos) {
    for (const form of pos.forms) {
      const variants = regionalVariants(form.regional_variants);
      const variant = variants.find((item) => item.id === variantId);
      if (variant) {
        variant.pronunciations = update(variant.pronunciations);
        return next;
      }
    }
  }
  throw new Error(`variant not found: ${variantId}`);
}

export interface V3PronunciationListProps {
  inContentWindow?: boolean;
  content: DraftFormsStepContentV3;
  variant: WordCommonFormVariantV3 | WordUkFormVariantV3 | WordUsFormVariantV3;
  issues: readonly V3DraftValidationIssue[];
  idFactory: V3IdFactory;
  onMissingSpelling?: () => void;
  onSpellingSettings?: SpellingSettingsOpener;
  onChange: (next: DraftFormsStepContentV3) => void;
}

export function V3PronunciationList({
  inContentWindow = false,
  content,
  variant,
  issues,
  idFactory,
  onMissingSpelling,
  onSpellingSettings,
  onChange
}: V3PronunciationListProps) {
  const { t } = useLexiconEditorTranslation();
  const onlineDraft = useOnlineVoiceDraft();
  const disabled = useAdminDisabled();
  const readingSpellingSpeech = useContext(ReadingSpellingSpeechContext);
  const newReading = (): WordPronunciationV3 => {
    const reading: WordPronunciationV3 = {
      id: idFactory(),
      dict_phonetic: "",
      actual_pron: "",
      style: "citation"
    };
    if (!readingSpellingSpeech) return reading;
    const shared = variant.spelling_speech;
    const synthesis: NonNullable<WordPronunciationV3["synthesis"]> = {
      ...DEFAULT_SPELLING_SYNTHESIS
    };
    for (const side of ["uk", "us"] as const) {
      if (variant.dialect !== "common" && variant.dialect !== side) continue;
      synthesis[side] = {
        source: "spelling",
        ipa: "",
        ups: "",
        spelling_speech: {
          content: spellingSpeechContent(shared, side) ?? {
            version: 2,
            text: variant.spelling,
            annotations: []
          },
          voice_profile: shared
            ? clearVoiceAudio(
                spellingVoiceProfileForSide(shared.voice_profile, side)
              )
            : { voices: [] }
        }
      };
    }
    reading.synthesis = synthesis;
    return reading;
  };
  const [form] = Form.useForm();
  const inputPrefix = useId();
  const [missingDictionary, setMissingDictionary] = useState<
    ReadonlySet<string>
  >(new Set());
  const [missingIpa, setMissingIpa] = useState<Record<string, "uk" | "us">>({});
  const [draggingIndex, setDraggingIndex] = useState<number>();
  const [dragOverIndex, setDragOverIndex] = useState<number>();
  const dragPreviewRef = useRef<HTMLElement | null>(null);
  const clearDragPreview = () => {
    dragPreviewRef.current?.remove();
    dragPreviewRef.current = null;
  };
  useEffect(() => {
    form.setFieldsValue({ items: variant.pronunciations });
  }, [form, variant.pronunciations]);

  return (
    <Form
      className="v3-pronunciation-list"
      component={false}
      form={form}
      initialValues={{ items: variant.pronunciations }}
    >
      <Form.List name="items">
        {(fields, { add, move, remove }) => {
          const movePronunciation = (
            sourceIndex: number,
            targetIndex: number
          ) => {
            if (
              disabled ||
              sourceIndex === targetIndex ||
              sourceIndex < 0 ||
              targetIndex < 0 ||
              sourceIndex >= variant.pronunciations.length ||
              targetIndex >= variant.pronunciations.length
            ) {
              return;
            }
            move(sourceIndex, targetIndex);
            const orderedIds = variant.pronunciations.map((item) => item.id);
            const [movedId] = orderedIds.splice(sourceIndex, 1);
            orderedIds.splice(targetIndex, 0, movedId!);
            onChange(reorderPronunciations(content, variant.id, orderedIds));
          };
          return (
            <Flex vertical>
              {fields.map((field, index) => {
                const pronunciation = variant.pronunciations[index];
                if (!pronunciation) return null;
                const rowIssues = issuesForPronunciation(
                  issues,
                  pronunciation.id
                );
                const styleIssue = rowIssues.find(
                  (item) => item.field === "style"
                );
                const dictPhoneticIssue = rowIssues.find(
                  (item) => item.field === "dict_phonetic"
                );
                const actualPronIssue = rowIssues.find(
                  (item) => item.field === "actual_pron"
                );
                const renderSynthesis = (
                  view: "all" | "phonetics" | "source"
                ) => (
                  <V3SynthesisInputs
                    key={`${pronunciation.id}-${view}`}
                    view={view}
                    inContentWindow={inContentWindow}
                    synthesisEditable={env.AZURE_PRONUNCIATION_INPUTS}
                    pronunciation={pronunciation}
                    spelling={variant.spelling}
                    spellingContent={spellingEditorValue(variant)}
                    spellingSpeech={variant.spelling_speech}
                    missingIpa={missingIpa[pronunciation.id]}
                    onMissingIpa={(side) =>
                      setMissingIpa((current) => ({
                        ...current,
                        [pronunciation.id]: side
                      }))
                    }
                    onSpellingSettings={
                      env.VOICE_EDITOR ? onSpellingSettings : undefined
                    }
                    dialect={variant.dialect}
                    index={index}
                    issues={rowIssues}
                    onMissingSpelling={onMissingSpelling}
                    onMissingDictionary={() => {
                      setMissingDictionary(
                        (current) => new Set([...current, pronunciation.id])
                      );
                      document
                        .getElementById(
                          `${inputPrefix}-${pronunciation.id}-dict`
                        )
                        ?.focus();
                    }}
                    onChange={(patch) =>
                      onChange(
                        updatePronunciation(content, pronunciation.id, patch)
                      )
                    }
                  />
                );
                return (
                  <div
                    className={`word-pronunciation-editor${draggingIndex === index ? " is-dragging" : ""}${dragOverIndex === index ? " is-drag-over" : ""}${dragOverIndex === index && draggingIndex !== undefined ? (draggingIndex < index ? " is-drag-over-after" : " is-drag-over-before") : ""}`}
                    data-field-key={field.key}
                    data-pronunciation-id={pronunciation.id}
                    data-v3-node-id={pronunciation.id}
                    key={field.key}
                    onDragLeave={() => setDragOverIndex(undefined)}
                    onDragOver={(event: DragEvent<HTMLDivElement>) => {
                      if (
                        draggingIndex === undefined ||
                        fields.length < 2 ||
                        !event.dataTransfer.types.includes(
                          PRONUNCIATION_DRAG_TYPE
                        )
                      ) {
                        return;
                      }
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      setDragOverIndex(index);
                    }}
                    onDrop={(event: DragEvent<HTMLDivElement>) => {
                      event.preventDefault();
                      setDragOverIndex(undefined);
                      const raw = event.dataTransfer.getData(
                        PRONUNCIATION_DRAG_TYPE
                      );
                      if (!raw) return;
                      try {
                        const source = JSON.parse(raw) as {
                          scope?: string;
                          index?: number;
                        };
                        if (
                          source.scope === variant.id &&
                          typeof source.index === "number"
                        ) {
                          movePronunciation(source.index, index);
                        }
                      } catch {
                        // Ignore drag data from outside this pronunciation list.
                      }
                    }}
                  >
                    <div className="word-pronunciation-heading">
                      <div className="word-pronunciation-actions">
                        <Button
                          aria-label={t("drag_pronunciation", {
                            index: index + 1
                          })}
                          className="word-pronunciation-drag-handle"
                          disabled={disabled || fields.length < 2}
                          draggable={!disabled && fields.length > 1}
                          htmlType="button"
                          icon={<GripVerticalIcon />}
                          onDragEnd={() => {
                            clearDragPreview();
                            setDraggingIndex(undefined);
                            setDragOverIndex(undefined);
                          }}
                          onDragStart={(event) => {
                            if (fields.length < 2) {
                              event.preventDefault();
                              return;
                            }
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData(
                              PRONUNCIATION_DRAG_TYPE,
                              JSON.stringify({ scope: variant.id, index })
                            );
                            const row =
                              event.currentTarget.closest<HTMLElement>(
                                ".word-pronunciation-editor"
                              );
                            if (
                              row &&
                              typeof event.dataTransfer.setDragImage ===
                                "function"
                            ) {
                              const surface = row.closest<HTMLElement>(
                                ".word-shared-pronunciation, .word-form-matrix-dialect-cell"
                              );
                              clearDragPreview();
                              const preview = row.cloneNode(
                                true
                              ) as HTMLElement;
                              const rect = row.getBoundingClientRect();
                              const surfaceColor = surface
                                ? getComputedStyle(surface).backgroundColor
                                : "transparent";
                              preview.setAttribute("aria-hidden", "true");
                              preview.setAttribute("inert", "");
                              preview
                                .querySelectorAll<HTMLElement>("[id]")
                                .forEach((element) =>
                                  element.removeAttribute("id")
                                );
                              preview.classList.remove("is-dragging");
                              preview.classList.add("is-drag-preview");
                              if (inContentWindow)
                                preview.setAttribute("data-form-studio", "");
                              preview.style.position = "fixed";
                              preview.style.left = "-10000px";
                              preview.style.top = "-10000px";
                              preview.style.width = `${Math.ceil(rect.width)}px`;
                              preview.style.height = `${Math.ceil(rect.height)}px`;
                              preview.style.margin = "0";
                              preview.style.boxSizing = "border-box";
                              preview.style.overflow = "hidden";
                              preview.style.opacity = "1";
                              preview.style.transform = "none";
                              preview.style.backgroundColor = surfaceColor;
                              preview.style.border =
                                "1px solid var(--ui-color-border-secondary)";
                              preview.style.borderRadius =
                                "var(--ui-border-radius-lg)";
                              preview.style.boxShadow = "var(--ui-shadow-sm)";
                              preview.style.pointerEvents = "none";
                              const sourceFields = row.querySelectorAll<
                                | HTMLInputElement
                                | HTMLTextAreaElement
                                | HTMLSelectElement
                              >("input, textarea, select");
                              const previewFields = preview.querySelectorAll<
                                | HTMLInputElement
                                | HTMLTextAreaElement
                                | HTMLSelectElement
                              >("input, textarea, select");
                              sourceFields.forEach((field, fieldIndex) => {
                                const target = previewFields[fieldIndex];
                                if (target) target.value = field.value;
                              });
                              document.body.appendChild(preview);
                              dragPreviewRef.current = preview;
                              event.dataTransfer.setDragImage(preview, 24, 24);
                            }
                            setDraggingIndex(index);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "ArrowUp" && index > 0) {
                              event.preventDefault();
                              movePronunciation(index, index - 1);
                            }
                            if (
                              event.key === "ArrowDown" &&
                              index < fields.length - 1
                            ) {
                              event.preventDefault();
                              movePronunciation(index, index + 1);
                            }
                          }}
                          title={
                            fields.length > 1
                              ? t("drag_help")
                              : t("one_pronunciation")
                          }
                          size="small"
                          type="text"
                        />
                        <Button
                          aria-label={t("insert_pronunciation", {
                            index: index + 1
                          })}
                          icon={<CirclePlusIcon />}
                          onClick={() => {
                            const next = newReading();
                            add(next, index + 1);
                            onChange(
                              updateVariantPronunciations(
                                content,
                                variant.id,
                                (items) => [
                                  ...items.slice(0, index + 1),
                                  next,
                                  ...items.slice(index + 1)
                                ]
                              )
                            );
                          }}
                          size="small"
                          type="text"
                        />
                        <Button
                          aria-label={t("delete_pronunciation", {
                            index: index + 1
                          })}
                          className="word-pronunciation-remove"
                          danger
                          disabled={disabled || fields.length === 1}
                          icon={<CircleMinusIcon />}
                          onClick={() => {
                            remove(index);
                            onChange(
                              updateVariantPronunciations(
                                content,
                                variant.id,
                                (items) =>
                                  items.filter(
                                    (item) => item.id !== pronunciation.id
                                  )
                              )
                            );
                          }}
                          size="small"
                          type="text"
                        />
                      </div>
                      {(inContentWindow ||
                        (onlineDraft && variant.pronunciations.length > 1)) && (
                        <div className="readnumber">
                          {variant.dialect !== "common" && (
                            <span data-accent={variant.dialect}>
                              {t(
                                variant.dialect === "uk"
                                  ? "dialect_uk"
                                  : "dialect_us"
                              )}{" "}
                              ·{" "}
                            </span>
                          )}
                          {t("ipa_ordinal", { index: index + 1 })}
                        </div>
                      )}
                    </div>
                    <div className="word-pronunciation-content">
                      <div className="word-pronunciation-fields word-pronunciation-floating-fields">
                        <div className="word-pronunciation-row">
                          <label
                            className="word-pronunciation-label"
                            htmlFor={`${inputPrefix}-${pronunciation.id}-style`}
                          >
                            {t("reading")}
                          </label>
                          <Form.Item noStyle>
                            <Select
                              id={`${inputPrefix}-${pronunciation.id}-style`}
                              aria-label={t("reading_label", {
                                index: index + 1
                              })}
                              className="word-pronunciation-style-select"
                              data-v3-field="style"
                              data-v3-node-id={pronunciation.id}
                              onChange={(style) =>
                                onChange(
                                  updatePronunciation(
                                    content,
                                    pronunciation.id,
                                    { style }
                                  )
                                )
                              }
                              options={[
                                {
                                  value: "citation",
                                  label: t("reading_citation")
                                },
                                {
                                  value: "normal",
                                  label: t("reading_normal")
                                },
                                {
                                  value: "strong",
                                  label: t("reading_strong")
                                },
                                {
                                  value: "weak",
                                  label: t("reading_weak")
                                }
                              ]}
                              placeholder={t("style")}
                              status={styleIssue ? "error" : undefined}
                              value={pronunciation.style}
                            />
                          </Form.Item>
                          {styleIssue ? (
                            <Typography.Text
                              className="word-field-help"
                              type="danger"
                            >
                              {pronunciationFieldMessage(
                                styleIssue,
                                "style",
                                t
                              )}
                            </Typography.Text>
                          ) : null}
                        </div>
                        <div className="word-pronunciation-row">
                          <label
                            className="word-pronunciation-label"
                            htmlFor={`${inputPrefix}-${pronunciation.id}-dict`}
                          >
                            {t("dictionary_phonetic")}
                          </label>
                          <div className="word-pronunciation-phonetic-control">
                            <Form.Item noStyle>
                              <V3VoiceTextField
                                id={`${inputPrefix}-${pronunciation.id}-dict`}
                                mode="dict-phonetic"
                                editingEnabled={false}
                                trailingAction={
                                  env.AZURE_PRONUNCIATION_INPUTS && (
                                    <V3PronunciationConvertAll
                                      pronunciation={pronunciation}
                                      spelling={variant.spelling}
                                      dialect={variant.dialect}
                                      onMissingSpelling={onMissingSpelling}
                                      onChange={(patch) =>
                                        onChange(
                                          updatePronunciation(
                                            content,
                                            pronunciation.id,
                                            patch
                                          )
                                        )
                                      }
                                    />
                                  )
                                }
                                dialect={variant.dialect}
                                ariaLabel={t("dictionary_phonetic_label", {
                                  index: index + 1
                                })}
                                nodeId={pronunciation.id}
                                field="dict_phonetic"
                                invalid={Boolean(dictPhoneticIssue)}
                                requiredError={
                                  missingDictionary.has(pronunciation.id) &&
                                  !pronunciation.dict_phonetic.trim()
                                    ? t(
                                        "panel_enter_the_dictionary_transcription_first"
                                      )
                                    : undefined
                                }
                                placeholder="Dictionary Pronunciation"
                                value={
                                  pronunciation.dict_phonetic_rich ?? {
                                    version: 2,
                                    text: pronunciation.dict_phonetic,
                                    annotations: []
                                  }
                                }
                                onChange={(dict_phonetic_rich) =>
                                  onChange(
                                    updatePronunciation(
                                      content,
                                      pronunciation.id,
                                      {
                                        dict_phonetic: dict_phonetic_rich.text,
                                        ...(pronunciation.dict_phonetic_rich ||
                                        dict_phonetic_rich.annotations.length >
                                          0
                                          ? { dict_phonetic_rich }
                                          : {})
                                      }
                                    )
                                  )
                                }
                              />
                            </Form.Item>
                            {dictPhoneticIssue ? (
                              <Typography.Text
                                className="word-field-help"
                                type="danger"
                              >
                                {pronunciationFieldMessage(
                                  dictPhoneticIssue,
                                  "dict_phonetic",
                                  t
                                )}
                              </Typography.Text>
                            ) : null}
                          </div>
                        </div>
                        <div className="word-pronunciation-row">
                          <label
                            className="word-pronunciation-label"
                            htmlFor={`${inputPrefix}-${pronunciation.id}-actual`}
                          >
                            {t("actual_pronunciation")}
                          </label>
                          <div className="word-actual-pronunciation-control">
                            <Form.Item noStyle>
                              <V3VoiceTextField
                                id={`${inputPrefix}-${pronunciation.id}-actual`}
                                mode="actual-pron"
                                actualSpelling={variant.spelling}
                                editorTitle={
                                  <>
                                    {t("panel_edit_2", {
                                      p0: t("actual_pronunciation")
                                    })}
                                    <span className="v3-ipa-meta">
                                      <strong>{variant.spelling}</strong>
                                      {onlineDraft &&
                                        variant.dialect === "common" && (
                                          <span>{t("common")} · </span>
                                        )}
                                      {variant.dialect !== "common" && (
                                        <span data-accent={variant.dialect}>
                                          {t(
                                            variant.dialect === "uk"
                                              ? "dialect_uk"
                                              : "dialect_us"
                                          )}{" "}
                                          ·{" "}
                                        </span>
                                      )}
                                      {t("ipa_ordinal", { index: index + 1 })}
                                    </span>
                                  </>
                                }
                                trailingAction={
                                  <V3ActualPronunciationCopy
                                    pronunciation={pronunciation}
                                    spelling={variant.spelling}
                                    dialect={variant.dialect}
                                    onMissingSpelling={onMissingSpelling}
                                    onChange={(patch) =>
                                      onChange(
                                        updatePronunciation(
                                          content,
                                          pronunciation.id,
                                          patch
                                        )
                                      )
                                    }
                                  />
                                }
                                dialect={variant.dialect}
                                ariaLabel={t("actual_pronunciation_label", {
                                  index: index + 1
                                })}
                                field="actual_pron"
                                nodeId={pronunciation.id}
                                placeholder="Connected Speech"
                                invalid={Boolean(actualPronIssue)}
                                value={
                                  pronunciation.actual_pron_rich ?? {
                                    version: 2,
                                    text: pronunciation.actual_pron,
                                    annotations: []
                                  }
                                }
                                onChange={(actual_pron_rich) =>
                                  onChange(
                                    updatePronunciation(
                                      content,
                                      pronunciation.id,
                                      {
                                        actual_pron: actual_pron_rich.text,
                                        ...(pronunciation.actual_pron_rich ||
                                        actual_pron_rich.annotations.length > 0
                                          ? { actual_pron_rich }
                                          : {})
                                      }
                                    )
                                  )
                                }
                              />
                            </Form.Item>
                          </div>
                          {actualPronIssue ? (
                            <Typography.Text
                              className="word-field-help"
                              type="danger"
                            >
                              {pronunciationFieldMessage(
                                actualPronIssue,
                                "actual_pron",
                                t
                              )}
                            </Typography.Text>
                          ) : null}
                        </div>
                        {(!inContentWindow ||
                          !env.AZURE_PRONUNCIATION_INPUTS) &&
                          renderSynthesis("phonetics")}
                      </div>
                      {env.AZURE_PRONUNCIATION_INPUTS ? (
                        <div className="word-pronunciation-source-host">
                          {renderSynthesis(inContentWindow ? "all" : "source")}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
              {fields.length === 0 ? (
                <>
                  <EmptyState description={t("no_pronunciation")} />
                  <Button
                    aria-label={t("add_pronunciation")}
                    icon={<CirclePlusIcon />}
                    onClick={() => {
                      const pronunciation = newReading();
                      add(pronunciation);
                      onChange(
                        updateVariantPronunciations(
                          content,
                          variant.id,
                          (items) => [...items, pronunciation]
                        )
                      );
                    }}
                    type="dashed"
                  >
                    {t("add_pronunciation")}
                  </Button>
                </>
              ) : null}
            </Flex>
          );
        }}
      </Form.List>
    </Form>
  );
}
