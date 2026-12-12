import { Button, Space } from "@tsz/ui/admin/display";
import { Tooltip } from "@tsz/ui/admin/overlays";

export function DraftSaveActions({
  saving,
  disabled,
  canGenerate,
  onCancel,
  onApply,
  textLabel = "应用正文",
  audioLabel = "应用并生成配音"
}: {
  saving: boolean;
  disabled: boolean;
  canGenerate: boolean;
  onCancel: () => void;
  onApply: (withAudio: boolean) => Promise<void>;
  textLabel?: string;
  audioLabel?: string;
}) {
  return (
    <Space wrap>
      <Button disabled={saving} onClick={onCancel}>
        取消
      </Button>
      {canGenerate && (
        <Tooltip title="生成配音会使用语音合成额度">
          <Button
            disabled={disabled || saving}
            onClick={() => void onApply(true)}
          >
            {audioLabel}
          </Button>
        </Tooltip>
      )}
      <Button
        type="primary"
        loading={saving}
        disabled={disabled || saving}
        onClick={() => void onApply(false)}
      >
        {textLabel}
      </Button>
    </Space>
  );
}
