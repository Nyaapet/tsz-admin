import { useOnlineVoiceDraft } from "@tsz/voice-editor/online-draft";
import {
  useLexiconEditorTranslation,
  lexiconEditorMessageText,
  type LexiconEditorMessage,
  useLexiconEditorMessageState,
  createLexiconEditorMessage
} from "../i18n/editor";
import { speechAccentGroup, savedVoiceAudioAsset } from "@tsz/shared";
import { CancelledError } from "@tanstack/react-query";
import { ChevronDownIcon, Volume2Icon, RefreshCwIcon } from "lucide-react";
import { App, Popover, Tooltip } from "@tsz/ui/admin/overlays";
import { Button, Space, Tag, VoiceDisplayName } from "@tsz/ui/admin/display";
import { useVoiceTranslation } from "@/features/voices/i18n";
import type {
  AudioAssetV3,
  Dialect,
  RichTextV2,
  VoiceProfileV3,
  PhonemeLocaleV3
} from "@tsz/types";
import type { AdminDialectPreference } from "@tsz/shared";
import {
  normalizeSpeechLiaisons,
  retainResolvedAudio,
  voiceSettingAccent,
  voiceSettingFor,
  profileHasInheritance,
  withDefaultVoiceProfile
} from "@tsz/voice-editor/core";
import { queryClient } from "@/lib/queryClient";
import { useDialectPreference } from "@/features/settings/useDialectPreference";
import type {
  VoiceOption,
  VoicePreviewAdapter,
  VoicePreviewResult,
  VoiceSetting,
  VoiceRecommendationArea
} from "@tsz/voice-editor/types";
import {
  createContext,
  type ComponentProps,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { env } from "@/lib/env";
import { dialectLabel } from "../word-creation-v3/presentation";
import {
  adminVoicePreviewAdapter,
  voicePreviewIsMock
} from "../voice-editor/dataSource";

interface PreviewContextValue {
  claimPlayback: (stop: () => void) => void;
  releasePlayback: (stop: () => void) => void;
  enabled: boolean;
  readOnly: boolean;
  voices: VoiceOption[];
  voicesLoading: boolean;
  voicesError: string;
  voicesRequested: boolean;
  loadVoices: () => Promise<VoiceOption[]>;
  voiceResolutionRequested: boolean;
  requestVoiceResolution: () => void;
  /** 统一内容按管理员偏好挑发音人；在 Provider 里取一次，别让每个控件各自订阅。 */
  dialectPreference: AdminDialectPreference;
  adapter: VoicePreviewAdapter;
  resolutionScope: string;
  recommendationRefresh: number;
}

const PreviewContext = createContext<PreviewContextValue | null>(null);
const voiceCatalogQueryKey = ["admin-speech", "voices", "en"] as const;
export function cachedVoiceNames() {
  const voices =
    queryClient.getQueryData<VoiceOption[]>(voiceCatalogQueryKey) ?? [];
  return new Map(
    voices.map((voice) => [voice.id, voice.displayName || voice.label])
  );
}
const voiceCatalogConsumers = new Map<string, number>();

function isVoiceRequestCancelled(error: unknown) {
  return (
    error instanceof CancelledError ||
    (error instanceof Error && error.name === "AbortError")
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error && error.message.trim()
    ? error.message
    : createLexiconEditorMessage("panel_audition_request_failed_try_again");
}

export function PronunciationPreviewProvider({
  children,
  readOnly = false,
  loadVoicesOnMount = false,
  resolveVoicesOnMount = false
}: {
  children: ReactNode;
  readOnly?: boolean;
  /** 仅用于需要显式预热目录的宿主，默认保持按需加载。 */
  loadVoicesOnMount?: boolean;
  /** 仅用于兼容需要预先解析推荐音色的旧宿主，默认保持按需解析。 */
  resolveVoicesOnMount?: boolean;
}) {
  const activePlayback = useRef<(() => void) | null>(null);
  const claimPlayback = useCallback((stop: () => void) => {
    if (activePlayback.current !== stop) activePlayback.current?.();
    activePlayback.current = stop;
  }, []);
  const releasePlayback = useCallback((stop: () => void) => {
    if (activePlayback.current === stop) activePlayback.current = null;
  }, []);
  const enabled = env.VOICE_PREVIEW && !readOnly;
  const resolutionScope = useId();
  const [recommendationRefresh, setRecommendationRefresh] = useState(0);
  useEffect(() => {
    const refresh = () => setRecommendationRefresh((value) => value + 1);
    // 聚焦时编辑器也会重读分组。相同响应沿用 Query 的结构共享结果，无需二次解析。
    const groups = new WeakMap<object, unknown>();
    window.addEventListener("focus", refresh);
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type === "updated" &&
        event.action.type === "success" &&
        event.query.queryKey[0] === "admin-dubbing-groups-v3"
      ) {
        const data = event.query.state.data;
        if (groups.get(event.query) === data) return;
        groups.set(event.query, data);
        refresh();
      }
    });
    return () => {
      window.removeEventListener("focus", refresh);
      unsubscribe();
      queryClient.removeQueries({
        queryKey: ["pronunciation-preview", resolutionScope]
      });
    };
  }, [resolutionScope]);
  const { preference: dialectPreference } = useDialectPreference();
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [voicesLoading, setVoicesLoading] = useState(false);
  const [voicesError, setVoicesError] = useLexiconEditorMessageState("");
  const [voicesRequested, setVoicesRequested] = useState(false);
  const voicesRequestRef = useRef<Promise<VoiceOption[]> | null>(null);
  useLayoutEffect(() => {
    return () => {
      voicesRequestRef.current = null;
    };
  }, [enabled]);
  const [voiceResolutionRequested, setVoiceResolutionRequested] =
    useState(resolveVoicesOnMount);
  const requestVoiceResolution = useCallback(
    () => setVoiceResolutionRequested(true),
    []
  );

  useEffect(() => {
    if (resolveVoicesOnMount) setVoiceResolutionRequested(true);
  }, [resolveVoicesOnMount]);

  useEffect(() => {
    if (!enabled) return;
    const key = JSON.stringify(voiceCatalogQueryKey);
    voiceCatalogConsumers.set(key, (voiceCatalogConsumers.get(key) ?? 0) + 1);
    return () => {
      const next = (voiceCatalogConsumers.get(key) ?? 1) - 1;
      if (next > 0) {
        voiceCatalogConsumers.set(key, next);
        return;
      }
      voiceCatalogConsumers.delete(key);
      queryClient.removeQueries({
        queryKey: voiceCatalogQueryKey
      });
    };
  }, [enabled]);

  const loadVoices = useCallback(() => {
    if (!enabled) return Promise.resolve([] as VoiceOption[]);
    if (voicesRequestRef.current) return voicesRequestRef.current;
    setVoicesRequested(true);
    setVoicesLoading(true);
    setVoicesError("");
    const request = queryClient.fetchQuery({
      queryKey: voiceCatalogQueryKey,
      queryFn: ({ signal }) =>
        adminVoicePreviewAdapter.listVoices({ language: "en", signal }),
      staleTime: 10 * 60 * 1000,
      gcTime: 30 * 60 * 1000
    });
    voicesRequestRef.current = request;
    void request.then(
      (items) => {
        if (voicesRequestRef.current !== request) return;
        voicesRequestRef.current = null;
        setVoices(items);
        setVoicesLoading(false);
      },
      (error) => {
        if (voicesRequestRef.current !== request) return;
        voicesRequestRef.current = null;
        if (!isVoiceRequestCancelled(error))
          setVoicesError(errorMessage(error));
        setVoicesLoading(false);
        setVoicesRequested(false);
      }
    );
    return request;
  }, [enabled, setVoicesError]);

  useEffect(() => {
    if (enabled && loadVoicesOnMount && !voicesRequested && !voicesError)
      void loadVoices().catch(() => undefined);
  }, [enabled, loadVoices, loadVoicesOnMount, voicesRequested, voicesError]);

  useEffect(() => {
    if (enabled) return;
    voicesRequestRef.current = null;
    setVoices([]);
    setVoicesRequested(false);
    setVoicesLoading(false);
    setVoicesError("");
  }, [enabled, setVoicesError]);

  const value = useMemo(
    () => ({
      claimPlayback,
      releasePlayback,
      enabled,
      readOnly,
      voices,
      voicesLoading,
      voicesError,
      voicesRequested,
      loadVoices,
      voiceResolutionRequested,
      requestVoiceResolution,
      dialectPreference,
      adapter: adminVoicePreviewAdapter,
      resolutionScope,
      recommendationRefresh
    }),
    [
      claimPlayback,
      releasePlayback,
      dialectPreference,
      enabled,
      readOnly,
      voices,
      voicesError,
      voicesLoading,
      voicesRequested,
      loadVoices,
      voiceResolutionRequested,
      requestVoiceResolution,
      resolutionScope,
      recommendationRefresh
    ]
  );
  return (
    <PreviewContext.Provider value={value}>{children}</PreviewContext.Provider>
  );
}

