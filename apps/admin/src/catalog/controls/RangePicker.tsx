import { useId } from "react";
import { DatePicker } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const start = useId();
  const end = useId();
  return (
    <>
      <label className="sr-only" htmlFor={start}>
        开始日期
      </label>
      <label className="sr-only" htmlFor={end}>
        结束日期
      </label>
      <DatePicker.RangePicker
        id={{ start, end }}
        placeholder={["开始日期", "结束日期"]}
        format="YYYY/MM/DD"
      />
    </>
  );
}
