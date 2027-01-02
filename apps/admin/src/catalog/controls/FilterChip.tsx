import { useState } from "react";
import { FilterChip } from "@nyaapet/ui/admin/controls";
import { Star } from "lucide-react";

export default function Example() {
  const [selected, set] = useState(true);
  return (
    <FilterChip icon={<Star />} pressed={selected} onPressedChange={set}>
      已收藏
    </FilterChip>
  );
}
