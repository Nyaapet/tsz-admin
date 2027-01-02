import { useId } from "react";
import { App } from "@nyaapet/ui/admin/overlays";
import { Button, Space } from "@nyaapet/ui/admin/display";

export default function Example() {
  const { message } = App.useApp();
  const key = useId();
  return (
    <Space>
      <Button
        onClick={() =>
          message.open({ key, type: "info", content: "正在检查示例数据" })
        }
      >
        显示提示
      </Button>
      <Button
        onClick={() =>
          message.open({ key, type: "success", content: "示例检查完成" })
        }
      >
        更新提示
      </Button>
    </Space>
  );
}
