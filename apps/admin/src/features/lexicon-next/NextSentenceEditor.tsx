import {
  useLexiconEditorTranslation,
  lexiconLocaleLabel
} from "@/features/dictionary/i18n/editor";
import { DraftSaveActions } from "./DraftSaveActions";
import { useReloadProtection } from "@tsz/shared/recovery";
import {
  deferUnboundDraftVoice,
  discardStaleDraftAudio,
  isUnavailableDraftVoice
} from "./draftAudio";
import {
  lazy,
  Suspense,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import type { ComponentType } from "react";
import { flushSync } from "react-dom";
import type {
  NextSentence,
  NextSentenceTranslation,
  NextSentenceVariant,
  SharedSentenceAnnotation
} from "@tsz/types";
import { Alert, Button, Flex, Space, Tag } from "@nyaapet/ui/admin/display";
import { InputNumber, Select, Slider } from "@nyaapet/ui/admin/forms";
import { App } from "@nyaapet/ui/admin/overlays";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import { toRichTextV2, withDefaultVoiceProfile } from "@tsz/voice-editor/core";
import { VoiceEditorModal } from "@/features/dictionary/word-creation-v3/components/VoiceEditorModal";
import { useSelectedVoiceAudio } from "@/features/dictionary/word-creation-v3/useSelectedVoiceAudio";
import {
  adminAudioUploadAdapter,
  adminVoicePreviewAdapter,
  loadAdminVoiceRecommendations,
  voicePreviewIsMock
} from "@/features/dictionary/voice-editor/dataSource";
import { env } from "@/lib/env";
import { usePermission } from "@/lib/auth";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import "@tsz/voice-editor/styles.css";
const VoiceEditor = lazy(() =>
  import("@tsz/voice-editor/editor").then((module) => ({
    default: module.VoiceEditor
  }))
);
const SentenceVoiceEditor = VoiceEditor as unknown as ComponentType<
  VoiceEditorProps<SharedSentenceAnnotation>
>;
import {
  sentenceError,
  sentenceLevels,
  legacySentenceStyles,
  legacyStyleForFreedom,
  normalizeTranslationFreedom,
  sentenceStyles,
  translationStyle
} from "./sentenceModel";
import { SentenceMetadataFields } from "./SentenceDetails";
import {
  SharedSentenceAssociationPicker,
  type SentenceTargetLabel
} from "@/features/sentences/SharedSentenceAssociationPicker";
import type { VoiceEditorProps } from "@tsz/voice-editor/types";
import "./sentences.css";
const blank = () => ({ version: 2 as const, text: "", annotations: [] });
function newVariant(locale: string): NextSentenceVariant {
  return {
    id: crypto.randomUUID(),
    locale,
    level: "",
    content: blank(),
    translations: []
  };
}

function TranslationField({
  value,
  detailsAvailable,
  disabled,
  onOpenChange,
  onChange
}: {
  value: NextSentenceTranslation;
  detailsAvailable: boolean;
  disabled: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (row: NextSentenceTranslation) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const style = detailsAvailable ? translationStyle(value) : value.style;
  const label = style
    ? t(sentenceStyles[style])
    : t("next_sentence_translation_invalid_freedom");
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState(value.content);
  useReloadProtection(
    "sentence-translation",
    open && JSON.stringify(content) !== JSON.stringify(value.content)
      ? "dirty"
      : "clean"
  );
  return (
    <>
      <Button
        block
        disabled={disabled}
        onClick={() => {
          setContent(value.content);
          setOpen(true);
          onOpenChange(true);
        }}
        aria-label={t("next_editor_edit_label", {
          label
        })}
      >
        <RichTextReadOnly
          value={value.content}
          emptyText={t("next_sentence_empty_value", {
            label
          })}
        />
      </Button>
      <VoiceEditorModal
        open={open}
        title={label}
        width={800}
        onCancel={() => {
          setOpen(false);
          onOpenChange(false);
        }}
      >
        {open && (
          <Suspense
            fallback={
              <span role="status">{t("next_editor_loading_editor")}</span>
            }
          >
            <VoiceEditor
              value={toRichTextV2(content)}
              onChange={setContent}
              speechSettingsEnabled={false}
              previewEnabled={false}
              showAudioUpload={false}
              renderActions={(ready, prepare, capture) => (
                <Space>
                  <Button
                    onClick={() => {
                      setOpen(false);
                      onOpenChange(false);
                    }}
                  >
                    {t("cancel")}
                  </Button>
                  <Button
                    type="primary"
                    disabled={!ready}
                    onClick={() => {
                      if (prepare && !prepare()) return;
                      onChange({
                        ...value,
                        content: capture?.(true)?.value ?? content
                      });
                      setOpen(false);
                      onOpenChange(false);
                    }}
                  >
                    {t("next_sentence_finish_translation")}
                  </Button>
                </Space>
              )}
            />
          </Suspense>
        )}
      </VoiceEditorModal>
    </>
  );
}

export function NextSentenceEditor({
  source,
  detailsAvailable = false,
  associationsAvailable = false,
  confirmDiscardOnClose = false,
  entryText = false,
  saveAllowed = true,
  preA1Editing = false,
  target,
  medium,
  requests,
  onSaved,
  onClose,
  registerLeaveGuard
}: {
  source: NextSentence | null;
  detailsAvailable?: boolean;
  associationsAvailable?: boolean;
  confirmDiscardOnClose?: boolean;
  entryText?: boolean;
  saveAllowed?: boolean;
  preA1Editing?: boolean;
  target: "en-GB" | "en-US";
  medium: string;
  requests: LexiconNextRequests;
  onSaved: (sentence: NextSentence) => void;
  onClose: () => void;
  registerLeaveGuard?: (guard?: () => Promise<boolean>) => void;
}) {
  const editable = (source: NextSentence | null) => {
    const saved = source?.draft.variants.find((v) => v.locale === target);
    const variant = saved ? structuredClone(saved) : newVariant(target);
    variant.translations = variant.translations.filter(
      (v) => v.locale === medium
    );
    if (detailsAvailable) {
      variant.metadata ??= { register_ids: [], domain_ids: [], sources: [] };
      variant.translations = variant.translations.map(
        normalizeTranslationFreedom
      );
    }
    return variant;
  };
  const { t } = useLexiconEditorTranslation();
  const [base, setBase] = useState(source);
  const [id] = useState(() => source?.id ?? crypto.randomUUID());
  const [draft, setDraft] = useState<NextSentenceVariant>(() =>
    editable(source)
  );
  const [translationOpen, setTranslationOpen] = useState(false);
  const initial = useRef(JSON.stringify(draft));
  const [applying, setApplying] = useState(false);
  const applyingRef = useRef(false);
  const [error, setError] = useState<string>();
  const [targetLabels, setTargetLabels] = useState<
    Record<string, SentenceTargetLabel>
  >({});
  const canGenerate = usePermission("speech.generate");
  const canUpload = usePermission("speech.upload_audio");
  const generationAvailable =
    canGenerate && env.VOICE_PREVIEW && !voicePreviewIsMock;
  const previewAdapter = useMemo(
    () => ({ ...adminVoicePreviewAdapter, generateAudio: undefined }),
    []
  );
  const profile = useMemo(
    () => withDefaultVoiceProfile(draft.voice_profile, "example"),
    [draft.voice_profile]
  );
  const content = useMemo(() => toRichTextV2(draft.content), [draft.content]);
  const audio = useSelectedVoiceAudio({
    target: `next-sentence:${id}:${target}`,
    content,
    profile,
    adapter: adminVoicePreviewAdapter,
    locale: target,
    enabled: generationAvailable,
    defer: true,
    requireSelectedVoice: true,
    persistPendingVoices: true,
    waitForSave: false,
    onChange: (voice_profile) =>
      setDraft((current) => ({ ...current, voice_profile }))
  });
  const latest = useRef({ draft, generate: audio.retry });
  useLayoutEffect(() => {
    latest.current = { draft, generate: audio.retry };
  });
  const { modal, message } = App.useApp();
  const draftChanged = JSON.stringify(draft) !== initial.current;
  const dirty = translationOpen || draftChanged;
  useReloadProtection(
    "next-sentence",
    applying ? "saving" : draftChanged ? "dirty" : "clean"
  );
  const confirmLeave = () => {
    return new Promise<boolean>((resolve) =>
      modal.confirm({
        title: t("next_sentence_discard"),
        content: t("next_sentence_discard_help"),
        okText: t("next_editor_discard_edits"),
        cancelText: t("next_editor_continue"),
        onOk: () => resolve(true),
        onCancel: () => resolve(false)
      })
    );
  };
  const requestClose = async (guardDirty: boolean) => {
    if (applyingRef.current) return false;
    if (guardDirty && dirty && !(await confirmLeave())) return false;
    onClose();
    return true;
  };
  useLayoutEffect(() => {
    if (!registerLeaveGuard) return;
    registerLeaveGuard(() => requestClose(true));
    return () => registerLeaveGuard(undefined);
  });
  const translations = (
    <Flex vertical gap={8}>
      <Flex align="center" justify="space-between" wrap>
        <strong>{t("next_sentence_chinese_translation")}</strong>
        <Button
          type="link"
          size="small"
          disabled={applying}
          onClick={() =>
            setDraft((current) => ({
              ...current,
              translations: [
                ...current.translations,
                {
                  id: crypto.randomUUID(),
                  locale: medium,
                  style: detailsAvailable
                    ? "word_for_word"
                    : "balanced_fluency",
                  content: blank(),
                  ...(detailsAvailable
                    ? { metadata: { freedom: 0, sources: [] } }
                    : {})
                }
              ]
            }))
          }
        >
          {t("next_sentence_add_translation")}
        </Button>
      </Flex>
      {draft.translations.map((row, index) => (
        <Flex vertical key={row.id} gap={6}>
          <Flex align="center" justify="space-between" wrap gap={8}>
            <Flex align="center" wrap gap={8}>
              <span>
                {t("next_sentence_translation_index", { index: index + 1 })}
              </span>
              {detailsAvailable ? (
                <>
                  <div className="next-sentence-freedom">
                    <Tag>
                      {translationStyle(row)
                        ? t(sentenceStyles[translationStyle(row)!])
                        : t("next_sentence_translation_invalid_freedom")}
                    </Tag>
                    <span>{t("next_sentence_freedom")}</span>
                    <InputNumber
                      aria-label={t("next_sentence_freedom_index", {
                        index: index + 1
                      })}
                      min={0}
                      max={100}
                      step={0.1}
                      value={row.metadata?.freedom ?? 0}
                      disabled={applying}
                      onChange={(value) => {
                        const freedom = value === null ? 0 : Number(value);
                        setDraft((current) => ({
                          ...current,
                          translations: current.translations.map((v) =>
                            v.id === row.id
                              ? {
                                  ...v,
                                  style:
                                    legacyStyleForFreedom(freedom) ?? v.style,
                                  metadata: {
                                    sources: v.metadata?.sources ?? [],
                                    freedom
                                  }
                                }
                              : v
                          )
                        }));
                      }}
                    />
                    <span>%</span>
                    <Slider
                      ariaLabelForHandle={t("next_sentence_freedom_slider", {
                        index: index + 1
                      })}
                      min={0}
                      max={100}
                      step={0.1}
                      value={row.metadata?.freedom ?? 0}
                      disabled={applying}
                      onChange={(freedom) =>
                        setDraft((current) => ({
                          ...current,
                          translations: current.translations.map((v) =>
                            v.id === row.id
                              ? {
                                  ...v,
                                  style: legacyStyleForFreedom(freedom)!,
                                  metadata: {
                                    sources: v.metadata?.sources ?? [],
                                    freedom
                                  }
                                }
                              : v
                          )
                        }))
                      }
                    />
                  </div>
                </>
              ) : (
                <Select
                  aria-label={t("next_sentence_translation_style")}
                  value={row.style}
                  disabled={applying}
                  options={Object.entries(legacySentenceStyles).map(
                    ([value, label]) => ({
                      value,
                      label: t(label)
                    })
                  )}
                  onChange={(style) =>
                    setDraft((current) => ({
                      ...current,
                      translations: current.translations.map((v) =>
                        v.id === row.id ? { ...v, style } : v
                      )
                    }))
                  }
                />
              )}
            </Flex>
            <Button
              danger
              type="text"
              size="small"
              disabled={applying}
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  translations: current.translations.filter(
                    (v) => v.id !== row.id
                  )
                }))
              }
            >
              {t("next_sentence_remove_translation")}
            </Button>
          </Flex>
          <div className="next-sentence-translation">
            <TranslationField
              detailsAvailable={detailsAvailable}
              onOpenChange={setTranslationOpen}
              value={row}
              disabled={applying}
              onChange={(next) =>
                setDraft((current) => ({
                  ...current,
                  translations: current.translations.map((v) =>
                    v.id === next.id ? next : v
                  )
                }))
              }
            />
          </div>
        </Flex>
      ))}
    </Flex>
  );
  return (
    <VoiceEditorModal
      entryText={entryText}
      open
      title={t("next_sentence_for_locale", {
        locale: lexiconLocaleLabel(target, t)
      })}
      width={960}
      keyboard={!dirty && !applying}
      closable={!applying}
      onCancel={() => void requestClose(confirmDiscardOnClose)}
    >
      <Flex vertical gap={16}>
        {!saveAllowed && (
          <Alert type="warning" title={t("next_sentence_save_forbidden")} />
        )}
        {error && (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              <Button
                disabled={applying}
                onClick={() =>
                  modal.confirm({
                    title: t("next_sentence_reload_title"),
                    content: t("next_sentence_reload_help"),
                    okText: t("next_sentence_reload"),
                    cancelText: t("next_editor_continue"),
                    onOk: async () => {
                      try {
                        const current = await requests.sentence(id);
                        const next = editable(current);
                        setBase(current);
                        setDraft(next);
                        initial.current = JSON.stringify(next);
                        setError(undefined);
                      } catch (reason) {
                        setError(
                          reason instanceof Error
                            ? reason.message
                            : t("next_sentence_load_failed")
                        );
                      }
                    }
                  })
                }
              >
                {t("next_sentence_reload")}
              </Button>
            }
          />
        )}
        {detailsAvailable && (
          <SentenceMetadataFields
            value={draft}
            requests={requests}
            disabled={applying}
            onChange={setDraft}
          />
        )}
        <Space>
          <span>{t("next_sentence_level")}</span>
          <Select
            aria-label={t("next_sentence_level")}
            disabled={applying}
            value={draft.level || undefined}
            placeholder={t("next_sentence_select_level")}
            options={sentenceLevels
              .filter((level) => preA1Editing || level !== "Pre-A1")
              .map((value) => ({
                value,
                label: value
              }))}
            onChange={(level) => setDraft((current) => ({ ...current, level }))}
          />
        </Space>
        <Suspense
          fallback={
            <span role="status">{t("next_editor_loading_editor")}</span>
          }
        >
          <SentenceVoiceEditor
            mode="grammar"
            textRole="example"
            afterText={translations}
            readOnly={applying}
            value={content}
            contextKey={draft.id}
            contextLabel={t("next_sentence_for_locale", {
              locale: lexiconLocaleLabel(target, t)
            })}
            locale={target}
            recommendationArea="example"
            speechSettingsEnabled
            previewEnabled={env.VOICE_PREVIEW}
            previewAdapter={previewAdapter}
            previewIsMock={voicePreviewIsMock}
            loadRecommendations={loadAdminVoiceRecommendations}
            voiceProfile={profile}
            onVoiceProfileChange={(voice_profile) =>
              setDraft((current) => ({ ...current, voice_profile }))
            }
            audioAssets={draft.audio_assets}
            textLinks={
              associationsAvailable ? (draft.associations ?? []) : undefined
            }
            renderAssociationPicker={
              associationsAvailable
                ? (pickerProps) => (
                    <SharedSentenceAssociationPicker
                      {...pickerProps}
                      dialect={target === "en-GB" ? "uk" : "us"}
                      nextRequests={requests}
                      matchByKind
                      nextTargetLocale={target}
                      nextMediumLocale={medium}
                      labels={targetLabels}
                      onTargetLabel={(key, label) =>
                        setTargetLabels((current) => ({
                          ...current,
                          [key]: label
                        }))
                      }
                    />
                  )
                : undefined
            }
            showAudioUpload
            audioUploadAllowed={canUpload}
            audioUploadAdapter={
              env.VOICE_AUDIO_UPLOAD ? adminAudioUploadAdapter : undefined
            }
            onAudioAssetsChange={(audio_assets) =>
              setDraft((current) => ({ ...current, audio_assets }))
            }
            onChange={(content, associations) =>
              setDraft((current) => ({
                ...current,
                content,
                ...(associationsAvailable
                  ? { associations: associations ?? [] }
                  : {})
              }))
            }
            allowTextOnlyCompletion
            renderActions={(canComplete, prepare, capture) => {
              const apply = async (withAudio: boolean) => {
                if (!saveAllowed || applyingRef.current) return;
                applyingRef.current = true;
                setApplying(true);
                setError(undefined);
                try {
                  if (prepare && !prepare()) return;
                  const result = capture?.(withAudio);
                  if (result)
                    flushSync(() =>
                      setDraft((current) => ({
                        ...current,
                        content: result.value,
                        ...(associationsAvailable
                          ? {
                              associations:
                                draft.associations ?? result.textLinks ?? []
                            }
                          : {}),
                        voice_profile: result.voiceProfile ?? undefined,
                        audio_assets: result.audioAssets ?? []
                      }))
                    );
                  const variant = latest.current.draft;
                  const invalid = !sentenceLevels.includes(variant.level)
                    ? t("next_sentence_level_required")
                    : detailsAvailable && sentenceError(variant, t);
                  if (invalid) throw new Error(invalid);
                  if (withAudio && !(await latest.current.generate()))
                    throw new Error(t("next_sentence_audio_incomplete"));
                  const previous = base?.draft.variants.find(
                    (value) => value.locale === target
                  );
                  const persist = (variant: NextSentenceVariant) => {
                    const scope = {
                      target_locale: target,
                      medium_locale: medium,
                      variant
                    };
                    return base
                      ? requests.saveSentence(id, {
                          ...scope,
                          expected_revision: base.revision
                        })
                      : requests.createSentence({
                          id,
                          target_language: "en",
                          ...scope
                        });
                  };
                  const next = discardStaleDraftAudio(
                    previous,
                    latest.current.draft
                  );
                  let deferredVoice = false;
                  const saved = await persist(next).catch((error: unknown) => {
                    if (withAudio || !isUnavailableDraftVoice(error))
                      throw error;
                    const textDraft = deferUnboundDraftVoice(previous, next);
                    if (textDraft === next) throw error;
                    deferredVoice = true;
                    return persist(textDraft);
                  });
                  if (deferredVoice)
                    void message.warning(
                      t("next_sentence_saved_without_voice")
                    );
                  onSaved(saved);
                } catch (reason) {
                  setError(
                    reason instanceof Error
                      ? reason.message
                      : t("next_sentence_save_failed")
                  );
                } finally {
                  applyingRef.current = false;
                  setApplying(false);
                }
              };
              return (
                <DraftSaveActions
                  saving={applying}
                  disabled={
                    !saveAllowed || !canComplete || !draft.content.text.trim()
                  }
                  canGenerate={generationAvailable}
                  onCancel={() => void requestClose(confirmDiscardOnClose)}
                  onApply={apply}
                  textLabel={t("panel_save_example")}
                  audioLabel={t("next_sentence_generate_and_save")}
                />
              );
            }}
          />
        </Suspense>
      </Flex>
    </VoiceEditorModal>
  );
}
