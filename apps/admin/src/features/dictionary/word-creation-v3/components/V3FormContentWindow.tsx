import { useOnlineVoiceDraft } from "@tsz/voice-editor/online-draft";
import { FloatingPanel } from "@nyaapet/ui/admin/editor";
import type { ReactNode } from "react";
import { useLexiconEditorTranslation } from "../../i18n/editor";
export function V3FormContentWindow({
  title,
  comparing,
  children,
  footer,
  onClose
}: {
  title: string;
  comparing?: boolean;
  children: ReactNode;
  footer: ReactNode;
  onClose: () => void;
}) {
  const { t } = useLexiconEditorTranslation();

  const onlineDraft = useOnlineVoiceDraft();
  return (
    <FloatingPanel
      title={title}
      centered={!!onlineDraft}
      data-form-studio={onlineDraft || undefined}
      hidden={comparing}
      className="word-content-panel"
      footer={footer}
      labels={{
        drag: t("drag_item", { label: title }),
        expand: t("expand"),
        collapse: t("collapse"),
        close: t("close_content_settings")
      }}
      onClose={onClose}
    >
      {children}
    </FloatingPanel>
  );
}
