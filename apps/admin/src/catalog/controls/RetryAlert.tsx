import { useState } from "react";
import { Alert, Button, RetryAlert } from "@nyaapet/ui/admin/display";
export default function Example() {
  const [loaded, setLoaded] = useState(false);
  return loaded ? (
    <Alert
      type="success"
      showIcon
      title="列表已更新"
      action={
        <Button size="small" onClick={() => setLoaded(false)}>
          重新演示
        </Button>
      }
    />
  ) : (
    <RetryAlert
      title="列表加载失败"
      description="已保留筛选条件"
      showIcon
      retryLabel="重新加载"
      retrySize="small"
      onRetry={() => setLoaded(true)}
    />
  );
}
