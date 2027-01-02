import { Radio } from "@nyaapet/ui/admin/forms";

export default function Example() {
  return (
    <Radio.Group
      aria-label="可见范围"
      options={["仅自己", "团队", "所有人"]}
      defaultValue="团队"
    />
  );
}
