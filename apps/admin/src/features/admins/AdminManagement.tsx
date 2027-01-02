import {
  type AccessTranslation,
  accessLabel,
  useAccessTranslation,
  AccessText
} from "../permissions/i18n";
import {
  AccountIdentity,
  AccountListPage,
  AccountListToolbar,
  DisabledAccountAvatar,
  useCompactAccountTable
} from "@/components/AccountList";
import { AccountModal, AccountModalTarget } from "@/components/AccountModal";
import { AdminTable as Table } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { FilterForm } from "@nyaapet/ui/admin/editor";
import { GatedButton, RemovableTag } from "@nyaapet/ui/admin/controls";
import { useReloadProtection } from "@tsz/shared/recovery";
import {
  ChevronDownIcon,
  KeyRound,
  LockKeyholeIcon,
  MoreHorizontal,
  Pencil,
  PlusIcon,
  RotateCwIcon,
  SearchIcon
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  RetryAlert,
  Typography
} from "@nyaapet/ui/admin/display";
import { App, Dropdown, pendingModalProps } from "@nyaapet/ui/admin/overlays";
import { Form, Input } from "@nyaapet/ui/admin/forms";
import { type TableColumnsType } from "@nyaapet/ui/admin/table";
import dayjs from "dayjs";
import { useRef, useState } from "react";
import type { Admin, AdminLevel, AdminListQuery } from "@tsz/types";
import {
  useAdminList,
  useInvalidateAdmins,
  useAdminPermissionSummary,
  useUpdateAdmin,
  useResetAdminPassword,
  useSetAdminStatus
} from "./api";
import { AdminPermissionEditor } from "@/features/permissions/AdminPermissionEditor";
import { MODULE_LABELS } from "@/features/permissions/labels";
import { CreateAdminModal } from "./CreateAdminModal";
import {
  ADMIN_LEVEL_LABEL,
  ADMIN_LEVEL_OPTIONS,
  adminActionError
} from "./labels";
import { ResetPasswordResult } from "./ResetPasswordResult";
import "./admin-management.css";

type FilterValues = Pick<AdminListQuery, "phone" | "display_name">;
type AdminRoleTab = "all" | AdminLevel;

function formatPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 11
    ? `${digits.slice(0, 3)} ${digits.slice(3, 7)} ${digits.slice(7)}`
    : phone;
}

function adminAvatar(admin: Admin, t: AccessTranslation) {
  return admin.status === "disabled" ? (
    <DisabledAccountAvatar label={t("disabled")} />
  ) : undefined;
}

function AdminTarget({ admin }: { admin: Admin }) {
  const { t } = useAccessTranslation();
  return (
    <AccountModalTarget
      name={admin.display_name}
      avatar={adminAvatar(admin, t)}
      status={
        <Badge
          status={admin.status === "active" ? "success" : "default"}
          text={t(admin.status === "active" ? "active" : "disabled")}
        />
      }
    >
      <span className="account-modal-contact">{formatPhone(admin.phone)}</span>
    </AccountModalTarget>
  );
}

