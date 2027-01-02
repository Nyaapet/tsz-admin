import { useState } from "react";
import { Button, List } from "@nyaapet/ui/admin/display";
export default function Example() {
  const [marked, mark] = useState<string>();
  return (
    <List
      dataSource={["季度复盘", "内容校对", "课程计划"]}
      renderItem={(name) => (
        <List.Item
          key={name}
          actions={[
            <Button
              key="pin"
              type="link"
              size="small"
              aria-pressed={marked === name}
              onClick={() => mark(marked === name ? undefined : name)}
            >
              {marked === name ? "取消标记" : "标记"}
            </Button>
          ]}
        >
          {name}
        </List.Item>
      )}
    />
  );
}
