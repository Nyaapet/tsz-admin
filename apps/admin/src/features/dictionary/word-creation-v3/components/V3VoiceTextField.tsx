import { useOnlineVoiceDraft } from "@tsz/voice-editor/online-draft";
import {
  useLexiconEditorTranslation,
  createLexiconEditorMessage,
  lexiconEditorMessageText,
  type LexiconEditorMessage
} from "../../i18n/editor";
import { useVoiceSave } from "../voiceSaveContext";
import { useSelectedVoiceAudio } from "../useSelectedVoiceAudio";
import { usePermission } from "@/lib/auth";
import { AdminControls } from "@nyaapet/ui/admin/context";
import { useContentEditPermissions } from "../../contentEditPermissions";
import { speechAccentGroup } from "@tsz/shared";
import type {
  AudioAssetLocaleV3,
  AudioAssetV3,
  Dialect,
  RichTextV2,
  SpellingSpeechV3,
  RichTextV3,
  VoiceProfileV3,
  TextLinkV3,
  GrammarFormLinkV3
} from "@tsz/types";
import type {
  VoiceAssociation,
  VoiceEditorProps,
  VoiceEditResult
} from "@tsz/voice-editor/types";
import { VoiceEditorDisplayError } from "@tsz/voice-editor/types";
import {
  clearVoiceAudio,
  editRichText,
  isVoiceRecommendationAvailable,
  normalizeSpellingRich,
  remapTextLinks,
  toRichTextV2,
  recommendationVoiceSetting,
  voiceSettingKey,
  withDefaultVoiceProfile
} from "@tsz/voice-editor/core";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import { CircleAlertIcon, PencilIcon, SettingsIcon } from "lucide-react";
import { flushSync } from "react-dom";
import {
  Alert,
  Button,
  Space,
  Spin,
  RetryAlert,
  Skeleton
} from "@nyaapet/ui/admin/display";
import { Input, type TextAreaRef } from "@nyaapet/ui/admin/forms";
import { message } from "@nyaapet/ui/admin/overlays";
import {
  type ReactNode,
  type Ref,
  type RefObject,
  Suspense,
  lazy,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  adminAudioUploadAdapter,
  adminVoicePreviewAdapter,
  loadAdminVoiceRecommendations,
  voicePreviewIsMock
} from "@/features/dictionary/voice-editor/dataSource";
import { env } from "@/lib/env";
// 样式随组件一起引入：V3 这条路径此前从没挂过语音编辑器，不引的话两层各画各的、完全错位。
import "@tsz/voice-editor/styles.css";
import "./V3VoiceTextField.css";
import "./ActualPronunciationDialog.css";
import { FormStudioContext } from "./formAccentEditors";
import { ActualPronunciationHeading } from "./ActualPronunciationHeading";
import {
  type PronunciationKeyboardMode,
  usesCompactPronunciation
} from "@tsz/voice-editor/dialog";
import { VoiceEditorModal } from "./VoiceEditorModal";
import { RequiredFieldFeedback } from "../../RequiredFieldFeedback";
import {
  isSpellingSpeechAnnotation,
  mergeSpellingSettings,
  type SpellingAudioScope
} from "../spellingSpeech";

export type SpellingSettingsRequest = { dialect: "uk" | "us" };
export type SpellingSettingsOpener = (request: SpellingSettingsRequest) => void;

const VoiceEditor = lazy(() =>
  import("@tsz/voice-editor/editor").then((module) => ({
    default: module.VoiceEditor
  }))
) as typeof import("@tsz/voice-editor/editor").VoiceEditor;

/** 方言换成音色语种：通用栏没有归属，返回 undefined 表示不筛选。 */
function voiceLocale(dialect?: Dialect): AudioAssetLocaleV3 | undefined {
  if (dialect === "uk") return "en-GB";
  if (dialect === "us") return "en-US";
  return undefined;
}

/** 拼写的展示标注不参与配音内容和音频失效判断。 */
function withSpellingAccentContent(
  value: RichTextV3,
  content?: RichTextV2
): RichTextV2 {
  const rich = toRichTextV2(value);
  if (!content) return rich;
  return {
    ...rich,
    annotations: [
      ...rich.annotations.filter((mark) => !isSpellingSpeechAnnotation(mark)),
      ...content.annotations
    ]
  };
}

function spellingAudioContent(value: RichTextV3): RichTextV2 {
  const content = toRichTextV2(value);
  return {
    ...content,
    annotations: content.annotations.filter(isSpellingSpeechAnnotation)
  };
}

export interface V3VoiceTextFieldProps<
  TLink extends VoiceAssociation = TextLinkV3
> {
  onDone?: () => void;
  onCommit?: (result: VoiceEditResult<TLink>, side?: "uk" | "us") => void;
  onSave?: () => Promise<boolean>;
  saveActionRef?: RefObject<(() => Promise<boolean>) | null>;
  onCancel?: () => void;
  doneLoading?: boolean;
  doneDisabled?: boolean;
  /** 隐藏内部操作时，改动直接交给宿主草稿，由宿主统一保存或取消。 */
  showDone?: boolean;
  showSaveButton?: boolean;
  afterText?: ReactNode;
  collapseVoiceSettings?: boolean;
  /** 本词形宿主的文本入口只编辑拼写及展示标注。 */
  spellingTextOnly?: boolean;
  /** 拼写所有者的来源行共用此入口，不额外挂载字段或音频任务。 */
  spellingContentByAccent?: SpellingSpeechV3["content_by_accent"];
  spellingSettingsRef?: RefObject<SpellingSettingsOpener | null>;
  spellingSettingsHint?: ReactNode;
  /** 共享拼写的生成范围和显式来源解析要求；缺省沿用旧调用方。 */
  spellingAudioScope?: SpellingAudioScope;
  onEditingChange?: (editing: boolean) => void;
  onDraftPendingChange?: (pending: boolean) => void;
  onAssociationPendingChange?: (pending: boolean) => void;
  mode?: VoiceEditorProps<TLink>["mode"];
  recommendationArea?: VoiceEditorProps<TLink>["recommendationArea"];
  editingEnabled?: boolean;
  /** 独立正文编辑直接展示可输入文字的编辑器；其他字段仍使用输入框入口。 */
  presentation?: "field" | "editor" | "settings";
  /** 内容设置窗口内的输入、操作按钮使用组合控件焦点反馈。 */
  compactFocusGroup?: boolean;
  /**
   * 这段正文挂在哪一侧。英美分栏的字段传 uk / us，音色和录音归属都只留那一侧；
   * 通用栏传 common 或不传，不做筛选。
   */
  dialect?: Dialect;
  textLinks?: VoiceEditorProps<TLink>["textLinks"];
  restoreTextLinksOnCorrection?: boolean;
  renderAssociationPicker?: VoiceEditorProps<TLink>["renderAssociationPicker"];
  readingLinks?: GrammarFormLinkV3[];
  renderReadingPicker?: VoiceEditorProps<TLink>["renderReadingPicker"];
  createReadingPreviewAdapter?: (
    links: GrammarFormLinkV3[]
  ) => NonNullable<VoiceEditorProps<TLink>["previewAdapter"]>;
  previewAdapter?: VoiceEditorProps<TLink>["previewAdapter"];
  createPreviewAdapter?: (
    links: TLink[]
  ) => NonNullable<VoiceEditorProps<TLink>["previewAdapter"]>;
  value: RichTextV3;
  id?: string;
  ariaLabel: string;
  editorTitle?: ReactNode;
  actualSpelling?: string;
  pronunciationIndex?: number;
  nodeId: string;
  nodeAliases?: string;
  field: string;
  placeholder?: string;
  readOnly?: boolean;
  contentReadOnly?: boolean;
  associationsReadOnly?: boolean;
  invalid?: boolean;
  requiredError?: string;
  inputRef?: Ref<TextAreaRef>;
  leadingAction?: ReactNode;
  trailingAction?: ReactNode;
  audioUploadEnabled?: boolean;
  /** 发音配置；与正文分开走，因为它在 wire 上是正文的兄弟字段。 */
  voiceProfile?: VoiceProfileV3 | null;
  onVoiceProfileChange?: (next: VoiceProfileV3) => void;
  /** 挂在这段文本上的真人录音；与 voice_profile 一样是正文的兄弟字段。 */
  audioAssets?: AudioAssetV3[] | null;
  onAudioAssetsChange?: (next: AudioAssetV3[]) => void;
  onChange: VoiceEditorProps<TLink>["onChange"];
  onAssociationsChange?: (textLinks: TLink[]) => void;
}

