import { useId, useState } from "react";
import { Button, Card, Typography } from "@nyaapet/ui/admin/display";

export default function Example() {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return (
    <Card
      aria-labelledby={id}
      title={
        <Typography.Title level={2} id={id}>
          本周安排
        </Typography.Title>
      }
      extra={
        <Button
          type="link"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "收起" : "查看全部"}
        </Button>
      }
    >
      <div>周一　需求确认</div>
      {expanded && (
        <>
          <div>周三　设计评审</div>
          <div>周五　版本验收</div>
        </>
      )}
    </Card>
  );
}
