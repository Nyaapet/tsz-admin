import { useLexiconEditorTranslation } from "../../i18n/editor";
import { SortableDragHandle as Handle } from "@nyaapet/ui/admin/editor";
import type { ComponentProps } from "react";
export function SortableDragHandle(props: ComponentProps<typeof Handle>) {
  const { t } = useLexiconEditorTranslation();
  return <Handle {...props} help={t("drag_help")} />;
}
