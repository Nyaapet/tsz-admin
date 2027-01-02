import { useState } from "react";
import { Input } from "@nyaapet/ui/admin/forms";
import { Button, Space } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [count, setCount] = useState(2);
  return (
    <Space.Compact block>
      <Button
        aria-label="减少数量"
        disabled={count === 1 || undefined}
        onClick={() => setCount(count - 1)}
      >
        −
      </Button>
      <Input aria-label="数量" value={count} readOnly />
      <Button
        aria-label="增加数量"
        disabled={count === 9 || undefined}
        onClick={() => setCount(count + 1)}
      >
        +
      </Button>
    </Space.Compact>
  );
}