function localeForDialect(
  dialect: Dialect,
  preference: AdminDialectPreference
): PhonemeLocaleV3 | undefined {
  // 统一内容没有自己的方言，按管理员偏好挑发音人（需求：试听也按偏好选发音人）。
  if (dialect === "common") return preference === "uk" ? "en-GB" : "en-US";
  if (dialect === "uk") return "en-GB";
  if (dialect === "us") return "en-US";
  return undefined;
}

function voiceForSetting(
  setting: VoiceSetting,
  voices: VoiceOption[]
): VoiceOption | undefined {
  return voices.find((voice) => voice.id === setting.voice_id);
}

function voiceForDialect(
  voices: VoiceOption[],
  dialect: Dialect,
  preference: AdminDialectPreference
): VoiceOption | undefined {
  const locale = localeForDialect(dialect, preference);
  // 扩大供应商目录后仍优先沿用已有默认发音人，缺席时再按目录顺序回退。
  const preferredIds =
    locale === "en-GB"
      ? ["en-gb-sonia", "en-gb-sonianeural"]
      : ["en-us-aria", "en-us-arianeural"];
  const matched = locale
    ? (voices.find(
        (voice) => voice.locale === locale && preferredIds.includes(voice.id)
      ) ?? voices.find((voice) => voice.locale === locale))
    : undefined;
  // Common content also resolves to an explicit locale; never cross accents to keep playback enabled.
  return matched;
}

/**
 * 当前页面缺少哪一侧发音人的常驻说明。
 *
 * 目录里没有匹配 locale 的 voice 时「获取语音」只会禁用，原因过去只挂在悬停
 * Tooltip 上，用户不悬停就看不到；这里给页面一句可直接读到的说明。
 */
export function usePronunciationVoiceNotice(
  dialects: readonly Dialect[]
): { kind: "load-error" | "missing"; title: string } | undefined {
  const { t } = useLexiconEditorTranslation();
  const context = useContext(PreviewContext);
  if (!context?.enabled || context.voicesLoading) return undefined;
  if (context.voicesError)
    return { kind: "load-error", title: context.voicesError };
  if (!context.voicesRequested) return undefined;
  const preference = context.dialectPreference;
  const missing = dialects.filter(
    (dialect) => !voiceForDialect(context.voices, dialect, preference)
  );
  if (missing.length === 0) return undefined;
  if (context.voices.length === 0)
    return { kind: "missing", title: t("panel_no_speakers_available") };
  const labels = missing
    .map((dialect) =>
      t("panel_label_6", {
        p0: dialectLabel(dialect, t),
        p1: localeForDialect(dialect, preference) ?? t("panel_english_2")
      })
    )
    .join("、");
  return {
    kind: "missing",
    title: t(
      "panel_no_speakers_available_for_get_audio_is_disabled_for_these_accents",
      { p0: labels }
    )
  };
}

export function resolvePronunciationPreviewVoice(
  voices: VoiceOption[],
  dialect: Dialect,
  preference: AdminDialectPreference,
  profile?: VoiceProfileV3
) {
  const locale = localeForDialect(dialect, preference);
  const settings = profile?.voices.filter((setting) => setting.enabled) ?? [];
  const voice = settings.length
    ? settings
        .map((setting) => voices.find((row) => row.id === setting.voice_id))
        .find(
          (row) =>
            row &&
            speechAccentGroup(row.locale, row.accent) ===
              speechAccentGroup(locale)
        )
    : profile?.dubbing
      ? undefined
      : voiceForDialect(voices, dialect, preference);
  return {
    voice,
    rate:
      (voice
        ? voiceSettingFor(profile?.voices ?? [], voice.id)?.rate_percent
        : undefined) ?? 0,
    isDefault: settings.length === 0
  };
}

