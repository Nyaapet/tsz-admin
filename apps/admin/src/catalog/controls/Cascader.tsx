import { useState } from "react";
import { Cascader } from "@nyaapet/ui/admin/forms";
import { Flex } from "@nyaapet/ui/admin/display";

const groups = [
  { value: "设计", children: ["交互设计", "视觉设计"] },
  { value: "研发", children: ["客户端", "服务端"] }
].map(({ value, children }) => ({
  value,
  label: value,
  children: children.map((item) => ({ value: item, label: item }))
}));

export default function Example() {
  const [path, setPath] = useState(["设计", "交互设计"]);
  return (
    <Flex vertical gap="small" role="group" aria-label="团队与岗位">
      <Cascader.Panel
        options={groups}
        value={path}
        onChange={(values) => setPath(values.map(String))}
      />
      <output>{path.join(" / ")}</output>
    </Flex>
  );
}
