import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { EditorSection, EditorSectionTitle } from "@nyaapet/ui/admin/editor";
export { EditorSectionBody as MeaningSectionBody } from "@nyaapet/ui/admin/editor";
import type { ReactNode } from "react";

interface MeaningSectionProps {
  label: string;
  count: number;
  unit: string;
  collapsed: boolean;
  onToggle: () => void;
  extra?: ReactNode;
  headerAction?: ReactNode;
  definitionLocale?: string;
  children: ReactNode;
}

function useSectionLabels({
  label,
  collapsed
}: MeaningSectionProps | Omit<MeaningSectionProps, "children">) {
  const { t } = useLexiconEditorTranslation();
  const actionText = collapsed ? t("expand") : t("collapse");
  return {
    actionText,
    actionLabel: t("toggle_label", { action: actionText, label }),
    toggleLabel: t("toggle_section", { label })
  };
}
export function MeaningSection({
  definitionLocale,
  ...props
}: MeaningSectionProps) {
  return (
    <EditorSection
      {...props}
      locale={definitionLocale}
      {...useSectionLabels(props)}
    />
  );
}
export function MeaningSectionTitle(
  props: Omit<MeaningSectionProps, "children">
) {
  return <EditorSectionTitle {...props} {...useSectionLabels(props)} />;
}