function useResolvedPreviewProfile(
  context: PreviewContextValue,
  profile: VoiceProfileV3 | undefined,
  content: RichTextV2,
  dialect: Dialect,
  adapter = context.adapter,
  recommendationArea?: VoiceRecommendationArea,
  resolveRequested = context.voiceResolutionRequested
) {
  const { t } = useLexiconEditorTranslation();
  profile = recommendationArea
    ? withDefaultVoiceProfile(profile, recommendationArea)
    : profile;
  content = normalizeSpeechLiaisons(content);
  const locale = localeForDialect(dialect, context.dialectPreference);
  // 刷新只改变请求批次。同一内容的音色、语速、音量在新结果返回前继续显示。
  const key = JSON.stringify([
    profile,
    content,
    locale,
    adapter.audioSourceKey
  ]);
  const refresh = profileHasInheritance(profile, locale)
    ? context.recommendationRefresh
    : 0;
  const inputRef = useRef({ profile, content, locale, adapter });
  inputRef.current = { profile, content, locale, adapter };
  const [resolved, setResolved] = useState<{
    key: string;
    voices: VoiceSetting[];
    error?: string | LexiconEditorMessage;
  }>();
  const [resolveAttempt, setResolveAttempt] = useState(0);
  useEffect(() => {
    const { profile, content, locale, adapter } = inputRef.current;
    if (
      !context.enabled ||
      !resolveRequested ||
      !profile?.dubbing ||
      !adapter.resolveVoices ||
      !content.text.trim()
    )
      return;
    const controller = new AbortController();
    void queryClient
      .fetchQuery({
        queryKey: [
          "pronunciation-preview",
          context.resolutionScope,
          key,
          refresh
        ],
        queryFn: ({ signal }) =>
          adapter.resolveVoices!(
            { profile, content, accent: locale === "en-GB" ? "gb" : "us" },
            { signal }
          ),
        staleTime: 5 * 60 * 1000,
        gcTime: 30 * 60 * 1000,
        retry: false
      })
      .then(({ voices }) => {
        if (!controller.signal.aborted) setResolved({ key, voices });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (isVoiceRequestCancelled(error)) {
          setResolveAttempt((attempt) => attempt + 1);
          return;
        }
        setResolved({ key, voices: [], error: errorMessage(error) });
      });
    return () => controller.abort();
  }, [
    key,
    refresh,
    context.enabled,
    context.resolutionScope,
    resolveRequested,
    resolveAttempt
  ]);
  if (!profile?.dubbing) return { profile, pending: false, error: undefined };
  if (!adapter.resolveVoices)
    return {
      profile: { ...profile, voices: [] },
      pending: false,
      error: t(
        "panel_this_environment_does_not_support_resolving_recommended_voices_yet"
      )
    };
  return {
    profile: {
      ...profile,
      voices: retainResolvedAudio(
        resolved?.key === key ? resolved.voices : [],
        profile.voices
      )
    },
    pending: resolveRequested && !!content.text.trim() && resolved?.key !== key,
    error:
      resolved?.key === key
        ? lexiconEditorMessageText(resolved.error, t)
        : undefined
  };
}

