import {
  accessLabel,
  useAccessTranslation,
  AccessText
} from "../permissions/i18n";
import { AdminTable as Table } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { GatedButton } from "@tsz/ui/admin/controls";
import { useReloadProtection } from "@tsz/shared/recovery";
import {
  ChevronDownIcon,
  CrownIcon,
  LockKeyholeIcon,
  PlusIcon,
  RotateCwIcon,
  SearchIcon
} from "lucide-react";
import {
  Alert,
  Breadcrumb,
  Button,
  Card,
  PageHeader,
  Space,
  Typography
} from "@tsz/ui/admin/display";
import { App, Dropdown, Modal } from "@tsz/ui/admin/overlays";
import { Form, Input, Segmented } from "@tsz/ui/admin/forms";
import { type TableColumnsType } from "@tsz/ui/admin/table";
import dayjs from "dayjs";
import { useState } from "react";
import type { Admin, AdminLevel, AdminListQuery } from "@tsz/types";
import {
  useAdminList,
  useAdminPermissionSummary,
  useUpdateAdmin,
  useResetAdminPassword,
  useSetAdminStatus
} from "./api";
import { AdminPermissionEditor } from "@/features/permissions/AdminPermissionEditor";
import { MODULE_LABELS } from "@/features/permissions/labels";
import { CreateAdminModal } from "./CreateAdminModal";
import { ADMIN_LEVEL_LABEL, adminActionError } from "./labels";
import { ResetPasswordResult } from "./ResetPasswordResult";
import "./admin-management.css";

interface FilterValues {
  role?: AdminLevel;
  phone?: string;
  display_name?: string;
}

function formatPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 11
    ? `${digits.slice(0, 3)} ${digits.slice(3, 7)} ${digits.slice(7)}`
    : phone;
}

