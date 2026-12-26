import { useUserTranslation, UserText } from "./i18n";
import { UserActionErrorText } from "./action-error";
import { AdminTable as Table } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
// 用户目录按独立权限展示资料；敏感资源在详情中按需读取。
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Flex,
  PageHeader,
  Tag,
  CopyableText,
  Typography,
  RetryAlert
} from "@tsz/ui/admin/display";
import {
  App,
  Dropdown,
  Modal,
  pendingModalProps
} from "@tsz/ui/admin/overlays";
import { Segmented } from "@tsz/ui/admin/forms";
import { type TableColumnsType } from "@tsz/ui/admin/table";
import {
  ChevronDown,
  MoreHorizontal,
  Pencil,
  RotateCwIcon,
  Trash2,
  UserIcon
} from "lucide-react";
import dayjs from "dayjs";
import { useEffect, useState } from "react";
import type { AdminUser, Role } from "@tsz/types";

import { useAuthStore, usePermission } from "@/lib/auth";
import { useSetUserStatus, useUserList } from "./api";
import { EditUserModal } from "./EditUserModal";
import { roleLabel, levelColor } from "./labels";
import type { UserFilterValues, UserRoleTab } from "./listQuery";
import { UserDetailDrawer } from "./UserDetailDrawer";
import { UserFilters } from "./UserFilters";
import "./user-management.css";

function roleTabs(t: ReturnType<typeof useUserTranslation>["t"]) {
  return [
    { label: t("all"), value: "all" as const },
    { label: t("role_teacher"), value: "teacher" as const },
    { label: t("role_student"), value: "student" as const }
  ];
}

function UserAvatar({
  name,
  src,
  size = "middle"
}: {
  name: string;
  src?: string;
  size?: "small" | "middle" | "large" | number;
}) {
  const tone =
    [...name].reduce((sum, character) => sum + character.codePointAt(0)!, 0) %
    4;
  return (
    <Avatar
      className="user-management-avatar"
      data-avatar-tone={tone}
      src={src || undefined}
      size={size}
    >
      {name.trim().slice(0, 1) || "?"}
    </Avatar>
  );
}

function shortUserId(value: string): string {
  return value.length > 14 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;
}

function UserIdCopy({ value }: { value: string }) {
  return (
    <Typography.Text ellipsis={{ tooltip: value }} copyable={{ text: value }}>
      {shortUserId(value)}
    </Typography.Text>
  );
}

