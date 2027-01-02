import { useState } from "react";
import { Input } from "@nyaapet/ui/admin/forms";
import { Flex } from "@nyaapet/ui/admin/display";

export default function Example() {
  const [term, setTerm] = useState("");
  const names = ["设计系统", "界面评审", "设计规范", "用户访谈"];
  const matches = names.filter((name) => name.includes(term));
  return (
    <Flex vertical gap="small">
      <Input.Search
        aria-label="搜索项目"
        placeholder="输入项目名称"
        allowClear
        enterButton="搜索"
        onSearch={(value) => setTerm(value.trim())}
      />
      <output>
        {term
          ? matches.join("、") || "没有匹配的项目"
          : "共 " + names.length + " 个项目"}
      </output>
    </Flex>
  );
}
