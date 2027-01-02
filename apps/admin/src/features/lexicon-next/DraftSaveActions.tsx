import { Button, Space } from "@nyaapet/ui/admin/display";
import { Tooltip } from "@nyaapet/ui/admin/overlays";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";

export function DraftSaveActions({
  saving,
  disabled,
  canGenerate,
  onCancel,
  onApply,
  textLabel,
  audioLabel
}: {
  saving: boolean;
  disabled: boolean;
  canGenerate: boolean;
  onCancel: () => void;
  onApply: (withAudio: boolean) => Promise<void>;
  textLabel?: string;
  audioLabel?: string;
}) {
  const { t } = useLexiconEditorTranslation();
  return (
    <Space wrap>
      <Button disabled={saving} onClick={onCancel}>
        {t("cancel")}
      </Button>
      {canGenerate && (
        <Tooltip title={t("next_editor_audio_quota")}>
          <Button
            disabled={disabled || saving}
            onClick={() => void onApply(true)}
          >
            {audioLabel ?? t("next_editor_apply_and_generate_audio")}
          </Button>
        </Tooltip>
      )}
      <Button
        type="primary"
        loading={saving}
        disabled={disabled || saving}
        onClick={() => void onApply(false)}
      >
        {textLabel ?? t("next_editor_apply_text")}
      </Button>
    </Space>
  );
}
