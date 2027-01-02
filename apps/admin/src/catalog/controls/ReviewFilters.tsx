import { useState } from "react";
import { ReviewFilters } from "@nyaapet/ui/admin/editor";
import { Segmented } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const [closed, collapse] = useState(false);
  const [range, set] = useState("本周");
  return (
    <ReviewFilters
      title="交付进度"
      collapsed={closed}
      onToggle={() => collapse(!closed)}
      filters={
        <Segmented
          aria-label="统计周期"
          value={range}
          options={["本周", "上周"]}
          onChange={(value) => {
            set(value);
            collapse(false);
          }}
        />
      }
    >
      <output>
        {range}完成 {range === "本周" ? 5 : 3} 项
      </output>
    </ReviewFilters>
  );
}
