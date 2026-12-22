import { useContext } from "react";
import { Bot } from "lucide-react";
import { Button } from "@tsz/ui/admin/display";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { GenerationContext } from "./generationContext";

export function EntryAssistantButton() {
  const open = useContext(GenerationContext);
  const { t } = useLexiconEditorTranslation();
  return open ? (
    <Button
      size="small"
      icon={<Bot aria-hidden="true" />}
      onClick={(event) => open(event.currentTarget)}
    >
      {t("entry_ai_assistant")}
    </Button>
  ) : null;
}

export function StartEntryAssistantButton({
  resume,
  disabled,
  loading,
  onStart
}: {
  disabled?: boolean;
  loading?: boolean;
  onStart: () => void;
  resume?: boolean;
}) {
  const { t } = useLexiconEditorTranslation();
  return (
    <Button
      size="large"
      htmlType="button"
      icon={<Bot aria-hidden="true" />}
      disabled={disabled}
      loading={loading}
      onClick={onStart}
    >
      {resume ? t("next_editor_resume_assistant") : t("entry_ai_start_task")}
    </Button>
  );
}
