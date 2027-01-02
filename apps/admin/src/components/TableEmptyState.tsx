import { useTableTranslation } from "@/components/table-i18n";
import { Empty, Button } from "@nyaapet/ui/admin/display";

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
  return (
    <Empty
      description={filtered ? (filteredMessage ?? t("no_matches")) : message}
    >
      {filtered && onResetFilters && (
        <Button type="default" onClick={onResetFilters}>
          {t("reset_filters")}
        </Button>
      )}
    </Empty>
  );
}
