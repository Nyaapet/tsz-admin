import { useState } from "react";
import { Tooltip } from "@nyaapet/ui/admin/overlays";
import { Button } from "@nyaapet/ui/admin/display";
import { Star } from "lucide-react";

export default function Example() {
  const [saved, set] = useState(false);
  const label = saved ? "取消收藏" : "加入收藏";
  return (
    <Tooltip title={label} trigger={["hover", "focus"]}>
      <Button
        aria-label={label}
        aria-pressed={saved}
        icon={<Star fill={saved ? "currentColor" : "none"} />}
        onClick={() => set(!saved)}
      />
    </Tooltip>
  );
}
