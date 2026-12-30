import { useUserTranslation } from "./i18n";
// 详情资料按权限展示；余额、账单、证件分别按需请求。
import {
  Badge,
  Button,
  Card,
  Descriptions,
  Tag,
  CopyableText
} from "@tsz/ui/admin/display";
import { AccountIdentity } from "@/components/AccountList";
import { Pencil } from "lucide-react";
import { useId, type MouseEventHandler } from "react";
import { Drawer } from "@tsz/ui/admin/overlays";
import dayjs from "dayjs";
import type { AdminUser } from "@tsz/types";
import { UserRegistrationRegion, UserResources } from "./UserResources";

import { usePermission } from "@/lib/auth";
import { RevokeTeacherButton } from "@/features/teacher-certification/RevokeTeacherButton";
import { roleLabel, levelColor } from "./labels";
import "./user-management.css";

interface Props {
  user: AdminUser | null;
  onClose: () => void;
  onEdit?: MouseEventHandler<HTMLButtonElement>;
}

function fmt(t?: string): string {
  return t ? dayjs(t).format("YYYY-MM-DD HH:mm") : "-";
}

export function UserDetailDrawer({ user, onClose, onEdit }: Props) {
  const { t } = useUserTranslation();
  const accountTitle = useId();
  const learningTitle = useId();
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
            children:
              (user.roles ?? []).map((r) => roleLabel(r, t)).join(" / ") || "-"
          },
          {
            key: "teacher",
            label: t("teacher_certification"),
            children:
              user.teacher_verified === undefined ? (
                "—"
              ) : (
                <div className="user-detail-teacher">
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
      classNames={{ body: "user-detail-body" }}
      size={640}
      title={t("user_detail_title")}
    >
      {user && (
        <>
          <Card size="small" className="user-detail-summary">
            <AccountIdentity
              name={user.display_name}
              src={canReadBasic ? user.avatar_url || undefined : undefined}
            >
              {((canReadBasic && user.status) ||
                user.is_online !== undefined) && (
                <div className="user-detail-status">
                  {canReadBasic && user.status && (
                    <Badge
                      status={user.status === "active" ? "success" : "default"}
                      text={t(user.status === "active" ? "active" : "disabled")}
                    />
                  )}
                  {user.is_online !== undefined && (
                    <Badge
                      status={user.is_online ? "success" : "default"}
                      text={t(user.is_online ? "online" : "offline")}
                    />
                  )}
                </div>
              )}
            </AccountIdentity>
            {canEdit && onEdit && (
              <Button icon={<Pencil aria-hidden />} onClick={onEdit}>
                {t("edit_name")}
              </Button>
            )}
          </Card>
          <Card
            size="small"
            title={<h2 id={accountTitle}>{t("account_profile")}</h2>}
            aria-labelledby={accountTitle}
          >
            <Descriptions column={1} size="small" items={accountItems} />
          </Card>
          {learningItems.length > 0 && (
            <Card
              size="small"
              title={<h2 id={learningTitle}>{t("identity_learning")}</h2>}
              aria-labelledby={learningTitle}
            >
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
