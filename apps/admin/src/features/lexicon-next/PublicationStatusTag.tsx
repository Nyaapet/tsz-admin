import { Tag } from "@nyaapet/ui/admin/display";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";

export function PublicationStatusTag({
  status
}: {
  status: "draft" | "published" | "archived";
}) {
  const { t } = useLexiconEditorTranslation();
  return (
    <Tag color={status === "published" ? "success" : "default"}>
      {status === "published"
        ? t("panel_published")
        : status === "archived"
          ? t("next_editor_archived_status")
          : t("panel_draft")}
    </Tag>
  );
}
