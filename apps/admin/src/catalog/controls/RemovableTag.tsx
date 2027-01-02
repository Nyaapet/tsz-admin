import { useState } from "react";
import { RemovableTag } from "@nyaapet/ui/admin/controls";
import { Space } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [tags, set] = useState(["设计", "开发", "运营"]);
  return (
    <Space wrap>
      {tags.map((tag) => (
        <RemovableTag
          key={tag}
          label={tag}
          onRemove={() => set(tags.filter((item) => item !== tag))}
        />
      ))}
    </Space>
  );
}
