import { ReviewLayout, EditorContainer } from "@nyaapet/ui/admin/editor";
import { Card, Button } from "@nyaapet/ui/admin/display";
import { useState } from "react";
export default function Example() {
  const [open, set] = useState(true);
  return (
    <EditorContainer>
      <ReviewLayout directory={open && <Card>核对清单</Card>}>
        <Card>
          <Button onClick={() => set(!open)}>
            {open ? "隐藏目录" : "显示目录"}
          </Button>
        </Card>
      </ReviewLayout>
    </EditorContainer>
  );
}
