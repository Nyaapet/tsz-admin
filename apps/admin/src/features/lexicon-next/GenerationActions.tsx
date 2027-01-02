import { useContext } from "react";
import { Bot, Sparkles } from "lucide-react";
import { Button } from "@nyaapet/ui/admin/display";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { GenerationContext } from "./generationContext";

export function EntryAssistantButton({ basics = false }: { basics?: boolean }) {
  const Icon = basics ? Sparkles : Bot;
  const open = useContext(GenerationContext);
  const { t } = useLexiconEditorTranslation();
  return open ? (
    <Button
      size="small"
      icon={<Icon aria-hidden="true" />}
      onClick={(event) => open(event.currentTarget)}
    >
      {t("entry_ai_assistant")}
    </Button>
  ) : null;
}

export function StartEntryAssistantButton({
  compact,
  resume,
  disabled,
  loading,
  onStart
}: {
  disabled?: boolean;
  loading?: boolean;
  onStart: () => void;
  compact?: boolean;
  resume?: boolean;
}) {
  const { t } = useLexiconEditorTranslation();
  return (
    <Button
      size={compact ? "middle" : "large"}
      htmlType="button"
      icon={<Sparkles aria-hidden="true" />}
      disabled={disabled}
      loading={loading}
      onClick={onStart}
    >
      {resume ? t("next_editor_resume_assistant") : t("entry_ai_start_task")}
    </Button>
  );
}
