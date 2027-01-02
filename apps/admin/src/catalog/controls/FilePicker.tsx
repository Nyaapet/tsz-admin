import { useRef, useState } from "react";
import { Paperclip } from "lucide-react";
import { FilePicker } from "@nyaapet/ui/admin/controls";
import { Button, Space } from "@nyaapet/ui/admin/display";
export default function Example() {
  const input = useRef<HTMLInputElement>(null);
  const [name, set] = useState("");
  return (
    <Space wrap>
      <FilePicker
        ref={input}
        aria-label="选择文档"
        onFiles={([file]) => set(file?.name ?? "")}
      />
      <Button icon={<Paperclip />} onClick={() => input.current?.click()}>
        选择文件
      </Button>
      {name && <span role="status">{name}</span>}
    </Space>
  );
}
