import { Modal, type ModalProps } from "@nyaapet/ui/admin/overlays";
import "./LexiconEditorModal.css";

/** 只统一编辑窗口的布局。保存、退出、校验和权限仍由各字段的宿主管理。 */
export function LexiconEditorModal({
  className,
  width = 640,
  ...props
}: ModalProps) {
  return (
    <Modal
      {...props}
      width={width}
      className={["lexicon-editor-modal", className].filter(Boolean).join(" ")}
    />
  );
}
