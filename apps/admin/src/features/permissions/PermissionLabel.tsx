import type { CSSProperties, ReactNode } from "react";
import { Tag } from "@nyaapet/ui/admin/display";
import { customTagTint } from "./tagColors";
import "./permission-management.css";

export function PermissionLabel({
  color,
  children
}: {
  color?: string;
  children: ReactNode;
}) {
  const tint = customTagTint(color);
  return (
    <Tag
      className={tint ? "permission-label is-custom" : "permission-label"}
      color={tint || color === "default" ? undefined : color}
      style={
        tint ? ({ "--permission-tint": tint } as CSSProperties) : undefined
      }
    >
      {children}
    </Tag>
  );
}
