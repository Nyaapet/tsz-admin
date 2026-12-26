import { useTableTranslation } from "@/components/table-i18n";
import type { ConsoleOutletContext } from "@/layouts/ConsoleLayout";
import { useOutletContext } from "react-router-dom";
import { Empty } from "@tsz/ui/admin/display";
import { Button as UIAction, Theme } from "@nyaapet/ui";
import "@nyaapet/ui/styles.css";
import type { CSSProperties } from "react";

const adminUiStyle = {
  "--ny-fill": "var(--ui-color-primary)",
  "--ny-ink": "var(--ui-color-primary-ink)",
  "--ny-text": "var(--ui-color-text)",
  "--ny-muted": "var(--ui-color-text-secondary)",
  "--ny-surface": "var(--ui-color-bg-container)",
  "--ny-border": "var(--ui-color-border)"
} as CSSProperties;

export function TableEmptyState({
  message,
  filtered = false,
  filteredMessage,
  onResetFilters
}: {
  message: string;
  filtered?: boolean;
  filteredMessage?: string;
  onResetFilters?: () => void;
}) {
  const { t } = useTableTranslation();
  const { theme } = useOutletContext<ConsoleOutletContext | undefined>() ?? {};
  return (
    <Empty
      description={filtered ? (filteredMessage ?? t("no_matches")) : message}
    >
      {filtered && onResetFilters && (
        <Theme
          mode={theme ?? "system"}
          style={adminUiStyle}
          className="contents"
        >
          <UIAction variant="default" onClick={onResetFilters}>
            {t("reset_filters")}
          </UIAction>
        </Theme>
      )}
    </Empty>
  );
}
