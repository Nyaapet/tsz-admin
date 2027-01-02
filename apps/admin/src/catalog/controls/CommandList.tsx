import { useState } from "react";
import { useCommandList } from "@nyaapet/ui/admin/controls";
import { Input } from "@nyaapet/ui/admin/forms";
import { FileText, Folder } from "lucide-react";
export default function Example() {
  const [open, show] = useState(false);
  const [text, set] = useState("");
  const menu = useCommandList({
    label: "快捷操作",
    open,
    items: [
      {
        value: "file",
        label: "新建文件",
        icon: <FileText />,
        shortcut: "/file"
      },
      {
        value: "folder",
        label: "新建文件夹",
        icon: <Folder />,
        shortcut: "/folder"
      }
    ],
    onSelect: (key) => {
      set("/" + key);
      show(false);
    },
    onClose: () => show(false)
  });
  return (
    <div>
      <Input
        role="combobox"
        aria-expanded={menu.open}
        aria-label="命令"
        {...menu.controls}
        value={text}
        placeholder="点击输入框选择命令"
        onKeyDown={menu.keyDown}
        onFocus={() => show(true)}
        onClick={() => show(true)}
        onBlur={() => show(false)}
        onChange={(e) => {
          set(e.target.value);
          show(true);
        }}
      />
      {menu.list}
    </div>
  );
}