// 错误定位属性仅挂在当前编辑入口，避免弹窗与页面出现重复锚点。
export function V3VoiceTextField<TLink extends VoiceAssociation = TextLinkV3>({
  onDone,
  onCommit,
  onSave,
  saveActionRef,
  onCancel,
  doneLoading,
  doneDisabled,
  showDone = true,
  showSaveButton = true,
  afterText,
  collapseVoiceSettings,
  spellingTextOnly = false,
  spellingContentByAccent,
  spellingSettingsRef,
  spellingSettingsHint,
  spellingAudioScope,
  onEditingChange,
  onDraftPendingChange,
  onAssociationPendingChange,
  mode,
  recommendationArea,
  editingEnabled = true,
  presentation = "field",
  compactFocusGroup = false,
  dialect,
  textLinks,
  restoreTextLinksOnCorrection,
  renderAssociationPicker,
  readingLinks,
  renderReadingPicker,
  createReadingPreviewAdapter,
  previewAdapter,
  createPreviewAdapter,
  value,
  id,
  ariaLabel,
  editorTitle,
  actualSpelling,
  pronunciationIndex,
  nodeId,
  nodeAliases,
  field,
  placeholder,
  readOnly: requestedReadOnly,
  contentReadOnly: requestedContentReadOnly,
  associationsReadOnly: requestedAssociationsReadOnly,
  invalid,
  requiredError,
  inputRef,
  leadingAction,
  trailingAction,
  audioUploadEnabled = mode !== "association",
  voiceProfile,
  onVoiceProfileChange,
  audioAssets,
  onAudioAssetsChange,
  onChange,
  onAssociationsChange
}: V3VoiceTextFieldProps<TLink>) {
  const { t, i18n } = useLexiconEditorTranslation();
  const spellingAudioLocales = spellingAudioScope?.activeLocales;
  const requiredErrorId = useId();
  const saveButton = useRef<HTMLButtonElement>(null);
  const actualPron = mode === "actual-pron";
  const pronunciationErrorId = useId();
  const [pronunciationReady, setPronunciationReady] = useState(true);
  const [checkEmpty, setCheckEmpty] = useState(false);
  const [keyboard, setKeyboard] = useState<PronunciationKeyboardMode>("common");
  const [originalPronunciation, setOriginalPronunciation] =
    useState<RichTextV3>();
  const submittedPronunciation = useRef<{
    nodeId: string;
    value: RichTextV3;
  } | null>(null);
  const defaultVoiceStatusId = useId();
  const onlineDraft = useOnlineVoiceDraft();
  const formStudio = useContext(FormStudioContext);
  const accentEditors = formStudio?.editors;
  const paired =
    actualPron && accentEditors && (dialect === "uk" || dialect === "us")
      ? {
          trigger: accentEditors[dialect],
          other: accentEditors[dialect === "uk" ? "us" : "uk"]
        }
      : undefined;
  const businessSave = useVoiceSave();
  const saveRef = useRef({ onSave, businessSave });
  useLayoutEffect(() => {
    saveRef.current = { onSave, businessSave };
  });
  const [saving, setSaving] = useState(false);
  const [formalAudioFailed, setFormalAudioFailed] = useState(false);
  const savingRef = useRef(false);
  const [failure, setFailure] = useState<{
    target: string;
    message: string;
    business?: boolean;
  }>();
  const saveError = failure?.target === nodeId ? failure.message : "";
  const setSaveError = (message: string, business = false) =>
    setFailure({ target: nodeId, message, business });
  const activeTarget = useRef<string | null>(nodeId);
  useLayoutEffect(() => {
    activeTarget.current = nodeId;
    setFormalAudioFailed(false);
    return () => {
      activeTarget.current = null;
    };
  }, [nodeId]);
  const canUploadAudio = usePermission("speech.upload_audio");
  const canGenerateAudio = usePermission("speech.generate") && !onlineDraft;
  const permissions = useContentEditPermissions();
  const contentReadOnly = requestedContentReadOnly ?? !permissions.edit;
  const associationsReadOnly =
    requestedAssociationsReadOnly ?? !permissions.associate;
  const readOnly =
    requestedReadOnly ||
    (contentReadOnly && (!renderAssociationPicker || associationsReadOnly));
  const [editing, setEditing] = useState(false);
  const [spellingSettings, setSpellingSettings] =
    useState<SpellingSettingsRequest>();
  const [settingsCommitting, setSettingsCommitting] = useState(false);
  const settingsInitial = useRef<ReturnType<typeof captureSession> | null>(
    null
  );
  const [focused, setFocused] = useState(false);
  const [recorded, setRecorded] = useState(value.text.length > 0);
  const initialVoiceState = useRef({
    nodeId,
    unconfigured: !value.text.trim() && voiceProfile == null
  });
  if (initialVoiceState.current.nodeId !== nodeId)
    initialVoiceState.current = {
      nodeId,
      unconfigured: !value.text.trim() && voiceProfile == null
    };
  const area =
    recommendationArea ??
    (mode === "spelling"
      ? "word"
      : mode === "grammar"
        ? "grammar"
        : mode === "association"
          ? "example"
          : mode === "synthesis"
            ? "azure"
            : mode === "actual-pron" || mode === "dict-phonetic"
              ? undefined
              : "meaning");
  const textRole =
    area === "meaning" ? "definition" : area === "example" ? "example" : "body";
  const locale = voiceLocale(dialect);
  const prepareDefault =
    env.VOICE_EDITOR &&
    editingEnabled &&
    presentation === "field" &&
    !editing &&
    !readOnly &&
    !contentReadOnly &&
    initialVoiceState.current.unconfigured &&
    voiceProfile == null &&
    !!onVoiceProfileChange &&
    !!area;
  const defaultKey = JSON.stringify([nodeId, area, locale]);
  const [defaultVoice, setDefaultVoice] = useState<{
    key: string;
    profile?: VoiceProfileV3;
    error?: LexiconEditorMessage;
  }>();
  const defaultLoading = prepareDefault && defaultVoice?.key !== defaultKey;
  useEffect(() => {
    if (!prepareDefault || !area) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const items = await loadAdminVoiceRecommendations({
          area,
          locale,
          signal: controller.signal
        });
        const accents = (["en-GB", "en-US"] as const).filter(
          (accent) =>
            (!locale || accent === locale) &&
            items.some((item) => item.locale === accent)
        );
        const voices = accents.length
          ? await (previewAdapter ?? adminVoicePreviewAdapter).listVoices({
              language: "en",
              signal: controller.signal
            })
          : [];
        if (controller.signal.aborted) return;
        const usable = accents
          .map((accent) =>
            items.find(
              (item) =>
                item.selected !== false &&
                item.locale === accent &&
                isVoiceRecommendationAvailable(item, voices, accent)
            )
          )
          .filter((item) => item !== undefined);
        setDefaultVoice({
          key: defaultKey,
          profile: {
            dubbing: {
              area,
              uk: { mode: "inherit" },
              us: { mode: "inherit" }
            },
            voices: usable.map((item) =>
              recommendationVoiceSetting(item, voices)
            )
          },
          error:
            usable.length < accents.length
              ? createLexiconEditorMessage(
                  "panel_some_first_choice_recommendations_are_unavailable_open_the_editor_to_select"
                )
              : undefined
        });
      } catch {
        if (!controller.signal.aborted)
          setDefaultVoice({
            key: defaultKey,
            error: createLexiconEditorMessage(
              "panel_default_voices_could_not_be_loaded_you_can_keep_typing_and_select_voices_in"
            )
          });
      }
    })();
    return () => controller.abort();
  }, [prepareDefault, area, locale, defaultKey, previewAdapter]);
  useEffect(() => {
    if (!editing && !focused && !value.text) setRecorded(false);
  }, [editing, focused, value.text]);
  const [editorSession, setEditorSession] = useState(0);
  const captureSession = useCallback(
    () =>
      structuredClone({
        nodeId,
        value,
        textLinks,
        readingLinks,
        voiceProfile,
        audioAssets
      }),
    [nodeId, value, textLinks, readingLinks, voiceProfile, audioAssets]
  );
  const [draftState, setDraftState] = useState(captureSession);
  useLayoutEffect(() => {
    if (!spellingSettingsRef) return;
    spellingSettingsRef.current = (request) => {
      if (readOnly || savingRef.current || !env.VOICE_EDITOR) return;
      const session =
        editing && draftState.nodeId === nodeId
          ? structuredClone(draftState)
          : captureSession();
      session.value = withSpellingAccentContent(
        session.value,
        spellingContentByAccent?.[request.dialect]
      );
      settingsInitial.current = session;
      setDraftState(session);
      setSaveError("");
      setFormalAudioFailed(false);
      setSpellingSettings(request);
      setRecorded(true);
      setEditing(true);
    };
    return () => {
      spellingSettingsRef.current = null;
    };
  });
  const incomingKey = JSON.stringify({
    nodeId,
    value,
    textLinks,
    readingLinks,
    voiceProfile,
    audioAssets
  });
  const incomingRef = useRef(incomingKey);
  useEffect(() => {
    if (incomingRef.current === incomingKey) return;
    incomingRef.current = incomingKey;
    const next = captureSession();
    if (editing && spellingSettings && draftState.nodeId === nodeId) return;
    setDraftState(next);
  }, [
    incomingKey,
    captureSession,
    editing,
    spellingSettings,
    draftState.nodeId,
    nodeId
  ]);
  const textOnly = spellingTextOnly && !spellingSettings;
  const editorState = showDone
    ? draftState
    : { nodeId, value, textLinks, readingLinks, voiceProfile, audioAssets };
  const sessionPreviewAdapter = useMemo(
    () =>
      createReadingPreviewAdapter?.(editorState.readingLinks ?? []) ??
      createPreviewAdapter?.(editorState.textLinks ?? []) ??
      previewAdapter,
    [
      createReadingPreviewAdapter,
      editorState.readingLinks,
      createPreviewAdapter,
      editorState.textLinks,
      previewAdapter
    ]
  );
  const editorPreviewAdapter = useMemo(() => {
    const adapter = sessionPreviewAdapter ?? adminVoicePreviewAdapter;
    if (area === "grammar" && canGenerateAudio) return adapter;
    return { ...adapter, generateAudio: undefined };
  }, [sessionPreviewAdapter, area, canGenerateAudio]);
  const expanded = env.VOICE_EDITOR && (presentation === "editor" || editing);
  const settingsLocale = voiceLocale(spellingSettings?.dialect);
  const draftSpeechEnabled =
    expanded &&
    canGenerateAudio &&
    env.VOICE_PREVIEW &&
    !voicePreviewIsMock &&
    !readOnly &&
    !contentReadOnly &&
    !textOnly &&
    (!spellingSettings ||
      spellingAudioLocales?.some((locale) => locale === settingsLocale) ===
        true) &&
    mode !== "actual-pron" &&
    Boolean((sessionPreviewAdapter ?? adminVoicePreviewAdapter).generateAudio);
  const draftSpeechContent = useMemo(
    () =>
      mode === "spelling"
        ? spellingAudioContent(draftState.value)
        : toRichTextV2(draftState.value),
    [draftState.value, mode]
  );
  const draftSpeechProfile = useMemo(
    () =>
      area
        ? withDefaultVoiceProfile(draftState.voiceProfile, area)
        : draftState.voiceProfile,
    [area, draftState.voiceProfile]
  );
  const draftVoiceProfileRef = useRef(draftState.voiceProfile);
  const draftAudio = useSelectedVoiceAudio({
    target: JSON.stringify([nodeId, field, dialect, "dialog"]),
    content: draftSpeechContent,
    activeLocales:
      settingsLocale === "en-GB" || settingsLocale === "en-US"
        ? [settingsLocale]
        : undefined,
    recordedAccents:
      presentation === "settings" &&
      spellingSettings &&
      draftState.audioAssets?.some(
        (asset) =>
          asset.is_default &&
          speechAccentGroup(asset.locale) === spellingSettings.dialect
      )
        ? [spellingSettings.dialect]
        : undefined,
    profile: draftSpeechProfile,
    adapter: sessionPreviewAdapter ?? adminVoicePreviewAdapter,
    locale: settingsLocale ?? locale,
    enabled: draftSpeechEnabled,
    defer: true,
    onChange: (voiceProfile) => {
      draftVoiceProfileRef.current = voiceProfile;
      setDraftState((current) => ({ ...current, voiceProfile }));
    }
  });
  const draftAudioRef = useRef({
    generate: draftAudio.retry,
    state: draftState
  });
  const sourceAudioRef = useRef<() => Promise<boolean>>(() =>
    Promise.resolve(true)
  );
  useLayoutEffect(() => {
    draftAudioRef.current = { generate: draftAudio.retry, state: draftState };
    draftVoiceProfileRef.current = draftState.voiceProfile;
  });
  const pronunciationDialog = actualPron && editing;
  const draftPending =
    pronunciationDialog && originalPronunciation
      ? JSON.stringify(draftState.value) !==
        JSON.stringify(originalPronunciation)
      : JSON.stringify(draftState) !== incomingKey;
  const accentLocked = draftPending || !pronunciationReady;
  const controlOffset = pronunciationDialog
    ? editorState.value.text.search(/\p{Cc}/u)
    : -1;
  const pronunciationError =
    controlOffset >= 0
      ? t(
          editorState.value.text[controlOffset] === "\t"
            ? "ipa_tab_error"
            : "ipa_control_error",
          {
            index:
              Array.from(editorState.value.text.slice(0, controlOffset))
                .length + 1
          }
        )
      : pronunciationDialog && checkEmpty && !editorState.value.text.trim()
        ? t("actual_pronunciation_required")
        : undefined;
  const reportEditorReady = useCallback(
    (ready: boolean) => onDraftPendingChange?.(!ready),
    [onDraftPendingChange]
  );
  useEffect(() => {
    if (!showDone) return;
    onDraftPendingChange?.(draftPending);
    return () => onDraftPendingChange?.(false);
  }, [draftPending, onDraftPendingChange, showDone]);
  const callbacks = useRef({
    onCommit,
    onChange,
    onAssociationsChange,
    onVoiceProfileChange,
    onAudioAssetsChange
  });
  useLayoutEffect(() => {
    callbacks.current = {
      onCommit,
      onChange,
      onAssociationsChange,
      onVoiceProfileChange,
      onAudioAssetsChange
    };
  });
  const cancelEditing = () => {
    if (doneLoading || savingRef.current) return;
    // 独立保存需要先回填宿主才能提交。取消时只恢复本次失败的回填，不覆盖外部更新。
    const submitted = submittedPronunciation.current;
    if (
      pronunciationDialog &&
      saveError &&
      originalPronunciation &&
      submitted?.nodeId === nodeId &&
      JSON.stringify(value) === JSON.stringify(submitted.value)
    ) {
      callbacks.current.onChange(toRichTextV2(originalPronunciation));
    }
    submittedPronunciation.current = null;
    setDraftState(captureSession());
    history.current.past = [];
    history.current.future = [];
    setEditing(false);
    setFormalAudioFailed(false);
    setSpellingSettings(undefined);
    setEditorSession((current) => current + 1);
    onAssociationPendingChange?.(false);
    onCancel?.();
  };
  const completeEditing = async (
    capture?: (forSave?: boolean) => VoiceEditResult<TLink>
  ): Promise<boolean> => {
    if (
      savingRef.current ||
      doneLoading ||
      doneDisabled ||
      readOnly ||
      draftState.nodeId !== nodeId
    )
      return false;
    const target = nodeId;
    savingRef.current = true;
    setSaving(true);
    setFormalAudioFailed(false);
    setSaveError("");
    try {
      let captured = (onCommit || onSave || businessSave
        ? capture?.(!onlineDraft && !textOnly && !!(onSave || businessSave))
        : undefined) ?? {
        ...draftState,
        value:
          draftState.value.version === 2
            ? draftState.value
            : toRichTextV2(draftState.value),
        audioAssets: draftState.audioAssets ?? undefined
      };
      if (draftSpeechEnabled) {
        flushSync(() =>
          setDraftState({ ...draftState, ...captured, nodeId: target })
        );
        const generated = await draftAudioRef.current.generate();
        if (activeTarget.current !== target) return false;
        if (!generated) {
          setFormalAudioFailed(true);
          return false;
        }
        if (activeTarget.current !== target) return false;
        captured = {
          ...captured,
          voiceProfile: draftVoiceProfileRef.current
        };
      }
      const settingsSnapshot = settingsInitial.current;
      if (
        spellingSettings &&
        settingsSnapshot &&
        (settingsSnapshot.nodeId !== nodeId ||
          settingsSnapshot.value.text !== value.text)
      )
        throw new Error(t("spelling_settings_target_changed"));
      let result =
        spellingSettings && settingsSnapshot
          ? mergeSpellingSettings(
              {
                value: withSpellingAccentContent(
                  value,
                  spellingContentByAccent?.[spellingSettings.dialect]
                ),
                voiceProfile,
                audioAssets
              },
              {
                value: toRichTextV2(settingsSnapshot.value),
                voiceProfile: settingsSnapshot.voiceProfile,
                audioAssets: settingsSnapshot.audioAssets
              },
              captured,
              spellingSettings.dialect
            )
          : textOnly
            ? {
                ...captured,
                voiceProfile:
                  voiceProfile &&
                  JSON.stringify(spellingAudioContent(value)) !==
                    JSON.stringify(spellingAudioContent(captured.value))
                    ? clearVoiceAudio(voiceProfile)
                    : voiceProfile,
                audioAssets: audioAssets ?? undefined
              }
            : contentReadOnly
              ? {
                  ...captured,
                  value,
                  readingLinks,
                  voiceProfile,
                  audioAssets: audioAssets ?? undefined
                }
              : captured;
      if (
        draftSpeechEnabled &&
        spellingSettings &&
        result.voiceProfile &&
        captured.voiceProfile
      ) {
        const generatedAudio = new Map(
          captured.voiceProfile.voices
            .filter(
              (setting) =>
                setting.audio_asset_id &&
                speechAccentGroup(setting.locale, setting.accent) ===
                  spellingSettings.dialect
            )
            .map(
              (setting) =>
                [voiceSettingKey(setting), setting.audio_asset_id!] as const
            )
        );
        result = {
          ...result,
          voiceProfile: {
            ...result.voiceProfile,
            voices: result.voiceProfile.voices.map((setting) => {
              const audioAssetId = generatedAudio.get(voiceSettingKey(setting));
              return audioAssetId
                ? { ...setting, audio_asset_id: audioAssetId }
                : setting;
            })
          }
        };
      }
      const next = { ...draftState, ...result, nodeId: target };
      const commitSourceAudio =
        !draftSpeechEnabled &&
        (spellingSettings || textOnly) &&
        canGenerateAudio &&
        env.VOICE_PREVIEW &&
        !voicePreviewIsMock;
      if (callbacks.current.onCommit) {
        flushSync(() => {
          if (commitSourceAudio) setSettingsCommitting(true);
          if (spellingSettings)
            callbacks.current.onCommit!(result, spellingSettings.dialect);
          else callbacks.current.onCommit!(result);
        });
      } else {
        // 宿主回调可能捕获旧表单，逐项刷新闭包，避免正文、音色和录音互相覆盖。
        if (
          JSON.stringify([value, textLinks, readingLinks]) !==
          JSON.stringify([next.value, next.textLinks, next.readingLinks])
        ) {
          if (pronunciationDialog && !contentReadOnly) {
            submittedPronunciation.current = {
              nodeId: target,
              value: toRichTextV2(next.value)
            };
          }
          flushSync(() =>
            contentReadOnly
              ? callbacks.current.onAssociationsChange?.(next.textLinks ?? [])
              : readingLinks !== undefined || renderReadingPicker
                ? callbacks.current.onChange(
                    toRichTextV2(next.value),
                    next.textLinks,
                    next.readingLinks
                  )
                : callbacks.current.onChange(
                    toRichTextV2(next.value),
                    next.textLinks
                  )
          );
        }
        if (
          JSON.stringify(voiceProfile) !== JSON.stringify(next.voiceProfile)
        ) {
          flushSync(() =>
            callbacks.current.onVoiceProfileChange?.(
              next.voiceProfile ?? { voices: [] }
            )
          );
        }
        if (JSON.stringify(audioAssets) !== JSON.stringify(next.audioAssets)) {
          flushSync(() =>
            callbacks.current.onAudioAssetsChange?.(next.audioAssets ?? [])
          );
        }
        if (commitSourceAudio) flushSync(() => setSettingsCommitting(true));
      }
      if (commitSourceAudio) {
        const generated = await sourceAudioRef.current();
        if (activeTarget.current !== target) return false;
        if (!generated) {
          setFormalAudioFailed(true);
          return false;
        }
      }
      if (activeTarget.current !== target) return false;
      const persist =
        saveRef.current.onSave ??
        (saveRef.current.businessSave
          ? () =>
              mode === "actual-pron"
                ? saveRef.current.businessSave!.save(area, {
                    skipAudioTasks: true
                  })
                : saveRef.current.businessSave!.save(area)
          : undefined);
      if (persist && !(await persist())) {
        if (activeTarget.current !== target) return false;
        setSaveError(
          t(
            "panel_saving_is_incomplete_all_changes_are_retained_resolve_validation_issues_or"
          ),
          !saveRef.current.onSave
        );
        return false;
      }
      if (activeTarget.current !== target) return false;
      setDraftState(next);
      if (onDone) onDone();
      else if (showDone) {
        setEditing(false);
        setSpellingSettings(undefined);
      }
      return true;
    } catch (error) {
      if (activeTarget.current !== target) return false;
      setSaveError(
        error instanceof Error
          ? error.message
          : t("panel_saving_failed_all_changes_are_retained_try_again")
      );
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
      setSettingsCommitting(false);
    }
  };
  const collapsedAdapter = useMemo(
    () =>
      createReadingPreviewAdapter?.(readingLinks ?? []) ??
      createPreviewAdapter?.(textLinks ?? []) ??
      previewAdapter ??
      adminVoicePreviewAdapter,
    [
      createReadingPreviewAdapter,
      createPreviewAdapter,
      readingLinks,
      textLinks,
      previewAdapter
    ]
  );
  const collapsedContent = useMemo(() => {
    const content = toRichTextV2(value);
    return mode === "spelling" ? spellingAudioContent(value) : content;
  }, [value, mode]);
  const automaticAudio = useSelectedVoiceAudio({
    target: JSON.stringify([nodeId, field]),
    content: collapsedContent,
    contentByAccent: spellingContentByAccent,
    profile: area ? withDefaultVoiceProfile(voiceProfile, area) : voiceProfile,
    adapter: collapsedAdapter,
    activeLocales: spellingAudioLocales,
    requiredLocales: spellingAudioScope?.requiredLocales,
    locale:
      spellingAudioLocales?.length === 1
        ? spellingAudioLocales[0]
        : voiceLocale(dialect),
    enabled:
      env.VOICE_EDITOR &&
      env.VOICE_PREVIEW &&
      canGenerateAudio &&
      !voicePreviewIsMock &&
      editingEnabled &&
      (!spellingAudioLocales || spellingAudioLocales.length > 0) &&
      (!expanded || settingsCommitting) &&
      !readOnly &&
      !contentReadOnly &&
      mode !== "actual-pron" &&
      !!onVoiceProfileChange,
    defer: true,
    onChange: onVoiceProfileChange
  });
  useLayoutEffect(() => {
    sourceAudioRef.current = automaticAudio.retry;
  });
  const formalAudioError =
    spellingSettings || textOnly ? automaticAudio.error : draftAudio.error;
  const displayedSaveError = formalAudioFailed
    ? formalAudioError instanceof VoiceEditorDisplayError
      ? formalAudioError.displayMessage(i18n.language)
      : formalAudioError instanceof Error
        ? formalAudioError.message
        : t("panel_final_audio_generation_failed")
    : saveError;
  // 缓存住：每次渲染都新建对象会让弧线层跟着重量一遍。
  const liaisons = useMemo(
    () => (mode !== "dict-phonetic" ? liaisonOnly(value) : undefined),
    [mode, value]
  );
  useEffect(() => {
    onEditingChange?.(expanded);
    if (!expanded) onAssociationPendingChange?.(false);
  }, [expanded, onEditingChange, onAssociationPendingChange]);
  const [feedback, feedbackHolder] = message.useMessage();
  type Snapshot = {
    value: RichTextV3;
    links: typeof textLinks;
    readingLinks?: GrammarFormLinkV3[];
  };
  const history = useRef<{
    past: Snapshot[];
    future: Snapshot[];
    expected: string;
  }>({
    past: [],
    future: [],
    expected: JSON.stringify([
      nodeId,
      value,
      textLinks ?? [],
      readingLinks ?? []
    ])
  });
  useEffect(() => {
    const key = JSON.stringify([
      nodeId,
      value,
      textLinks ?? [],
      readingLinks ?? []
    ]);
    if (key !== history.current.expected) {
      history.current = { past: [], future: [], expected: key };
    }
  }, [nodeId, value, textLinks, readingLinks]);
  const publish = (
    next: RichTextV3,
    links: typeof textLinks,
    nextReadingLinks = readingLinks
  ) => {
    const nextLinks = mode === "association" ? (links ?? []) : links;
    history.current.expected = JSON.stringify([
      nodeId,
      toRichTextV2(next),
      nextLinks ?? [],
      nextReadingLinks ?? []
    ]);
    if (readingLinks !== undefined || renderReadingPicker)
      onChange(toRichTextV2(next), nextLinks, nextReadingLinks);
    else onChange(toRichTextV2(next), nextLinks);
  };
  const change: VoiceEditorProps<TLink>["onChange"] = (
    next,
    links,
    nextReadingLinks = readingLinks
  ) => {
    if (readOnly) return;
    history.current.past = [
      ...history.current.past.slice(-99),
      { value, links: textLinks, readingLinks }
    ];
    history.current.future = [];
    const profile =
      prepareDefault && defaultVoice?.key === defaultKey && next.text.trim()
        ? defaultVoice.profile
        : undefined;
    if (profile) {
      initialVoiceState.current.unconfigured = false;
      // 正文先回灌父草稿，再用刷新后的回调写音色，避免两次更新互相覆盖。
      flushSync(() => publish(next, links, nextReadingLinks));
      callbacks.current.onVoiceProfileChange?.(structuredClone(profile));
    } else publish(next, links, nextReadingLinks);
  };
  const restore = (redo: boolean) => {
    if (readOnly) return;
    const source = redo ? history.current.future : history.current.past;
    const snapshot = source.pop();
    if (!snapshot) return;
    const destination = redo ? history.current.past : history.current.future;
    destination.push({ value, links: textLinks, readingLinks });
    publish(snapshot.value, snapshot.links, snapshot.readingLinks);
  };
  const fontClass =
    mode === "grammar" || mode === "spelling"
      ? "tsz-words"
      : mode === "dict-phonetic" || mode === "actual-pron"
        ? "tsz-phonetics"
        : "tsz-entry-en";
  const largePreview =
    mode === "grammar" || mode === "association" || mode === "actual-pron";
  const actualPronunciationPreview =
    env.VOICE_EDITOR &&
    mode === "actual-pron" &&
    editingEnabled &&
    recorded &&
    value.text !== "";
  const openEditor = () => {
    if (actualPron) {
      submittedPronunciation.current = null;
      setOriginalPronunciation(value);
      setPronunciationReady(true);
      setCheckEmpty(false);
      setKeyboard(accentEditors?.keyboard.current ?? "common");
      if (accentEditors) accentEditors.keyboard.current = null;
    }
    setSpellingSettings(undefined);
    setDraftState(captureSession());
    setSaveError("");
    setFormalAudioFailed(false);
    setRecorded(true);
    setEditing(true);
  };
  const associationPreview =
    mode === "association" &&
    toRichTextV2(value).annotations.some(
      (annotation) =>
        annotation.type === "bold" ||
        annotation.type === "italic" ||
        annotation.type === "underline"
    );
  const spellingMarkupPreview =
    mode === "spelling" && toRichTextV2(value).annotations.length > 0;
  const grammarPreview =
    (mode === "grammar" || associationPreview || spellingMarkupPreview) &&
    (mode === "spelling"
      ? !focused
      : !focused ||
        readOnly ||
        (env.VOICE_EDITOR && editingEnabled && recorded)) &&
    value.text !== "";
  const spellingPreview = mode === "spelling" && grammarPreview;
  const fallback = (
    <Input.TextArea
      ref={inputRef}
      id={expanded ? undefined : id}
      key={largePreview ? "large" : "standard"}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        if (mode === "spelling" && !expanded && !readOnly) {
          const normalized = normalizeSpellingRich(toRichTextV2(value));
          if (normalized.text !== value.text) {
            change(normalized, textLinks);
            if (
              normalized.annotations.length <
              toRichTextV2(value).annotations.length
            )
              void feedback.info(
                t(
                  "panel_spelling_normalised_and_affected_annotations_removed_you_can_undo_this"
                )
              );
          }
        }
        setFocused(false);
        if (value.text.trim()) setRecorded(true);
      }}
      aria-label={expanded ? t("panel_preview", { p0: ariaLabel }) : ariaLabel}
      aria-invalid={invalid || Boolean(requiredError)}
      aria-describedby={
        requiredError
          ? requiredErrorId
          : defaultLoading
            ? defaultVoiceStatusId
            : undefined
      }
      status={invalid || requiredError ? "error" : undefined}
      // 无连读时用自然高度；有连读时显式设置最小行数。
      // 单改 padding 不会触发 antd autoSize，须切换 minRows，确保只增删标记也重测且不重挂输入框。
      autoSize={{
        minRows: liaisons
          ? largePreview
            ? 1
            : 2
          : compactFocusGroup
            ? 1
            : undefined,
        maxRows: 6
      }}
      style={
        liaisons
          ? { paddingTop: mode === "grammar" ? "calc(4px + 0.5em)" : "1em" }
          : undefined
      }
      className={`word-pronunciation-phonetic-input ${fontClass}${mode === "actual-pron" ? " tsz-actual-pronunciation" : ""}${largePreview ? " v3-voice-text-large-preview" : ""}${mode === "grammar" ? " v3-grammar-input" : ""}`}
      tabIndex={actualPronunciationPreview ? -1 : undefined}
      data-v3-field={expanded ? undefined : field}
      data-v3-node-id={expanded ? undefined : nodeId}
      data-v3-node-aliases={expanded ? undefined : nodeAliases}
      onKeyDown={(event) => {
        if (
          (event.metaKey || event.ctrlKey) &&
          !event.altKey &&
          (event.key.toLowerCase() === "z" || event.key.toLowerCase() === "y")
        ) {
          event.preventDefault();
          restore(event.shiftKey || event.key.toLowerCase() === "y");
        }
      }}
      onChange={(event) => {
        if (
          readOnly ||
          contentReadOnly ||
          defaultLoading ||
          (env.VOICE_EDITOR && editingEnabled && (recorded || expanded))
        )
          return;
        const inputType = (event.nativeEvent as InputEvent).inputType;
        if (inputType === "historyUndo" || inputType === "historyRedo") {
          restore(inputType === "historyRedo");
          return;
        }
        const next = editRichText(value, event.target.value);
        const links =
          mode === "association" || textLinks !== undefined
            ? remapTextLinks(value.text, event.target.value, textLinks ?? [])
            : undefined;
        const removed =
          (textLinks?.length ?? 0) > (links?.length ?? 0) ||
          toRichTextV2(value).annotations.length > next.annotations.length;
        change(
          next,
          links,
          readingLinks
            ? remapTextLinks(value.text, event.target.value, readingLinks)
            : undefined
        );
        if (removed)
          void feedback.info(
            t(
              "panel_links_or_annotations_affected_by_text_changes_were_removed_you_can_undo_thi"
            )
          );
      }}
      placeholder={requiredError || defaultLoading ? undefined : placeholder}
      aria-busy={defaultLoading || undefined}
      readOnly={
        readOnly ||
        contentReadOnly ||
        defaultLoading ||
        (env.VOICE_EDITOR && editingEnabled && (recorded || expanded))
      }
      value={value.text}
    />
  );

  // textarea 始终保留：Tab、错误定位 focus()、撤销和改字重映射仍走原来的输入路径。
  const collapsedField = (
    <RequiredFieldFeedback
      message={requiredError}
      messageId={requiredErrorId}
      className={`v3-voice-text-field-input${grammarPreview ? " v3-grammar-preview" : ""}${actualPronunciationPreview ? " v3-actual-pronunciation-preview" : ""}${spellingPreview ? " v3-spelling-preview" : ""}`}
      onMouseDown={
        spellingPreview
          ? (event) => {
              event.currentTarget
                .querySelector<HTMLTextAreaElement>("textarea")
                ?.focus();
            }
          : undefined
      }
    >
      {fallback}
      {defaultLoading && !requiredError && (
        <Spin
          id={defaultVoiceStatusId}
          size="small"
          className="v3-voice-text-field-loading"
          description={<span>{t("panel_loading_default_voices")}</span>}
        />
      )}
      {grammarPreview ? (
        <div
          className={`v3-grammar-preview-content ${fontClass}${mode === "association" ? " v3-association-preview-content" : ""}${mode === "spelling" ? " v3-spelling-preview-content" : ""}`}
          aria-hidden
        >
          <RichTextReadOnly
            textRole={textRole}
            value={
              value.version === 2
                ? {
                    ...value,
                    annotations: value.annotations.filter(
                      (annotation) => annotation.type !== "pause"
                    )
                  }
                : value
            }
          />
        </div>
      ) : actualPronunciationPreview ? (
        <div
          className="v3-actual-pronunciation-preview-content tsz-phonetics tsz-actual-pronunciation"
          aria-hidden
        >
          <RichTextReadOnly
            textRole={textRole}
            value={value.version === 2 ? value : toRichTextV2(value)}
          />
        </div>
      ) : mode !== "grammar" && liaisons ? (
        <LiaisonOverlay value={liaisons} />
      ) : null}
    </RequiredFieldFeedback>
  );

  if (presentation === "settings" && (!env.VOICE_EDITOR || !editingEnabled))
    return null;
  if (!env.VOICE_EDITOR || !editingEnabled)
    return (
      <>
        {feedbackHolder}
        {leadingAction || trailingAction ? (
          <Space.Compact
            block
            focusGroup={compactFocusGroup}
            className="v3-voice-text-field-compact"
          >
            {leadingAction}
            {mode === "grammar" ||
            mode === "spelling" ||
            mode === "dict-phonetic" ||
            associationPreview
              ? collapsedField
              : fallback}
            {trailingAction}
          </Space.Compact>
        ) : mode === "grammar" ||
          mode === "spelling" ||
          mode === "dict-phonetic" ||
          associationPreview ? (
          collapsedField
        ) : (
          fallback
        )}
        {afterText}
      </>
    );

  const fieldView = (
    <AdminControls
      componentDisabled={
        contentReadOnly && !associationsReadOnly ? false : undefined
      }
    >
      <Space.Compact
        block
        focusGroup={compactFocusGroup}
        className="v3-voice-text-field-compact"
      >
        {leadingAction}
        {collapsedField}
        {trailingAction}
        <Button
          aria-label={t("panel_open_editor", { p0: ariaLabel })}
          className="v3-actual-pronunciation-edit-button"
          ref={paired?.trigger}
          disabled={readOnly}
          icon={<PencilIcon />}
          onClick={openEditor}
          style={{ height: "auto" }}
        />
      </Space.Compact>
    </AdminControls>
  );

  const directSpellingSettingsEntry =
    !spellingSettings &&
    !!spellingSettingsRef &&
    compactFocusGroup &&
    !readOnly &&
    (dialect === "uk" || dialect === "us" || dialect === "common") ? (
      <Space className="v3-spelling-settings-entry" wrap size={4}>
        {(dialect === "common" ? (["uk", "us"] as const) : [dialect]).map(
          (side) => (
            <Button
              key={side}
              type="link"
              size="small"
              icon={<SettingsIcon />}
              aria-label={t("spelling_speech_settings", {
                side: t(side === "uk" ? "dialect_uk" : "dialect_us")
              })}
              onClick={() => spellingSettingsRef.current?.({ dialect: side })}
            >
              {t("spelling_speech_settings", {
                side: t(side === "uk" ? "dialect_uk" : "dialect_us")
              })}
            </Button>
          )
        )}
      </Space>
    ) : null;

  const isFormField =
    !!formStudio && !!businessSave && (actualPron || mode === "spelling");
  const renderActions = (
    canComplete: boolean,
    prepareComplete: () => boolean = () => true,
    captureResult?: (forSave?: boolean) => VoiceEditResult<TLink>
  ) =>
    showDone || onSave ? (
      <>
        {!showDone && (
          <EditorPendingState
            pending={!canComplete}
            saveActionRef={saveActionRef}
            save={async () =>
              canComplete && prepareComplete()
                ? completeEditing(captureResult)
                : false
            }
          />
        )}
        {showSaveButton && (
          <>
            {actualPron && (
              <span className="v3-ipa-shortcut">
                <kbd>{/Mac/i.test(navigator.platform) ? "⌘" : "Ctrl"}</kbd> +{" "}
                <kbd>Enter</kbd>
                {isFormField && draftPending && !saving && (
                  <span role="status">{t("ipa_not_applied")}</span>
                )}
              </span>
            )}
            <Space className="v3-voice-text-editor-done" size={6}>
              {showDone && (
                <Button
                  size="small"
                  aria-label={t("panel_cancel_editing", { p0: ariaLabel })}
                  disabled={doneLoading || saving}
                  onClick={cancelEditing}
                >
                  {t("panel_cancel")}
                </Button>
              )}
              <Button
                ref={saveButton}
                type="primary"
                size="small"
                aria-label={
                  isFormField
                    ? t("forms_apply")
                    : businessSave || onSave
                      ? t("panel_save_changes", { p0: ariaLabel })
                      : t("panel_complete_editing", { p0: ariaLabel })
                }
                loading={doneLoading || saving}
                disabled={
                  doneDisabled ||
                  readOnly ||
                  !canComplete ||
                  !!pronunciationError
                }
                onClick={() => {
                  if (pronunciationDialog && !editorState.value.text.trim()) {
                    setCheckEmpty(true);
                    document
                      .getElementById(pronunciationErrorId + "-input")
                      ?.focus();
                    return;
                  }
                  if (prepareComplete()) void completeEditing(captureResult);
                }}
              >
                {isFormField
                  ? t("forms_apply")
                  : businessSave || onSave
                    ? t("panel_save_changes_2")
                    : t("panel_done")}
              </Button>
            </Space>
          </>
        )}
      </>
    ) : (
      <EditorPendingState pending={!canComplete} />
    );
  const editor = (
    <AdminControls
      componentDisabled={
        contentReadOnly && !associationsReadOnly ? false : undefined
      }
    >
      <div
        className="v3-voice-text-editor"
        style={{ minWidth: 0 }}
        onKeyDown={
          actualPron
            ? (event) => {
                if (
                  event.key === "Enter" &&
                  (event.ctrlKey || event.metaKey) &&
                  !event.nativeEvent.isComposing &&
                  !event.defaultPrevented &&
                  event.target instanceof HTMLTextAreaElement
                ) {
                  event.preventDefault();
                  event.stopPropagation();
                  saveButton.current?.click();
                }
              }
            : undefined
        }
      >
        {feedbackHolder}
        {displayedSaveError && !pronunciationDialog && (
          <Alert
            type="error"
            showIcon
            title={
              failure?.business && !formalAudioFailed
                ? (businessSave?.failure ?? displayedSaveError)
                : displayedSaveError
            }
          />
        )}
        <Suspense
          fallback={
            pronunciationDialog ? (
              <div className="ipa-loading">
                <Skeleton active paragraph={{ rows: 2 }} />
              </div>
            ) : isFormField ? (
              <div className="forms-editor-loading">
                <Spin
                  aria-label={t("panel_loading_complete_voice_configuration")}
                />
              </div>
            ) : (
              <div className="v3-voice-loading">{fallback}</div>
            )
          }
        >
          <VoiceEditor<TLink>
            key={`${nodeId}:${editorSession}`}
            renderActions={renderActions}
            onValidationChange={
              pronunciationDialog && showDone
                ? setPronunciationReady
                : showDone
                  ? undefined
                  : reportEditorReady
            }
            afterText={
              spellingSettings ? (
                spellingSettingsHint
              ) : (
                <>
                  {afterText}
                  {directSpellingSettingsEntry}
                </>
              )
            }
            collapseVoiceSettings={collapseVoiceSettings}
            speechSettingsEnabled={!textOnly}
            onAssociationPendingChange={onAssociationPendingChange}
            textReadOnly={contentReadOnly || Boolean(spellingSettings)}
            contentReadOnly={contentReadOnly}
            associationsReadOnly={associationsReadOnly}
            mode={spellingSettings ? "spelling-settings" : mode}
            textRole={textRole}
            autoRecommend={
              !textOnly &&
              !spellingSettings &&
              initialVoiceState.current.unconfigured
            }
            loadRecommendations={loadAdminVoiceRecommendations}
            recommendationArea={textOnly ? undefined : area}
            textFormattingEnabled={env.SENTENCE_FORMATTING}
            locale={voiceLocale(spellingSettings?.dialect ?? dialect)}
            textLinks={editorState.textLinks}
            restoreTextLinksOnCorrection={restoreTextLinksOnCorrection}
            renderAssociationPicker={renderAssociationPicker}
            readingLinks={editorState.readingLinks}
            renderReadingPicker={renderReadingPicker}
            contextLabel={ariaLabel}
            contextKey={JSON.stringify([nodeId, field])}
            inputDataAttributes={{
              "data-v3-node-id": nodeId,
              "data-v3-field": field,
              ...(pronunciationDialog
                ? { id: pronunciationErrorId + "-input" }
                : {}),
              ...(pronunciationError
                ? {
                    "aria-invalid": "true",
                    "aria-describedby": pronunciationErrorId
                  }
                : {}),
              ...(nodeAliases ? { "data-v3-node-aliases": nodeAliases } : {})
            }}
            language="en"
            placeholder={
              pronunciationDialog ? t("ipa_input_placeholder") : placeholder
            }
            onChange={(next: RichTextV2, nextLinks, nextReadingLinks) => {
              if (readOnly) return;
              if (!showDone) {
                if (contentReadOnly) onAssociationsChange?.(nextLinks ?? []);
                else if (readingLinks !== undefined || renderReadingPicker)
                  onChange(next, nextLinks, nextReadingLinks);
                else onChange(next, nextLinks);
              } else
                setDraftState((current) => ({
                  ...current,
                  value: contentReadOnly ? current.value : next,
                  textLinks: nextLinks,
                  readingLinks: contentReadOnly
                    ? current.readingLinks
                    : nextReadingLinks
                }));
            }}
            previewAdapter={textOnly ? undefined : editorPreviewAdapter}
            deferAudioGeneration
            deferContentVoiceResolution={onlineDraft}
            previewEnabled={!textOnly && env.VOICE_PREVIEW}
            previewIsMock={voicePreviewIsMock}
            onVoiceProfileChange={(next) => {
              if (readOnly || contentReadOnly) return;
              if (!showDone) onVoiceProfileChange?.(next);
              else
                setDraftState((current) => ({
                  ...current,
                  voiceProfile: next
                }));
            }}
            // 开关关着 = 不注入适配器：面板置灰说明原因，已有的音频引用仍列出来。
            audioUploadAllowed={canUploadAudio}
            audioUploadAdapter={
              env.VOICE_AUDIO_UPLOAD && audioUploadEnabled
                ? adminAudioUploadAdapter
                : undefined
            }
            audioAssets={
              textOnly ? undefined : (editorState.audioAssets ?? undefined)
            }
            onAudioAssetsChange={(next) => {
              if (readOnly || contentReadOnly) return;
              if (!showDone) onAudioAssetsChange?.(next);
              else
                setDraftState((current) => ({ ...current, audioAssets: next }));
            }}
            readOnly={
              readOnly || saving || (pronunciationDialog && doneLoading)
            }
            value={
              spellingSettings
                ? spellingAudioContent(editorState.value)
                : editorState.value
            }
            voiceProfile={
              textOnly
                ? undefined
                : area &&
                    env.VOICE_PREVIEW &&
                    !initialVoiceState.current.unconfigured
                  ? withDefaultVoiceProfile(editorState.voiceProfile, area)
                  : editorState.voiceProfile
            }
          />
        </Suspense>
      </div>
    </AdminControls>
  );

  if (presentation === "editor") return editor;
  return (
    <>
      {presentation !== "settings" && fieldView}
      {automaticAudio.busy && (
        <span className="sr-only" role="status">
          {t("panel_generating_final_audio")}
        </span>
      )}
      {!expanded && automaticAudio.error != null && (
        <RetryAlert
          showIcon
          title={
            automaticAudio.error instanceof Error
              ? automaticAudio.error.message
              : t("panel_final_audio_generation_failed")
          }
          retryLabel={t("panel_retry_final_audio")}
          onRetry={() => void automaticAudio.retry()}
          retrySize="small"
        />
      )}
      {!editing && defaultVoice?.key === defaultKey && defaultVoice.error && (
        <Alert
          type="warning"
          showIcon
          title={lexiconEditorMessageText(defaultVoice.error, t)}
        />
      )}
      {editing && (
        <VoiceEditorModal
          formSettings={isFormField}
          pronunciation={
            actualPron
              ? {
                  keyboard,
                  onKeyboardChange: setKeyboard,
                  feedback: pronunciationError ? (
                    <div
                      role="alert"
                      className="ipa-error"
                      id={pronunciationErrorId}
                    >
                      <CircleAlertIcon size={16} aria-hidden />
                      {pronunciationError}
                    </div>
                  ) : displayedSaveError ? (
                    failure?.business &&
                    businessSave?.retryableFailure === false ? (
                      <Alert
                        type="error"
                        showIcon
                        title={businessSave.failure ?? displayedSaveError}
                      />
                    ) : (
                      <RetryAlert
                        showIcon
                        title={
                          failure?.business
                            ? (businessSave?.failure ?? displayedSaveError)
                            : displayedSaveError
                        }
                        retryLabel={t("retry")}
                        retrySize="small"
                        onRetry={() => saveButton.current?.click()}
                      />
                    )
                  ) : null
                }
              : undefined
          }
          className={
            actualPron
              ? "forms-ipa-modal"
              : isFormField && spellingSettings
                ? "forms-pool-modal"
                : undefined
          }
          width={
            (actualPron && !usesCompactPronunciation(editorState.value.text)) ||
            textOnly
              ? 640
              : 960
          }
          title={
            spellingSettings
              ? t("spelling_speech_settings", {
                  side: t(
                    spellingSettings.dialect === "uk"
                      ? "dialect_uk"
                      : "dialect_us"
                  )
                })
              : actualPron
                ? t("panel_edit_2", { p0: t("actual_pronunciation") })
                : (editorTitle ?? t("panel_edit_2", { p0: ariaLabel }))
          }
          open={editing}
          afterOpenChange={
            actualPron
              ? (open) => {
                  if (open)
                    document
                      .getElementById(pronunciationErrorId + "-input")
                      ?.focus({ preventScroll: true });
                }
              : undefined
          }
          onCancel={cancelEditing}
          closable={!doneLoading && !saving}
          keyboard={
            !doneLoading &&
            !saving &&
            !draftPending &&
            (!pronunciationDialog || pronunciationReady)
          }
        >
          {actualPron && (
            <ActualPronunciationHeading
              actualSpelling={actualSpelling}
              pronunciationIndex={pronunciationIndex}
              dialect={dialect}
              accentLocked={accentLocked}
              disabled={saving || doneLoading || readOnly}
              onSwitch={
                paired && accentEditors
                  ? () => {
                      const other = paired.other.current;
                      if (
                        accentLocked ||
                        savingRef.current ||
                        doneLoading ||
                        !other ||
                        other.disabled
                      )
                        return;
                      accentEditors.keyboard.current = keyboard;
                      flushSync(cancelEditing);
                      if (!other.isConnected || other.disabled) return;
                      other.focus({ preventScroll: true });
                      other.click();
                    }
                  : undefined
              }
            />
          )}
          {editor}
        </VoiceEditorModal>
      )}
    </>
  );
}