export function PronunciationPreviewVoiceSummary({
  dialect,
  voiceProfile,
  pronunciationId,
  content,
  recommendationArea,
  column = "voice"
}: {
  dialect: Dialect;
  voiceProfile?: VoiceProfileV3;
  pronunciationId?: string;
  content?: RichTextV2;
  recommendationArea?: VoiceRecommendationArea;
  column?: "voice" | "rate" | "volume";
}) {
  const { t } = useLexiconEditorTranslation();
  const context = useContext(PreviewContext);
  if (!context) throw new Error("PronunciationPreviewProvider is required");
  const resolved = useResolvedPreviewProfile(
    context,
    voiceProfile,
    content ?? { version: 2, text: "", annotations: [] },
    dialect,
    context.adapter,
    context.readOnly ? undefined : recommendationArea
  );
  const { voice, rate, isDefault } = resolvePronunciationPreviewVoice(
    context.voices,
    dialect,
    context.dialectPreference,
    resolved.profile
  );
  const enabled = resolved.profile?.voices.filter((row) => row.enabled) ?? [];
  if (column === "rate")
    return (
      <span data-has-voice={Boolean(voice)}>
        {voice ? `${(1 + rate / 100).toFixed(2)}×` : "—"}
      </span>
    );
  if (column === "volume") {
    const setting = voice
      ? voiceSettingFor(resolved.profile?.voices ?? [], voice.id)
      : undefined;
    return (
      <span data-has-voice={Boolean(voice)}>
        {voice ? `${setting?.volume_percent ?? 100}%` : "—"}
      </span>
    );
  }
  const summary = (
    <span
      className="word-pronunciation-voice-label"
      data-has-voice={Boolean(voice)}
      role={context.voicesLoading || resolved.pending ? "status" : undefined}
      aria-label={
        context.voicesLoading || resolved.pending
          ? t("panel_loading_voices")
          : undefined
      }
    >
      {context.voicesLoading || resolved.pending ? (
        "—"
      ) : voice ? (
        <InlineVoiceName
          displayName={
            voice.displayName ?? voice.label.replace(` · ${voice.locale}`, "")
          }
          gender={voice.gender}
          title={t("panel_label_7", {
            p0: isDefault ? t("panel_default") : "",
            p1: voice.label
          })}
        />
      ) : (
        resolved.error ||
        context.voicesError ||
        t("panel_no_voices_available_for_this_accent")
      )}
    </span>
  );
  if (enabled.length <= 1) return summary;
  return (
    <Popover
      trigger="click"
      classNames={{ root: "word-pronunciation-voice-popover" }}
      title={
        <div className="word-pronunciation-voice-heading">
          <span>{t("panel_enabled_voices")}</span>
          <span className="word-pronunciation-voice-count">
            {enabled.length}
          </span>
        </div>
      }
      destroyOnHidden
      content={
        <ul
          className="word-pronunciation-voice-list"
          aria-label={t("panel_enabled_voices")}
        >
          {enabled.map((setting) => {
            const option = context.voices.find(
              (row) => row.id === setting.voice_id
            );
            const name =
              option?.displayName ??
              option?.label.replace(` · ${option.locale}`, "") ??
              setting.voice_id;
            return (
              <li
                className="word-pronunciation-voice-row"
                key={setting.version_id ?? setting.voice_id}
              >
                <div className="word-pronunciation-voice-info">
                  <InlineVoiceName displayName={name} gender={option?.gender} />
                  <span className="word-pronunciation-voice-locale">
                    {option?.locale ?? t("panel_unavailable")}
                  </span>
                </div>
                <span
                  className="word-pronunciation-voice-rate"
                  title={t("panel_rate")}
                >
                  {(1 + setting.rate_percent / 100).toFixed(2)}×
                </span>
                <span
                  className="word-pronunciation-voice-volume"
                  title={t("panel_volume")}
                >
                  {setting.volume_percent ?? 100}%
                </span>
                {pronunciationId && (
                  <div className="word-pronunciation-voice-controls">
                    <PronunciationPreviewControls
                      pronunciationId={pronunciationId}
                      dialect={dialect}
                      content={content}
                      voiceProfile={{ voices: [setting] }}
                      disabled={!content}
                      disabledReason={t(
                        "panel_enter_synthesis_input_for_this_accent_first"
                      )}
                      ariaLabelPrefix={option?.label ?? setting.voice_id}
                      compact
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      }
    >
      <Button
        type="text"
        size="small"
        className="word-pronunciation-voice-summary"
        aria-label={t("panel_view_all_voices", {
          p0:
            dialect === "uk"
              ? t("panel_british")
              : dialect === "us"
                ? t("panel_american")
                : t("panel_common"),
          p1: enabled.length
        })}
      >
        {summary}
        <ChevronDownIcon />
      </Button>
    </Popover>
  );
}

/** 目录加载完成前仍按已保存的 locale 归属展示，不让已配置的声音暂时消失。 */
export function pronunciationVoiceRows(
  profile: VoiceProfileV3 | undefined,
  voices: VoiceOption[],
  dialect: Dialect,
  preference: AdminDialectPreference
): VoiceSetting[] {
  const locale = localeForDialect(dialect, preference);
  const rows =
    profile?.voices.filter(
      (setting) =>
        setting.enabled &&
        (!locale ||
          voiceSettingAccent(setting, voices) === speechAccentGroup(locale))
    ) ?? [];
  if (rows.length || !voicePreviewIsMock || !profile?.dubbing || !locale)
    return rows;

  const matched = voiceForDialect(voices, dialect, preference);
  if (!matched) return [];
  const stored = profile.voices.find(
    (setting) => setting.voice_id === matched.id
  );
  if (stored) return [];
  return [
    {
      voice_id: matched.id,
      enabled: true,
      rate_percent: matched.defaultSettings?.rate_percent ?? 0,
      ...(matched.defaultSettings?.pitch_semitones !== undefined
        ? { pitch_semitones: matched.defaultSettings.pitch_semitones }
        : {}),
      ...(matched.defaultSettings?.volume_percent !== undefined
        ? { volume_percent: matched.defaultSettings.volume_percent }
        : {}),
      locale: matched.locale as PhonemeLocaleV3
    }
  ];
}

export function PronunciationPreviewVoiceList({
  dialect,
  voiceProfile,
  content,
  recommendationArea,
  source,
  audioAssets,
  audioAssetId,
  column = "voice",
  layout = "table",
  requestSharedResolution = true,
  trackId,
  playing,
  onPlaying,
  locateLabel,
  onLocate,
  playback
}: {
  dialect: Dialect;
  voiceProfile?: VoiceProfileV3;
  content?: RichTextV2;
  recommendationArea?: VoiceRecommendationArea;
  source?: string;
  audioAssets?: readonly AudioAssetV3[] | null;
  audioAssetId?: string;
  column?: "voice" | "rate" | "volume";
  layout?: "table" | "media";
  requestSharedResolution?: boolean;
  trackId?: string;
  playing?: string;
  onPlaying?: (key: string, active: boolean) => void;
  locateLabel?: string;
  onLocate?: () => void;
  playback?: { pronunciationId: string; label: string };
}) {
  const { t } = useLexiconEditorTranslation();
  const context = useContext(PreviewContext);
  if (!context) throw new Error("PronunciationPreviewProvider is required");
  const {
    enabled,
    loadVoices,
    voicesRequested,
    requestVoiceResolution,
    voiceResolutionRequested
  } = context;
  const shouldLoadSettings =
    enabled && source !== "upload" && source !== "none";
  const needsCatalog =
    shouldLoadSettings && !voicesRequested && !context.voicesError;
  useEffect(() => {
    if (
      shouldLoadSettings &&
      requestSharedResolution &&
      !voiceResolutionRequested
    ) {
      requestVoiceResolution();
    }
    if (needsCatalog) void loadVoices().catch(() => undefined);
  }, [
    loadVoices,
    needsCatalog,
    requestSharedResolution,
    requestVoiceResolution,
    shouldLoadSettings,
    voiceResolutionRequested
  ]);
  const resolved = useResolvedPreviewProfile(
    context,
    voiceProfile,
    content ?? { version: 2, text: "", annotations: [] },
    dialect,
    context.adapter,
    recommendationArea,
    shouldLoadSettings && (!requestSharedResolution || voiceResolutionRequested)
  );
  // 本侧独立配音可以直接展示草稿值。未完成解析前仍禁用试听，不借用其他口音或旧内容。
  const onlineDraft = useOnlineVoiceDraft();
  const storedProfile =
    shouldLoadSettings &&
    voiceProfile?.dubbing &&
    (!content?.text.trim() || (onlineDraft && resolved.pending)) &&
    !profileHasInheritance(
      voiceProfile,
      localeForDialect(dialect, context.dialectPreference)
    )
      ? { voices: voiceProfile.voices }
      : undefined;
  const displayProfile =
    storedProfile ??
    (!shouldLoadSettings
      ? voiceProfile
      : resolved.error && !voicePreviewIsMock
        ? {
            voices:
              voiceProfile?.voices.filter(
                (setting) => setting.audio_asset_id
              ) ?? []
          }
        : resolved.profile);
  const rows = pronunciationVoiceRows(
    displayProfile,
    context.voices,
    dialect,
    context.dialectPreference
  );
  if (source === "none")
    return (
      <span className="v3-voice-inline-status">
        {column === "voice" ? t("creation_no_pronunciation_audio") : "—"}
      </span>
    );
  // Older drafts can have an uploaded asset alongside their voice settings.
  // Assets owned by a specific setting are rendered only on that setting's row.
  const recordingId =
    source === "upload" ||
    (!source &&
      !voiceProfile?.voices.some(
        (setting) => setting.audio_asset_id === audioAssetId
      ))
      ? audioAssetId
      : undefined;
  const recording = audioAssets?.find((asset) => asset.id === recordingId);
  const recordingLabel = t("creation_uploaded_source");
  if (source === "upload" && !recordingId)
    return (
      <span className="v3-voice-inline-status">
        {column === "voice" ? recordingLabel : "—"}
      </span>
    );
  const voiceName = (name: string, children: ReactNode) =>
    onLocate && playback ? (
      <Tooltip title={name}>
        <Button
          type="text"
          size="small"
          className="forms-voice-link"
          aria-label={t("forms_locate", {
            label: [locateLabel, playback.label, name]
              .filter(Boolean)
              .join(" · ")
          })}
          onClick={onLocate}
        >
          {children}
        </Button>
      </Tooltip>
    ) : (
      children
    );
  const recordingKey = trackId + ":" + recordingId;
  const recordingRow = recordingId && (
    <li
      className="v3-voice-inline-row"
      data-playing={playing === recordingKey || undefined}
      title={recording?.original_name}
    >
      {column === "voice" ? (
        <>
          {playback && (
            <PronunciationPreviewControls
              pronunciationId={playback.pronunciationId}
              playbackKey={recordingKey}
              onPlaying={onPlaying}
              dialect={dialect}
              audioAssetId={recordingId}
              assetOnly
              ariaLabelPrefix={`${playback.label} · ${recording?.original_name ?? recordingLabel}`}
              size="small"
              playbackOnly
            />
          )}
          {voiceName(
            recordingLabel,
            <InlineVoiceName
              displayName={recordingLabel}
              gender={recording?.gender}
              secondary={recording?.original_name}
            />
          )}
        </>
      ) : (
        <span className="v3-voice-inline-number">—</span>
      )}
    </li>
  );
  const settingsLoading =
    needsCatalog ||
    context.voicesLoading ||
    (resolved.pending && !(storedProfile && rows.length));
  if (!recordingId && settingsLoading)
    return (
      <span
        className="v3-voice-inline-status"
        role="status"
        aria-label={t("panel_loading_voices")}
      >
        —
      </span>
    );
  if (
    !recordingId &&
    !rows.length &&
    trackId &&
    column !== "voice" &&
    !resolved.error &&
    !context.voicesError
  )
    return <span className="v3-voice-inline-status">—</span>;
  if (!recordingId && !rows.length)
    return (
      <span className="v3-voice-inline-status">
        {resolved.error ||
          context.voicesError ||
          t("panel_no_voices_available_for_this_accent")}
        {playback && context.voicesError && (
          <Button
            type="link"
            size="small"
            onClick={() => void loadVoices().catch(() => undefined)}
          >
            {t("retry")}
          </Button>
        )}
      </span>
    );
  return (
    <ul
      className={`v3-voice-inline-list${layout === "media" ? " is-media" : ""}`}
      aria-label={
        source === "upload" ? recordingLabel : t("panel_enabled_voices")
      }
    >
      {recordingRow}
      {source !== "upload" &&
        !settingsLoading &&
        rows.map((setting) => {
          const voice = voiceForSetting(setting, context.voices);
          const playbackKey =
            trackId + ":" + (setting.version_id ?? setting.voice_id);
          const displayName =
            voice?.displayName ??
            voice?.label ??
            setting.version_name ??
            setting.voice_id;
          return (
            <li
              className="v3-voice-inline-row"
              key={setting.version_id ?? setting.voice_id}
              data-playing={playing === playbackKey || undefined}
            >
              {column === "voice" ? (
                <>
                  {playback && (
                    <PronunciationPreviewControls
                      pronunciationId={playback.pronunciationId}
                      playbackKey={playbackKey}
                      onPlaying={onPlaying}
                      dialect={dialect}
                      content={content}
                      voiceSetting={setting}
                      disabled={!!storedProfile || (!!source && !content)}
                      disabledReason={t(
                        resolved.pending
                          ? "panel_loading_voices"
                          : "synthesis_source_required"
                      )}
                      ariaLabelPrefix={`${playback.label} · ${setting.version_name ?? displayName}`}
                      size="small"
                      playbackOnly
                    />
                  )}
                  {voiceName(
                    displayName,
                    <InlineVoiceName
                      displayName={
                        onLocate && displayName.includes(":")
                          ? displayName.split(":")[0]!
                          : voice
                            ? displayName.replace(` · ${voice.locale}`, "")
                            : displayName
                      }
                      gender={voice?.gender}
                    />
                  )}
                </>
              ) : column === "rate" ? (
                <span
                  className="v3-voice-inline-number"
                  title={t("panel_rate")}
                >
                  {(1 + setting.rate_percent / 100).toFixed(2)}×
                </span>
              ) : (
                <span
                  className="v3-voice-inline-number"
                  title={t("panel_volume")}
                >
                  {setting.volume_percent ?? 100}%
                </span>
              )}
            </li>
          );
        })}
    </ul>
  );
}

function InlineVoiceName({
  displayName,
  gender,
  secondary,
  title
}: {
  displayName: string;
  gender?: "female" | "male" | "neutral";
  secondary?: string;
  title?: string;
}) {
  const { t } = useVoiceTranslation();
  return (
    <VoiceDisplayName
      displayName={displayName}
      gender={gender}
      genderLabel={t(gender === "female" ? "female_voice" : "male_voice")}
      secondary={secondary}
      title={title}
    />
  );
}

export function PronunciationPreviewControls({
  pronunciationId,
  previewAdapter,
  spelling,
  content,
  voiceProfile,
  voiceSetting,
  recommendationArea,
  playbackOnly = false,
  playbackKey,
  onPlaying,
  assetOnly: assetOnlyProp = false,
  audioAssetId,
  audioAssets,
  dialect,
  ariaLabelPrefix,
  disabled = false,
  disabledReason,
  compact = false,
  size,
  audioFactory = (src) => new Audio(src),
  children
}: {
  pronunciationId: string;
  previewAdapter?: VoicePreviewAdapter;
  spelling?: string;
  content?: RichTextV2;
  voiceProfile?: VoiceProfileV3;
  voiceSetting?: VoiceSetting;
  recommendationArea?: VoiceRecommendationArea;
  playbackOnly?: boolean;
  playbackKey?: string;
  onPlaying?: (key: string, active: boolean) => void;
  assetOnly?: boolean;
  audioAssetId?: string;
  audioAssets?: readonly AudioAssetV3[] | null;
  dialect: Dialect;
  ariaLabelPrefix?: string;
  disabled?: boolean;
  disabledReason?: string;
  compact?: boolean;
  size?: ComponentProps<typeof Button>["size"];
  audioFactory?: (src: string) => HTMLAudioElement;
  children?: ReactNode;
}) {
  const { t } = useLexiconEditorTranslation();
  const context = useContext(PreviewContext);
  if (!context) throw new Error("PronunciationPreviewProvider is required");
  const targetLocale = localeForDialect(dialect, context.dialectPreference);
  const onlineDraft =
    useOnlineVoiceDraft() && !context.readOnly && !assetOnlyProp;
  const selectedAssetId = onlineDraft
    ? undefined
    : (audioAssetId ??
      voiceSetting?.audio_asset_id ??
      audioAssets?.find(
        (asset) =>
          asset.is_default &&
          speechAccentGroup(asset.locale) === speechAccentGroup(targetLocale)
      )?.id);
  // 旧释义的语法标注可能让合成漏词。纠正前只允许播放既有录音。
  const assetOnly =
    assetOnlyProp ||
    context.readOnly ||
    !!selectedAssetId ||
    (recommendationArea === "meaning" &&
      content?.annotations.some((mark) => mark.type === "emphasis"));
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const [resolveRequested, setResolveRequested] = useState(false);
  const [result, setResult] = useState<VoicePreviewResult>();
  const [status, setStatus] = useLexiconEditorMessageState("");
  const abortRef = useRef<AbortController | null>(null);
  const generationRef = useRef<symbol | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const reportPlaying = useRef(onPlaying);
  useLayoutEffect(() => {
    reportPlaying.current = onPlaying;
  }, [onPlaying]);
  const markPlaying = useCallback(
    (active: boolean) => {
      if (playbackKey) reportPlaying.current?.(playbackKey, active);
    },
    [playbackKey]
  );
  const resultRef = useRef<VoicePreviewResult | null>(null);
  const expiryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingGenerateRef = useRef<
    { key: string; waitingFor: "resolution" | "catalog" } | undefined
  >(undefined);
  const generateRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const previewContent = useMemo<RichTextV2>(
    () =>
      content
        ? normalizeSpeechLiaisons(content)
        : { version: 2, text: spelling ?? "", annotations: [] },
    [content, spelling]
  );
  const playbackProfile = useMemo(
    () =>
      assetOnly && voiceProfile
        ? { voices: voiceProfile.voices }
        : voiceProfile,
    [assetOnly, voiceProfile]
  );
  const resolved = useResolvedPreviewProfile(
    context,
    playbackProfile,
    previewContent,
    dialect,
    previewAdapter ?? context.adapter,
    assetOnly ? undefined : recommendationArea,
    resolveRequested || context.voiceResolutionRequested
  );
  const canResolveVoiceOnDemand =
    !assetOnly &&
    resolved.profile?.dubbing &&
    (previewAdapter ?? context.adapter).resolveVoices &&
    !resolveRequested &&
    !context.voiceResolutionRequested;
  const enabledSettings =
    resolved.profile?.voices.filter((setting) => setting.enabled) ?? [];
  const voice = voiceSetting
    ? voiceForSetting(voiceSetting, context.voices)
    : resolvePronunciationPreviewVoice(
        context.voices,
        dialect,
        context.dialectPreference,
        resolved.profile
      ).voice;
  const selectedSetting =
    voiceSetting ??
    (voice
      ? voiceSettingFor(resolved.profile?.voices ?? [], voice.id)
      : resolved.profile?.voices.find(
          (setting) =>
            setting.enabled &&
            (!setting.locale ||
              speechAccentGroup(setting.locale) ===
                speechAccentGroup(targetLocale))
        ));
  const savedAssetId = onlineDraft
    ? undefined
    : (selectedAssetId ??
      (assetOnly
        ? savedVoiceAudioAsset(playbackProfile, targetLocale)
        : selectedSetting?.audio_asset_id));
  const canReadSavedAudio =
    !!savedAssetId && !!(previewAdapter ?? context.adapter).resolveAudio;
  // 音色就绪会更新播放状态，但只有用户请求的内容变化才取消等待。
  const requestKey = JSON.stringify([
    pronunciationId,
    previewContent,
    targetLocale,
    voiceProfile,
    voiceSetting,
    selectedAssetId,
    assetOnly,
    playbackOnly,
    recommendationArea,
    previewAdapter?.audioSourceKey
  ]);
  const contentKey = JSON.stringify(
    assetOnly
      ? [savedAssetId, targetLocale]
      : [
          previewContent,
          targetLocale,
          voice?.id,
          selectedSetting?.rate_percent ?? 0,
          selectedSetting?.pitch_semitones ?? 0,
          selectedSetting?.volume_percent ?? 100,
          selectedSetting?.style ?? "",
          selectedSetting?.style_degree,
          selectedSetting?.role,
          selectedSetting?.output_format,
          selectedSetting?.audio_asset_id,
          audioAssetId,
          playbackOnly,
          voiceProfile?.dubbing,
          resolved.pending
        ]
  );
  const text = previewContent.text.trim();
  const playLabel = ariaLabelPrefix
    ? t("panel_play_audio", { p0: ariaLabelPrefix })
    : t("panel_play_audio_2");
  const generateLabel = ariaLabelPrefix
    ? t("panel_get_audio", { p0: ariaLabelPrefix })
    : t("panel_get_audio_2");

  const clearExpiry = useCallback(() => {
    if (expiryTimerRef.current) clearTimeout(expiryTimerRef.current);
    expiryTimerRef.current = null;
  }, []);

  const discardResult = useCallback(() => {
    clearExpiry();
    if (audioRef.current) markPlaying(false);
    audioRef.current?.pause();
    audioRef.current = null;
    resultRef.current?.dispose?.();
    resultRef.current = null;
    setResult(undefined);
  }, [clearExpiry, markPlaying]);

  const cleanup = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    discardResult();
  }, [discardResult]);

  const stopPlayback = useCallback(() => {
    pendingGenerateRef.current = undefined;
    generationRef.current = null;
    cleanup();
    setBusy(false);
    setStatus("");
  }, [cleanup, setStatus]);
  const { claimPlayback, releasePlayback } = context;

  useLayoutEffect(() => {
    generationRef.current = null;
    cleanup();
    setBusy(false);
    setStatus("");
  }, [
    cleanup,
    contentKey,
    pronunciationId,
    disabled,
    previewAdapter,
    setStatus
  ]);

  useEffect(
    () => () => {
      generationRef.current = null;
      cleanup();
      releasePlayback(stopPlayback);
    },
    [cleanup, releasePlayback, stopPlayback]
  );

  const attachAudio = useCallback(
    (preview: VoicePreviewResult): HTMLAudioElement => {
      audioRef.current?.pause();
      const audio = audioFactory(preview.audioUrl);
      audioRef.current = audio;
      if (playbackKey) {
        audio.addEventListener("playing", () => {
          if (audioRef.current === audio) markPlaying(true);
        });
        audio.addEventListener("pause", () => {
          if (audioRef.current === audio) markPlaying(false);
        });
      }
      audio.addEventListener(
        "error",
        () => {
          if (audioRef.current !== audio) return;
          discardResult();
          const error = savedAssetId
            ? t("panel_could_not_read_final_audio_try_again")
            : t("panel_could_not_load_audition_audio_generate_it_again");
          setStatus(error);
          void message.error(error);
        },
        { once: true }
      );
      audio.addEventListener(
        "ended",
        () => {
          if (audioRef.current === audio) markPlaying(false);
          if (audioRef.current === audio)
            setStatus(
              savedAssetId
                ? createLexiconEditorMessage("panel_final_audio_ready")
                : createLexiconEditorMessage("panel_audition_generated")
            );
        },
        { once: true }
      );
      return audio;
    },
    [
      audioFactory,
      discardResult,
      message,
      savedAssetId,
      setStatus,
      t,
      markPlaying,
      playbackKey
    ]
  );

  const generate = async () => {
    const adapter = previewAdapter ?? context.adapter;
    const assetId = savedAssetId;
    if (
      disabled ||
      busy ||
      generationRef.current ||
      abortRef.current ||
      (assetOnly
        ? !assetId || !adapter.resolveAudio
        : !context.enabled || context.voicesLoading || !text)
    )
      return;
    claimPlayback(stopPlayback);
    if (canResolveVoiceOnDemand) {
      pendingGenerateRef.current = {
        key: requestKey,
        waitingFor: "resolution"
      };
      setResolveRequested(true);
      context.requestVoiceResolution();
      return;
    }
    if (!assetOnly && resolved.pending) {
      pendingGenerateRef.current = {
        key: requestKey,
        waitingFor: "resolution"
      };
      return;
    }
    if (!assetOnly && !voice) {
      if (!context.voicesRequested) {
        pendingGenerateRef.current = { key: requestKey, waitingFor: "catalog" };
        void context.loadVoices().catch(() => undefined);
      }
      return;
    }
    if (
      !assetOnly &&
      voice &&
      previewContent.annotations.some((mark) => mark.type === "phoneme") &&
      voice.locale !== targetLocale
    ) {
      setStatus(
        createLexiconEditorMessage(
          "panel_specified_phonemes_require_an_exact_regional_match_select_the_matching_voic"
        )
      );
      return;
    }
    const generation = Symbol("pronunciation-preview-generation");
    generationRef.current = generation;
    cleanup();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setStatus(
      assetId
        ? createLexiconEditorMessage("panel_loading_final_audio")
        : createLexiconEditorMessage("panel_generating_audition")
    );
    try {
      let preview: VoicePreviewResult;
      if (assetId && adapter.resolveAudio) {
        preview = await adapter.resolveAudio(assetId, {
          signal: controller.signal
        });
      } else {
        if (assetOnly || !voice) return;
        preview = await adapter.synthesize(
          {
            language: "en",
            content: previewContent,
            voiceId: voice.id,
            ratePercent: selectedSetting?.rate_percent ?? 0,
            ...(selectedSetting?.output_format
              ? { outputFormat: selectedSetting.output_format }
              : {}),
            ...(selectedSetting?.pitch_semitones !== undefined
              ? { pitchSemitones: selectedSetting.pitch_semitones }
              : {}),
            ...(selectedSetting?.volume_percent !== undefined
              ? { volumePercent: selectedSetting.volume_percent }
              : {}),
            ...(selectedSetting?.style ? { style: selectedSetting.style } : {}),
            ...(selectedSetting?.style_degree !== undefined
              ? { styleDegree: selectedSetting.style_degree }
              : {}),
            ...(selectedSetting?.role !== undefined
              ? { role: selectedSetting.role }
              : {})
          },
          { signal: controller.signal }
        );
      }
      if (controller.signal.aborted) {
        preview.dispose?.();
        return;
      }
      resultRef.current = preview;
      setResult(preview);
      const expiresIn = Date.parse(preview.expiresAt) - Date.now();
      const expire = () => {
        discardResult();
        setStatus(
          assetId
            ? createLexiconEditorMessage(
                "panel_the_audio_url_expired_play_it_again"
              )
            : createLexiconEditorMessage(
                "panel_the_audition_expired_generate_it_again"
              )
        );
      };
      if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
        expire();
        return;
      }
      expiryTimerRef.current = setTimeout(expire, expiresIn);

      const audio = attachAudio(preview);
      try {
        await audio.play();
        if (audioRef.current === audio) {
          setStatus(
            assetId
              ? createLexiconEditorMessage("panel_playing_final_audio")
              : preview.cached
                ? createLexiconEditorMessage("panel_playing_cached")
                : createLexiconEditorMessage("panel_playing_new_synthesis")
          );
        }
      } catch {
        if (audioRef.current === audio) {
          setStatus(
            createLexiconEditorMessage(
              "panel_the_browser_blocked_autoplay_click_play_audio"
            )
          );
        }
      }
    } catch (error) {
      if (!controller.signal.aborted && !isVoiceRequestCancelled(error)) {
        const nextStatus = errorMessage(error);
        setStatus(nextStatus);
        void message.error(lexiconEditorMessageText(nextStatus, t));
      }
    } finally {
      if (generationRef.current === generation) {
        generationRef.current = null;
      }
      if (abortRef.current === controller) {
        abortRef.current = null;
        setBusy(false);
      }
    }
  };

  generateRef.current = generate;
  useEffect(() => {
    const pending = pendingGenerateRef.current;
    if (!pending) return;
    if (disabled || pending.key !== requestKey) {
      pendingGenerateRef.current = undefined;
      return;
    }
    if (context.voicesLoading || resolved.pending) return;
    pendingGenerateRef.current = undefined;
    if (pending.waitingFor === "catalog" && context.voicesError) return;
    void generateRef.current();
  }, [
    context.voiceResolutionRequested,
    context.voicesLoading,
    context.voicesRequested,
    context.voicesError,
    disabled,
    requestKey,
    resolveRequested,
    resolved.pending
  ]);

  const replay = async () => {
    if (disabled || (!assetOnly && !context.enabled) || !result) return;
    claimPlayback(stopPlayback);
    const audio = attachAudio(result);
    try {
      await audio.play();
      if (audioRef.current === audio)
        setStatus(
          savedAssetId
            ? createLexiconEditorMessage("panel_playing_final_audio")
            : createLexiconEditorMessage("panel_playing")
        );
    } catch {
      if (audioRef.current === audio) {
        setStatus(
          createLexiconEditorMessage(
            "panel_playback_failed_check_browser_audio_permissions_and_retry"
          )
        );
        void message.error(
          t("panel_playback_failed_check_browser_audio_permissions_and_retry")
        );
      }
    }
  };

  const unavailableReason = !context.enabled
    ? t("panel_voice_auditions_are_disabled")
    : context.voicesLoading || resolved.pending
      ? t("panel_loading_speakers")
      : !context.voicesRequested || canResolveVoiceOnDemand
        ? context.voicesError || t("panel_get_audio_2")
        : resolved.error
          ? resolved.error
          : context.voicesError
            ? context.voicesError
            : !text
              ? content
                ? t("panel_enter_the_dictionary_transcription_first")
                : t("panel_enter_the_form_spelling_first")
              : !voice
                ? enabledSettings.length
                  ? t(
                      "panel_the_selected_voice_does_not_match_select_a_matching_voice_in_pronunciation",
                      { p0: targetLocale ?? t("panel_current_accent") }
                    )
                  : t("panel_no_speakers_available_for", {
                      p0: targetLocale ?? t("panel_english_2")
                    })
                : t("panel_get_audio_2");

  const controls = (
    <>
      {
        <Tooltip
          title={
            (disabled ? disabledReason : undefined) ||
            status ||
            (result || canReadSavedAudio
              ? t("panel_play_audio_2")
              : assetOnly
                ? savedAssetId
                  ? t("panel_play_final_audio")
                  : t(
                      "panel_final_audio_has_not_been_saved_return_to_the_editor_to_add_it"
                    )
                : playbackOnly
                  ? unavailableReason
                  : t("panel_get_audio_first"))
          }
        >
          <Button
            className="word-pronunciation-play-action"
            size={size}
            data-playback-dialect={targetLocale === "en-GB" ? "uk" : "us"}
            icon={<Volume2Icon />}
            disabled={
              disabled ||
              busy ||
              (!result &&
                (assetOnly
                  ? !savedAssetId ||
                    !(previewAdapter ?? context.adapter).resolveAudio
                  : (!playbackOnly && !canReadSavedAudio) ||
                    (context.voicesRequested && context.voicesLoading) ||
                    resolved.pending ||
                    (context.voicesRequested &&
                      !voice &&
                      !canResolveVoiceOnDemand) ||
                    !text)) ||
              (!assetOnly && !context.enabled)
            }
            aria-label={playLabel}
            loading={playbackOnly && busy}
            onClick={() => void (result ? replay() : generate())}
          />
        </Tooltip>
      }
      {children}
      {voicePreviewIsMock && (
        <Tooltip
          title={t(
            "panel_local_tts_mock_is_active_audition_audio_is_not_a_real_synthesis_result"
          )}
        >
          <Tag
            className="word-pronunciation-mock-tag"
            color="warning"
            role="note"
            aria-label={t(
              "panel_audition_uses_local_tts_mock_audio_is_not_a_real_synthesis_result"
            )}
          >
            {t("panel_mock")}
          </Tag>
        </Tooltip>
      )}
      {!playbackOnly && (
        <Tooltip title={status || unavailableReason}>
          <Button
            className="word-pronunciation-voice-action word-pronunciation-sync-action"
            size={size}
            aria-label={generateLabel}
            icon={
              <RefreshCwIcon className={busy ? "ui-icon-spin" : undefined} />
            }
            loading={busy}
            disabled={
              disabled ||
              !context.enabled ||
              context.voicesLoading ||
              (context.voicesRequested && !voice && !canResolveVoiceOnDemand) ||
              !text ||
              busy
            }
            onClick={() => void generate()}
          />
        </Tooltip>
      )}
    </>
  );
  return compact ? <Space.Compact block>{controls}</Space.Compact> : controls;
}