export function AdminManagement() {
  const { t, i18n } = useAccessTranslation();
  const compactTable = useCompactAccountTable();
  const { message } = App.useApp();
  const [form] = Form.useForm<FilterValues>();
  const [editForm] = Form.useForm<{ display_name: string }>();
  const editInput = useRef<HTMLInputElement>(null);
  const [editingAdmin, setEditingAdmin] = useState<Admin | null>(null);
  const [permissionAdmin, setPermissionAdmin] = useState<Admin | null>(null);
  const updateAdmin = useUpdateAdmin();
  const [filters, setFilters] = useState<FilterValues>({});
  const [role, setRole] = useState<AdminRoleTab>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [createOpen, setCreateOpen] = useState(false);
  const [createPending, setCreatePending] = useState(false);
  const [editingAdminChanged, setEditingAdminChanged] = useState(false);
  const [openActionRow, setOpenActionRow] = useState<string>();
  // 菜单项会随菜单卸载，弹窗退出时回到发起操作的按钮。
  const [dialogTrigger, setDialogTrigger] = useState<HTMLButtonElement | null>(
    null
  );
  const [resetResult, setResetResult] = useState<{
    password: string;
    name: string;
  } | null>(null);

  const query: AdminListQuery = { ...filters, page, page_size: pageSize };
  if (role !== "all") query.role = role;
  const listQuery = useAdminList(query);
  const refresh = useInvalidateAdmins();
  const rows = listQuery.data?.items ?? [];
  const total = listQuery.data?.pagination.total ?? 0;
  // 仅按本次请求的结果校正页码，避免翻页时被上一页的占位数据带回。
  if (
    listQuery.isSuccess &&
    !listQuery.isPlaceholderData &&
    !listQuery.isFetching
  ) {
    const lastPage = Math.max(1, Math.ceil(total / pageSize));
    if (page > lastPage) setPage(lastPage);
  }
  const permissionSummary = useAdminPermissionSummary(rows);
  const setStatus = useSetAdminStatus();
  const resetPassword = useResetAdminPassword();
  const secretBusy =
    createPending || resetPassword.isPending || resetResult !== null;

  useReloadProtection(
    "admin-password-result",
    createPending || resetPassword.isPending
      ? "saving"
      : resetResult
        ? "transient"
        : "clean"
  );
  useReloadProtection(
    "admin-edit",
    updateAdmin.isPending
      ? "saving"
      : editingAdmin && editingAdminChanged
        ? "dirty"
        : "clean"
  );

  const [confirmation, setConfirmation] = useState<{
    kind: "status" | "reset";
    record: Admin;
  }>();
  const [actionError, setActionError] = useState<{ cause: unknown }>();
  const actionPending = setStatus.isPending || resetPassword.isPending;
  const statusVerb =
    confirmation?.record.status === "active" ? t("disable") : t("enable");

  // 创建成功会先关闭建号弹窗，再在下一微任务打开密码交接弹窗。
  // 两个 rc-dialog 同帧切换时，真实浏览器的关闭动画可能把新弹窗一并隐藏。
  const handleAdminCreated = (result: { password: string; name: string }) => {
    setCreateOpen(false);
    queueMicrotask(() => setResetResult(result));
  };

  const applyFilters = (values: FilterValues) => {
    setFilters({
      phone: values.phone?.replace(/\s+/g, "").trim() || undefined,
      display_name: values.display_name?.trim() || undefined
    });
    setPage(1);
  };
  const clearFilters = () => {
    form.resetFields();
    applyFilters({});
    setRole("all");
  };
  const removeFilter = (key: keyof FilterValues) => {
    form.setFieldValue(key, undefined);
    applyFilters({ ...filters, [key]: undefined });
  };
  const confirmToggleStatus = (record: Admin) => {
    setActionError(undefined);
    setOpenActionRow(undefined);
    setConfirmation({ kind: "status", record });
  };
  const confirmResetPassword = (record: Admin) => {
    setActionError(undefined);
    setOpenActionRow(undefined);
    setConfirmation({ kind: "reset", record });
  };
  const confirmAction = async () => {
    if (
      !confirmation ||
      actionPending ||
      confirmation.record.role === "super_admin"
    )
      return;
    const { kind, record } = confirmation;
    setActionError(undefined);
    try {
      if (kind === "status") {
        const status = record.status === "active" ? "disabled" : "active";
        await setStatus.mutateAsync({ id: record.id, status });
        void message.success(
          status === "disabled" ? (
            <AccessText message="disabled" />
          ) : (
            <AccessText message="enabled" />
          )
        );
      } else {
        if (secretBusy) return;
        const result = await resetPassword.mutateAsync(record.id);
        setResetResult({
          password: result.temporary_password,
          name: record.display_name
        });
      }
      setConfirmation(undefined);
    } catch (err) {
      setActionError({ cause: err });
    }
  };

  const renderPermissionSummary = (record: Admin) => {
    if (record.role === "super_admin") {
      return (
        <span className="admin-permission-all">{t("all_permissions")}</span>
      );
    }
    if (permissionSummary.isError) {
      return (
        <span className="admin-permission-failed">{t("summary_failed")}</span>
      );
    }
    if (permissionSummary.isPending) {
      return <span className="admin-permission-loading">{t("loading")}</span>;
    }
    const summary = permissionSummary.data?.[record.id];
    if (!summary || summary.count === 0)
      return (
        <span className="admin-permission-empty">{t("not_assigned")}</span>
      );
    const moduleLabels = summary.modules.map((module) =>
      accessLabel(MODULE_LABELS[module] ?? module, t)
    );
    return (
      <span
        className="admin-permission-summary"
        title={moduleLabels.join(t("list_separator"))}
      >
        <strong>{summary.count}</strong>
        <span>{t("permission_unit", { count: summary.count })}</span>
        <span className="admin-permission-modules">
          {moduleLabels.slice(0, 2).join(t("list_separator"))}
          {moduleLabels.length > 2
            ? t("module_total", { count: moduleLabels.length })
            : ""}
        </span>
      </span>
    );
  };

  const beginEdit = (record: Admin) => {
    setOpenActionRow(undefined);
    setEditingAdminChanged(false);
    editForm.setFieldsValue({ display_name: record.display_name });
    setEditingAdmin(record);
  };

  // 英文权限等级和行操作更长，给它们留出单行显示的宽度。
  const columnWidth = (regular: number, compact: number, english: number) =>
    i18n.language.startsWith("en") ? english : compactTable ? compact : regular;

  const columns: TableColumnsType<Admin> = [
    {
      title: t("administrator"),
      key: "identity",
      width: columnWidth(230, 176, 210),
      fixed: "left",
      ellipsis: true,
      render: (_, record) => (
        <AccountIdentity
          name={record.display_name}
          avatar={adminAvatar(record, t)}
        >
          <Typography.Text
            ellipsis={{ tooltip: record.phone }}
            copyable={{ text: record.phone }}
          >
            {formatPhone(record.phone)}
          </Typography.Text>
        </AccountIdentity>
      )
    },
    {
      title: t("access_level"),
      dataIndex: "role",
      width: columnWidth(120, 88, 182),
      render: (role: AdminLevel) => accessLabel(ADMIN_LEVEL_LABEL[role], t)
    },
    {
      title: t("business_permissions"),
      key: "permissions",
      width: columnWidth(220, 84, 196),
      render: (_, record) =>
        record.role === "super_admin" ? (
          renderPermissionSummary(record)
        ) : (
          <Button
            type="link"
            size="small"
            className="admin-permission-action"
            onClick={() => setPermissionAdmin(record)}
          >
            {renderPermissionSummary(record)}
          </Button>
        )
    },
    {
      title: t("created_by"),
      dataIndex: "created_by",
      width: columnWidth(150, 82, 142),
      ellipsis: true,
      render: (creator: Admin["created_by"]) =>
        creator?.display_name ?? t("system_legacy_data")
    },
    {
      title: t("created_at"),
      dataIndex: "created_at",
      width: columnWidth(180, 144, 154),
      render: (value: string) => dayjs(value).format("YYYY-MM-DD HH:mm")
    },
    {
      title: t("account_status"),
      dataIndex: "status",
      width: columnWidth(110, 72, 126),
      render: (status: Admin["status"]) => (
        <Badge
          status={status === "active" ? "success" : "default"}
          text={status === "active" ? t("active") : t("disabled")}
        />
      )
    },
    {
      title: t("actions"),
      key: "action",
      width: columnWidth(140, 132, 244),
      fixed: "right",
      render: (_: unknown, record) => {
        const isSuper = record.role === "super_admin";
        if (isSuper) {
          return (
            <span className="admin-protected">
              <LockKeyholeIcon aria-hidden="true" />
              {t("protected_account")}
            </span>
          );
        }
        return (
          <div className="account-list-actions">
            <Button
              type="link"
              size="small"
              onClick={() => setPermissionAdmin(record)}
            >
              {t("configure_permissions")}
            </Button>
            <Dropdown
              trigger={["hover", "click"]}
              placement="bottomRight"
              open={openActionRow === record.id}
              onOpenChange={(open) => {
                // 快速选中菜单项时，悬停回调可能晚于弹窗打开。
                if (open && (editingAdmin || confirmation)) return;
                setOpenActionRow(open ? record.id : undefined);
              }}
              classNames={{ root: "account-list-action-menu" }}
              menu={{
                items: [
                  {
                    key: "edit",
                    label: t("edit_name"),
                    icon: <Pencil size={14} />,
                    onClick: () => beginEdit(record)
                  },
                  { type: "divider", key: "reset-divider" },
                  {
                    key: "reset",
                    label: t("reset_password"),
                    icon: <KeyRound size={14} />,
                    onClick: () => confirmResetPassword(record),
                    disabled: secretBusy
                  },
                  { type: "divider", key: "status-divider" },
                  {
                    key: "status",
                    label: t(
                      record.status === "active"
                        ? "disable_account"
                        : "enable_account"
                    ),
                    icon: <MoreHorizontal size={14} />,
                    danger: record.status === "active",
                    onClick: () => confirmToggleStatus(record)
                  }
                ],
                onClick: ({ domEvent }) => {
                  // 菜单在 keydown 时打开弹窗，避免同一次回车再点击新获得焦点的按钮。
                  if (domEvent.type === "keydown") domEvent.preventDefault();
                  setOpenActionRow(undefined);
                }
              }}
            >
              <Button
                type="text"
                size="small"
                onMouseEnter={(event) => setDialogTrigger(event.currentTarget)}
                onKeyDown={(event) => setDialogTrigger(event.currentTarget)}
                onClick={(event) => {
                  setDialogTrigger(event.currentTarget);
                  setOpenActionRow(record.id);
                }}
                className="account-list-more"
                aria-label={`${t("more_actions")} · ${record.display_name} ${record.phone}`}
                aria-haspopup="menu"
                aria-expanded={openActionRow === record.id}
              >
                {t("more")}
                <ChevronDownIcon aria-hidden="true" />
              </Button>
            </Dropdown>
          </div>
        );
      }
    }
  ];

  return (
    <AccountListPage
      title={t("administrators")}
      refreshLabel={t("refresh")}
      refreshing={listQuery.isFetching || permissionSummary.isFetching}
      onRefresh={() => void refresh()}
      actions={
        <GatedButton
          type="primary"
          icon={<PlusIcon />}
          reason={t("handle_the_previous_temporary_password_first")}
          disabled={secretBusy}
          onClick={(event) => {
            setDialogTrigger(event.currentTarget);
            setCreateOpen(true);
          }}
        >
          {t("create_administrator")}
        </GatedButton>
      }
    >
      <FilterForm
        form={form}
        onFinish={applyFilters}
        actions={
          <>
            <Button icon={<SearchIcon />} htmlType="submit">
              {t("search")}
            </Button>
            <Button icon={<RotateCwIcon />} onClick={clearFilters}>
              {t("reset")}
            </Button>
          </>
        }
      >
        <Form.Item name="phone" label={t("phone_number")}>
          <Input placeholder={t("phone_or_suffix")} allowClear />
        </Form.Item>
        <Form.Item name="display_name" label={t("display_name")}>
          <Input placeholder={t("display_name_contains")} allowClear />
        </Form.Item>
      </FilterForm>

      <Card size="small">
        {listQuery.isError && (
          <RetryAlert
            showIcon
            title={t("could_not_load_administrators")}
            description={listQuery.error.message}
            retrySize="small"
            retryLabel={t("try_again")}
            onRetry={() => void listQuery.refetch()}
          />
        )}
        {permissionSummary.isError && !listQuery.isError && (
          <Alert
            type="warning"
            title={t("permission_summary_unavailable")}
            action={
              <Button
                size="small"
                onClick={() => void permissionSummary.refetch()}
              >
                {t("try_again")}
              </Button>
            }
          />
        )}
        <Table<Admin>
          toolbar={
            <>
              <AccountListToolbar<AdminRoleTab>
                label={t("access_level")}
                options={[
                  { value: "all", label: t("all") },
                  ...ADMIN_LEVEL_OPTIONS.map(({ value, label }) => ({
                    value,
                    label: accessLabel(label, t)
                  }))
                ]}
                value={role}
                onChange={(next) => {
                  setRole(next);
                  setPage(1);
                }}
                total={listQuery.data && t("people_count", { count: total })}
              />
              {filters.phone && (
                <RemovableTag
                  label={t("phone_filter", { value: filters.phone })}
                  removeLabel={t("clear_phone_filter")}
                  onRemove={() => removeFilter("phone")}
                />
              )}
              {filters.display_name && (
                <RemovableTag
                  label={t("name_filter", { value: filters.display_name })}
                  removeLabel={t("clear_name_filter")}
                  onRemove={() => removeFilter("display_name")}
                />
              )}
            </>
          }
          tableId="admins"
          locale={{
            emptyText: !listQuery.isError && (
              <TableEmptyState
                message={t("no_administrators_yet")}
                filtered={Boolean(
                  role !== "all" || filters.phone || filters.display_name
                )}
                onResetFilters={clearFilters}
              />
            )
          }}
          rowKey="id"
          size="middle"
          columns={columns}
          dataSource={rows}
          loading={listQuery.isPending}
          scroll={{ x: "100%" }}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (count) => t("records_count", { count }),
            pageSizeOptions: [10, 20, 50],
            onChange: (nextPage, nextSize) => {
              setPage(nextSize !== pageSize ? 1 : nextPage);
              setPageSize(nextSize);
            }
          }}
        />
      </Card>

      {confirmation && (
        <AccountModal
          open
          unmountFocusTarget={dialogTrigger}
          title={
            confirmation.kind === "reset"
              ? t("reset_password")
              : t(
                  confirmation.record.status === "active"
                    ? "disable_account"
                    : "enable_account"
                )
          }
          okText={
            confirmation.kind === "reset" ? t("reset_password") : statusVerb
          }
          cancelText={t("cancel")}
          {...pendingModalProps(actionPending)}
          okButtonProps={{
            danger:
              confirmation.kind === "reset" ||
              confirmation.record.status === "active"
          }}
          onCancel={() => {
            if (!actionPending) setConfirmation(undefined);
          }}
          onOk={() => void confirmAction()}
        >
          <AdminTarget admin={confirmation.record} />
          <p className="account-action-description">
            {t(
              confirmation.kind === "reset"
                ? "reset_password_effect"
                : confirmation.record.status === "active"
                  ? "disable_account_effect"
                  : "enable_account_effect"
            )}
          </p>
          {actionError && (
            <Alert
              type="error"
              title={adminActionError(
                actionError.cause,
                confirmation.kind,
                t(
                  confirmation.kind === "status"
                    ? "operation_failed"
                    : "reset_failed"
                ),
                t
              )}
            />
          )}
        </AccountModal>
      )}

      {editingAdmin && (
        <AccountModal
          unmountFocusTarget={dialogTrigger}
          title={t("edit_name")}
          open
          afterOpenChange={(visible) => {
            if (visible) editInput.current?.select();
          }}
          onCancel={() => !updateAdmin.isPending && setEditingAdmin(null)}
          onOk={() => editForm.submit()}
          okText={t("save")}
          cancelText={t("cancel")}
          {...pendingModalProps(updateAdmin.isPending)}
        >
          <AdminTarget admin={editingAdmin} />
          <Form
            name="admin-edit"
            requiredMark={false}
            className="account-modal-form"
            form={editForm}
            onFinishFailed={() => editInput.current?.focus()}
            layout="vertical"
            disabled={updateAdmin.isPending}
            onValuesChange={(_, values) =>
              setEditingAdminChanged(
                values.display_name !== editingAdmin.display_name
              )
            }
            onFinish={(values) => {
              if (updateAdmin.isPending) return;
              void updateAdmin
                .mutateAsync({
                  id: editingAdmin.id,
                  input: { display_name: values.display_name.trim() }
                })
                .then(() => {
                  setEditingAdmin(null);
                  void message.success(
                    <AccessText message="administrator_updated" />
                  );
                })
                .catch(() =>
                  message.error(
                    <AccessText message="could_not_update_the_administrator_try_again" />
                  )
                );
            }}
          >
            <Form.Item
              name="display_name"
              label={t("display_name")}
              rules={[
                {
                  required: true,
                  whitespace: true,
                  message: <AccessText message="enter_a_display_name" />
                },
                {
                  max: 50,
                  message: (
                    <AccessText message="display_names_must_be_at_most_50_characters" />
                  )
                },
                {
                  validator: (_, value: string) =>
                    value && /[<>\p{Cc}\p{Cf}]/u.test(value)
                      ? Promise.reject(new Error("invalid_display_name"))
                      : Promise.resolve(),
                  message: (
                    <AccessText message="display_names_cannot_contain_special_or_control_characters" />
                  )
                }
              ]}
            >
              <Input
                ref={editInput}
                autoComplete="off"
                placeholder={t("administrator_display_name")}
                maxLength={50}
                allowClear
              />
            </Form.Item>
          </Form>
        </AccountModal>
      )}

      {permissionAdmin && (
        <AdminPermissionEditor
          adminId={permissionAdmin.id}
          displayName={permissionAdmin.display_name}
          avatar={adminAvatar(permissionAdmin, t)}
          onClose={() => setPermissionAdmin(null)}
        />
      )}
      <CreateAdminModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onPendingChange={setCreatePending}
        onCreated={handleAdminCreated}
      />
      {resetResult && (
        <ResetPasswordResult
          password={resetResult.password}
          adminName={resetResult.name}
          returnFocusTo={dialogTrigger}
          onClose={() => setResetResult(null)}
        />
      )}
    </AccountListPage>
  );
}
