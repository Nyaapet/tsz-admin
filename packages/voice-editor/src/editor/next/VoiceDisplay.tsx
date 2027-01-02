import { useVoiceEditorTranslation } from "../i18n";
import { VoiceDisplayName } from "@nyaapet/ui/admin/display";
import type {
  VoiceOption,
  VoiceSetting
} from "@nyaapet/tsz-frontend-core/voice/types";
import { voiceShortName } from "./roles";

export function hasFixedVoiceParameters(voice: VoiceOption) {
  return (
    !voice.supportsRate &&
    !voice.supportsPitch &&
    voice.supportsVolume === false &&
    !voice.styles?.length
  );
}

export function PoolVoiceName({
  voice,
  fallback,
  splitModel = false
}: {
  splitModel?: boolean;
  voice?: VoiceOption;
  fallback: string;
}) {
  const { t } = useVoiceEditorTranslation();
  const displayName = voice
    ? (voice.displayName ?? voiceShortName(voice))
    : fallback;
  if (splitModel && displayName.includes(":")) {
    const split = displayName.indexOf(":");
    return (
      <span className="form-voice-model" title={displayName}>
        <VoiceDisplayName
          displayName={displayName.slice(0, split)}
          gender={voice?.gender}
          genderLabel={t(voice?.gender === "female" ? "female" : "male")}
        />
        <small>{displayName.slice(split + 1)}</small>
      </span>
    );
  }
  return (
    <VoiceDisplayName
      displayName={displayName}
      gender={voice?.gender}
      genderLabel={t(voice?.gender === "female" ? "female" : "male")}
    />
  );
}
export function PoolVoiceRate({ setting }: { setting: VoiceSetting }) {
  const { t } = useVoiceEditorTranslation();
  return (
    <span className="tsz-ve-shared-number" data-label={t("rate")}>
      {((setting.rate_percent + 100) / 100).toFixed(2)}
      <span className="tsz-ve-shared-times">×</span>
    </span>
  );
}
export function PoolVoiceVolume({ setting }: { setting: VoiceSetting }) {
  const { t } = useVoiceEditorTranslation();
  return (
    <span className="tsz-ve-shared-number" data-label={t("volume")}>
      {setting.volume_percent ?? 100}
      <small>%</small>
    </span>
  );
}