// renderActions 在子编辑器渲染时调用，提交限制通过 effect 通知宿主。
function EditorPendingState({
  pending,
  saveActionRef,
  save
}: {
  pending: boolean;
  saveActionRef?: RefObject<(() => Promise<boolean>) | null>;
  save?: () => Promise<boolean>;
}) {
  useLayoutEffect(() => {
    if (!saveActionRef) return;
    saveActionRef.current = pending ? null : (save ?? null);
    return () => {
      saveActionRef.current = null;
    };
  }, [pending, save, saveActionRef]);
  return null;
}

/**
 * 输入框的排版逐项照抄到弧线层上，字母才落在同一个位置。边框宽度抄到外层，
 * 外层的内边距盒就是输入框的滚动视口；内边距抄到内层，它和文字一起滚。
 */
const MIRRORED_OUTER_STYLES = [
  "font-family",
  "font-size",
  "font-style",
  "font-weight",
  "letter-spacing",
  "line-height",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "tab-size",
  "text-indent",
  "word-spacing"
] as const;
const MIRRORED_INNER_STYLES = [
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left"
] as const;

/**
 * 只留连读：弧线层只要两端锚点，语法结构加粗、停顿记号都会改字宽，和输入框错位。
 * 没有连读返回 undefined，收起态就不叠弧线层。
 */
