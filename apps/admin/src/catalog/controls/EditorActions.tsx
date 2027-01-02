import { useState } from "react";
import { EditorActions } from "@nyaapet/ui/admin/editor";
import { Button } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [step, set] = useState(1);
  return (
    <EditorActions inline status={`第 ${step} 步，共 3 步`}>
      <Button disabled={step === 1 || undefined} onClick={() => set(step - 1)}>
        上一步
      </Button>
      <Button onClick={() => set(step === 3 ? 1 : step + 1)}>
        {step === 3 ? "重新开始" : "下一步"}
      </Button>
    </EditorActions>
  );
}
