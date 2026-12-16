import { useReloadProtection } from "@tsz/shared/recovery";
import { DraftSaveActions } from "./DraftSaveActions";
import { discardStaleDraftAudio, shareDefinition } from "./draftAudio";
import {
  lazy,
  Suspense,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { flushSync } from "react-dom";
import type { NextDefinition, SharedSentenceAnnotation } from "@tsz/types";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import { SharedSentenceAssociationPicker } from "@/features/sentences/SharedSentenceAssociationPicker";
import { savedVoiceAudioAsset, speechAccentGroup } from "@tsz/shared";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { Alert, Button, Space } from "@tsz/ui/admin/display";
import { App } from "@tsz/ui/admin/overlays";
import { Pencil } from "lucide-react";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import { toRichTextV2, withDefaultVoiceProfile } from "@tsz/voice-editor/core";
import { VoiceEditorModal } from "@/features/dictionary/word-creation-v3/components/VoiceEditorModal";
import { useSelectedVoiceAudio } from "@/features/dictionary/word-creation-v3/useSelectedVoiceAudio";
import { usePermission } from "@/lib/auth";
import { env } from "@/lib/env";
import {
  adminAudioUploadAdapter,
  adminVoicePreviewAdapter,
  loadAdminVoiceRecommendations,
  voicePreviewIsMock
} from "@/features/dictionary/voice-editor/dataSource";
import { PronunciationPreviewControls } from "@/features/dictionary/word-creation/PronunciationPreview";
import "@tsz/voice-editor/styles.css";
import "./sentences.css";
const VoiceEditor = lazy(() =>
  import("@tsz/voice-editor/editor").then((module) => ({
    default: module.VoiceEditor<SharedSentenceAnnotation>
  }))
);

export interface DefinitionAssociationContext {
  requests: LexiconNextRequests;
  mediumLocale: string;
}

export function DefinitionText({
  associationContext,
  definition,
  initialVoiceLocale,
  label,
  placeholder = "输入英文释义",
  disabled,
  createHint,
  onCancelCreate,
  onChange,
  registerLeaveGuard
}: {
  definition: NextDefinition;
  associationContext?: DefinitionAssociationContext;
  initialVoiceLocale?: "en-GB" | "en-US";
  label: string;
  placeholder?: string;
  disabled: boolean;
  createHint?: string;
  onCancelCreate?: () => void;
  onChange: (value: NextDefinition) => void;
  registerLeaveGuard?: (guard?: () => Promise<boolean>) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const [draft, setDraft] = useState<NextDefinition | undefined>(
    onCancelCreate ? definition : undefined
  );
  const cancel = useCallback(() => {
    setDraft(undefined);
    onCancelCreate?.();
  }, [onCancelCreate]);
  const playbackLocale =
    definition.locale === "en" ? initialVoiceLocale : definition.locale;
  const missingAudio =
    definition.locale === "en" &&
    initialVoiceLocale &&
    !!definition.text.trim() &&
    !savedVoiceAudioAsset(definition.voice_profile, initialVoiceLocale) &&
    !definition.audio_assets?.some(
      (asset) =>
        asset.is_default &&
        speechAccentGroup(asset.locale) ===
          speechAccentGroup(initialVoiceLocale)
    );
  const [applying, setApplying] = useState(false);
  const applyingRef = useRef(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const canGenerate = usePermission("speech.generate");
  const canUpload = usePermission("speech.upload_audio");
  // 与 Step 2 一致，正式音频由应用草稿动作统一生成；编辑器仅处理正文、设置和试听。
  const previewAdapter = useMemo(
    () => ({ ...adminVoicePreviewAdapter, generateAudio: undefined }),
    []
  );
  const current = draft ?? definition;
  const profile = useMemo(
    () => withDefaultVoiceProfile(current.voice_profile, "meaning"),
    [current.voice_profile]
  );
  const content = useMemo(
    () =>
      toRichTextV2(
        current.content ?? { version: 2, text: current.text, annotations: [] }
      ),
    [current.content, current.text]
  );
  const generateAvailable =
    canGenerate && env.VOICE_PREVIEW && !voicePreviewIsMock;
  const audio = useSelectedVoiceAudio({
    target: `definition:${definition.id}`,
    content,
    profile,
    adapter: adminVoicePreviewAdapter,
    // 共用正文仅合成已选或已继承的口音，空的本地池不强制补音。
    requiredLocales:
      definition.locale === "en" && profile.dubbing ? [] : undefined,
    locale:
      definition.locale === "en-GB" || definition.locale === "en-US"
        ? definition.locale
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
    draft !== undefined && JSON.stringify(draft) !== JSON.stringify(definition);
  useReloadProtection(
    "lexicon-definition",
    applying ? "saving" : dirty ? "dirty" : "clean"
  );
  const { modal, message } = App.useApp();
  useLayoutEffect(() => {
    if (draft === undefined || !registerLeaveGuard) return;
    registerLeaveGuard(async () => {
      if (applyingRef.current) return false;
      if (!dirty) {
        cancel();
        return true;
      }
      return new Promise<boolean>((resolve) =>
        modal.confirm({
          title: "放弃释义修改？",
          content: "尚未完成的正文、标注和配音修改将被丢弃。",
          okText: "放弃修改",
          cancelText: "继续编辑",
          onOk: () => {
            cancel();
            resolve(true);
          },
          onCancel: () => resolve(false)
        })
      );
    });
    return () => registerLeaveGuard(undefined);
  }, [draft, dirty, modal, registerLeaveGuard, cancel]);
  return (
    <>
      {!onCancelCreate && (
        <Space.Compact block>
          <PronunciationPreviewControls
            pronunciationId={definition.id}
            recommendationArea="meaning"
            playbackOnly
            assetOnly={disabled}
            dialect={
              playbackLocale === "en-GB"
                ? "uk"
                : playbackLocale === "en-US"
                  ? "us"
                  : "common"
            }
            ariaLabelPrefix={label}
            content={toRichTextV2(
              definition.content ?? {
                version: 2,
                text: definition.text,
                annotations: []
              }
            )}
            voiceProfile={definition.voice_profile}
            audioAssets={definition.audio_assets}
          />
          <Button
            className="lexicon-next-grammar-text"
            block
            icon={<Pencil />}
            iconPlacement="end"
            aria-label={`编辑${label}`}
            data-v3-field="audio_assets"
            disabled={disabled}
            onClick={() => {
              setAudioFailed(false);
              setDraft(structuredClone(definition));
            }}
          >
            <RichTextReadOnly
              textRole="definition"
              className={
                definition.text
                  ? "lexicon-next-sentence-text lexicon-next-grammar-content"
                  : "lexicon-next-grammar-empty"
              }
              value={
                definition.content ?? {
                  version: 2,
                  text: definition.text,
                  annotations: []
                }
              }
              emptyText={placeholder}
            />
          </Button>
        </Space.Compact>
      )}
      {!onCancelCreate && missingAudio && (
        <span className="lexicon-next-muted">
          {t("definition_audio_missing", {
            accent: t(
              initialVoiceLocale === "en-US" ? "dialect_us" : "dialect_uk"
            )
          })}
        </span>
      )}
      <VoiceEditorModal
        width={960}
        open={draft !== undefined}
        title={label}
        keyboard={!dirty && !applying}
        closable={!applying}
        onCancel={() => {
          if (!applyingRef.current) cancel();
        }}
      >
        {createHint && <Alert type="info" title={createHint} />}
        {draft && audioFailed && Boolean(audio.error) && (
          <Alert
            type="error"
            showIcon
            title={
              audio.error instanceof Error
                ? audio.error.message
                : "配音生成未完成，请重试"
            }
          />
        )}
        {draft && (
          <Suspense fallback={<span role="status">正在加载编辑器</span>}>
            <VoiceEditor
              mode="association"
              textRole="definition"
              initialVoiceLocale={initialVoiceLocale}
              placeholder={placeholder}
              readOnly={disabled || applying}
              value={content}
              textLinks={draft.associations}
              associationsReadOnly={!associationContext}
              renderAssociationPicker={
                associationContext
                  ? (props) => (
                      <SharedSentenceAssociationPicker
                        {...props}
                        dialect={
                          definition.locale === "en-GB"
                            ? "uk"
                            : definition.locale === "en-US"
                              ? "us"
                              : "common"
                        }
                        nextRequests={associationContext.requests}
                        nextTargetLocale={definition.locale}
                        nextMediumLocale={associationContext.mediumLocale}
                        matchByKind
                      />
                    )
                  : undefined
              }
              contextLabel={label}
              contextKey={definition.id}
              locale={
                definition.locale === "en-GB" || definition.locale === "en-US"
                  ? definition.locale
                  : undefined
              }
              speechSettingsEnabled
              showAudioUpload
              previewEnabled={env.VOICE_PREVIEW}
              previewAdapter={previewAdapter}
              previewIsMock={voicePreviewIsMock}
              recommendationArea="meaning"
              loadRecommendations={loadAdminVoiceRecommendations}
              voiceProfile={profile}
              onVoiceProfileChange={(voice_profile) =>
                setDraft((current) => current && { ...current, voice_profile })
              }
              audioAssets={draft.audio_assets}
              audioUploadAllowed={canUpload}
              audioUploadAdapter={
                env.VOICE_AUDIO_UPLOAD ? adminAudioUploadAdapter : undefined
              }
              onAudioAssetsChange={(audio_assets) =>
                setDraft((current) => current && { ...current, audio_assets })
              }
              onChange={(content, associations) =>
                setDraft(
                  (current) =>
                    current && {
                      ...current,
                      text: content.text,
                      content,
                      ...(associationContext &&
                      (associations?.length || current.associations)
                        ? { associations: associations ?? [] }
                        : {})
                    }
                )
              }
              allowTextOnlyCompletion
              deferContentVoiceResolution={definition.locale === "en"}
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
                          text: result.value.text,
                          content: result.value,
                          ...(associationContext &&
                          (result.textLinks?.length || draft.associations)
                            ? { associations: result.textLinks ?? [] }
                            : {}),
                          voice_profile: result.voiceProfile ?? undefined,
                          audio_assets: result.audioAssets ?? []
                        }
                      : draft;
                    if (onCancelCreate && !next.text.trim()) return;
                    flushSync(() => setDraft(next));
                    if (withAudio && !(await latest.current.generate())) {
                      setAudioFailed(true);
                      return;
                    }
                    if (!latest.current.draft || latest.current.disabled)
                      return;
                    const applied = latest.current.draft;
                    const updated = discardStaleDraftAudio(
                      {
                        ...definition,
                        content: definition.content ?? {
                          version: 2,
                          text: definition.text,
                          annotations: []
                        }
                      },
                      {
                        ...definition,
                        text: applied.content?.text ?? applied.text,
                        ...(applied.associations !== undefined
                          ? { associations: applied.associations }
                          : {}),
                        voice_profile: applied.voice_profile,
                        audio_assets: applied.audio_assets,
                        content: applied.content ?? {
                          version: 2,
                          text: applied.text,
                          annotations: []
                        }
                      }
                    );
                    latest.current.onChange(
                      updated.locale === "en"
                        ? shareDefinition(updated)
                        : updated
                    );
                    setDraft(undefined);
                  } catch (error) {
                    message.error(
                      error instanceof Error
                        ? error.message
                        : "无法完成释义编辑，请检查配音设置"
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
                      disabled ||
                      !canComplete ||
                      (!!onCancelCreate && !draft.text.trim())
                    }
                    canGenerate={generateAvailable}
                    onCancel={cancel}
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
