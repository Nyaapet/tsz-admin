import { DatePicker } from "@tsz/ui/admin/forms";

export default function Example() {
  return (
    <DatePicker
      aria-label="截止日期"
      placeholder="选择截止日期"
      format="YYYY/MM/DD"
    />
  );
}
