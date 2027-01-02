import { useState } from "react";
import { App } from "@nyaapet/ui/admin/overlays";
import { Button } from "@nyaapet/ui/admin/display";

export default function Example() {
  const { modal } = App.useApp();
  const [unread, setUnread] = useState(3);
  return unread ? (
    <Button
      onClick={() =>
        modal.confirm({
          title: "将全部消息标为已读？",
          content: `当前有 ${unread} 条未读消息。`,
          width: 480,
          okText: "标为已读",
          cancelText: "取消",
          onOk: () => setUnread(0)
        })
      }
    >
      全部标为已读
    </Button>
  ) : (
    <Button onClick={() => setUnread(3)}>恢复未读状态</Button>
  );
}
