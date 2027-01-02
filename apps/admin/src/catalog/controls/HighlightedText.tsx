import { useState } from "react";
import { HighlightedText } from "@nyaapet/ui/admin/controls";
import { Input } from "@nyaapet/ui/admin/forms";
export default function Example() {
  const [query, set] = useState("设计");
  return (
    <div>
      <Input
        aria-label="高亮关键词"
        value={query}
        onChange={(e) => set(e.target.value)}
        allowClear
      />
      <p>
        <HighlightedText query={query}>设计规范与设计评审</HighlightedText>
      </p>
    </div>
  );
}
