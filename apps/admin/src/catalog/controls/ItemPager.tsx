import { useState } from "react";
import { ItemPager } from "@nyaapet/ui/admin/controls";

export default function Example() {
  const [current, set] = useState(2);
  return <ItemPager current={current} total={8} onChange={set} />;
}
