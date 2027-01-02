import {
  UnplugIcon,
  ChevronDownIcon,
  LogOutIcon,
  SettingsIcon
} from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { App } from "@nyaapet/ui/admin/overlays";
import { Button, Typography } from "@nyaapet/ui/admin/display";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AdminText, useAdminTranslation } from "@/i18n";
import { useAuthStore } from "@/lib/auth";
import { adminReleaseId, adminVersion } from "@/lib/release";
import { AdminAvatar, adminAvatarStyle } from "./adminAvatar";
import { useAdminLogout, useAdminLogoutAll } from "./useAdminLogout";

import "./admin-header.css";

/** 顶栏账户菜单直接使用登录或会话恢复写入的 profile，不额外请求。 */
export function AdminHeader({ showRole = false }: { showRole?: boolean }) {
  const { t } = useAdminTranslation();
  const { modal } = App.useApp();
  const profile = useAuthStore((s) => s.profile);
  const logout = useAdminLogout();
  const logoutAll = useAdminLogoutAll();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const name = profile?.display_name ?? t("account_admin");
  // 未映射的 role（后端将来新增等级、前端未跟上）回退「管理员」，不留空白角色行。
  const roleLabel = t(
    profile?.role === "super_admin"
      ? "account_super_admin"
      : profile?.role === "admin"
        ? "account_standard_admin"
        : "account_admin"
  );

  // 选一项后先收起菜单，再执行动作（个人设置走 SPA 导航，登出走整页跳转）。
  const goProfileSettings = () => {
    setOpen(false);
    navigate("/settings/profile");
  };
  const doLogout = () => {
    setOpen(false);
    void logout();
  };
  // 「退出所有设备」会把当前这台一起踢下线，误点代价高：二次确认。
  const doLogoutAll = () => {
    setOpen(false);
    const confirmation = modal.confirm({
      title: <AdminText message="account_sign_out_all" />,
      content: <AdminText message="account_sign_out_all_confirm" />,
      okText: <AdminText message="account_confirm_sign_out_all" />,
      okButtonProps: { danger: true },
      // 使用 close 回调自行收尾，避免 antd 再次抛出拒绝的 Promise。
      onOk: (close: () => void) => {
        confirmation.update({ okButtonProps: { danger: true, loading: true } });
        void logoutAll().then(close, () => {
          confirmation.update({
            content: (
              <Typography.Text type="danger" role="alert">
                <AdminText message="account_sign_out_all_failed" />
              </Typography.Text>
            ),
            okButtonProps: { danger: true, loading: false }
          });
        });
      }
    });
  };

  return (
    <Dialog.Root modal={false} open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button
          type="text"
          className="admin-header-trigger"
          aria-label={t("account_menu")}
        >
          {showRole ? (
            <>
              <span className="admin-header-badge" aria-hidden="true">
                {adminAvatarStyle(profile?.role).icon}
              </span>
              <span className="admin-header-level">{roleLabel}</span>
            </>
          ) : (
            <AdminAvatar level={profile?.role} size={26} />
          )}
          <ChevronDownIcon aria-hidden="true" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Content
        className="console-menu-panel admin-header-menu"
        aria-describedby={undefined}
      >
        <Dialog.Title className="sr-only">{t("account_menu")}</Dialog.Title>
        <div className="admin-header-identity">
          <AdminAvatar level={profile?.role} size={36} />
          <div className="admin-header-name">
            <Typography.Text strong ellipsis title={name}>
              {name}
            </Typography.Text>
            <span className="admin-header-role">{roleLabel}</span>
          </div>
        </div>
        <div className="admin-header-actions">
          <Button
            type="text"
            icon={<SettingsIcon />}
            onClick={goProfileSettings}
          >
            {t("account_settings")}
          </Button>
          <Button type="text" icon={<LogOutIcon />} onClick={doLogout}>
            {t("account_sign_out")}
          </Button>
          <Button
            type="text"
            danger
            icon={<UnplugIcon />}
            onClick={doLogoutAll}
          >
            {t("account_sign_out_all")}
          </Button>
        </div>
        <dl className="admin-header-release">
          <dt>{t("account_version")}</dt>
          <dd>
            <Typography.Text
              ellipsis={{ tooltip: adminVersion }}
              copyable={{
                text: adminVersion,
                tooltips: [t("account_copy_version")]
              }}
            >
              {adminVersion}
            </Typography.Text>
          </dd>
          <dt>{t("account_build")}</dt>
          <dd className="admin-header-build">
            <Typography.Text
              ellipsis={{ tooltip: adminReleaseId }}
              copyable={{
                text: adminReleaseId,
                tooltips: [t("account_copy_build")]
              }}
            >
              {adminReleaseId}
            </Typography.Text>
          </dd>
        </dl>
      </Dialog.Content>
    </Dialog.Root>
  );
}
