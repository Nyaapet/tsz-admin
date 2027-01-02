import { SettingsIcon } from "lucide-react";
import { useRef } from "react";
import type {
  PronunciationSpeechSourceV3,
  PronunciationSynthesisCandidateV3,
  SpellingSpeechV3
} from "@tsz/types";
import { speechAccentGroup, spellingSpeechContent } from "@tsz/shared";
import { Button } from "@nyaapet/ui/admin/display";
import { clearVoiceAudio, toRichTextV2 } from "@tsz/voice-editor/core";
import { useContentEditPermissions } from "../../contentEditPermissions";
import { useLexiconEditorTranslation } from "../../i18n/editor";
import {
  isSpellingSpeechAnnotation,
  spellingVoiceProfileForSide
} from "../spellingSpeech";
import {
  V3VoiceTextField,
  type SpellingSettingsOpener
} from "./V3VoiceTextField";

export function V3ReadingSpellingSettings({
  nodeId,
  side,
  spelling,
  inheritedSpeech,
  inheritedAudioAssetId,
  candidate,
  source,
  onChange
}: {
  nodeId: string;
  side: "uk" | "us";
  spelling: string;
  inheritedSpeech?: SpellingSpeechV3;
  inheritedAudioAssetId?: string;
  candidate: PronunciationSynthesisCandidateV3;
  source: PronunciationSpeechSourceV3;
  onChange: (candidate: PronunciationSynthesisCandidateV3) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const { edit: canEdit } = useContentEditPermissions();
  const open = useRef<SpellingSettingsOpener | null>(null);
  const dedicated = candidate.spelling_speech;
  const speech = dedicated ?? inheritedSpeech;
  const content = spellingSpeechContent(speech, side) ?? {
    version: 2 as const,
    text: spelling,
    annotations: []
  };
  const profile = speech?.voice_profile;
  const activeLocales =
    source === "spelling" ? ([side === "uk" ? "en-GB" : "en-US"] as const) : [];
  const label = t("spelling_speech_settings", {
    side: t(side === "uk" ? "dialect_uk" : "dialect_us")
  });

  return (
    <>
      <Button
        className="word-synthesis-source-settings"
        type="text"
        size="small"
        disabled={!canEdit}
        icon={<SettingsIcon />}
        aria-label={label}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          open.current?.({ dialect: side });
        }}
      />
      <V3VoiceTextField
        key={spelling}
        nodeId={nodeId}
        field={`synthesis.${side}.spelling_speech`}
        ariaLabel={label}
        value={content}
        mode="spelling"
        presentation="settings"
        dialect={side}
        spellingTextOnly
        spellingSettingsRef={open}
        spellingAudioScope={{ activeLocales, requiredLocales: activeLocales }}
        voiceProfile={
          dedicated || !profile
            ? profile
            : clearVoiceAudio(spellingVoiceProfileForSide(profile, side))
        }
        audioAssets={speech?.audio_assets?.flatMap((asset) => {
          if (speechAccentGroup(asset.locale) !== side) return [];
          if (
            !dedicated &&
            asset.id === inheritedAudioAssetId &&
            asset.is_default === undefined
          )
            return [{ ...asset, is_default: true }];
          return [asset];
        })}
        onChange={() => {}}
        onCommit={(result) => {
          const saved = toRichTextV2(result.value);
          onChange({
            ...candidate,
            source,
            spelling_speech: {
              content: {
                ...saved,
                annotations: saved.annotations.filter(
                  isSpellingSpeechAnnotation
                )
              },
              voice_profile: result.voiceProfile
                ? spellingVoiceProfileForSide(result.voiceProfile, side)
                : { voices: [] },
              ...(result.audioAssets?.length
                ? { audio_assets: result.audioAssets }
                : {})
            }
          });
        }}
      />
    </>
  );
}
