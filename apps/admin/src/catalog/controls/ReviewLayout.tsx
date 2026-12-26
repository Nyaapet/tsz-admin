import { ReviewLayout, EditorContainer } from "@tsz/ui/admin/editor";
import { Card, Button } from "@tsz/ui/admin/display";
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