export function AdminManagement() {
  const { t } = useAccessTranslation();
  const { message } = App.useApp();
  const [form] = Form.useForm<FilterValues>();
  const [editForm] = Form.useForm<{ display_name: string }>();
  const [editingAdmin, setEditingAdmin] = useState<Admin | null>(null);
  const [permissionAdmin, setPermissionAdmin] = useState<Admin | null>(null);
  const updateAdmin = useUpdateAdmin();
  const [filters, setFilters] = useState<FilterValues>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [createOpen, setCreateOpen] = useState(false);
  const [createPending, setCreatePending] = useState(false);
  const [editingAdminChanged, setEditingAdminChanged] = useState(false);
  const [openActionRow, setOpenActionRow] = useState<string>();
  const [resetResult, setResetResult] = useState<{
    password: string;
    name: string;
  } | null>(null);

  const query: AdminListQuery = { ...filters, page, page_size: pageSize };
  const listQuery = useAdminList(query);
  const rows = listQuery.data?.items ?? [];
  const total = listQuery.data?.pagination.total ?? 0;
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
      ...values,
      phone: values.phone?.replace(/\s+/g, "").trim() || undefined,
      display_name: values.display_name?.trim() || undefined
    });
    setPage(1);
  };
  const clearFilters = () => {
    form.resetFields();
    applyFilters({});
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
      return <span className="admin-permission-all">全部权限</span>;
    }
    if (permissionSummary.isError) {
      return <span className="admin-permission-failed">摘要读取失败</span>;
    }
    if (permissionSummary.isPending) {
      return <span className="admin-permission-loading">读取中…</span>;
    }
    const summary = permissionSummary.data?.[record.id];
    if (!summary || summary.count === 0)
      return <span className="admin-permission-empty">未分配</span>;
    const moduleLabels = summary.modules.map((module) =>
      accessLabel(MODULE_LABELS[module] ?? module, t)
    );
    return (
      <span
        className="admin-permission-summary"
        title={moduleLabels.join("、")}
      >
        <strong>{summary.count}</strong>
        <span>项</span>
        <span className="admin-permission-modules">
          {moduleLabels.slice(0, 2).join("、")}
          {moduleLabels.length > 2 ? ` 等 ${moduleLabels.length} 个模块` : ""}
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

  const columns: TableColumnsType<Admin> = [
    {
      title: "管理员",
      key: "identity",
      width: 230,
      fixed: "left",
      render: (_: unknown, record) => (
        <div className="admin-identity">
          <Typography.Text
            className="admin-identity-name"
            ellipsis={{ tooltip: record.display_name }}
          >
            {record.display_name}
          </Typography.Text>
          <span className="admin-identity-phone">
            {formatPhone(record.phone)}
          </span>
        </div>
      )
    },
    {
      title: "账号状态",
      dataIndex: "status",
      width: 112,
      render: (status: Admin["status"]) => (
        <span className={`admin-status admin-status-${status}`}>
          {status === "active" ? t("active") : t("disabled")}
        </span>
      )
    },
    {
      title: t("access_level"),
      dataIndex: "role",
      width: 132,
      render: (role: AdminLevel) => (
        <span className={`admin-role admin-role-${role}`}>
          {role === "super_admin" && <CrownIcon aria-hidden="true" />}
          {accessLabel(ADMIN_LEVEL_LABEL[role], t)}
        </span>
      )
    },
    {
      title: t("business_permissions"),
      key: "permissions",
      width: 220,
      render: (_, record) =>
        record.role === "super_admin" ? (
          renderPermissionSummary(record)
        ) : (
          <Button
            type="link"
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
      width: 150,
      render: (creator: Admin["created_by"]) =>
        creator?.display_name ?? t("system_legacy_data")
    },
    {
      title: t("created_at"),
      dataIndex: "created_at",
      width: 172,
      render: (value: string) => (
        <span className="admin-created-at">
          {dayjs(value).format("YYYY-MM-DD HH:mm")}
        </span>
      )
    },
    {
      title: t("actions"),
      key: "action",
      width: 170,
      fixed: "right",
      render: (_: unknown, record) => {
        const isSuper = record.role === "super_admin";
        if (isSuper) {
          return (
            <span className="admin-protected">
              <LockKeyholeIcon aria-hidden="true" />
              受保护
            </span>
          );
        }
        return (
          <div className="admin-row-actions">
            <Button
              type="link"
              size="small"
              onClick={() => setPermissionAdmin(record)}
            >
              设置权限
            </Button>
            <Dropdown
              trigger={["click"]}
              placement="bottomRight"
              open={openActionRow === record.id}
              onOpenChange={(open) =>
                setOpenActionRow(open ? record.id : undefined)
              }
              classNames={{ root: "admin-row-menu" }}
              menu={{
                items: [
                  {
                    key: "edit",
                    label: "编辑昵称",
                    onClick: () => beginEdit(record)
                  },
                  {
                    key: "reset",
                    label: "重置密码",
                    onClick: () => confirmResetPassword(record),
                    disabled: secretBusy
                  },
                  { type: "divider" },
                  {
                    key: "status",
                    label: record.status === "active" ? "禁用账号" : "启用账号",
                    danger: record.status === "active",
                    onClick: () => confirmToggleStatus(record)
                  }
                ],
                onClick: () => setOpenActionRow(undefined)
              }}
            >
              <Button
                type="text"
                size="small"
                className="admin-row-more"
                aria-label={`更多操作 · ${record.display_name} ${record.phone}`}
                aria-haspopup="menu"
                aria-expanded={openActionRow === record.id}
              >
                更多 <ChevronDownIcon aria-hidden="true" />
              </Button>
            </Dropdown>
          </div>
        );
      }
    }
  ];

  return (
    <div className="admin-list-page admin-management-page">
      <PageHeader
        className="admin-management-header"
        title={t("administrators")}
        breadcrumb={<Breadcrumb items={[{ title: t("user_management") }]} />}
        actions={
          <GatedButton
            type="primary"
            icon={<PlusIcon />}
            reason={t("handle_the_previous_temporary_password_first")}
            disabled={secretBusy}
            onClick={() => setCreateOpen(true)}
          >
            {t("create_administrator")}
          </GatedButton>
        }
      />

      <Card className="admin-filter-card" size="small">
        <Form
          className="admin-filter-form admin-account-filters"
          colon={false}
          form={form}
          layout="inline"
          onFinish={applyFilters}
        >
          <Form.Item name="phone" label={t("phone_number")}>
            <Input placeholder="输入手机号或尾号" allowClear />
          </Form.Item>
          <Form.Item name="display_name" label={t("display_name")}>
            <Input placeholder={t("display_name_contains")} allowClear />
          </Form.Item>
          <Form.Item name="role" label={t("access_level")}>
            <Segmented
              options={[
                { value: "", label: t("all") },
                {
                  value: "admin",
                  label: accessLabel(ADMIN_LEVEL_LABEL.admin, t)
                },
                {
                  value: "super_admin",
                  label: accessLabel(ADMIN_LEVEL_LABEL.super_admin, t)
                }
              ]}
            />
          </Form.Item>
          <Form.Item className="admin-filter-actions">
            <Space>
              <Button icon={<SearchIcon />} htmlType="submit">
                {t("search")}
              </Button>
              <Button
                type="text"
                icon={<RotateCwIcon />}
                onClick={clearFilters}
              >
                {t("reset")}
              </Button>
            </Space>
          </Form.Item>
        </Form>
        {Object.entries(filters).some(([, value]) => value) && (
          <div className="admin-active-filters" aria-label="已筛选条件">
            <span>已筛选</span>
            {filters.phone && (
              <Button
                type="text"
                size="small"
                onClick={() => {
                  form.setFieldValue("phone", undefined);
                  applyFilters({ ...filters, phone: undefined });
                }}
              >
                手机号：{filters.phone} ×
              </Button>
            )}
            {filters.display_name && (
              <Button
                type="text"
                size="small"
                onClick={() => {
                  form.setFieldValue("display_name", undefined);
                  applyFilters({ ...filters, display_name: undefined });
                }}
              >
                昵称：{filters.display_name} ×
              </Button>
            )}
            {filters.role && (
              <Button
                type="text"
                size="small"
                onClick={() => {
                  form.setFieldValue("role", undefined);
                  applyFilters({ ...filters, role: undefined });
                }}
              >
                权限等级：{accessLabel(ADMIN_LEVEL_LABEL[filters.role], t)} ×
              </Button>
            )}
          </div>
        )}
      </Card>

      <Card className="admin-results-card" size="small">
        {listQuery.isError && (
          <Alert
            type="error"
            showIcon
            title={t("could_not_load_administrators")}
            description={listQuery.error.message}
            action={
              <Button size="small" onClick={() => void listQuery.refetch()}>
                {t("try_again")}
              </Button>
            }
          />
        )}
        {permissionSummary.isError && !listQuery.isError && (
          <Alert
            className="admin-summary-alert"
            type="warning"
            title="业务权限摘要暂时无法读取"
            action={
              <Button
                size="small"
                onClick={() => void permissionSummary.refetch()}
              >
                重试
              </Button>
            }
          />
        )}
        <Table<Admin>
          toolbar={null}
          tableId="admins"
          locale={{
            emptyText: (
              <TableEmptyState
                message={t("no_administrators_yet")}
                filtered={Boolean(
                  filters.role || filters.phone || filters.display_name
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
          scroll={{ x: 1180 }}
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
        <Modal
          open
          wrapClassName="admin-risk-modal"
          title={
            confirmation.kind === "reset"
              ? "重置密码"
              : confirmation.record.status === "active"
                ? "禁用账号"
                : "启用账号"
          }
          okText={confirmation.kind === "reset" ? t("reset") : statusVerb}
          cancelText={t("cancel")}
          confirmLoading={actionPending}
          cancelButtonProps={{ disabled: actionPending }}
          closable={!actionPending}
          keyboard={!actionPending}
          mask={{ closable: !actionPending }}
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
          <div className="admin-risk-identity">
            <strong>{confirmation.record.display_name}</strong>
            <span>{formatPhone(confirmation.record.phone)}</span>
            <span
              className={`admin-status admin-status-${confirmation.record.status}`}
            >
              {confirmation.record.status === "active"
                ? t("active")
                : t("disabled")}
            </span>
          </div>
          <p>
            {confirmation.kind === "reset"
              ? "该账号的全部登录会话将立即失效。新临时密码仅显示一次，下次登录必须修改。"
              : confirmation.record.status === "active"
                ? "该管理员将无法登录，已有会话也将失去后台访问权限。已配置的业务权限会保留。"
                : "该管理员将可以重新登录后台。原有业务权限将恢复使用。"}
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
        </Modal>
      )}

      <Modal
        wrapClassName="admin-edit-modal"
        title={t("edit_administrator")}
        open={editingAdmin !== null}
        onCancel={() => !updateAdmin.isPending && setEditingAdmin(null)}
        onOk={() => editForm.submit()}
        okText={t("save")}
        cancelText={t("cancel")}
        confirmLoading={updateAdmin.isPending}
        cancelButtonProps={{ disabled: updateAdmin.isPending }}
        closable={!updateAdmin.isPending}
        mask={{ closable: !updateAdmin.isPending }}
        keyboard={!updateAdmin.isPending}
      >
        <div className="admin-risk-identity admin-edit-identity">
          <strong>{editingAdmin?.display_name}</strong>
          <span>{editingAdmin ? formatPhone(editingAdmin.phone) : ""}</span>
        </div>
        <Form
          name="admin-edit"
          form={editForm}
          layout="vertical"
          disabled={updateAdmin.isPending}
          onValuesChange={(_, values) =>
            setEditingAdminChanged(
              values.display_name !== editingAdmin?.display_name
            )
          }
          onFinish={(values) => {
            if (!editingAdmin || updateAdmin.isPending) return;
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
            <Input maxLength={50} />
          </Form.Item>
        </Form>
      </Modal>

      {permissionAdmin && (
        <AdminPermissionEditor
          adminId={permissionAdmin.id}
          displayName={permissionAdmin.display_name}
          onClose={() => setPermissionAdmin(null)}
        />
      )}
      <CreateAdminModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onPendingChange={setCreatePending}
        onCreated={handleAdminCreated}
      />
      <ResetPasswordResult
        password={resetResult?.password ?? null}
        adminName={resetResult?.name}
        onClose={() => setResetResult(null)}
      />
    </div>
  );
}
