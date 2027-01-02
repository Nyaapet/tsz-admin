import { useState } from "react";
import { Typography } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [title, setTitle] = useState("春季项目计划");
  return (
    <Typography.Paragraph
      editable={{
        text: title,
        tooltip: "编辑标题",
        maxLength: 40,
        onChange: setTitle
      }}
    >
      {title || "未命名"}
    </Typography.Paragraph>
  );
}
