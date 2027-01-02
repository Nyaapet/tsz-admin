import { Input } from "@nyaapet/ui/admin/forms";

export default function Example() {
  return (
    <Input aria-label="名称" placeholder="输入名称" allowClear maxLength={40} />
  );
}
