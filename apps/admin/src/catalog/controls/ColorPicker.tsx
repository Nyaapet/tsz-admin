import { useState } from "react";
import { ColorPicker } from "@nyaapet/ui/admin/forms";
import { defaultAccent } from "@nyaapet/ui/admin/appearance";

export default function Example() {
  const [value, setValue] = useState(defaultAccent);
  return (
    <ColorPicker
      aria-label="标记颜色"
      value={value}
      onChange={(color) => setValue(color.toHexString())}
      showText={(color) => color.toHexString().toUpperCase()}
    />
  );
}
