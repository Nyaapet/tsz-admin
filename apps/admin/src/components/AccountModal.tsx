import type { ReactNode } from "react";
import { AccountIdentity } from "./AccountList";
import { Modal, type ModalProps } from "@tsz/ui/admin/overlays";
import "./AccountModal.css";

/** 账号与权限操作使用同一套弹窗，退出和提交规则由各操作决定。 */
export function AccountModal({
  className = "",
  width = 480,
  ...props
}: ModalProps) {
  return (
    <Modal
      {...props}
      centered
      width={width}
      className={`account-modal ${className}`.trim()}
    />
  );
}

export function AccountModalTarget({
  name,
  src,
  status,
  children
}: {
  name: string;
  src?: string;
  status?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="account-modal-target">
      <AccountIdentity name={name} src={src}>
        {children}
      </AccountIdentity>
      {status}
    </div>
  );
}
