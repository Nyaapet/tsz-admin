import { Popover } from "@nyaapet/ui/admin/overlays";
import { Button } from "@nyaapet/ui/admin/display";

export default function Example() {
  return (
    <Popover
      trigger="click"
      placement="bottom"
      title="可见范围"
      content="仅创建者和受邀成员可以查看。"
    >
      <Button>谁可以查看？</Button>
    </Popover>
  );
}
