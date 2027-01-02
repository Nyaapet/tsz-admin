import { InputNumber } from "@nyaapet/ui/admin/forms";

export default function Example() {
  return (
    <InputNumber
      aria-label="提醒间隔"
      min={5}
      max={60}
      step={5}
      defaultValue={15}
      precision={0}
      suffix="分钟"
    />
  );
}
