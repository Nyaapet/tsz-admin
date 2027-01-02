import { useState } from "react";
import { DirectoryLayout, EditorContainer } from "@nyaapet/ui/admin/editor";
import { NavItem } from "@nyaapet/ui/admin/controls";
import { Card } from "@nyaapet/ui/admin/display";
export default function Example() {
  const [active, set] = useState("个人资料");
  return (
    <EditorContainer>
      <DirectoryLayout
        directory={
          <Card size="small">
            {["个人资料", "登录方式"].map((title) => (
              <NavItem
                key={title}
                title={title}
                active={active === title}
                onClick={() => set(title)}
              />
            ))}
          </Card>
        }
      >
        <Card>{active === "个人资料" ? "头像与昵称" : "密码与验证"}</Card>
      </DirectoryLayout>
    </EditorContainer>
  );
}
