import { Input } from "@nyaapet/ui/admin/forms";
import { Search } from "lucide-react";

export default function Example() {
  return (
    <Input
      aria-label="搜索"
      placeholder="按名称搜索"
      type="search"
      prefix={<Search />}
      allowClear
    />
  );
}
