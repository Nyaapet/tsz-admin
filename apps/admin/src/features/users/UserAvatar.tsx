import type { AdminUser } from "@tsz/types";
import { Badge, Tag } from "@nyaapet/ui/admin/display";
import { Tooltip } from "@nyaapet/ui/admin/overlays";
import { AccountAvatar, DisabledAccountAvatar } from "@/components/AccountList";
import { usePermission } from "@/lib/auth";
import { useUserTranslation } from "./i18n";
import "./user-management.css";

export function UserAvatar({ user }: { user: AdminUser }) {
  const { t } = useUserTranslation();
  const canReadBasic = usePermission("users.read_basic");
  // 禁用时不加载原头像，也不展示可能尚未刷新的在线状态。
  if (canReadBasic && user.status === "disabled") {
    return <DisabledAccountAvatar label={t("disabled")} />;
  }
  const avatar = (
    <AccountAvatar
      name={user.display_name}
      src={canReadBasic ? user.avatar_url || undefined : undefined}
    />
  );

  if (typeof user.is_online !== "boolean") return avatar;
  const label = t(user.is_online ? "online" : "offline");
  return (
    <Tooltip title={label} placement="left">
      <span className="account-avatar" role="img" aria-label={label}>
        {avatar}
        <span className="user-avatar-indicator" aria-hidden="true">
          <Badge status={user.is_online ? "success" : "default"} />
        </span>
      </span>
    </Tooltip>
  );
}

export function UserStatus({
  status
}: {
  status: NonNullable<AdminUser["status"]>;
}) {
  const { t } = useUserTranslation();
  return (
    <Tag color={status === "active" ? "success" : "default"}>
      {t(status === "active" ? "active" : "disabled")}
    </Tag>
  );
}