function liaisonOnly(value: RichTextV3): RichTextV2 | undefined {
  const content = toRichTextV2(value);
  const annotations = content.annotations.filter(
    (annotation) => annotation.type === "liaison"
  );
  return annotations.length > 0 ? { ...content, annotations } : undefined;
}

/**
 * 收起态输入框上的连读弧：透明文字与输入框同排版，弧线按它量位置。
 *
 * 超过 maxRows 后输入框自己滚动：内层扣掉滚动条宽度（滚动条占宽的平台上不扣，折行位置
 * 就不同），并随 scrollTop 平移；外层按视口裁掉滚出去的弧线。
 * jsdom 不做布局，对齐与裁剪只能在真浏览器里量。
 */
function LiaisonOverlay({ value }: { value: RichTextV2 }) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [mirrored, setMirrored] = useState(false);
  // 先抄样式再挂只读视图：子组件的布局副作用先于父组件执行，样式没到位就量会量偏。
  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    const content = contentRef.current;
    const input = overlay?.parentElement?.querySelector("textarea");
    if (!overlay || !content || !input) return;
    const style = getComputedStyle(input);
    for (const property of MIRRORED_OUTER_STYLES) {
      overlay.style.setProperty(property, style.getPropertyValue(property));
    }
    for (const property of MIRRORED_INNER_STYLES) {
      content.style.setProperty(property, style.getPropertyValue(property));
    }
    // 视口底部那条内边距里只会露出下一行字上方的弧线（字还在视口外），裁剪线提到内容盒底边。
    overlay.style.borderBottomWidth = `${
      (Number.parseFloat(style.borderBottomWidth) || 0) +
      (Number.parseFloat(style.paddingBottom) || 0)
    }px`;
    const horizontalBorders =
      (Number.parseFloat(style.borderLeftWidth) || 0) +
      (Number.parseFloat(style.borderRightWidth) || 0);
    const follow = () => {
      const currentStyle = getComputedStyle(input);
      overlay.style.setProperty(
        "--v3-voice-text-liaison-color",
        currentStyle.color
      );
      for (const property of MIRRORED_OUTER_STYLES) {
        overlay.style.setProperty(
          property,
          currentStyle.getPropertyValue(property)
        );
      }
      overlay.style.borderBottomWidth = `${(Number.parseFloat(currentStyle.borderBottomWidth) || 0) + (Number.parseFloat(currentStyle.paddingBottom) || 0)}px`;
      for (const property of MIRRORED_INNER_STYLES) {
        content.style.setProperty(
          property,
          currentStyle.getPropertyValue(property)
        );
      }
      // 内层自动撑满外层内容盒（即输入框内边距盒的精确宽度），只扣滚动条。不能拿 clientWidth
      // 当宽度：它是取整值，外框宽度带小数（英美双栏平分、系统缩放）时折行会对不上；
      // offsetWidth 与 clientWidth 取整方式一致，相减后误差抵消。
      const scrollbar = Math.max(
        0,
        Math.round(input.offsetWidth - input.clientWidth - horizontalBorders)
      );
      content.style.marginRight = `${scrollbar}px`;
      content.style.transform = `translateY(${-input.scrollTop}px)`;
    };
    follow();
    input.addEventListener("scroll", follow);
    // 输入框随内容增高、滚动条出现或消失，内容盒尺寸都会变。
    const observer = new ResizeObserver(follow);
    observer.observe(input);
    setMirrored(true);
    return () => {
      input.removeEventListener("scroll", follow);
      observer.disconnect();
    };
  }, [value]);
  return (
    <div ref={overlayRef} className="v3-voice-text-liaison-overlay" aria-hidden>
      <div ref={contentRef} className="v3-voice-text-liaison-content">
        {mirrored && <RichTextReadOnly value={value} />}
      </div>
    </div>
  );
}
