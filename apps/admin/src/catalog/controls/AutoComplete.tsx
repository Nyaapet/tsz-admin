import { useState } from "react";
import { AutoComplete } from "@nyaapet/ui/admin/forms";

const options = ["设计系统", "设计规范", "设计评审", "项目复盘"];

export default function Example() {
  const [value, setValue] = useState("");
  return (
    <AutoComplete
      aria-label="项目名称"
      placeholder="输入项目名称或从建议中选择"
      allowClear
      value={value}
      onChange={(text) => setValue(text ?? "")}
      options={options
        .filter((item) => item.includes(value.trim()))
        .map((item) => ({ value: item }))}
    />
  );
}
