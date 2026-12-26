import { useState } from "react";
import { ColorPicker } from "@tsz/ui/admin/forms";
import { defaultAccent } from "@tsz/ui/admin/appearance";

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
