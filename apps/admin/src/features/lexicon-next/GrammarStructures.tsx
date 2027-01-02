import { useReloadProtection } from "@tsz/shared/recovery";
import { DraftSaveActions } from "./DraftSaveActions";
import { discardStaleDraftAudio } from "./draftAudio";
import {
  lazy,
  Suspense,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import type { ComponentType } from "react";
import { flushSync } from "react-dom";
import type {
  GrammarFormLinkV3,
  NextGrammarStructure,
  NextGrammarVariant,
  PartOfSpeechCatalogItem
} from "@tsz/types";
import { Alert, Button, Card, Flex, Space } from "@nyaapet/ui/admin/display";
import { Select } from "@nyaapet/ui/admin/forms";
import { App } from "@nyaapet/ui/admin/overlays";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import { toRichTextV2, withDefaultVoiceProfile } from "@tsz/voice-editor/core";
import { VoiceEditorModal } from "@/features/dictionary/word-creation-v3/components/VoiceEditorModal";
import type { AssociationPickerProps } from "@tsz/voice-editor/types";
import type { VoiceEditorProps } from "@tsz/voice-editor/types";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import { NextTargetPicker } from "./NextTargetPicker";
import { useSelectedVoiceAudio } from "@/features/dictionary/word-creation-v3/useSelectedVoiceAudio";
import { api, usePermission } from "@/lib/auth";
import { env } from "@/lib/env";
import {
  adminAudioUploadAdapter,
  adminGrammarVoicePreviewAdapter,
  loadAdminVoiceRecommendations,
  voicePreviewIsMock
} from "@/features/dictionary/voice-editor/dataSource";
import {
  PronunciationPreviewControls,
  PronunciationPreviewProvider
} from "@/features/dictionary/word-creation/PronunciationPreview";
import { EntryDialectContext } from "@/features/settings/useDialectPreference";
import {
  lexiconLocaleLabel,
  useLexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import { V3SortableRowIndex } from "@/features/dictionary/word-creation-v3/components/V3SortableRowIndex";
import {
  reorderVisibleRows,
  sortableRowClass,
  useSortableRows
} from "@/features/dictionary/word-creation-v3/sortableRows";
import {
  newGrammarStructure,
  grammarSubPosCodes,
  withGrammarSubPos
} from "./model";
import "@tsz/voice-editor/styles.css";
const VoiceEditor = lazy(() =>
  import("@tsz/voice-editor/editor").then((module) => ({
    default: module.VoiceEditor
  }))
);
const GrammarVoiceEditor = VoiceEditor as unknown as ComponentType<
  VoiceEditorProps<GrammarFormLinkV3>
>;

function NextGrammarFormPicker({
  pickerProps,
  requests,
  target,
  medium
}: {
  pickerProps: AssociationPickerProps<GrammarFormLinkV3>;
  requests: LexiconNextRequests;
  target: string;
  medium?: string;
}) {
  const { t } = useLexiconEditorTranslation();
  return (
    <Flex vertical gap="small">
      {pickerProps.selected && (
        <Button size="small" onClick={() => pickerProps.onSelect(undefined)}>
          {t("next_editor_clear_grammar_links")}
        </Button>
      )}
      <NextTargetPicker
        literal={pickerProps.segments
          .map((segment) => segment.surface)
          .join(" ")}
        targetLocale={target}
        mediumLocale={medium ?? "zh-Hans"}
        requests={requests}
        onSelect={(choice) => {
          pickerProps.onSelect({
            id: pickerProps.selected?.id ?? crypto.randomUUID(),
            source_segments: pickerProps.segments,
            target_source: "lexicon_next",
            target_word_id: choice.target_word_id,
            target_pos_id: choice.target_pos_id,
            target_form_id: choice.target_form_id,
            target_variant_id: choice.target_variant_id,
            target_dialect: choice.target_dialect
          });
        }}
        onCancel={pickerProps.onCancel}
      />
    </Flex>
  );
}

function GrammarText({
  autoFocus,
  variant,
  label,
  disabled,
  audioAvailable,
  formLinksAvailable,
  requests,
  target,
  medium,
  onChange,
  registerLeaveGuard
}: {
  autoFocus: boolean;
  variant: NextGrammarVariant;
  label: string;
  disabled: boolean;
  audioAvailable: boolean;
  formLinksAvailable: boolean;
  requests: LexiconNextRequests;
  target: string;
  medium?: string;
  onChange: (value: NextGrammarVariant) => void;
  registerLeaveGuard?: (guard?: () => Promise<boolean>) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const [draft, setDraft] = useState<NextGrammarVariant>();
  const [applying, setApplying] = useState(false);
  const applyingRef = useRef(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const canGenerate = usePermission("speech.generate");
  const canUpload = usePermission("speech.upload_audio");
  const generateAvailable =
    audioAvailable && canGenerate && env.VOICE_PREVIEW && !voicePreviewIsMock;
  const previewAdapter = useMemo(
    () =>
      generateAvailable
        ? adminGrammarVoicePreviewAdapter
        : { ...adminGrammarVoicePreviewAdapter, generateAudio: undefined },
    [generateAvailable]
  );
  const current = draft ?? variant;
  const profile = useMemo(
    () => withDefaultVoiceProfile(current.voice_profile, "grammar"),
    [current.voice_profile]
  );
  const content = useMemo(
    () => toRichTextV2(current.content),
    [current.content]
  );
  const audio = useSelectedVoiceAudio({
    target: `grammar:${variant.id}`,
    content,
    profile,
    adapter: adminGrammarVoicePreviewAdapter,
    locale:
      variant.locale === "en-GB" || variant.locale === "en-US"
        ? variant.locale
        : undefined,
    enabled: !!draft && !disabled && generateAvailable,
    defer: true,
    requireSelectedVoice: true,
    waitForSave: false,
    onChange: (voice_profile) =>
      setDraft((value) => value && { ...value, voice_profile })
  });
  const latest = useRef({ draft, disabled, onChange, generate: audio.retry });
  useLayoutEffect(() => {
    latest.current = { draft, disabled, onChange, generate: audio.retry };
  });
  const dirty =
    draft !== undefined && JSON.stringify(draft) !== JSON.stringify(variant);
  useReloadProtection(
    "lexicon-variant",
    applying ? "saving" : dirty ? "dirty" : "clean"
  );
  const { modal, message } = App.useApp();
  useLayoutEffect(() => {
    if (draft === undefined || !registerLeaveGuard) return;
    registerLeaveGuard(async () => {
      if (applyingRef.current) return false;
      if (!dirty) {
        setDraft(undefined);
        return true;
      }
      return new Promise<boolean>((resolve) =>
        modal.confirm({
          title: t("next_editor_discard_grammar"),
          content: t("next_editor_discard_grammar_help"),
          okText: t("next_editor_discard_edits"),
          cancelText: t("next_editor_continue"),
          onOk: () => {
            setDraft(undefined);
            resolve(true);
          },
          onCancel: () => resolve(false)
        })
      );
    });
    return () => registerLeaveGuard(undefined);
  }, [draft, dirty, modal, registerLeaveGuard, t]);
  return (
    <>
      <Space.Compact block>
        {audioAvailable && (
          <PronunciationPreviewControls
            pronunciationId={variant.id}
            recommendationArea="grammar"
            playbackOnly
            assetOnly={disabled}
            dialect={
              variant.locale === "en-GB"
                ? "uk"
                : variant.locale === "en-US"
                  ? "us"
                  : "common"
            }
            ariaLabelPrefix={label}
            content={toRichTextV2(variant.content)}
            voiceProfile={variant.voice_profile}
            audioAssets={variant.audio_assets}
            previewAdapter={previewAdapter}
          />
        )}
        <Button
          className="lexicon-next-grammar-text"
          autoFocus={autoFocus}
          block
          icon={<Pencil />}
          iconPlacement="end"
          aria-label={t("next_editor_edit_label", { label })}
          data-v3-field="variants"
          data-v3-node-id={variant.id}
          disabled={disabled}
          onClick={() => {
            setAudioFailed(false);
            setDraft(structuredClone(variant));
          }}
        >
          <RichTextReadOnly
            className={
              variant.content.text
                ? "tsz-words lexicon-next-grammar-content"
                : "lexicon-next-grammar-empty"
            }
            value={variant.content}
            emptyText={t("next_editor_grammar_not_entered")}
          />
        </Button>
      </Space.Compact>
      <VoiceEditorModal
        width={audioAvailable ? 960 : 800}
        open={draft !== undefined}
        title={label}
        keyboard={!dirty && !applying}
        closable={!applying}
        onCancel={() => {
          if (!applyingRef.current) setDraft(undefined);
        }}
      >
        {draft && audioFailed && Boolean(audio.error) && (
          <Alert
            type="error"
            showIcon
            title={
              audio.error instanceof Error
                ? audio.error.message
                : t("next_editor_audio_incomplete")
            }
          />
        )}
        {draft && (
          <Suspense
            fallback={
              <span role="status">{t("next_editor_loading_editor")}</span>
            }
          >
            <GrammarVoiceEditor
              mode="grammar"
              readOnly={disabled || applying}
              value={toRichTextV2(draft.content)}
              contextLabel={label}
              contextKey={variant.id}
              locale={
                variant.locale === "en-GB" || variant.locale === "en-US"
                  ? variant.locale
                  : undefined
              }
              speechSettingsEnabled={audioAvailable}
              showAudioUpload={audioAvailable}
              previewEnabled={audioAvailable && env.VOICE_PREVIEW}
              previewAdapter={audioAvailable ? previewAdapter : undefined}
              deferAudioGeneration
              deferContentVoiceResolution={generateAvailable}
              previewIsMock={voicePreviewIsMock}
              recommendationArea={audioAvailable ? "grammar" : undefined}
              loadRecommendations={
                audioAvailable ? loadAdminVoiceRecommendations : undefined
              }
              voiceProfile={audioAvailable ? profile : undefined}
              onVoiceProfileChange={
                audioAvailable
                  ? (voice_profile) =>
                      setDraft(
                        (current) => current && { ...current, voice_profile }
                      )
                  : undefined
              }
              audioAssets={draft.audio_assets}
              textLinks={
                formLinksAvailable ? (draft.form_links ?? []) : undefined
              }
              renderAssociationPicker={
                formLinksAvailable
                  ? (
                      pickerProps: AssociationPickerProps<GrammarFormLinkV3>
                    ) => (
                      <NextGrammarFormPicker
                        pickerProps={pickerProps}
                        requests={requests}
                        target={target}
                        medium={medium}
                      />
                    )
                  : undefined
              }
              audioUploadAllowed={canUpload}
              audioUploadAdapter={
                audioAvailable && env.VOICE_AUDIO_UPLOAD
                  ? adminAudioUploadAdapter
                  : undefined
              }
              onAudioAssetsChange={(audio_assets) =>
                setDraft((current) => current && { ...current, audio_assets })
              }
              onChange={(content, form_links) =>
                setDraft(
                  (current) =>
                    current && {
                      ...current,
                      content,
                      ...(formLinksAvailable
                        ? { form_links: form_links ?? [] }
                        : {})
                    }
                )
              }
              allowTextOnlyCompletion
              renderActions={(canComplete, prepareComplete, captureResult) => {
                const apply = async (withAudio: boolean) => {
                  if (applyingRef.current) return;
                  applyingRef.current = true;
                  setApplying(true);
                  setAudioFailed(false);
                  try {
                    if (prepareComplete && !prepareComplete()) return;
                    const result = captureResult?.(withAudio);
                    const next = result
                      ? {
                          ...draft,
                          content: result.value,
                          ...(formLinksAvailable
                            ? {
                                form_links:
                                  draft.form_links ?? result.textLinks ?? []
                              }
                            : {}),
                          ...(audioAvailable
                            ? {
                                voice_profile: result.voiceProfile ?? undefined,
                                audio_assets: result.audioAssets ?? []
                              }
                            : {})
                        }
                      : draft;
                    flushSync(() => setDraft(next));
                    if (withAudio && !(await latest.current.generate())) {
                      setAudioFailed(true);
                      return;
                    }
                    if (!latest.current.draft || latest.current.disabled)
                      return;
                    latest.current.onChange(
                      discardStaleDraftAudio(variant, latest.current.draft)
                    );
                    setDraft(undefined);
                  } catch (error) {
                    message.error(
                      error instanceof Error
                        ? error.message
                        : t("next_editor_grammar_editor_failed")
                    );
                  } finally {
                    applyingRef.current = false;
                    setApplying(false);
                  }
                };
                return (
                  <DraftSaveActions
                    saving={applying}
                    disabled={disabled || !canComplete}
                    canGenerate={generateAvailable}
                    onCancel={() => setDraft(undefined)}
                    onApply={apply}
                  />
                );
              }}
            />
          </Suspense>
        )}
      </VoiceEditorModal>
    </>
  );
}

export function GrammarStructures({
  rows,
  pos,
  catalog,
  target,
  disabled,
  referenceCount,
  multiSubPos = false,
  audioAvailable = false,
  formLinksAvailable = false,
  requests = api.lexiconNext,
  medium = "zh-Hans",
  registerLeaveGuard,
  onChange
}: {
  rows: NextGrammarStructure[];
  pos: string;
  catalog?: PartOfSpeechCatalogItem;
  target: string;
  disabled: boolean;
  referenceCount: (id: string) => number;
  multiSubPos?: boolean;
  audioAvailable?: boolean;
  formLinksAvailable?: boolean;
  requests?: LexiconNextRequests;
  medium?: string;
  registerLeaveGuard?: (guard?: () => Promise<boolean>) => void;
  onChange: (
    update: (rows: NextGrammarStructure[]) => NextGrammarStructure[]
  ) => void;
}) {
  const { modal } = App.useApp();
  const { t } = useLexiconEditorTranslation();
  const headingId = useId();
  const [addedId, setAddedId] = useState<string>();
  const visibleRows = rows.filter((row) => row.part_of_speech === pos);
  const sorting = useSortableRows({
    getKey: (row) => row.id,
    items: disabled || !pos ? [] : visibleRows,
    scopeId: headingId,
    dragType: "application/x-tsz-next-grammar",
    onChange: (next) => onChange((current) => reorderVisibleRows(current, next))
  });
  const card = (
    <Card
      className="lexicon-next-grammar"
      size="small"
      aria-labelledby={headingId}
      title={
        <div className="lexicon-next-section-caption">
          <h2 id={headingId} className="lexicon-next-section-title">
            {t("next_editor_grammar_structure")} ·{" "}
            {lexiconLocaleLabel(target, t)}
          </h2>
        </div>
      }
    >
      {visibleRows.length > 0 && (
        <div className="lexicon-next-grammar-heading" aria-hidden="true">
          <span>{t("sub_pos")}</span>
          <span>{t("next_editor_grammar_structure")}</span>
        </div>
      )}
      {visibleRows.map((row, index) => {
        const variant = row.variants.find((v) => v.locale === target);
        const count = referenceCount(row.id);
        const subParts = catalog?.sub_parts ?? [];
        const codes = grammarSubPosCodes(row);
        const invalid = !catalog
          ? []
          : codes.filter(
              (code) => !subParts.some((part) => part.code === code)
            );
        const multiple = multiSubPos || codes.length > 1;
        const subPosDisabled =
          disabled ||
          (!multiSubPos && multiple) ||
          (multiSubPos && !subParts.length && !codes.length);
        const focusContent = addedId === row.id && !disabled && subPosDisabled;
        return (
          <div
            key={row.id}
            data-v3-node-id={row.id}
            className={sortableRowClass(
              "lexicon-next-grammar-row word-sortable-row",
              sorting,
              index
            )}
            onDragLeave={sorting.handleDragLeave}
            onDragOver={(event) => sorting.handleDragOver(event, index)}
            onDrop={(event) => sorting.handleDrop(event, index)}
          >
            <V3SortableRowIndex
              dragImageSelector=".lexicon-next-grammar-row"
              index={index}
              indexLabel={t("grammar_index", { index: index + 1 })}
              label={t("drag_grammar", { index: index + 1 })}
              singleItemTitle={t("two_grammar_required")}
              sorting={sorting}
            />
            <Select
              autoFocus={addedId === row.id && !subPosDisabled}
              aria-label={t("next_editor_grammar_subpos", { index: index + 1 })}
              data-v3-field="sub_pos"
              mode={multiple ? "multiple" : undefined}
              allowClear={multiSubPos}
              disabled={subPosDisabled}
              placeholder={t(
                multiSubPos && catalog && !subParts.length
                  ? "next_editor_no_subpos"
                  : "next_editor_select_subpos"
              )}
              status={invalid.length ? "error" : undefined}
              value={multiple ? codes : codes[0]}
              options={[
                ...(!multiple && !catalog?.sub_pos_required
                  ? [{ value: "", label: t("next_editor_no_subpos") }]
                  : []),
                ...invalid.map((code) => ({
                  value: code,
                  label: `${t("next_editor_invalid_subpos")} · ${code}`
                })),
                ...subParts.map((part) => ({
                  value: part.code,
                  label: part.name_zh
                }))
              ]}
              onChange={(value: string | string[]) =>
                onChange((rows) =>
                  rows.map((item) =>
                    item.id === row.id
                      ? withGrammarSubPos(
                          item,
                          Array.isArray(value) ? value : value ? [value] : [],
                          multiSubPos
                        )
                      : item
                  )
                )
              }
            />
            <div className="meaning-grammar-content">
              {variant ? (
                <GrammarText
                  autoFocus={focusContent}
                  variant={variant}
                  audioAvailable={audioAvailable}
                  formLinksAvailable={formLinksAvailable}
                  requests={requests}
                  target={target}
                  medium={medium}
                  registerLeaveGuard={registerLeaveGuard}
                  label={t("next_editor_grammar_content_for_locale", {
                    index: index + 1,
                    locale: lexiconLocaleLabel(target, t)
                  })}
                  disabled={disabled}
                  onChange={(variant) =>
                    onChange((rows) =>
                      rows.map((item) =>
                        item.id === row.id
                          ? {
                              ...item,
                              variants: item.variants.map((v) =>
                                v.id === variant.id ? variant : v
                              )
                            }
                          : item
                      )
                    )
                  }
                />
              ) : (
                <Button
                  autoFocus={focusContent}
                  aria-label={t("next_editor_edit_grammar_content", {
                    index: index + 1,
                    locale: lexiconLocaleLabel(target, t)
                  })}
                  disabled={disabled}
                  onClick={() =>
                    onChange((rows) =>
                      rows.map((item) =>
                        item.id === row.id
                          ? {
                              ...item,
                              variants: [
                                ...(item.variants.some(
                                  (variant) =>
                                    variant.locale === "en-GB" ||
                                    variant.locale === "en-US"
                                )
                                  ? item.variants.filter(
                                      (variant) => variant.locale !== "en"
                                    )
                                  : item.variants),
                                {
                                  id: crypto.randomUUID(),
                                  locale: target,
                                  content: item.variants.find(
                                    (variant) => variant.locale === "en"
                                  )?.content ?? {
                                    version: 2,
                                    text: "",
                                    annotations: []
                                  }
                                }
                              ]
                            }
                          : item
                      )
                    )
                  }
                >
                  {t("next_editor_add_locale_content", {
                    locale: lexiconLocaleLabel(target, t)
                  })}
                </Button>
              )}
              <span>{t("meaning_grammar_links", { count })}</span>
            </div>
            <Button
              icon={<Trash2 />}
              type="text"
              danger
              className="lexicon-next-meaning-delete"
              disabled={disabled || visibleRows.length <= 1}
              aria-label={t("next_editor_delete_grammar", { index: index + 1 })}
              onClick={() => {
                const remove = () =>
                  onChange((rows) => rows.filter((item) => item.id !== row.id));
                if (count)
                  modal.confirm({
                    title: t("next_editor_delete_grammar_title"),
                    content: t("next_editor_delete_grammar_help", { count }),
                    okText: t("delete"),
                    cancelText: t("cancel"),
                    okButtonProps: { danger: true },
                    onOk: remove
                  });
                else remove();
              }}
            />
          </div>
        );
      })}
      <Button
        block
        className="word-section-add-button"
        size="large"
        type="dashed"
        icon={<Plus aria-hidden />}
        disabled={disabled || !pos}
        onClick={() => {
          const row = newGrammarStructure(pos);
          setAddedId(row.id);
          onChange((rows) => [...rows, row]);
        }}
      >
        {t("next_editor_add_grammar")}
      </Button>
    </Card>
  );
  return audioAvailable ? (
    <EntryDialectContext.Provider
      value={target === "en-US" ? "en-US" : "en-GB"}
    >
      <PronunciationPreviewProvider readOnly={disabled}>
        {card}
      </PronunciationPreviewProvider>
    </EntryDialectContext.Provider>
  ) : (
    card
  );
}