export function UserManagement() {
  const { t } = useUserTranslation();
  const { message } = App.useApp();
  const canReadBasic = usePermission("users.read_basic");
  const canEdit = usePermission("users.edit");
  const canSetStatus = usePermission("users.set_status");
  const canReadSensitive = usePermission("users.read_sensitive");
  const connectionError = useAuthStore((state) => state.connectionError);

  const [filterResetKey, setFilterResetKey] = useState(0);
  const [compactTable, setCompactTable] = useState(
    () => typeof window !== "undefined" && window.innerWidth <= 1210
  );
  const [filters, setFilters] = useState<UserFilterValues>({});
  const [role, setRole] = useState<UserRoleTab>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [detailUser, setDetailUser] = useState<AdminUser | null>(null);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [openActionUserId, setOpenActionUserId] = useState<string | null>(null);

  useEffect(() => {
    const update = () => setCompactTable(window.innerWidth <= 1210);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const listQuery = useUserList({
    filters,
    role: canReadBasic ? role : "all",
    page,
    pageSize
  });
  const setStatus = useSetUserStatus();

  const onlineCount = listQuery.data?.online_count;
  const rows = listQuery.data?.items ?? [];
  const total = listQuery.data?.page.total ?? 0;

  const selectedUser = rows.find((row) => row.id === detailUser?.id) ?? null;

  // 仅用已完成的当前查询校正页码和选择，翻页占位数据仍属于上一次查询。
  if (
    listQuery.isSuccess &&
    !listQuery.isPlaceholderData &&
    !listQuery.isFetching
  ) {
    const lastPage = Math.max(1, Math.ceil(total / pageSize));
    if (page > lastPage) setPage(lastPage);
    if (detailUser && !selectedUser) setDetailUser(null);
  }

  const applyFilters = (values: UserFilterValues) => {
    setFilters(values);
    setPage(1);
  };

  const changeRole = (next: UserRoleTab) => {
    setRole(next);
    setPage(1);
  };

  const [statusTarget, setStatusTarget] = useState<AdminUser | null>(null);
  const [statusError, setStatusError] = useState<{ cause: unknown }>();
  const verb = t(statusTarget?.status === "active" ? "disable" : "enable");
  const confirmStatus = async () => {
    if (!canSetStatus || !statusTarget?.status || setStatus.isPending) return;
    const next = statusTarget.status === "active" ? "disabled" : "active";
    setStatusError(undefined);
    try {
      await setStatus.mutateAsync({ id: statusTarget.id, status: next });
    } catch (err) {
      setStatusError({ cause: err });
      return;
    }
    void message.success(
      <UserText message={next === "disabled" ? "disabled" : "enabled"} />
    );
    setStatusTarget(null);
  };
  const confirmToggleStatus = (record: AdminUser) => {
    if (!canSetStatus || !record.status) return;
    setStatusError(undefined);
    setStatusTarget(record);
  };
  const columns: TableColumnsType<AdminUser> = [
    {
      title: t("user_id"),
      dataIndex: "id",
      width: 140,
      hidden: true,
      // 保留字段键，让旧列偏好仍可恢复独立 ID 列。
      render: (id: string) => <UserIdCopy value={id} />
    },
    {
      title: t("avatar"),
      dataIndex: "avatar_url",
      width: 64,
      hidden: true,
      render: (src: string) => (
        <Avatar src={src || undefined} icon={<UserIcon />} />
      )
    },
    {
      title: t("user"),
      dataIndex: "display_name",
      width: compactTable ? 170 : 250,
      fixed: "left",
      ellipsis: true,
      render: (name: string, record) => (
        <div className="user-management-identity">
          <UserAvatar
            name={name}
            src={canReadBasic ? record.avatar_url || undefined : undefined}
          />
          <div className="user-management-identity-copy">
            <Button
              type="link"
              title={name}
              className="admin-table-text-action user-management-name"
              onClick={() => setDetailUser(record)}
            >
              {name}
            </Button>
            {canReadBasic && <UserIdCopy value={record.id} />}
          </div>
        </div>
      )
    },
    {
      title: t("roles"),
      dataIndex: "roles",
      width: compactTable ? 70 : 140,
      hidden: !canReadBasic,
      render: (roles: Role[]) => (
        <span className="user-management-roles">
          {(roles ?? []).map((r) => roleLabel(r, t)).join(" / ") || "-"}
        </span>
      )
    },
    {
      title: t("teacher_certification"),
      dataIndex: "teacher_verified",
      width: 110,
      hidden: true,
      render: (verified: boolean) =>
        verified === undefined ? (
          "—"
        ) : (
          <Tag color={verified ? "success" : "default"}>
            {verified ? t("verified") : t("unverified")}
          </Tag>
        )
    },
    {
      title: t("level"),
      dataIndex: "learning_settings",
      width: 100,
      hidden: true,
      render: (settings: AdminUser["learning_settings"]) =>
        settings ? (
          <Tag color={levelColor(settings.cefr_level)}>
            {settings.cefr_level}
          </Tag>
        ) : (
          t("not_set")
        )
    },
    {
      title: t("contact"),
      dataIndex: "phone",
      width: compactTable ? 165 : 300,
      hidden: !canReadSensitive,
      render: (p: string | undefined, record) =>
        canReadSensitive ? (
          <div className="user-management-contact">
            <CopyableText value={p} ellipsis />
            <CopyableText value={record.email} ellipsis />
          </div>
        ) : (
          t("unauthorized")
        )
    },
    {
      title: t("email"),
      dataIndex: "email",
      width: compactTable ? 130 : 200,
      hidden: true,
      render: (e?: string) =>
        canReadSensitive ? (
          <CopyableText value={e} ellipsis={150} />
        ) : (
          t("unauthorized")
        )
    },
    {
      title: t("created"),
      dataIndex: "created_at",
      width: 200,
      render: (t: string) => dayjs(t).format("YYYY-MM-DD HH:mm")
    },
    {
      title: t("updated"),
      dataIndex: "updated_at",
      width: 160,
      hidden: true,
      render: (t?: string) => (t ? dayjs(t).format("YYYY-MM-DD HH:mm") : "-")
    },
    {
      title: t("account_status"),
      dataIndex: "status",
      width: compactTable ? 80 : 120,
      hidden: !canReadBasic,
      render: (s: AdminUser["status"]) =>
        s === undefined ? (
          "—"
        ) : (
          <Badge
            status={s === "active" ? "success" : "default"}
            text={s === "active" ? t("active") : t("disabled")}
          />
        )
    },
    {
      title: t("online_status"),
      dataIndex: "is_online",
      width: compactTable ? 80 : 120,
      render: (online?: boolean) =>
        online === undefined ? (
          "—"
        ) : (
          <Badge
            status={online ? "success" : "default"}
            text={t(online ? "online" : "offline")}
          />
        )
    },
    {
      title: t("actions"),
      key: "action",
      width: compactTable ? 150 : 150,
      fixed: "right",
      render: (_: unknown, record) => (
        <div className="word-list-row-actions user-management-actions">
          <div className="word-list-primary-actions">
            <Button
              type="link"
              size="small"
              className="word-list-row-action"
              onClick={() => setDetailUser(record)}
            >
              {t("details")}
            </Button>
          </div>
          <Dropdown
            placement="bottomRight"
            open={openActionUserId === record.id}
            onOpenChange={(open) =>
              setOpenActionUserId(open ? record.id : null)
            }
            trigger={["hover", "click"]}
            classNames={{ root: "word-list-action-menu" }}
            menu={{
              onClick: () => setOpenActionUserId(null),
              items: [
                {
                  key: "edit",
                  label: canEdit
                    ? t("edit_name")
                    : `${t("edit_name")}（${t("edit_permission")}）`,
                  icon: <Pencil size={14} />,
                  disabled: !canEdit,
                  onClick: () => setEditingUser(record)
                },
                { type: "divider", key: "divider" },
                {
                  key: "status",
                  label: `${canReadBasic && record.status === "disabled" ? t("enable") : t("disable")}${!canSetStatus ? `（${t("status_permission")}）` : ""}`,
                  icon: <MoreHorizontal size={14} />,
                  danger: record.status === "active",
                  disabled: !canSetStatus || !record.status,
                  onClick: () => confirmToggleStatus(record)
                },
                { type: "divider", key: "delete-divider" },
                {
                  key: "delete",
                  label: `${t("delete")}（${t("delete_unavailable")}）`,
                  icon: <Trash2 size={14} />,
                  danger: true,
                  disabled: true
                }
              ]
            }}
          >
            <Button
              type="text"
              size="small"
              className="word-list-more-action"
              aria-label={`${record.display_name} ${t("more_actions")}`}
              aria-haspopup="menu"
              aria-expanded={openActionUserId === record.id}
              onClick={() => setOpenActionUserId(record.id)}
              onFocus={() => setOpenActionUserId(record.id)}
            >
              {t("more_actions")}
              <ChevronDown aria-hidden="true" />
            </Button>
          </Dropdown>
        </div>
      )
    }
  ];
  const visibleColumns = columns.filter((column) => {
    if (!("dataIndex" in column)) return true;
    const dataIndex = Array.isArray(column.dataIndex)
      ? column.dataIndex.join(".")
      : String(column.dataIndex);
    if (
      !canReadBasic &&
      [
        "id",
        "avatar_url",
        "roles",
        "teacher_verified",
        "learning_settings",
        "updated_at",
        "status"
      ].includes(dataIndex)
    )
      return false;
    if (!canReadSensitive && ["phone", "email"].includes(dataIndex))
      return false;
    if (dataIndex === "is_online") return onlineCount !== undefined;
    return true;
  });

  return (
    <Flex vertical gap={16} className="user-management-page">
      {statusTarget && (
        <Modal
          open
          title={t(
            statusTarget.status === "active" ? "disable_title" : "enable_title",
            { name: statusTarget.display_name }
          )}
          okText={verb}
          cancelText={t("cancel")}
          {...pendingModalProps(setStatus.isPending)}
          okButtonProps={{ danger: statusTarget.status === "active" }}

          onCancel={() => {
            if (!setStatus.isPending) setStatusTarget(null);
          }}
          onOk={() => void confirmStatus()}
        >
          <div className="user-management-action-target">
            <strong>{statusTarget.display_name}</strong>
            {canReadBasic && <UserIdCopy value={statusTarget.id} />}
            {canReadSensitive && (statusTarget.phone || statusTarget.email) && (
              <span>{statusTarget.phone ?? statusTarget.email}</span>
            )}
          </div>
          <p>
            {t(
              statusTarget.status === "active" ? "disable_help" : "enable_help"
            )}
          </p>
          {statusError && (
            <Alert
              type="error"
              title={
                <UserActionErrorText
                  error={statusError.cause}
                  fallback="operation_failed"
                />
              }
            />
          )}
        </Modal>
      )}

      <PageHeader
        className="user-management-header"
        title={t("title")}
        actions={
          <Button
            type="default"
            size="middle"
            icon={<RotateCwIcon />}
            onClick={() => void listQuery.refetch()}
            loading={listQuery.isFetching}
          >
            {t("refresh")}
          </Button>
        }
      >
        {onlineCount !== undefined && t("online_count", { count: onlineCount })}
      </PageHeader>

      <UserFilters
        showPresence={onlineCount !== undefined}
        key={filterResetKey}
        onSearch={applyFilters}
        onReset={() => applyFilters({})}
      />

      <Card size="small">
        {listQuery.isError && !connectionError && (
          <RetryAlert
            showIcon
            style={{ marginBottom: 12 }}
            title={t("load_failed")}
            description={listQuery.error.message}
            retryLabel={t("retry")}
            onRetry={() => void listQuery.refetch()}
            retrySize="small"
          />
        )}

        <Table<AdminUser>
          toolbar={
            canReadBasic && (
              <div className="user-management-toolbar-primary">
                <Segmented<UserRoleTab>
                  variant="surface"
                  aria-label={t("roles")}
                  options={roleTabs(t)}
                  value={role}
                  onChange={changeRole}
                />
                <span className="user-management-total">
                  {t("user_total", { count: total })}
                </span>
              </div>
            )
          }

          tableId="users"
          locale={{
            emptyText: (
              <TableEmptyState
                message={t("empty_users")}
                filtered={
                  !!(
                    filters.q?.trim() ||
                    filters.registeredDate ||
                    filters.isOnline !== undefined ||
                    (canReadBasic && role !== "all")
                  )
                }
                onResetFilters={() => {
                  applyFilters({});
                  setRole("all");
                  setFilterResetKey((key) => key + 1);
                }}
              />
            )
          }}
          rowKey="id"
          rowClassName={(record) =>
            record.id === detailUser?.id ? "user-management-row-selected" : ""
          }
          size="middle"
          columns={visibleColumns}
          dataSource={rows}
          loading={listQuery.isPending}
          scroll={{ x: "max-content" }}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (count) => t("total", { count }),
            pageSizeOptions: [10, 20, 50],
            onChange: (nextPage, nextSize) => {
              setPage(nextSize !== pageSize ? 1 : nextPage);
              setPageSize(nextSize);
            }
          }}
        />
      </Card>

      <UserDetailDrawer
        user={selectedUser}
        onClose={() => setDetailUser(null)}
        onEdit={
          canEdit && selectedUser
            ? () => setEditingUser(selectedUser)
            : undefined
        }
      />
      <EditUserModal user={editingUser} onClose={() => setEditingUser(null)} />
    </Flex>
  );
}
