import { useState } from "react";
import { Slider } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const [value, set] = useState(60);
  return (
    <div>
      <output>缩放 {value}%</output>
      <Slider
        ariaLabelForHandle="缩放"
        min={10}
        max={100}
        step={5}
        value={value}
        onChange={set}
      />
    </div>
  );
}
