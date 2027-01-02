import { Checkbox } from "@nyaapet/ui/admin/forms";

export default function Example() {
  return (
    <Checkbox.Group
      role="group"
      aria-label="提醒渠道"
      options={["站内信", "邮件", "短信"]}
      defaultValue={["站内信", "邮件"]}
    />
  );
}
