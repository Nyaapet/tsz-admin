import { useState } from "react";
import { Button, Space } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [loose, setLoose] = useState(false);
  return (
    <Space size={loose ? "large" : "small"} wrap>
      <Button aria-pressed={!loose} onClick={() => setLoose(false)}>
        紧凑间距
      </Button>
      <Button aria-pressed={loose} onClick={() => setLoose(true)}>
        宽松间距
      </Button>
    </Space>
  );
}
