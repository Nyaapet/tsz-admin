import { Select } from "@nyaapet/ui/admin/forms";

export default function Example() {
  return (
    <Select<string[]>
      aria-label="参与部门"
      mode="multiple"
      placeholder="选择参与部门"
      allowClear
      defaultValue={["设计", "研发"]}
      options={["设计", "研发", "运营", "支持"].map((value) => ({
        value,
        label: value
      }))}
    />
  );
}
