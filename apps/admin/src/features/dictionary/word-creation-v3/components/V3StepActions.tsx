import type { ComponentProps } from "react";
import { EditorActions } from "@nyaapet/ui/admin/editor";

// 词库原有各步骤按内容区分别预留底部间距。
export function V3StepActions(
  props: Omit<ComponentProps<typeof EditorActions>, "reserveSpace">
) {
  return <EditorActions {...props} reserveSpace={false} />;
}
