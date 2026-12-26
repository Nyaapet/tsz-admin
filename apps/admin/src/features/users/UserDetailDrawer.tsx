import { useUserTranslation } from "./i18n";
// 详情资料按权限展示；余额、账单、证件分别按需请求。
import {
  Avatar,
  Badge,
  Button,
  Card,
  Descriptions,
  Tag,
  CopyableText
} from "@tsz/ui/admin/display";
import { Drawer } from "@tsz/ui/admin/overlays";
import dayjs from "dayjs";
import type { AdminUser } from "@tsz/types";
import { UserRegistrationRegion, UserResources } from "./UserResources";

import { usePermission } from "@/lib/auth";
import { RevokeTeacherButton } from "@/features/teacher-certification/RevokeTeacherButton";
import { roleLabel, levelColor } from "./labels";
import "./user-resources.css";

interface Props {
  user: AdminUser | null;
  onClose: () => void;
  onEdit?: () => void;
}

function fmt(t?: string): string {
  return t ? dayjs(t).format("YYYY-MM-DD HH:mm") : "-";
}

function avatarTone(name: string): number {
  return (
    [...name].reduce((sum, character) => sum + character.codePointAt(0)!, 0) % 4
  );
}

export function UserDetailDrawer({ user, onClose, onEdit }: Props) {
  const { t } = useUserTranslation();
  const canReadBasic = usePermission("users.read_basic");
  const canEdit = usePermission("users.edit");
  const canRevoke = usePermission("teacherapply.revoke");
  const canReadSensitive = usePermission("users.read_sensitive");
  const canReadRegistrationRegion = usePermission(
    "users.read_registration_region"
  );
  const accountItems = user
    ? [
        ...(canReadBasic
          ? [
              {
                key: "id",
                label: t("user_id_spaced"),
                children: <CopyableText value={user.id} />
              }
            ]
          : []),
        {
          key: "phone",
          label: t("phone"),
          children: canReadSensitive ? (
            <CopyableText value={user.phone} />
          ) : (
            t("unauthorized")
          )
        },
        {
          key: "email",
          label: t("email"),
          children: canReadSensitive ? (
            <CopyableText value={user.email} />
          ) : (
            t("unauthorized")
          )
        },
        { key: "created", label: t("created"), children: fmt(user.created_at) },
        ...(canReadRegistrationRegion
          ? [
              {
                key: "registration-region",
                label: t("region"),
                children: (
                  <UserRegistrationRegion key={user.id} userId={user.id} />
                )
              }
            ]
          : []),
        ...(canReadBasic
          ? [
              {
                key: "updated",
                label: t("updated"),
                children: fmt(user.updated_at)
              }
            ]
          : [])
      ]
    : [];
  const learningItems =
    user && canReadBasic
      ? [
          {
            key: "roles",
            label: t("roles"),
            children: (
              <span className="user-management-drawer-roles">
                {(user.roles ?? []).map((r) => roleLabel(r, t)).join(" / ") ||
                  "-"}
              </span>
            )
          },
          {
            key: "teacher",
            label: t("teacher_certification"),
            children: (
              <div className="user-management-drawer-teacher">
                <Tag color={user.teacher_verified ? "success" : "default"}>
                  {user.teacher_verified ? t("verified") : t("unverified")}
                </Tag>
                {canRevoke && user.teacher_verified && (
                  <RevokeTeacherButton userId={user.id} onSuccess={onClose} />
                )}
              </div>
            )
          },
          {
            key: "level",
            label: t("level"),
            children: user.learning_settings ? (
              <Tag color={levelColor(user.learning_settings.cefr_level)}>
                {user.learning_settings.cefr_level}
              </Tag>
            ) : (
              t("not_set")
            )
          },
          {
            key: "english-variant",
            label: t("variant"),
            children: user.learning_settings
              ? user.learning_settings.english_variant === "BrE"
                ? t("british")
                : t("american")
              : t("not_set")
          }
        ]
      : [];
  return (
    <Drawer
      open={!!user}
      onClose={onClose}
      rootClassName="user-management-drawer user-detail-drawer"
      size={680}
      title={t("user_detail_title")}
    >
      {user && (
        <>
          <div className="user-management-drawer-person">
            <Avatar
              className="user-management-avatar"
              data-avatar-tone={avatarTone(user.display_name)}
              src={canReadBasic ? user.avatar_url || undefined : undefined}
              size={52}
            >
              {user.display_name.trim().slice(0, 1) || "?"}
            </Avatar>
            <div className="user-management-drawer-person-copy">
              <h2>{user.display_name}</h2>
              <div className="user-management-drawer-person-status">
                {canReadBasic && (
                  <Badge
                    status={user.status === "active" ? "success" : "default"}
                    text={
                      user.status === "active" ? t("active") : t("disabled")
                    }
                  />
                )}
                {user.is_online !== undefined && (
                  <Badge
                    status={user.is_online ? "success" : "default"}
                    text={t(user.is_online ? "online" : "offline")}
                  />
                )}
              </div>
            </div>
            {canEdit && onEdit && (
              <Button type="text" onClick={onEdit}>
                {t("edit_name")}
              </Button>
            )}
          </div>
          <Card size="small" title={t("account_profile")}>
            <Descriptions column={1} size="small" items={accountItems} />
          </Card>
          {learningItems.length > 0 && (
            <Card size="small" title={t("identity_learning")}>
              <Descriptions column={1} size="small" items={learningItems} />
            </Card>
          )}
          <UserResources
            key={user.id}
            userId={user.id}
            userName={user.display_name}
          />
        </>
      )}
    </Drawer>
  );
}
