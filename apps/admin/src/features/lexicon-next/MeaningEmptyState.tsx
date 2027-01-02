import { EmptyState } from "@nyaapet/ui/admin/display";
import type { LucideIcon } from "lucide-react";

export function MeaningEmptyState({
  icon: Icon,
  description
}: {
  icon: LucideIcon;
  description: string;
}) {
  return (
    <EmptyState
      description={
        <span className="lexicon-next-meaning-empty">
          <Icon size={18} aria-hidden="true" />
          {description}
        </span>
      }
    />
  );
}
