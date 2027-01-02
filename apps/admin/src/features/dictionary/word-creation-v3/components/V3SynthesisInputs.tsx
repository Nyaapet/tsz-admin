import { LexiconEditorModal } from "@/features/dictionary/LexiconEditorModal";
import { FormStudioContext } from "./formAccentEditors";
import { useLayoutEffect } from "react";
import { useOnlineVoiceDraft } from "@tsz/voice-editor/online-draft";
import { localPhoneticDiagnostic } from "./localPhoneticDiagnostic";
import {
  candidateForSide,
  updateSynthesisCandidate
} from "../synthesisCandidates";
import { useLexiconEditorTranslation } from "../../i18n/editor";
import {
  useLexiconEditorMessageState as useCreationMessageState,
  createLexiconEditorMessage as creationMessage
} from "../../i18n/editor";
import { V3PhonemeSpeechSettings } from "./V3PhonemeSpeechSettings";
import { V3PronunciationAudioUpload } from "./V3PronunciationAudioUpload";
import {
  ChevronDownIcon,
  ArrowLeftRightIcon,
  SettingsIcon
} from "lucide-react";
import type { SpellingSettingsOpener } from "./V3VoiceTextField";
import {
  Alert,
  Button,
  Flex,
  Space,
  Typography
} from "@nyaapet/ui/admin/display";
import { Input, Radio } from "@nyaapet/ui/admin/forms";
import {
  Fragment,
  useContext,
  useEffect,
  useId,
  useRef,
  useState
} from "react";
import { ReadingSpellingSpeechContext } from "../speechSettingsContext";
import { V3ReadingSpellingSettings } from "./V3ReadingSpellingSettings";
import type {
  AudioAssetV3,
  Dialect,
  PronunciationSynthesisCandidateV3,
  PronunciationSynthesisV3,
  RichTextV2,
  SpellingSpeechV3,
  V3DraftValidationIssue,
  WordPronunciationV3
} from "@tsz/types";
import {
  convertDictionaryToAzureIpa,
  convertAzureIpaToUps,
  pronunciationSynthesisOrDefault,
  pronunciationPlaybackSource,
  editSynthesisUpsWords,
  pronunciationSynthesisContent,
  savedVoiceAudioAsset,
  synthesisInputIssue,
  pronunciationLocale,
  synthesisLocaleIssue,
  synthesisForLocale,
  speechAccentGroup,
  spellingSpeechContent
} from "@tsz/shared";
import {
  PronunciationPreviewControls,
  PronunciationPreviewVoiceList
} from "../../word-creation/PronunciationPreview";
import { useDialectPreference } from "@/features/settings/useDialectPreference";
import { v3IssueMessage } from "../presentationErrors";
import "./V3SynthesisInputs.css";
import { RequiredFieldFeedback } from "../../RequiredFieldFeedback";
import { useContentEditPermissions } from "../../contentEditPermissions";
import { clearVoiceAudio } from "@tsz/voice-editor/core";
type Alphabet = "ipa" | "ups";
type Side = "uk" | "us";
const SIDES = ["uk", "us"] as const;
export function V3SynthesisInputs({
  pronunciation,
  synthesisEditable,
  view = "all",
  inContentWindow = false,
  spelling,
  spellingContent,
  spellingSpeech,
  missingIpa,
  onMissingIpa,
  dialect,
  index,
  issues,
  onMissingDictionary,
  onMissingSpelling,
  onSpellingSettings,
  onChange
}: {
  pronunciation: WordPronunciationV3;
  synthesisEditable: boolean;
  view?: "all" | "phonetics" | "source";
  inContentWindow?: boolean;
  spelling: string;
  spellingContent?: RichTextV2;
  spellingSpeech?: SpellingSpeechV3;
  missingIpa?: Side;
  onMissingIpa?: (side: Side) => void;
  dialect: Dialect;
  index: number;
  issues: readonly V3DraftValidationIssue[];
  onMissingDictionary?: () => void;
  onMissingSpelling?: () => void;
  onSpellingSettings?: SpellingSettingsOpener;
  onChange: (patch: Partial<WordPronunciationV3>) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const onlineDraft = useOnlineVoiceDraft();
  const target = useContext(FormStudioContext)?.target;
  const focusSide =
    target?.pronunciationId === pronunciation.id ? target.dialect : undefined;
  const region = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!focusSide) return;
    const frame = requestAnimationFrame(() => {
      const container = region.current;
      if (!container) return;
      const option = container.querySelector<HTMLElement>(
        ".word-synthesis-source-option:has([aria-checked=true])"
      );
      const control =
        option?.querySelector<HTMLElement>(
          "button.word-synthesis-source-settings:not(:disabled)"
        ) ??
        option?.querySelector<HTMLElement>("[aria-checked=true]") ??
        container;
      control.focus({ preventScroll: true });
      control.scrollIntoView?.({ block: "center", inline: "nearest" });
      if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
        option?.animate?.(
          [{ backgroundColor: "var(--ui-color-lexicon-selection)" }, {}],
          { duration: 1400, easing: "ease-out" }
        );
    });
    return () => cancelAnimationFrame(frame);
  }, [focusSide]);
  const readingSpellingSpeech = useContext(ReadingSpellingSpeechContext);
  const { edit: canEdit } = useContentEditPermissions();
  const synthesis = pronunciationSynthesisOrDefault(pronunciation);
  const inputPrefix = useId();
  const [localMissingIpa, setLocalMissingIpa] = useState<Side>();
  const activeMissingIpa = missingIpa ?? localMissingIpa;
  const markMissingIpa = onMissingIpa ?? setLocalMissingIpa;
  const [checkedUps, setCheckedUps] = useState<Partial<Record<Side, boolean>>>(
    {}
  );
  function selectedUps(side: Side) {
    const value = synthesisForLocale(
      synthesis,
      side === "uk" ? "en-GB" : "en-US",
      dialect
    );
    return (
      value.source === "ups" ||
      (!value.source && !value.use_spelling && value.alphabet === "ups")
    );
  }
  const [upsState, setUpsState] = useState<
    "unmounted" | "collapsed" | "expanded"
  >(() =>
    (focusSide && selectedUps(focusSide)) ||
    (onlineDraft &&
      SIDES.some(
        (side) =>
          (dialect === "common" || dialect === side) && selectedUps(side)
      ))
      ? "expanded"
      : "unmounted"
  );
  const upsExpanded = upsState === "expanded";
  const upsIssueKey = issues
    .filter((issue) =>
      /^synthesis\.(?:(?:uk|us)\.)?ups(?:_speech)?(?:\.|$)/.test(issue.field)
    )
    .map((issue) => JSON.stringify([issue.field, issue.code, issue.message]))
    .sort()
    .join("\n");
  useEffect(() => {
    if (upsIssueKey) setUpsState("expanded");
  }, [upsIssueKey]);
  const { preference } = useDialectPreference();
  const locale = pronunciationLocale(dialect, preference);
  const requireLocaleConfirmation = dialect === "common";
  const [diagnostic, setDiagnostic] = useCreationMessageState();
  const [pending, setPending] = useState<{
    side: Side;
    alphabet: Alphabet;
    value: string;
    words: PronunciationSynthesisV3["ups_words"];
    previous: string;
    source: string;
    normalizedIpa?: string;
    style: WordPronunciationV3["style"];
    spelling: string;
  }>();
  const history = useRef<
    Record<`${Side}.${Alphabet}`, PronunciationSynthesisCandidateV3[]>
  >({
    "uk.ipa": [],
    "uk.ups": [],
    "us.ipa": [],
    "us.ups": []
  });
  const expected = useRef(synthesis);
  useEffect(() => {
    for (const side of SIDES) {
      for (const alphabet of ["ipa", "ups"] as const) {
        if (
          candidateForSide(expected.current, side, dialect)[alphabet] !==
          candidateForSide(synthesis, side, dialect)[alphabet]
        )
          history.current[`${side}.${alphabet}`] = [];
      }
    }
    expected.current = synthesis;
  }, [synthesis, dialect]);
  const label = t("creation_pronunciation_item", { index: index + 1 });
  const selectedSynthesis = synthesisForLocale(synthesis, locale, dialect);
  const content = pronunciationSynthesisContent(
    spelling,
    selectedSynthesis,
    locale,
    requireLocaleConfirmation
  );
  const selectedIssue =
    selectedSynthesis.source === "none" ||
    selectedSynthesis.source === "upload" ||
    selectedSynthesis.use_spelling
      ? undefined
      : (synthesisInputIssue(
          selectedSynthesis.alphabet,
          selectedSynthesis[selectedSynthesis.alphabet]
        ) ??
        synthesisLocaleIssue(
          selectedSynthesis,
          selectedSynthesis.alphabet,
          locale,
          requireLocaleConfirmation
        ));
  const source =
    selectedSynthesis.source ??
    (selectedSynthesis.use_spelling ? "spelling" : selectedSynthesis.alphabet);
  const writeCandidate = (
    side: Side,
    candidate: PronunciationSynthesisCandidateV3,
    audioAssets?: AudioAssetV3[]
  ) => {
    const next = updateSynthesisCandidate(synthesis, side, dialect, candidate);
    expected.current = next;
    onChange({
      synthesis: next,
      ...(audioAssets ? { audio_assets: audioAssets } : {})
    });
    setDiagnostic("");
  };
  const writeAudioAssets = (side: Side, audioAssets: AudioAssetV3[]) => {
    const candidate = candidateForSide(synthesis, side, dialect);
    const hasDefault = audioAssets.some(
      (asset) =>
        speechAccentGroup(asset.locale) === side && asset.is_default === true
    );
    const source = hasDefault
      ? "upload"
      : candidate.source === "upload"
        ? candidate.spelling_speech
          ? "spelling"
          : undefined
        : candidate.source;
    writeCandidate(
      side,
      {
        ...candidate,
        source
      },
      audioAssets
    );
  };
  const change = (
    side: Side,
    alphabet: Alphabet,
    value: string,
    words?: PronunciationSynthesisV3["ups_words"],
    normalizedIpa?: string
  ) => {
    const key = `${side}.${alphabet}` as const;
    const candidate = candidateForSide(synthesis, side, dialect);
    history.current[key] = [...history.current[key].slice(-99), candidate];
    if (normalizedIpa !== undefined)
      history.current[`${side}.ipa`] = [
        ...history.current[`${side}.ipa`].slice(-99),
        candidate
      ];
    writeCandidate(side, {
      ...candidate,
      ...(normalizedIpa !== undefined ? { ipa: normalizedIpa } : {}),
      [alphabet]: value,
      ...(alphabet === "ups"
        ? {
            ups_words:
              words === undefined
                ? editSynthesisUpsWords(spelling, candidate, value)
                : words
          }
        : {})
    });
  };
  const undo = (side: Side, alphabet: Alphabet) => {
    const previous = history.current[`${side}.${alphabet}`].pop();
    if (previous) {
      const current = candidateForSide(synthesis, side, dialect);
      const previousSpeech = previous[`${alphabet}_speech`];
      writeCandidate(side, {
        ...current,
        [alphabet]: previous[alphabet],
        ...(alphabet === "ups" && current.ipa !== previous.ipa
          ? { ipa: previous.ipa }
          : {}),
        ...(!current[`${alphabet}_speech`] && previousSpeech
          ? {
              [`${alphabet}_speech`]: {
                ...previousSpeech,
                voice_profile: clearVoiceAudio(previousSpeech.voice_profile)
              }
            }
          : {}),
        ...(alphabet === "ups" ? { ups_words: previous.ups_words } : {})
      });
    }
  };
  const convert = (side: Side, alphabet: Alphabet) => {
    const source =
      alphabet === "ipa"
        ? pronunciation.dict_phonetic
        : candidateForSide(synthesis, side, dialect).ipa;
    if (!source.trim()) {
      setDiagnostic("");
      if (alphabet === "ipa") onMissingDictionary?.();
      else {
        markMissingIpa(side);
        document
          .querySelector<HTMLElement>(
            `[data-v3-node-id="${pronunciation.id}"][data-v3-field="synthesis.${side}.ipa"]`
          )
          ?.focus();
      }
      return;
    }
    if (!spelling.trim()) {
      setDiagnostic("");
      onMissingSpelling?.();
      return;
    }
    let result =
      alphabet === "ipa"
        ? convertDictionaryToAzureIpa(
            source,
            spelling,
            pronunciationLocale(side, "uk"),
            pronunciation.style
          )
        : convertAzureIpaToUps(
            source,
            spelling,
            pronunciationLocale(side, "uk")
          );
    let normalizedIpa: string | undefined;
    // Dictionary shorthand needs explicit confirmation before entering strict IPA conversion.
    if (alphabet === "ups" && !result.ok && source.includes("r")) {
      const normalized = source.replaceAll("r", "ɹ");
      const converted = convertAzureIpaToUps(
        normalized,
        spelling,
        pronunciationLocale(side, "uk")
      );
      if (converted.ok) {
        normalizedIpa = normalized;
        result = converted;
      }
    }
    if (!result.ok) {
      setDiagnostic(result.message);
      return;
    }
    const previous = candidateForSide(synthesis, side, dialect)[alphabet];
    setDiagnostic("");
    if (normalizedIpa !== undefined || (previous && previous !== result.value))
      setPending({
        side,
        alphabet,
        value: result.value,
        words: result.ups_words,
        previous,
        source,
        normalizedIpa,
        style: pronunciation.style,
        spelling
      });
    else change(side, alphabet, result.value, result.ups_words);
  };

  const byAccent = inContentWindow && view === "all";
  const renderCandidate = (alphabet: Alphabet, side: Side) => {
    const name = `Azure ${alphabet.toUpperCase()}`;
    const legacyLocale =
      dialect === "common"
        ? (synthesis[alphabet === "ipa" ? "ipa_locale" : "ups_locale"] ??
          locale)
        : locale;
    const legacySide = legacyLocale === "en-GB" ? "uk" : "us";
    const sideLabel = t(side === "uk" ? "dialect_uk" : "dialect_us");
    const candidate = candidateForSide(synthesis, side, dialect);
    const field = `synthesis.${side}.${alphabet}`;
    const requiredError =
      alphabet === "ipa" && activeMissingIpa === side && !candidate.ipa.trim()
        ? t("creation_phonetic_enter_azure_alphabet", {
            alphabet: "IPA"
          })
        : undefined;
    const requiredErrorId = `${inputPrefix}-${side}-${alphabet}-required`;
    const inputIssue =
      issues.find((issue) => issue.field === field) ??
      (side === legacySide
        ? issues.find((issue) => issue.field === `synthesis.${alphabet}`)
        : undefined);
    const speechIssue = issues.find(
      (issue) => issue.field === `${field}_speech`
    );
    // 手工 UPS 可以包含长度、重音和复合元音标记。只提示明显异常，草稿仍可保存。
    const checkUps =
      onlineDraft &&
      alphabet === "ups" &&
      (selectedUps(side) || (checkedUps[side] && candidate.ups.trim()));
    const suspect = checkUps
      ? candidate.ups.split(/\s+/).find((part) => /[?？!！<>]/u.test(part))
      : undefined;
    const feedback =
      checkUps && !inputIssue && !speechIssue
        ? (localPhoneticDiagnostic(
            synthesisInputIssue("ups", candidate.ups),
            t
          ) ?? (suspect ? t("forms_ups_check", { value: suspect }) : undefined))
        : undefined;
    const invalid = Boolean(inputIssue || requiredError || feedback);
    return (
      <div className="word-synthesis-candidate" key={side}>
        <label
          className="word-pronunciation-label"
          htmlFor={`${inputPrefix}-${side}-${alphabet}`}
        >
          {byAccent && (onlineDraft || dialect === "common")
            ? name
            : `${sideLabel} ${name}`}
        </label>
        <Space.Compact
          focusGroup={inContentWindow}
          className="word-synthesis-control"
        >
          <RequiredFieldFeedback
            message={requiredError}
            messageId={requiredErrorId}
          >
            <Input.TextArea
              id={`${inputPrefix}-${side}-${alphabet}`}
              className="tsz-phonetics"
              autoSize={{ minRows: 1, maxRows: 6 }}
              aria-label={t("creation_synthesis_field", {
                label,
                side: sideLabel,
                name
              })}
              data-v3-node-id={pronunciation.id}
              data-v3-field={inputIssue?.field ?? field}
              status={invalid ? "error" : undefined}
              aria-invalid={invalid}
              aria-describedby={
                requiredError || feedback ? requiredErrorId : undefined
              }
              onBlur={() => {
                if (onlineDraft && alphabet === "ups")
                  setCheckedUps((prev) => ({ ...prev, [side]: true }));
              }}
              value={candidate[alphabet]}
              placeholder={
                requiredError
                  ? undefined
                  : t("creation_synthesis_placeholder", {
                      side: sideLabel,
                      alphabet: alphabet.toUpperCase()
                    })
              }
              onChange={(event) => change(side, alphabet, event.target.value)}
              onKeyDown={(event) => {
                if (
                  (event.metaKey || event.ctrlKey) &&
                  event.key.toLowerCase() === "z" &&
                  !event.shiftKey
                ) {
                  event.preventDefault();
                  undo(side, alphabet);
                }
              }}
            />
          </RequiredFieldFeedback>
          <Button
            className={byAccent ? "v3-accent-convert" : undefined}
            icon={byAccent ? undefined : <ArrowLeftRightIcon />}
            aria-label={t("creation_convert_field", {
              label,
              side: sideLabel,
              name
            })}
            title={
              alphabet === "ipa"
                ? t("creation_convert_dictionary", {
                    side: sideLabel,
                    name
                  })
                : t("creation_convert_current_ipa", {
                    side: sideLabel,
                    name
                  })
            }
            onClick={() => convert(side, alphabet)}
          >
            {byAccent
              ? t(alphabet === "ipa" ? "convert_from_dict" : "convert_from_ipa")
              : null}
          </Button>
        </Space.Compact>
        {feedback && (
          <Typography.Text
            id={requiredErrorId}
            className="word-field-help"
            type="danger"
            role="status"
          >
            {feedback}
          </Typography.Text>
        )}
        {(inputIssue || speechIssue) && !requiredError && (
          <Typography.Text className="word-field-help" type="danger">
            {speechIssue
              ? v3IssueMessage(speechIssue, t)
              : (localPhoneticDiagnostic(
                  synthesisInputIssue(alphabet, candidate[alphabet]),
                  t
                ) ?? v3IssueMessage(inputIssue!, t))}
          </Typography.Text>
        )}
      </div>
    );
  };
  const legacyWarning = (alphabet: Alphabet) => {
    const name = `Azure ${alphabet.toUpperCase()}`;
    return (
      dialect === "common" &&
      synthesis[alphabet].trim() &&
      !synthesis[alphabet === "ipa" ? "ipa_locale" : "ups_locale"] && (
        <div className="word-synthesis-locale-warning">
          <Typography.Text type="warning">
            {t("creation_legacy_phoneme_value", {
              name,
              value: synthesis[alphabet]
            })}
          </Typography.Text>
          {SIDES.map((side) => (
            <Button
              key={side}
              type="link"
              size="small"
              aria-label={t("creation_confirm_label_side", {
                label,
                name,
                side: t(side === "uk" ? "candidate_uk" : "candidate_us")
              })}
              disabled={
                !canEdit || Boolean(synthesis[side]?.[alphabet]?.trim())
              }
              onClick={() => {
                const candidate = candidateForSide(synthesis, side, dialect);
                const next = {
                  ...synthesis,
                  [alphabet]: "",
                  [side]: {
                    ...candidate,
                    [alphabet]: synthesis[alphabet],
                    ...(alphabet === "ups"
                      ? { ups_words: synthesis.ups_words }
                      : {})
                  }
                };
                expected.current = next;
                onChange({ synthesis: next });
              }}
            >
              {t("creation_confirm_phoneme_locale", {
                locale: t(side === "uk" ? "candidate_uk" : "candidate_us")
              })}
            </Button>
          ))}
        </div>
      )
    );
  };
  const renderInputs = (alphabet: Alphabet) => (
    <div className="word-pronunciation-row" key={alphabet}>
      <div className="word-synthesis-candidates">
        {(dialect === "common" ? SIDES : [dialect]).map((side) =>
          renderCandidate(alphabet, side)
        )}
      </div>
      {legacyWarning(alphabet)}
    </div>
  );

  return (
    <div className="word-pronunciation-synthesis" data-phoneme-locale={locale}>
      {synthesisEditable ? (
        <>
          {!byAccent && view !== "source" && renderInputs("ipa")}
          {view !== "phonetics" && (
            <div className="word-synthesis-optional word-pronunciation-row">
              <div className="word-synthesis-source-label word-synthesis-source-heading">
                <Typography.Text className="word-pronunciation-label">
                  {byAccent && dialect === "common"
                    ? t("accent_voice_settings")
                    : t(
                        onlineDraft ? "forms_source" : "creation_speech_source"
                      )}
                </Typography.Text>
                <Button
                  className="word-synthesis-ups-toggle"
                  type="text"
                  size="small"
                  disabled={canEdit ? undefined : false}
                  icon={
                    <ChevronDownIcon
                      style={{
                        transform: upsExpanded ? "rotate(180deg)" : undefined
                      }}
                    />
                  }
                  iconPlacement="end"
                  aria-label={t("creation_ups_toggle", {
                    action: t(upsExpanded ? "panel_collapse" : "panel_expand"),
                    label
                  })}
                  aria-expanded={upsExpanded}
                  title={
                    upsExpanded
                      ? t("creation_collapse_ups_input")
                      : t("creation_expand_ups_input")
                  }
                  onClick={() =>
                    setUpsState((state) =>
                      state === "expanded" ? "collapsed" : "expanded"
                    )
                  }
                >
                  {byAccent &&
                    t(upsExpanded ? "panel_collapse" : "panel_expand")}{" "}
                  UPS
                </Button>
              </div>
              {byAccent && legacyWarning("ipa")}
              {byAccent && upsExpanded && legacyWarning("ups")}
              {!byAccent && upsState !== "unmounted" && (
                <div
                  className="word-synthesis-ups-fields"
                  hidden={!upsExpanded}
                  aria-hidden={!upsExpanded}
                  inert={!upsExpanded}
                >
                  {renderInputs("ups")}
                </div>
              )}
              <div className="word-synthesis-candidates">
                {SIDES.filter(
                  (side) => dialect === "common" || dialect === side
                ).map((side) => {
                  const sideLocale = pronunciationLocale(side, "uk");
                  const sideLabel = t(
                    side === "uk" ? "dialect_uk" : "dialect_us"
                  );
                  const candidate = candidateForSide(synthesis, side, dialect);
                  const ipa = candidate.ipa.trim();
                  const ipaText =
                    !ipa || (ipa.startsWith("/") && ipa.endsWith("/"))
                      ? ipa
                      : `/${ipa}/`;
                  const current = synthesisForLocale(
                    synthesis,
                    side === "uk" ? "en-GB" : "en-US",
                    dialect
                  );
                  const recordings = (pronunciation.audio_assets ?? []).filter(
                    (asset) => speechAccentGroup(asset.locale) === side
                  );
                  const recording = recordings.find(
                    (asset) => asset.is_default
                  );
                  const uploadRecording = recording ?? recordings[0];
                  const effectiveSpellingSpeech =
                    candidate.spelling_speech ?? spellingSpeech;
                  const spellingRecording =
                    effectiveSpellingSpeech?.audio_assets?.find(
                      (asset) =>
                        asset.is_default &&
                        speechAccentGroup(asset.locale) === side
                    );
                  const spellingPreviewContent = spellingSpeechContent(
                    effectiveSpellingSpeech,
                    side
                  ) ??
                    spellingContent ?? {
                      version: 2 as const,
                      text: spelling,
                      annotations: []
                    };
                  const currentSource =
                    current.source ??
                    (recording
                      ? "upload"
                      : current.use_spelling
                        ? "spelling"
                        : current.alphabet);
                  return (
                    <section
                      className="word-synthesis-source-actions"
                      data-accent={side}
                      ref={side === focusSide ? region : undefined}
                      tabIndex={-1}
                      key={side}
                      aria-label={t("creation_accent_source", {
                        side: sideLabel
                      })}
                    >
                      {dialect === "common" && (
                        <Typography.Text
                          className="word-synthesis-source-title"
                          type="secondary"
                        >
                          {inContentWindow && !onlineDraft
                            ? t(
                                side === "uk"
                                  ? "british_short"
                                  : "american_short"
                              )
                            : sideLabel}
                        </Typography.Text>
                      )}
                      {byAccent && renderCandidate("ipa", side)}
                      {byAccent && upsState !== "unmounted" && (
                        <div
                          className="word-synthesis-ups-fields"
                          hidden={!upsExpanded}
                          aria-hidden={!upsExpanded}
                          inert={!upsExpanded}
                        >
                          {renderCandidate("ups", side)}
                        </div>
                      )}
                      {currentSource === "none" && (
                        <Typography.Text type="secondary">
                          {t("creation_no_pronunciation_audio")}
                        </Typography.Text>
                      )}
                      <Radio.Group
                        name={`synthesis-source-${pronunciation.id}-${side}`}
                        data-v3-node-id={pronunciation.id}
                        data-v3-field={`synthesis.${side}.source`}
                        aria-label={t("creation_accent_source", {
                          side: sideLabel
                        })}
                        value={currentSource}
                        onChange={(event) => {
                          const value = event.target.value;
                          writeCandidate(
                            side,
                            { ...candidate, source: value },
                            (pronunciation.audio_assets ?? []).map((asset) =>
                              recordings.some((item) => item.id === asset.id)
                                ? {
                                    ...asset,
                                    is_default:
                                      value === "upload" &&
                                      asset.id === uploadRecording?.id
                                  }
                                : asset
                            )
                          );
                        }}
                      >
                        {(
                          [
                            {
                              value: "spelling",
                              name: t("spelling"),
                              text: spellingPreviewContent.text.trim(),
                              fontClass: "tsz-words"
                            },
                            {
                              value: "ipa",
                              name: "Azure IPA",
                              text: ipaText,
                              fontClass: "tsz-phonetics"
                            },
                            {
                              value: "ups",
                              name: "Azure UPS",
                              text: candidate.ups.trim(),
                              fontClass: "tsz-phonetics"
                            },
                            {
                              value: "upload",
                              name: t("creation_upload_audio"),
                              text: uploadRecording?.original_name,
                              fontClass: "",
                              disabled: recordings.length === 0
                            }
                          ] as const
                        ).map((option) => {
                          const isPhoneme =
                            option.value === "ipa" || option.value === "ups";
                          const phonemeContent = isPhoneme
                            ? pronunciationSynthesisContent(
                                spelling,
                                {
                                  ...candidate,
                                  alphabet: option.value,
                                  source: undefined,
                                  use_spelling:
                                    synthesis.use_spelling == null
                                      ? undefined
                                      : false,
                                  ipa_locale: sideLocale,
                                  ups_locale: sideLocale
                                },
                                sideLocale
                              )
                            : undefined;
                          const phonemeSpeech = isPhoneme
                            ? candidate[`${option.value}_speech`]
                            : undefined;
                          const savedProfile =
                            option.value === "spelling"
                              ? effectiveSpellingSpeech?.voice_profile
                              : phonemeSpeech?.voice_profile;
                          const active = currentSource === option.value;
                          const voiceProfile =
                            savedProfile ??
                            (isPhoneme && (canEdit || active)
                              ? pronunciation.voice_profile
                              : undefined);
                          const savedAssetId =
                            onlineDraft && canEdit
                              ? undefined
                              : savedVoiceAudioAsset(savedProfile, sideLocale);
                          const savedVoice = savedAssetId
                            ? savedProfile?.voices.find(
                                (voice) =>
                                  voice.enabled &&
                                  voice.audio_asset_id === savedAssetId
                              )
                            : undefined;
                          const sourceRecording =
                            option.value === "upload"
                              ? uploadRecording
                              : option.value === "spelling"
                                ? spellingRecording
                                : undefined;
                          const recommendationArea =
                            option.value === "spelling" ? "word" : "azure";
                          const hidden = option.value === "ups" && !upsExpanded;
                          const previewContent =
                            option.value === "spelling"
                              ? spellingPreviewContent
                              : phonemeContent;
                          const previewDisabled =
                            option.value === "upload"
                              ? recordings.length === 0
                              : option.value === "spelling"
                                ? !spelling.trim()
                                : !phonemeContent;
                          const previewDisabledReason =
                            option.value === "upload"
                              ? recordings.length === 0
                                ? t("audio_missing")
                                : undefined
                              : option.value === "spelling"
                                ? !spelling.trim()
                                  ? t("panel_enter_the_form_spelling_first")
                                  : undefined
                                : (localPhoneticDiagnostic(
                                    synthesisInputIssue(
                                      option.value,
                                      candidate[option.value]
                                    ),
                                    t
                                  ) ??
                                  (!phonemeContent
                                    ? t(
                                        "creation_phoneme_word_boundaries_are_missing_or_do_not_match_the_text_check_ipa_or_convert_ups_agai"
                                      )
                                    : undefined));
                          const voiceSummary = active &&
                            option.value !== "upload" &&
                            !sourceRecording &&
                            (!previewDisabled || voiceProfile) && (
                              <PronunciationPreviewVoiceList
                                dialect={side}
                                source={option.value}
                                content={previewContent}
                                voiceProfile={
                                  savedVoice
                                    ? { voices: [savedVoice] }
                                    : voiceProfile
                                }
                                recommendationArea={
                                  savedVoice ? undefined : recommendationArea
                                }
                                requestSharedResolution={false}
                              />
                            );
                          const optionId = `${inputPrefix}-${side}-source-${option.value}`;
                          const sourceValue = option.text && (
                            <span
                              className={`word-synthesis-choice-value ${option.fontClass}`}
                              title={option.text}
                            >
                              {option.text}
                            </span>
                          );
                          const spellingFileName =
                            option.value === "spelling"
                              ? spellingRecording?.original_name
                              : undefined;
                          const descriptionId =
                            !hidden && (option.text || spellingFileName)
                              ? `${optionId}-value`
                              : undefined;
                          return (
                            <Fragment key={option.value}>
                              <div
                                className="word-synthesis-source-option"
                                data-source={option.value}
                                hidden={hidden}
                                aria-hidden={hidden}
                                inert={hidden}
                              >
                                <Radio
                                  id={optionId}
                                  value={option.value}
                                  aria-label={
                                    dialect === "common"
                                      ? `${sideLabel} ${option.name}`
                                      : option.name
                                  }
                                  aria-describedby={descriptionId}
                                  disabled={
                                    "disabled" in option && option.disabled
                                  }
                                  className="word-synthesis-choice"
                                />
                                <PronunciationPreviewControls
                                  recommendationArea={recommendationArea}
                                  playbackOnly
                                  assetOnly={
                                    !canEdit ||
                                    option.value === "upload" ||
                                    !!sourceRecording
                                  }
                                  audioAssetId={
                                    sourceRecording?.id ?? savedAssetId
                                  }
                                  pronunciationId={pronunciation.id}
                                  dialect={side}
                                  ariaLabelPrefix={t(
                                    canEdit &&
                                      onlineDraft &&
                                      !sourceRecording &&
                                      option.value !== "upload"
                                      ? "creation_audition_reading_label"
                                      : "creation_final_reading_label",
                                    {
                                      label,
                                      side: sideLabel,
                                      name: option.name
                                    }
                                  )}
                                  disabled={previewDisabled}
                                  disabledReason={previewDisabledReason}
                                  content={previewContent}
                                  voiceProfile={voiceProfile}
                                />
                                {option.value === "spelling" &&
                                  onSpellingSettings &&
                                  (readingSpellingSpeech ? (
                                    <V3ReadingSpellingSettings
                                      nodeId={pronunciation.id}
                                      side={side}
                                      spelling={spelling}
                                      inheritedSpeech={spellingSpeech}
                                      inheritedAudioAssetId={
                                        !candidate.spelling_speech &&
                                        currentSource === "spelling" &&
                                        spellingSpeech?.audio_assets?.length
                                          ? pronunciationPlaybackSource(
                                              spelling,
                                              pronunciation,
                                              spellingSpeech,
                                              sideLocale,
                                              dialect
                                            ).assetId
                                          : undefined
                                      }
                                      candidate={candidate}
                                      source={currentSource}
                                      onChange={(next) =>
                                        writeCandidate(side, next)
                                      }
                                    />
                                  ) : (
                                    <Button
                                      className="word-synthesis-source-settings"
                                      type="text"
                                      size="small"
                                      disabled={!canEdit}
                                      icon={<SettingsIcon />}
                                      aria-label={t(
                                        "spelling_speech_settings",
                                        {
                                          side: sideLabel
                                        }
                                      )}
                                      onClick={(event) => {
                                        event.preventDefault();
                                        event.stopPropagation();
                                        onSpellingSettings({
                                          dialect: side
                                        });
                                      }}
                                    />
                                  ))}
                                {(option.value === "ipa" ||
                                  option.value === "ups") && (
                                  <V3PhonemeSpeechSettings
                                    active={currentSource === option.value}
                                    spelling={spelling}
                                    nodeId={pronunciation.id}
                                    field={`synthesis.${side}.${option.value}_speech`}
                                    candidate={candidate}
                                    alphabet={option.value}
                                    locale={side === "uk" ? "en-GB" : "en-US"}
                                    label={`${label} ${sideLabel} ${option.name}`}
                                    fallbackVoiceProfile={
                                      pronunciation.voice_profile
                                    }
                                    audioAssets={pronunciation.audio_assets}
                                    onChange={(next, audioAssets) =>
                                      writeCandidate(side, next, audioAssets)
                                    }
                                  />
                                )}
                                {option.value === "upload" && (
                                  <V3PronunciationAudioUpload
                                    nodeId={pronunciation.id}
                                    locale={side === "uk" ? "en-GB" : "en-US"}
                                    label={t(
                                      "creation_upload_pronunciation_audio",
                                      {
                                        label: `${label} ${sideLabel}`
                                      }
                                    )}
                                    assets={pronunciation.audio_assets ?? []}
                                    onChange={(audio_assets) =>
                                      writeAudioAssets(side, audio_assets)
                                    }
                                  />
                                )}
                                <div className="word-synthesis-choice-details">
                                  <label
                                    htmlFor={optionId}
                                    className="word-synthesis-choice-content"
                                  >
                                    <span className="word-synthesis-choice-tag">
                                      {option.name}
                                    </span>
                                    {descriptionId && (
                                      <span
                                        id={descriptionId}
                                        className={
                                          byAccent &&
                                          (option.value === "ipa" ||
                                            option.value === "ups")
                                            ? "sr-only"
                                            : "word-synthesis-choice-values"
                                        }
                                      >
                                        {sourceValue}
                                        {option.text && spellingFileName && " "}
                                        {spellingFileName && (
                                          <span
                                            className="word-synthesis-choice-value"
                                            title={spellingFileName}
                                          >
                                            {spellingFileName}
                                          </span>
                                        )}
                                      </span>
                                    )}
                                  </label>
                                  {!hidden && voiceSummary}
                                </div>
                              </div>
                              {hidden && active && (
                                <div className="word-synthesis-choice-details word-synthesis-collapsed-source">
                                  <div className="word-synthesis-collapsed-values">
                                    <Typography.Text type="secondary">
                                      {t("creation_current_source", {
                                        source: option.name
                                      })}
                                    </Typography.Text>
                                    {sourceValue}
                                  </div>
                                  {voiceSummary}
                                </div>
                              )}
                            </Fragment>
                          );
                        })}
                      </Radio.Group>
                    </section>
                  );
                })}
              </div>
            </div>
          )}
          {diagnostic && (
            <Alert
              type="warning"
              title={localPhoneticDiagnostic(diagnostic, t)}
              showIcon
            />
          )}
          {selectedSynthesis.source !== "none" &&
            selectedSynthesis.source !== "upload" &&
            !selectedSynthesis.use_spelling &&
            !content &&
            Boolean(selectedSynthesis[selectedSynthesis.alphabet].trim()) && (
              <Typography.Text type="warning">
                {localPhoneticDiagnostic(selectedIssue, t) ??
                  t(
                    "creation_the_current_synthesis_input_has_no_valid_word_boundaries_convert_it_again"
                  )}
              </Typography.Text>
            )}
        </>
      ) : (
        <Space wrap>
          <Typography.Text>
            {t("creation_current_source", {
              source:
                source === "none"
                  ? t("creation_accent_not_configured")
                  : source === "upload"
                    ? t("creation_uploaded_source")
                    : source === "spelling"
                      ? t("spelling")
                      : `Azure ${source.toUpperCase()}`
            })}
          </Typography.Text>
        </Space>
      )}
      <LexiconEditorModal
        className="lexicon-conversion"
        open={Boolean(pending)}
        title={
          pending?.normalizedIpa !== undefined
            ? t("creation_normalise_azure_ipa_and_convert_to_ups")
            : t("creation_replace_azure", {
                alphabet: pending?.alphabet.toUpperCase() ?? ""
              })
        }
        okText={t("creation_apply_conversion")}
        cancelText={t("batch_cancel")}
        onCancel={() => setPending(undefined)}
        onOk={() => {
          if (!pending) return;
          if (
            candidateForSide(synthesis, pending.side, dialect)[
              pending.alphabet
            ] !== pending.previous ||
            (pending.alphabet === "ipa"
              ? pronunciation.dict_phonetic
              : candidateForSide(synthesis, pending.side, dialect).ipa) !==
              pending.source ||
            pronunciation.style !== pending.style ||
            spelling !== pending.spelling
          )
            setDiagnostic(
              creationMessage(
                "creation_the_source_accent_or_target_content_has_changed_convert_again"
              )
            );
          else
            change(
              pending.side,
              pending.alphabet,
              pending.value,
              pending.words,
              pending.normalizedIpa
            );
          setPending(undefined);
        }}
      >
        {pending?.normalizedIpa !== undefined && (
          <>
            <Typography.Paragraph>
              {t(
                "creation_the_current_azure_ipa_contains_dictionary_notation_r_confirm_to_change_it_to_the_english_p"
              )}
            </Typography.Paragraph>
            <Typography.Paragraph className="tsz-phonetics">
              IPA：{pending.source} → {pending.normalizedIpa}
            </Typography.Paragraph>
          </>
        )}
        <Typography.Paragraph>
          {t(
            "creation_the_following_result_will_replace_the_existing_content_you_can_undo_it_after_applying"
          )}
        </Typography.Paragraph>
        <Flex gap="middle" align="stretch">
          <Flex vertical gap="small" style={{ flex: 1, minWidth: 0 }}>
            <Typography.Text strong>
              {t("conversion_current_value")}
            </Typography.Text>
            <Input.TextArea
              aria-label={t("conversion_current_value")}
              className="tsz-phonetics"
              readOnly
              autoSize
              value={pending?.previous ?? ""}
            />
          </Flex>
          <Flex vertical gap="small" style={{ flex: 1, minWidth: 0 }}>
            <Typography.Text strong>
              {t("conversion_proposed_value")}
            </Typography.Text>
            <Input.TextArea
              aria-label={t("conversion_proposed_value")}
              className="tsz-phonetics lexicon-proposed-value"
              readOnly
              autoSize
              value={pending?.value ?? ""}
            />
          </Flex>
        </Flex>
      </LexiconEditorModal>
    </div>
  );
}
