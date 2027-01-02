import { Select } from "@nyaapet/ui/admin/forms";

export default function Example() {
  return (
    <Select
      aria-label="优先级"
      placeholder="选择优先级"
      allowClear
      options={["低", "中", "高"].map((value) => ({ label: value, value }))}
    />
  );
}
