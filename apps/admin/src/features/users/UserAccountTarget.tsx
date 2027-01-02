import { Typography } from "@nyaapet/ui/admin/display";
import type { AdminUser } from "@tsz/types";
import { AccountModalTarget } from "@/components/AccountModal";
import { usePermission } from "@/lib/auth";
import { UserAvatar, UserStatus } from "./UserAvatar";
import { useUserTranslation } from "./i18n";
import "./user-management.css";

function shortUserId(value: string): string {
  return value.length > 14 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;
}

export function UserIdCopy({ value }: { value: string }) {
  return (
    <Typography.Text ellipsis={{ tooltip: value }} copyable={{ text: value }}>
      {shortUserId(value)}
    </Typography.Text>
  );
}

export function UserAccountTarget({ user }: { user: AdminUser }) {
  const { t } = useUserTranslation();
  const canReadBasic = usePermission("users.read_basic");
  const canReadSensitive = usePermission("users.read_sensitive");
  const contact = canReadSensitive && (user.phone || user.email);
  return (
    <AccountModalTarget
      name={user.display_name}
      avatar={<UserAvatar user={user} />}
      status={
        canReadBasic && user.status && <UserStatus status={user.status} />
      }
    >
      {contact && <span className="account-modal-contact">{contact}</span>}
      {canReadBasic && (
        <span className="account-modal-contact user-target-id">
          <span>{t("user_id_spaced")}</span>
          <UserIdCopy value={user.id} />
        </span>
      )}
    </AccountModalTarget>
  );
}
