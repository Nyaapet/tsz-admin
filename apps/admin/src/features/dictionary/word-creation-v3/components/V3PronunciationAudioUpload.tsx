import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import type { AudioAssetV3, PhonemeLocaleV3 } from "@tsz/types";
import { SettingsIcon } from "lucide-react";
import { Button } from "@nyaapet/ui/admin/display";
import { Popover } from "@nyaapet/ui/admin/overlays";
import { usePermission } from "@/lib/auth";
import { env } from "@/lib/env";
import { adminAudioUploadAdapter } from "../../voice-editor/dataSource";
import { useContentEditPermissions } from "../../contentEditPermissions";
import { useLexiconEditorTranslation } from "../../i18n/editor";
import { useVoiceAudioTasks } from "../voiceSaveContext";
import { speechAccentGroup } from "@tsz/shared";

const VoiceEditor = lazy(() =>
  import("@tsz/voice-editor/editor").then((module) => ({
    default: module.VoiceEditor
  }))
);
const emptyText = { version: 2 as const, text: "", annotations: [] };

export function V3PronunciationAudioUpload({
  nodeId,
  locale,
  label,
  assets,
  onChange
}: {
  nodeId: string;
  locale?: PhonemeLocaleV3;
  label: string;
  assets: AudioAssetV3[];
  onChange: (assets: AudioAssetV3[]) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const { edit } = useContentEditPermissions();
  const allowed = usePermission("speech.upload_audio");
  const [open, setOpen] = useState(false);
  const ready = useRef(true);
  const tasks = useVoiceAudioTasks();
  const accent = speechAccentGroup(locale);
  const scopedAssets = accent
    ? assets.filter((asset) => speechAccentGroup(asset.locale) === accent)
    : assets;
  useLayoutEffect(() => {
    if (!tasks) return;
    const key = `${nodeId}:${locale ?? "common"}:upload`;
    tasks.set(key, async () => ready.current);
    return () => {
      tasks.delete(key);
    };
  }, [nodeId, locale, tasks]);
  return (
    <Popover
      trigger="click"
      open={open}
      onOpenChange={(next) => {
        if (next || ready.current) setOpen(next);
      }}
      content={
        <div className="word-pronunciation-upload">
          <Suspense fallback={t("creation_loading_audio_upload")}>
            <VoiceEditor
              key={`${nodeId}:${locale}`}
              mode="audio-upload"
              contextLabel={label}
              locale={locale}
              readOnly={!edit}
              value={emptyText}
              onChange={() => {}}
              audioUploadAdapter={
                env.VOICE_AUDIO_UPLOAD ? adminAudioUploadAdapter : undefined
              }
              audioUploadAllowed={allowed}
              defaultAudioUploadGender={locale === "en-US" ? "male" : undefined}
              audioAssets={scopedAssets}
              onAudioAssetsChange={(next) => {
                const explicitAccents = new Set(
                  scopedAssets
                    .filter((asset) => asset.is_default !== undefined)
                    .map((asset) => speechAccentGroup(asset.locale))
                );
                const normalized = next.map((asset) =>
                  asset.is_default === undefined &&
                  (!scopedAssets.some((current) => current.id === asset.id) ||
                    explicitAccents.has(speechAccentGroup(asset.locale)))
                    ? { ...asset, is_default: false }
                    : asset
                );
                onChange(
                  accent
                    ? [
                        ...assets.filter(
                          (asset) => speechAccentGroup(asset.locale) !== accent
                        ),
                        ...normalized
                      ]
                    : normalized
                );
              }}
              onValidationChange={(valid) => {
                ready.current = valid;
              }}
            />
          </Suspense>
        </div>
      }
    >
      <Button
        className="word-synthesis-source-settings"
        type="text"
        size="small"
        icon={<SettingsIcon />}
        aria-label={label}
        disabled={!edit}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      />
    </Popover>
  );
}
