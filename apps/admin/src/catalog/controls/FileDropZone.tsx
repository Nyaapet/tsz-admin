import { useState } from "react";
import { FileDropZone } from "@nyaapet/ui/admin/controls";
import { Button } from "@nyaapet/ui/admin/display";
import { Input } from "@nyaapet/ui/admin/forms";
export default function Example() {
  const [files, set] = useState<string[]>([]);
  return (
    <FileDropZone
      hint="松开以添加"
      onFiles={(list) => set(list.map((file) => file.name))}
    >
      <Input aria-label="附件说明" placeholder="将文件拖到这里，或在此粘贴" />
      {files.length > 0 && (
        <p>
          {files.join("、")}{" "}
          <Button type="link" onClick={() => set([])}>
            清空
          </Button>
        </p>
      )}
    </FileDropZone>
  );
}
