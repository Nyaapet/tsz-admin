import { Radio } from "@nyaapet/ui/admin/forms";

export default function Example() {
  return (
    <Radio.Group aria-label="排列方式" optionType="button" defaultValue="list">
      <Radio.Button value="list">列表</Radio.Button>
      <Radio.Button value="grid">网格</Radio.Button>
    </Radio.Group>
  );
}
