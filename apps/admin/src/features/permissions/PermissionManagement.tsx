import { useReloadProtection } from "@tsz/shared/recovery";
import { AdminRequestError } from "@/components/AdminRequestError";
import {
  useAccessTranslation,
  AccessText,
  accessLabel,
  accessLabelSearchText,
  type AccessKey
} from "./i18n";
import { AdminTable as Table } from "@/components/AdminTable";
import {
  AccountListPage,
  AccountListToolbar,
  useCompactAccountTable
} from "@/components/AccountList";
import { FilterActions, FilterForm, SelectionBar } from "@tsz/ui/admin/editor";
import { FilterChip } from "@tsz/ui/admin/controls";
import { TableEmptyState } from "@/components/TableEmptyState";
import {
  ChevronDown,
  HistoryIcon,
  InfoIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
  TagsIcon,
  UsersRoundIcon,
  XIcon
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  App,
  Drawer,
  Dropdown,
  Modal,
  pendingModalProps
} from "@tsz/ui/admin/overlays";
import {
  Alert,
  Button,
  Card,
  Flex,
  Space,
  Tag,
  Typography,
  CopyableText,
  RetryAlert
} from "@tsz/ui/admin/display";
import {
  Checkbox,
  ColorPicker,
  DatePicker,
  Form,
  Input,
  Radio,
  Select
} from "@tsz/ui/admin/forms";
import { Pagination } from "@tsz/ui/admin/table";
import type { Dayjs } from "dayjs";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { HttpError } from "@tsz/api-client";
import type { PermissionTag, UnifiedPermissionCatalog } from "@tsz/types";

import { api } from "@/lib/auth";
import { PermissionChangeDialog } from "./PermissionChangeDialog";
import { MODULE_LABELS, permissionModules } from "./labels";
import { PermissionLabel } from "./PermissionLabel";
import "./permission-management.css";

const KIND_LABELS: Record<string, string> = {
  page: "permission_kind_page",
  action: "permission_kind_action",
  scope: "permission_kind_scope"
};
const RISK_LABELS: Record<string, string> = {
  low: "低风险",
  medium: "中风险",
  high: "高风险"
};
const TAG_COLORS = [
  { value: "default", label: "默认" },
  { value: "blue", label: "蓝色" },
  { value: "cyan", label: "青色" },
  { value: "green", label: "绿色" },
  { value: "gold", label: "黄色" },
  { value: "orange", label: "橙色" },
  { value: "red", label: "红色" },
  { value: "purple", label: "紫色" }
] as const;

function PermissionCellText({ children }: { children: string }) {
  return (
    <Typography.Text ellipsis={{ rows: 2, tooltip: children }}>
      {children}
    </Typography.Text>
  );
}

function PermissionRowActions({
  name,
  onDetails,
  onViewAdmins,
  onManageTags,
  busy
}: {
  name: string;
  onDetails: () => void;
  onViewAdmins: () => void;
  onManageTags: () => void;
  busy: boolean;
}) {
  const { t } = useAccessTranslation();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <div className="account-list-actions">
      <Button type="link" size="small" onClick={onDetails}>
        {t("view_details")}
      </Button>
      <Dropdown
        placement="bottomRight"
        trigger={["hover", "click"]}
        open={open}
        onOpenChange={setOpen}
        classNames={{ root: "word-list-action-menu" }}
        menu={{
          items: [
            {
              key: "admins",
              label: t("view_administrators"),
              icon: <UsersRoundIcon size={14} />,
              onClick: onViewAdmins
            },
            { type: "divider" },
            {
              key: "tags",
              label: t("set_tags"),
              icon: <TagsIcon size={14} />,
              disabled: busy,
              onClick: onManageTags
            }
          ],
          onClick: ({ domEvent }) => {
            // 菜单项随弹层卸载，抽屉关闭时应回到本行“更多”。
            if (domEvent.type === "keydown") domEvent.preventDefault();
            trigger.current?.focus({ preventScroll: true });
          }
        }}
      >
        <Button
          ref={trigger}
          type="text"
          size="small"
          className="account-list-more"
          aria-label={`${name} ${t("more")}`}
          onClick={() => setOpen(true)}
        >
          {t("more")}
          <ChevronDown aria-hidden="true" />
        </Button>
      </Dropdown>
    </div>
  );
}

function GrantedAdmins({
  permissionKey,
  onClose
}: {
  permissionKey: string;
  onClose: () => void;
}) {
  const { t } = useAccessTranslation();
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["permission-system", "granted", permissionKey, page],
    queryFn: () => api.permissionSystem.grantedAdmins(permissionKey, page)
  });
  return (
    <Drawer
      open
      size={640}
      className="permission-granted-drawer"
      title={t("administrators_with_access")}
      onClose={onClose}
    >
      {query.isError && (
        <Alert type="error" title={<AdminRequestError error={query.error} />} />
      )}
      <Table
        tableId="permission-admins"
        showColumnSettings={false}
        locale={{
          emptyText: (
            <TableEmptyState message={t("no_administrators_have_access")} />
          )
        }}
        rowKey="admin_id"
        loading={query.isLoading}
        refreshing={query.isRefetching}
        dataSource={query.data?.items ?? []}
        columns={[
          { title: t("administrator"), dataIndex: "display_name" },
          {
            title: t("account_id"),
            dataIndex: "admin_id",
            render: (id: string) => <CopyableText value={id} />
          },
          { title: t("permission_version"), dataIndex: "permission_version" }
        ]}
        pagination={{
          current: page,
          pageSize: 20,
          total: query.data?.total ?? 0,
          showSizeChanger: false,
          onChange: setPage
        }}
      />
    </Drawer>
  );
}

function BatchTargets({
  catalog,
  keys,
  action,
  onClose
}: {
  catalog: UnifiedPermissionCatalog;
  keys: string[];
  action: "grant" | "revoke";
  onClose: () => void;
}) {
  const { t } = useAccessTranslation();
  const [page, setPage] = useState(1);
  const [filterResetKey, setFilterResetKey] = useState(0);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [adminNames, setAdminNames] = useState<Record<string, string>>({});
  const [previewing, setPreviewing] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [page, search]);
  const query = useQuery({
    queryKey: ["permission-system", "targets", page, search],
    queryFn: () =>
      api.admins.list({
        role: "admin",
        display_name: search || undefined,
        page,
        page_size: 20
      })
  });
  return (
    <Drawer
      open
      fillHeight
      size={800}
      className="permission-target-drawer"
      title={
        action === "grant"
          ? t("grant_access_in_bulk_select_administrators")
          : t("revoke_access_select_administrators")
      }
      onClose={onClose}
      styles={{
        body: { display: "flex", flexDirection: "column", overflow: "hidden" }
      }}
      footer={
        <Flex vertical gap={12}>
          <Flex justify="flex-end">
            <Pagination
              size="small"
              current={page}
              pageSize={20}
              total={query.data?.pagination.total ?? 0}
              showSizeChanger={false}
              showTotal={(total) => t("people_count", { count: total })}
              onChange={setPage}
            />
          </Flex>
          <SelectionBar
            variant="inset"
            label={t("selected_admins")}
            count={t("selected_people_limit", { count: selected.length })}
          >
            <Button
              type="primary"
              disabled={!selected.length || selected.length > 100}
              onClick={() => setPreviewing(true)}
            >
              {t("next_confirm_permission_changes")}
            </Button>
          </SelectionBar>
        </Flex>
      }
    >
      <Flex vertical gap={16} style={{ flex: 1, minHeight: 0 }}>
        <Typography.Paragraph className="permission-target-summary">
          {t("selected_permissions", {
            permissions: keys
              .map((key) =>
                accessLabel(
                  catalog.permissions.find((p) => p.key === key)?.label ?? key,
                  t
                )
              )
              .join(t("list_separator"))
          })}
        </Typography.Paragraph>
        <Input.Search
          key={filterResetKey}
          placeholder={t("search_administrator_names")}
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
          allowClear
          style={{ flexShrink: 0 }}
        />
        {query.isError && (
          <Alert
            type="error"
            title={<AdminRequestError error={query.error} />}
          />
        )}
        <div ref={listRef} style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          <Table
            tableId="permission-admin-picker"
            locale={{
              emptyText: (
                <TableEmptyState
                  message={t("no_administrators_available")}
                  filtered={!!search.trim()}
                  onResetFilters={() => {
                    setSearch("");
                    setPage(1);
                    setFilterResetKey((key) => key + 1);
                  }}
                />
              )
            }}
            rowKey="id"
            size="middle"
            sticky
            loading={query.isLoading}
            refreshing={query.isRefetching}
            dataSource={query.data?.items ?? []}
            rowSelection={{
              selectedRowKeys: selected,
              preserveSelectedRowKeys: true,
              onChange: (rows) => {
                setSelected(rows as string[]);
                setAdminNames((previous) => ({
                  ...previous,
                  ...Object.fromEntries(
                    (query.data?.items ?? []).map((admin) => [
                      admin.id,
                      admin.display_name
                    ])
                  )
                }));
              },
              getCheckboxProps: (row) => ({
                disabled: row.role === "super_admin"
              })
            }}
            columns={[
              { title: t("administrator"), dataIndex: "display_name" },
              {
                title: t("phone_number"),
                dataIndex: "phone",
                render: (phone: string) =>
                  phone.length > 7
                    ? `${phone.slice(0, 3)}****${phone.slice(-4)}`
                    : "****"
              },
              {
                title: t("status"),
                dataIndex: "status",
                render: (status: "active" | "disabled") => (
                  <Tag color={status === "active" ? "green" : "default"}>
                    {status === "active" ? t("enabled") : t("disabled")}
                  </Tag>
                )
              }
            ]}
            pagination={false}
          />
        </div>
      </Flex>
      {previewing && (
        <PermissionChangeDialog
          catalogVersion={catalog.catalog_version}
          adminIds={selected}
          adminNames={adminNames}
          permissionLabels={Object.fromEntries(
            catalog.permissions.map((p) => [p.key, accessLabel(p.label, t)])
          )}
          grant={action === "grant" ? keys : []}
          revoke={action === "revoke" ? keys : []}
          onClose={() => setPreviewing(false)}
          onCommitted={onClose}
        />
      )}
    </Drawer>
  );
}

function PermissionDetails({
  permission,
  catalog,
  permissionLabels,
  tags,
  onClose,
  onViewAdmins,
  onManageTags
}: {
  permission: NonNullable<UnifiedPermissionCatalog["permissions"]>[number];
  catalog: UnifiedPermissionCatalog;
  permissionLabels: Record<string, string>;
  tags: PermissionTag[];
  onClose: () => void;
  onViewAdmins: () => void;
  onManageTags: () => void;
}) {
  const { t } = useAccessTranslation();
  const dependent = catalog.permissions.filter((item) =>
    item.requires.includes(permission.key)
  );
  const indirect = permission.requires.flatMap((key) => {
    const required = catalog.permissions.find((item) => item.key === key);
    return required?.requires ?? [];
  });
  const permissionTags = tags.filter((tag) =>
    tag.permissions.includes(permission.key)
  );
  return (
    <Drawer
      open
      size={640}
      title={accessLabel(permission.label, t)}
      onClose={onClose}
      className="permission-details-drawer"
      footer={
        <Space>
          <Button icon={<TagsIcon />} onClick={onManageTags}>
            {t("manage_tags")}
          </Button>
          <Button
            type="primary"
            icon={<UsersRoundIcon />}
            onClick={onViewAdmins}
          >
            {t("view_administrators")}
          </Button>
        </Space>
      }
    >
      <Flex vertical gap={20} className="permission-details">
        <Flex align="center" gap={8} wrap>
          <span className={`permission-risk-label is-${permission.risk_level}`}>
            <span aria-hidden="true" />
            {accessLabel(
              RISK_LABELS[permission.risk_level] ?? permission.risk_level,
              t
            )}
          </span>
          <Typography.Text type="secondary">
            {permissionModules(permission)
              .map((key) => accessLabel(MODULE_LABELS[key] ?? key, t))
              .join(" / ")}
          </Typography.Text>
          <Typography.Text type="secondary">
            {t((KIND_LABELS[permission.kind] ?? permission.kind) as AccessKey)}
          </Typography.Text>
        </Flex>
        {permission.description !== permission.label && (
          <Typography.Paragraph>
            {accessLabel(permission.description, t)}
          </Typography.Paragraph>
        )}
        {permission.kind === "scope" && (
          <Alert type="info" showIcon title={t("permission_scope_notice")} />
        )}
        <div className="permission-detail-facts">
          <div>
            <Typography.Text type="secondary">
              {t("permission_identifier")}
            </Typography.Text>
            <Typography.Text copyable className="permission-key">
              {permission.key}
            </Typography.Text>
          </div>
          <div>
            <Typography.Text type="secondary">{t("tags")}</Typography.Text>
            <Flex gap={8} wrap>
              {permissionTags.length ? (
                permissionTags.map((tag) => (
                  <PermissionLabel key={tag.id} color={tag.color}>
                    {tag.name}
                  </PermissionLabel>
                ))
              ) : (
                <Typography.Text type="secondary">{t("none")}</Typography.Text>
              )}
            </Flex>
          </div>
        </div>
        <section>
          <Typography.Title level={3}>
            {t("required_permissions_label")}
          </Typography.Title>
          <div className="permission-detail-list">
            {permission.requires.length ? (
              permission.requires.map((key) => (
                <div key={key}>
                  <span>{permissionLabels[key] ?? key}</span>
                  <Typography.Text type="secondary">
                    {accessLabel(
                      MODULE_LABELS[
                        catalog.permissions.find((item) => item.key === key)
                          ?.module_key ?? ""
                      ] ?? "",
                      t
                    )}
                  </Typography.Text>
                </div>
              ))
            ) : (
              <Typography.Text type="secondary">{t("none")}</Typography.Text>
            )}
            {indirect.length > 0 && (
              <Typography.Text type="secondary">
                {t("indirect_dependency")} ·{" "}
                {indirect
                  .map((key) => permissionLabels[key] ?? key)
                  .join(t("list_separator"))}
              </Typography.Text>
            )}
          </div>
        </section>
        <section>
          <Typography.Title level={3}>
            {t("dependent_permissions")}{" "}
            <Typography.Text type="secondary">
              {t("permission_count", { count: dependent.length })}
            </Typography.Text>
          </Typography.Title>
          <div className="permission-detail-list">
            {dependent.length ? (
              dependent.map((item) => (
                <div key={item.key}>
                  <span>{permissionLabels[item.key] ?? item.label}</span>
                  <Typography.Text type="secondary">
                    {accessLabel(
                      MODULE_LABELS[item.module_key] ?? item.module_key,
                      t
                    )}
                  </Typography.Text>
                </div>
              ))
            ) : (
              <Typography.Text type="secondary">
                {t("no_dependent_permissions")}
              </Typography.Text>
            )}
          </div>
          {dependent.length > 0 && (
            <Typography.Paragraph type="secondary">
              {t("permission_dependency_summary")}
            </Typography.Paragraph>
          )}
        </section>
      </Flex>
    </Drawer>
  );
}

function PermissionAudits({ onClose }: { onClose: () => void }) {
  const { t } = useAccessTranslation();
  const [filterResetKey, setFilterResetKey] = useState(0);
  const [page, setPage] = useState(1);
  const [adminId, setAdminId] = useState("");
  const [key, setKey] = useState("");
  const [dates, setDates] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const since = dates?.[0]?.startOf("day").toISOString();
  const until = dates?.[1]?.endOf("day").toISOString();
  const query = useQuery({
    queryKey: ["permission-system", "audits", page, adminId, key, since, until],
    queryFn: () =>
      api.permissionSystem.audits({
        page,
        page_size: 20,
        admin_id: adminId || undefined,
        permission_key: key || undefined,
        since,
        until
      })
  });
  return (
    <Drawer
      open
      size={960}
      className="permission-audit-drawer"
      title={t("permission_and_tag_change_history")}
      onClose={onClose}
    >
      {query.isError && (
        <Alert type="error" title={<AdminRequestError error={query.error} />} />
      )}
      <Table
        toolbar={
          <Space wrap key={filterResetKey}>
            <Input.Search
              className="permission-audit-filter-search"
              key={filterResetKey}
              placeholder={t("administrator_id")}
              onSearch={(value) => {
                setAdminId(value);
                setPage(1);
              }}
            />
            <Input.Search
              className="permission-audit-filter-search"
              key={filterResetKey}
              placeholder={t("permission_key")}
              onSearch={(value) => {
                setKey(value);
                setPage(1);
              }}
            />
            <DatePicker.RangePicker
              value={dates}
              onChange={(value) => {
                setDates(value);
                setPage(1);
              }}
            />
          </Space>
        }

        tableId="permission-audits"
        showColumnSettings={false}
        locale={{
          emptyText: (
            <TableEmptyState
              message={t("no_changes_recorded")}
              filtered={!!(adminId || key || dates)}
              onResetFilters={() => {
                setAdminId("");
                setKey("");
                setDates(null);
                setPage(1);
                setFilterResetKey((key) => key + 1);
              }}
            />
          )
        }}
        rowKey="id"
        loading={query.isLoading}
        refreshing={query.isRefetching}
        dataSource={query.data?.items ?? []}
        columns={[
          {
            title: t("time"),
            width: 140,
            dataIndex: "occurred_at",
            render: (value: string) => (
              <Typography.Text>
                {value.replace("T", " ").replace("Z", "")}
              </Typography.Text>
            )
          },
          {
            title: t("actor"),
            width: 140,
            dataIndex: "actor_admin_id",
            render: (value: string) => (
              <CopyableText value={value} ellipsis={140} />
            )
          },
          {
            title: t("target"),
            width: 140,
            dataIndex: "resource_id",
            render: (value: string) => (
              <CopyableText value={value} ellipsis={140} />
            )
          },
          {
            key: "调整内容",
            title: t("change_details"),
            width: 240,
            render: (_, row) => (
              <Flex vertical gap={4} className="permission-audit-change">
                <Tag>{row.action}</Tag>
                <Typography.Text type="secondary" ellipsis>
                  {JSON.stringify(row.metadata)}
                </Typography.Text>
              </Flex>
            )
          },
          {
            key: "所查权限",
            title: t("permission_change_status"),
            width: 110,
            render: (_, row) => {
              const metadata =
                row.metadata &&
                typeof row.metadata === "object" &&
                !Array.isArray(row.metadata)
                  ? (row.metadata as Record<string, unknown>)
                  : {};
              const keysFromMetadata = (value: unknown): string[] => {
                if (Array.isArray(value))
                  return value.filter(
                    (item): item is string => typeof item === "string"
                  );
                if (value && typeof value === "object") {
                  const permissions = (value as { permissions?: unknown })
                    .permissions;
                  if (Array.isArray(permissions))
                    return permissions.filter(
                      (item): item is string => typeof item === "string"
                    );
                }
                return [];
              };
              const grant = Array.isArray(metadata.grant)
                ? metadata.grant.filter(
                    (item): item is string => typeof item === "string"
                  )
                : [];
              const revoke = Array.isArray(metadata.revoke)
                ? metadata.revoke.filter(
                    (item): item is string => typeof item === "string"
                  )
                : [];
              const before = keysFromMetadata(metadata.before);
              const after = keysFromMetadata(metadata.after);
              const changed = key
                ? grant.includes(key) ||
                  revoke.includes(key) ||
                  (before.length > 0 || after.length > 0
                    ? before.includes(key) !== after.includes(key)
                    : false)
                : undefined;
              return changed === undefined ? (
                <Typography.Text type="secondary">—</Typography.Text>
              ) : (
                <Tag color={changed ? "green" : "default"}>
                  {t(changed ? "permission_changed" : "permission_unchanged")}
                </Tag>
              );
            }
          },
          {
            title: t("request"),
            width: 140,
            dataIndex: "request_id",
            render: (value: string) => (
              <CopyableText value={value} ellipsis={140} />
            )
          }
        ]}
        pagination={{
          current: page,
          pageSize: 20,
          total: query.data?.total ?? 0,
          showSizeChanger: false,
          onChange: setPage
        }}
      />
    </Drawer>
  );
}

interface PermissionFilters {
  search?: string;
  module?: string;
  kind?: string;
  risk?: string;
  tagFilter?: string[];
}

export function PermissionManagement() {
  const { t, i18n } = useAccessTranslation();
  const { message } = App.useApp();
  const client = useQueryClient();
  const compactTable = useCompactAccountTable();
  const resultCount = useRef<HTMLSpanElement>(null);
  const catalog = useQuery({
    queryKey: ["permission-system", "catalog"],
    queryFn: api.permissionSystem.catalog
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [filters, setFilters] = useState<PermissionFilters>({});
  const { search = "", module, kind, risk, tagFilter = [] } = filters;
  const [showDescription, setShowDescription] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [batchAction, setBatchAction] = useState<"grant" | "revoke">();
  const [grantedKey, setGrantedKey] = useState<string>();
  const [detailsKey, setDetailsKey] = useState<string>();
  const [managingTags, setManagingTags] = useState(false);
  const [tagTargetKey, setTagTargetKey] = useState<string>();
  const [tagSearch, setTagSearch] = useState("");
  const [pendingTagChange, setPendingTagChange] = useState<{
    tag: PermissionTag;
    keys: string[];
    checked: boolean;
  }>();
  const [deletingTag, setDeletingTag] = useState<PermissionTag>();
  const [editingTag, setEditingTag] = useState<PermissionTag | "new">();
  const [tagName, setTagName] = useState("");
  const [tagColor, setTagColor] = useState("default");
  const [customColor, setCustomColor] = useState("#2053FF");
  const [busy, setBusy] = useState(false);
  const [audits, setAudits] = useState(false);
  const tagChanged =
    editingTag &&
    (tagName.trim() !== (editingTag === "new" ? "" : editingTag.name) ||
      tagColor !==
        (editingTag === "new" ? "default" : (editingTag.color ?? "default")));
  useReloadProtection(
    "permission-tags",
    busy ? "saving" : tagChanged ? "dirty" : "clean"
  );
  const reload = () =>
    client.invalidateQueries({ queryKey: ["permission-system"] });
  const mutateTags = async (
    operation: () => Promise<unknown>,
    success: ReactNode
  ) => {
    setBusy(true);
    try {
      await operation();
      await reload();
      message.success(success);
      return true;
    } catch (error) {
      if (error instanceof HttpError && error.status === 409) {
        await reload();
        setPendingTagChange(undefined);
        const current = client.getQueryData<UnifiedPermissionCatalog>([
          "permission-system",
          "catalog"
        ]);
        const duplicateName = current?.tags.some(
          (tag) =>
            tag.name === tagName.trim() &&
            (editingTag === "new" || tag.id !== editingTag?.id)
        );
        const versionUnchanged =
          editingTag === "new" ||
          (editingTag &&
            current?.tags.find((tag) => tag.id === editingTag.id)?.version ===
              editingTag.version);
        if (editingTag && duplicateName && versionUnchanged) {
          message.warning(
            <AccessText message="this_tag_name_already_exists_use_another_name" />
          );
        } else {
          setEditingTag(undefined);
          message.warning(
            <AccessText message="this_tag_has_changed_reload_it_before_saving" />
          );
        }
      } else if (error instanceof HttpError && error.status === 404) {
        await reload();
        setPendingTagChange(undefined);
        setEditingTag(undefined);
        message.warning(
          <AccessText message="this_tag_has_been_deleted_select_another_tag" />
        );
      } else {
        message.error(
          error instanceof Error ? (
            <AdminRequestError error={error} />
          ) : (
            <AccessText message="operation_failed" />
          )
        );
      }
      return false;
    } finally {
      setBusy(false);
    }
  };
  const permissionLabels = Object.fromEntries(
    (catalog.data?.permissions ?? []).map((p) => [
      p.key,
      accessLabel(p.label, t)
    ])
  );
  // 刷新后仅移除完整目录中已下线的权限，筛选外的选择仍用于批量操作。
  if (
    catalog.isSuccess &&
    selected.some((key) => !Object.hasOwn(permissionLabels, key))
  ) {
    setSelected(selected.filter((key) => Object.hasOwn(permissionLabels, key)));
  }
  const tags = catalog.data?.tags ?? [];
  const detailsPermission = detailsKey
    ? catalog.data?.permissions.find((item) => item.key === detailsKey)
    : undefined;
  const tagTargets = tagTargetKey ? [tagTargetKey] : selected;
  const changeTagMembers = (
    tag: PermissionTag,
    keys: string[],
    checked: boolean
  ) => {
    if (!catalog.data || !keys.length) return Promise.resolve(false);
    const add = checked
      ? keys.filter((key) => !tag.permissions.includes(key))
      : [];
    const remove = checked
      ? []
      : keys.filter((key) => tag.permissions.includes(key));
    if (!add.length && !remove.length) return Promise.resolve(false);
    return mutateTags(
      () =>
        api.permissionSystem.changeTags({
          catalog_version: catalog.data!.catalog_version,
          targets: [
            { tag_id: tag.id, expected_version: tag.version, add, remove }
          ]
        }),
      checked ? (
        <AccessText message="permissions_added_to_tag" />
      ) : (
        <AccessText message="permissions_removed_from_tag" />
      )
    );
  };
  const queueTagChange = (
    tag: PermissionTag,
    keys: string[],
    checked: boolean
  ) => {
    const changed = keys.some(
      (key) => tag.permissions.includes(key) !== checked
    );
    if (changed) setPendingTagChange({ tag, keys, checked });
  };
  const affectedTagKeys =
    pendingTagChange?.keys.filter(
      (key) =>
        pendingTagChange.tag.permissions.includes(key) !==
        pendingTagChange.checked
    ) ?? [];
  const rows = (catalog.data?.permissions ?? []).filter(
    (permission) =>
      (!module || permissionModules(permission).includes(module)) &&
      (!kind || permission.kind === kind) &&
      (!risk || permission.risk_level === risk) &&
      (!search ||
        `${permission.key} ${accessLabelSearchText(permission.label)} ${accessLabelSearchText(permission.description)}`
          .toLowerCase()
          .includes(search.toLowerCase())) &&
      (!tagFilter.length ||
        tags.some(
          (tag) =>
            tagFilter.includes(tag.id) &&
            tag.permissions.includes(permission.key)
        ))
  );
  const lastPage = Math.max(1, Math.ceil(rows.length / pageSize));
  if (catalog.isSuccess && page > lastPage) setPage(lastPage);
  // 表格负责分页，其他页中仍匹配的权限不计入“筛选外”。
  const filteredOutSelected = selected.filter(
    (key) => !rows.some((permission) => permission.key === key)
  ).length;
  const openTagManager = (permissionKey?: string) => {
    setTagTargetKey(permissionKey);
    setTagSearch("");
    setManagingTags(true);
  };
  const modules = new Set(
    (catalog.data?.permissions ?? []).flatMap(permissionModules)
  );
  const riskLabel = (value: string) =>
    accessLabel(RISK_LABELS[value] ?? value, t);
  const kindLabel = (value: string) =>
    t((KIND_LABELS[value] ?? value) as AccessKey);
  const kindOptions = (["all", "page", "action", "scope"] as const).map(
    (value) => {
      const label = value === "all" ? t("all_permissions") : kindLabel(value);
      const count = catalog.data?.permissions.filter(
        (permission) => value === "all" || permission.kind === value
      ).length;
      return {
        value,
        label: count === undefined ? label : `${label} ${count}`
      };
    }
  );
  // 固定列按列宽排版，避免范围说明或英文操作挤占中间的滚动区域。
  const columnWidth = (regular: number, compact: number, english: number) =>
    i18n.language.startsWith("en") ? english : compactTable ? compact : regular;
  const applyFilters = (next: PermissionFilters) => {
    setFilters(next);
    setPage(1);
  };
  const resetFilters = () => applyFilters({});
  return (
    <AccountListPage
      title={t("permission_management")}
      meta={
        catalog.data && (
          <Space size={16} wrap>
            <span>
              {t("business_modules")} {modules.size}
            </span>
            <span>
              {t("permission_tag_count")} {tags.length}
            </span>
          </Space>
        )
      }
      refreshLabel={t("refresh")}
      refreshing={catalog.isFetching}
      onRefresh={() => void catalog.refetch()}
      actions={
        <>
          <Button icon={<HistoryIcon />} onClick={() => setAudits(true)}>
            {t("change_history")}
          </Button>
          <Button icon={<TagsIcon />} onClick={() => openTagManager()}>
            {t("manage_tags")}
          </Button>
        </>
      }
    >
      <FilterForm
        className="permission-filters"
        onFinish={() => {
          // 目录即时筛选。提交时整理关键词并将键盘焦点移到匹配数。
          applyFilters({ ...filters, search: search.trim() });
          resultCount.current?.focus();
        }}
        actions={
          <>
            <Flex gap={8} wrap role="group" aria-label={t("risk")}>
              {(["high", "medium", "low"] as const).map((value) => (
                <FilterChip
                  key={value}
                  icon={
                    <span
                      className={`permission-risk-dot is-${value}`}
                      aria-hidden="true"
                    />
                  }
                  pressed={risk === value}
                  onPressedChange={(pressed) =>
                    applyFilters({
                      ...filters,
                      risk: pressed ? value : undefined
                    })
                  }
                >
                  {riskLabel(value)}
                </FilterChip>
              ))}
            </Flex>
            <Flex gap={8}>
              <FilterActions
                submitLabel={t("search")}
                resetLabel={t("reset")}
                onReset={resetFilters}
              />
            </Flex>
          </>
        }
      >
        <Form.Item label={t("keyword")}>
          <Input
            type="search"
            placeholder={t("permission_name_description")}
            allowClear
            value={search}
            prefix={<SearchIcon aria-hidden="true" />}
            onChange={(e) =>
              applyFilters({ ...filters, search: e.target.value })
            }
          />
        </Form.Item>
        <Form.Item label={t("module")}>
          <Select
            aria-label={t("module")}
            allowClear
            placeholder={t("all")}
            value={module}
            onChange={(value) => applyFilters({ ...filters, module: value })}
            options={[...modules].map((value) => ({
              value,
              label: accessLabel(MODULE_LABELS[value] ?? value, t)
            }))}
          />
        </Form.Item>
        <Form.Item label={t("permission_tags")}>
          <Select
            aria-label={t("permission_tags")}
            mode="multiple"
            allowClear
            placeholder={t("all")}
            value={tagFilter}
            onChange={(value) => applyFilters({ ...filters, tagFilter: value })}
            options={tags.map((tag) => ({ value: tag.id, label: tag.name }))}
          />
        </Form.Item>
      </FilterForm>
      <Card size="small" className="permission-results">
        {catalog.isError && (
          <RetryAlert
            showIcon
            title={t("could_not_load_permissions_9d864c")}
            description={<AdminRequestError error={catalog.error} />}
            retryLabel={t("try_again")}
            onRetry={() => void catalog.refetch()}
            retrySize="small"
          />
        )}
        {selected.length > 0 && (
          <div className="permission-batch-actions">
            <SelectionBar
              variant="inset"
              label={t("batch_permissions")}
              count={
                filteredOutSelected
                  ? t("selected_with_filtered_out", {
                      count: selected.length,
                      outside: filteredOutSelected
                    })
                  : t("selected_count", { count: selected.length })
              }
            >
              <Button onClick={() => setBatchAction("grant")}>
                <UsersRoundIcon aria-hidden="true" />
                {t("grant_access_in_bulk")}
              </Button>
              <Button danger onClick={() => setBatchAction("revoke")}>
                <MinusIcon aria-hidden="true" />
                {t("revoke_access")}
              </Button>
              <Button type="text" onClick={() => openTagManager()}>
                <TagsIcon aria-hidden="true" />
                {t("batch_manage_tags")}
              </Button>
            </SelectionBar>
          </div>
        )}
        <Table
          toolbar={
            <AccountListToolbar
              label={t("permission_list")}
              value={kind ?? "all"}
              options={kindOptions}
              onChange={(value) =>
                applyFilters({
                  ...filters,
                  kind: value === "all" ? undefined : value
                })
              }
              total={
                catalog.data && (
                  <span ref={resultCount} tabIndex={-1}>
                    {t("permission_total", { count: rows.length })}
                  </span>
                )
              }
            />
          }
          toolbarExtra={
            <Button
              type="text"
              aria-pressed={showDescription}
              onClick={() => setShowDescription((value) => !value)}
            >
              <InfoIcon aria-hidden="true" />
              {t(
                showDescription ? "collapse_description" : "expand_description"
              )}
            </Button>
          }
          tableId="permission-catalog"
          locale={{
            emptyText: !catalog.isError && (
              <TableEmptyState
                message={t("no_permissions")}
                filtered={
                  !!(
                    search.trim() ||
                    module ||
                    kind ||
                    risk ||
                    tagFilter.length
                  )
                }
                onResetFilters={resetFilters}
              />
            )
          }}
          rowKey="key"
          rowClassName={(permission) =>
            permission.key === detailsKey ? "account-list-row-selected" : ""
          }
          size="middle"
          scroll={{ x: "100%" }}
          loading={catalog.isLoading}
          refreshing={catalog.isRefetching}
          dataSource={rows}
          rowSelection={{
            fixed: true,
            selectedRowKeys: selected,
            preserveSelectedRowKeys: true,
            onChange: (keys) => setSelected(keys as string[])
          }}
          columns={[
            {
              title: t("risk"),
              width: columnWidth(92, 80, 126),
              dataIndex: "risk_level",
              render: (value: string) => (
                <span className={`permission-risk-label is-${value}`}>
                  <span aria-hidden="true" />
                  {riskLabel(value)}
                </span>
              )
            },
            {
              title: t("permission_name"),
              width: columnWidth(210, 148, 200),
              fixed: "left",
              ellipsis: true,
              dataIndex: "label",
              render: (label: string, permission) => (
                <div className="permission-name-cell">
                  <Button
                    type="link"
                    className="account-list-name"
                    title={accessLabel(label, t)}
                    onClick={() => setDetailsKey(permission.key)}
                  >
                    {accessLabel(label, t)}
                  </Button>
                  {permission.kind === "scope" && (
                    <Typography.Text
                      type="secondary"
                      title={t("permission_scope_notice")}
                    >
                      {t("permission_scope_notice")}
                    </Typography.Text>
                  )}
                </div>
              )
            },
            ...(showDescription
              ? [
                  {
                    title: t("description_b110d4"),
                    dataIndex: "description",
                    render: (description: string) => (
                      <PermissionCellText>
                        {accessLabel(description, t)}
                      </PermissionCellText>
                    ),
                    width: 340
                  }
                ]
              : []),
            {
              key: "所属板块",
              title: t("module"),
              width: columnWidth(132, 108, 130),
              render: (_, p) => (
                <PermissionCellText>
                  {permissionModules(p)
                    .map((key) => accessLabel(MODULE_LABELS[key] ?? key, t))
                    .join(" / ")}
                </PermissionCellText>
              )
            },
            {
              key: "权限类型",
              title: t("permission_type"),
              width: columnWidth(80, 56, 80),
              render: (_, p) => (
                <Typography.Text type="secondary">
                  {kindLabel(p.kind)}
                </Typography.Text>
              )
            },
            {
              key: "前置权限",
              title: t("required_permissions_label"),
              width: columnWidth(198, 112, 198),
              render: (_, p) => (
                <PermissionCellText>
                  {p.requires
                    .map((key) => permissionLabels[key] ?? key)
                    .join(t("list_separator")) || t("none")}
                </PermissionCellText>
              )
            },
            {
              key: "标签",
              title: t("tags"),
              width: columnWidth(250, 224, 224),
              render: (_, p) => {
                const rowTags = tags.filter((tag) =>
                  tag.permissions.includes(p.key)
                );
                const orderedTags = [
                  ...rowTags.filter((tag) => tagFilter.includes(tag.id)),
                  ...rowTags.filter((tag) => !tagFilter.includes(tag.id))
                ];
                const visibleTags = orderedTags.slice(0, 2);
                const remainingTags = orderedTags.slice(2);
                return (
                  <Flex
                    align="center"
                    gap={4}
                    wrap={false}
                    className="permission-labels"
                    style={{ minWidth: 0, whiteSpace: "nowrap" }}
                  >
                    {visibleTags.map((tag) => (
                      <PermissionLabel key={tag.id} color={tag.color}>
                        <span title={tag.name}>{tag.name}</span>
                        <button
                          type="button"
                          aria-label={t("remove_permission_tag", {
                            tag: tag.name,
                            permission: accessLabel(p.label, t)
                          })}
                          title={t("remove_permission_tag_title", {
                            tag: tag.name,
                            permission: accessLabel(p.label, t)
                          })}
                          disabled={busy}
                          onClick={(event) => {
                            event.stopPropagation();
                            queueTagChange(tag, [p.key], false);
                          }}
                          className="permission-label-remove"
                        >
                          <XIcon size={12} aria-hidden />
                        </button>
                      </PermissionLabel>
                    ))}
                    {remainingTags.length > 0 ? (
                      <Button
                        type="text"
                        size="small"
                        aria-label={t("remaining_permission_tags", {
                          permission: accessLabel(p.label, t),
                          count: remainingTags.length
                        })}
                        title={remainingTags
                          .map((tag) => tag.name)
                          .join(t("list_separator"))}
                        disabled={busy}
                        onClick={() => openTagManager(p.key)}
                        className="permission-label-more"
                      >
                        +{remainingTags.length}
                      </Button>
                    ) : (
                      <Button
                        type="text"
                        size="small"
                        icon={<PlusIcon />}
                        aria-label={t("configure_permission_tags", {
                          permission: accessLabel(p.label, t)
                        })}
                        title={t("configure_permission_tags", {
                          permission: accessLabel(p.label, t)
                        })}
                        disabled={busy}
                        onClick={() => openTagManager(p.key)}
                        className="permission-label-more"
                      />
                    )}
                  </Flex>
                );
              }
            },
            {
              key: "已授权管理员",
              title: t("actions"),
              width: columnWidth(140, 140, 204),
              fixed: "right",
              render: (_, p) => (
                <PermissionRowActions
                  name={accessLabel(p.label, t)}
                  onDetails={() => setDetailsKey(p.key)}
                  onViewAdmins={() => setGrantedKey(p.key)}
                  onManageTags={() => openTagManager(p.key)}
                  busy={busy}
                />
              )
            }
          ]}
          pagination={{
            current: page,
            pageSize,
            total: rows.length,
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
      <Drawer
        open={managingTags}
        title={t("manage_tags")}
        size="min(640px, 100vw)"
        className="permission-tags-drawer"
        onClose={() => {
          setManagingTags(false);
          setTagTargetKey(undefined);
        }}
      >
        <Flex vertical gap={16} className="permission-tags-content">
          <div className="permission-tags-note">
            <TagsIcon size={16} aria-hidden="true" />
            <Typography.Text type="secondary">
              {t(
                "tags_only_categorize_permissions_and_do_not_change_administrator_"
              )}
            </Typography.Text>
          </div>
          {tagTargets.length > 0 && (
            <div className="permission-tags-scope">
              <Typography.Text strong className="permission-tags-scope-title">
                {tagTargetKey
                  ? t("configure_tags_title", {
                      permission: permissionLabels[tagTargetKey] ?? tagTargetKey
                    })
                  : t("selected_permission_count", { count: selected.length })}
              </Typography.Text>
              <Typography.Text
                type="secondary"
                className="permission-tags-scope-help"
              >
                {t("select_then_confirm")}
              </Typography.Text>
            </div>
          )}

          <Input
            className="permission-tags-search"
            aria-label={t("search_tags")}
            placeholder={t("search_tags")}
            allowClear
            prefix={<SearchIcon size={16} aria-hidden="true" />}
            size="large"
            value={tagSearch}
            onChange={(event) => setTagSearch(event.target.value)}
          />
          <Table<PermissionTag>
            toolbar={
              <div className="permission-tags-table-toolbar">
                <Typography.Text strong className="permission-tags-table-title">
                  {t("tags_183f96")}
                </Typography.Text>
                <Button
                  type="primary"
                  icon={<PlusIcon />}
                  disabled={busy}
                  onClick={() => {
                    setEditingTag("new");
                    setTagName("");
                    setTagColor("default");
                    setCustomColor("#2053FF");
                  }}
                >
                  {t("create_tag")}
                </Button>
              </div>
            }

            // This table has a fixed two-column layout. Keep it separate from
            // the legacy configurable table preference so the action column
            // cannot be hidden after the settings control is removed.
            tableId="permission-tags-static"
            showColumnSettings={false}
            className="permission-tags-table"
            locale={{
              emptyText: (
                <TableEmptyState
                  message={t("no_tags_yet")}
                  filtered={!!tagSearch.trim()}
                  onResetFilters={() => setTagSearch("")}
                />
              )
            }}
            rowKey="id"
            size="middle"
            dataSource={tags.filter((tag) =>
              tag.name.toLowerCase().includes(tagSearch.trim().toLowerCase())
            )}
            pagination={false}

            columns={[
              {
                key: "标签名称",
                title: t("tag_name"),
                render: (_, tag) => {
                  const matched = tagTargets.filter((key) =>
                    tag.permissions.includes(key)
                  ).length;
                  return tagTargets.length ? (
                    <Checkbox
                      checked={matched === tagTargets.length}
                      indeterminate={matched > 0 && matched < tagTargets.length}
                      disabled={busy}
                      onChange={(event) =>
                        queueTagChange(tag, tagTargets, event.target.checked)
                      }
                    >
                      <PermissionLabel color={tag.color}>
                        {tag.name}
                      </PermissionLabel>
                      {tagTargets.length > 1 && (
                        <Typography.Text
                          type="secondary"
                          className="permission-tag-match-count"
                        >
                          {matched}/{tagTargets.length}
                        </Typography.Text>
                      )}
                    </Checkbox>
                  ) : (
                    <PermissionLabel color={tag.color}>
                      {tag.name}
                    </PermissionLabel>
                  );
                }
              },
              {
                key: "操作",
                title: t("actions"),
                width: 120,
                render: (_, tag) => (
                  <Space size={12} className="permission-tags-row-actions">
                    <Button
                      type="link"
                      size="small"
                      disabled={busy}
                      onClick={() => {
                        setEditingTag(tag);
                        setTagName(tag.name);
                        setTagColor(tag.color ?? "default");
                        setCustomColor(
                          tag.color?.startsWith("#") ? tag.color : "#2053FF"
                        );
                      }}
                    >
                      {t("edit")}
                    </Button>
                    <Button
                      type="link"
                      size="small"
                      danger
                      disabled={busy}
                      onClick={() => setDeletingTag(tag)}
                    >
                      {t("delete")}
                    </Button>
                  </Space>
                )
              }
            ]}
          />
        </Flex>
      </Drawer>
      <Modal
        open={pendingTagChange !== undefined}
        title={
          pendingTagChange?.checked
            ? t("confirm_adding_to_tag")
            : t("confirm_removal_from_tag")
        }
        okText={
          pendingTagChange?.checked
            ? t("confirm_addition")
            : t("confirm_removal")
        }
        okButtonProps={{ danger: !pendingTagChange?.checked }}
        cancelText={t("cancel")}

        {...pendingModalProps(busy)}
        onCancel={() => {
          if (!busy) setPendingTagChange(undefined);
        }}
        onOk={() => {
          if (!pendingTagChange) return;
          void changeTagMembers(
            pendingTagChange.tag,
            pendingTagChange.keys,
            pendingTagChange.checked
          ).then((ok) => {
            if (ok) setPendingTagChange(undefined);
          });
        }}
      >
        {pendingTagChange && (
          <Typography.Text>
            {t(
              pendingTagChange.checked
                ? "add_to_tag_confirmation"
                : "remove_from_tag_confirmation",
              {
                permissions:
                  affectedTagKeys.length === 1
                    ? t("quoted_permission", {
                        permission:
                          permissionLabels[affectedTagKeys[0]!] ??
                          affectedTagKeys[0]!
                      })
                    : t("permission_count", { count: affectedTagKeys.length }),
                tag: pendingTagChange.tag.name
              }
            )}
          </Typography.Text>
        )}
      </Modal>
      {deletingTag && (
        <Modal
          open
          title={t(
            "delete_this_tag_assigned_administrator_permissions_are_unaffected"
          )}
          okText={t("delete")}
          cancelText={t("cancel")}
          {...pendingModalProps(busy)}
          okButtonProps={{ danger: true }}

          onCancel={() => {
            if (!busy) setDeletingTag(undefined);
          }}
          onOk={() => {
            if (busy) return;
            void mutateTags(
              () =>
                api.permissionSystem.deleteTag(
                  deletingTag.id,
                  deletingTag.version
                ),
              <AccessText message="tag_deleted_administrator_permissions_are_unchanged" />
            ).then((ok) => {
              if (ok) setDeletingTag(undefined);
            });
          }}
        >
          {t("delete_tag_confirmation", { tag: deletingTag.name })}
        </Modal>
      )}
      <Modal
        open={editingTag !== undefined}
        title={editingTag === "new" ? t("create_tag") : t("edit_tag")}
        okText={t("save")}
        cancelText={t("cancel")}
        {...pendingModalProps(busy)}

        onCancel={() => {
          if (!busy) setEditingTag(undefined);
        }}
        onOk={() => {
          if (busy || !editingTag || !tagName.trim()) return;
          void mutateTags(
            () =>
              editingTag === "new"
                ? api.permissionSystem.createTag(tagName.trim(), tagColor)
                : api.permissionSystem.updateTag(
                    editingTag.id,
                    tagName.trim(),
                    tagColor,
                    editingTag.version
                  ),
            <AccessText message="tag_saved" />
          ).then((ok) => {
            if (ok) setEditingTag(undefined);
          });
        }}
      >
        <Flex vertical gap={16}>
          <Input
            aria-label={t("tag_name")}
            disabled={busy}
            placeholder={t("tag_name")}
            value={tagName}
            onChange={(e) => setTagName(e.target.value)}
            maxLength={50}
          />
          <Flex vertical gap={8}>
            <Typography.Text>{t("tag_color")}</Typography.Text>
            <Radio.Group
              aria-label={t("tag_color")}
              disabled={busy}
              value={tagColor.startsWith("#") ? "custom" : tagColor}
              onChange={(event) =>
                setTagColor(
                  event.target.value === "custom"
                    ? customColor
                    : event.target.value
                )
              }
            >
              <Flex wrap gap={8}>
                {TAG_COLORS.map((color) => (
                  <Radio
                    key={color.value}
                    value={color.value}
                    style={{ width: 108 }}
                  >
                    <Tag
                      color={
                        color.value === "default" ? undefined : color.value
                      }
                    >
                      {accessLabel(color.label, t)}
                    </Tag>
                  </Radio>
                ))}
                <Flex align="center" gap={8} style={{ width: "100%" }}>
                  <Radio value="custom">{t("custom")}</Radio>
                  <ColorPicker
                    aria-label={t("custom_color")}
                    disabled={busy}
                    value={customColor}
                    format="hex"
                    disabledFormat
                    disabledAlpha
                    showText={(color) => color.toHexString().toUpperCase()}
                    onOpenChange={(open) => {
                      if (open) setTagColor(customColor);
                    }}
                    onChange={(color) => {
                      const hex = color.toHexString().toUpperCase();
                      setCustomColor(hex);
                      setTagColor(hex);
                    }}
                  />
                </Flex>
              </Flex>
            </Radio.Group>
          </Flex>
        </Flex>
      </Modal>
      {batchAction && catalog.data && (
        <BatchTargets
          catalog={catalog.data}
          keys={selected}
          action={batchAction}
          onClose={() => setBatchAction(undefined)}
        />
      )}
      {grantedKey && (
        <GrantedAdmins
          permissionKey={grantedKey}
          onClose={() => setGrantedKey(undefined)}
        />
      )}
      {detailsPermission && catalog.data && (
        <PermissionDetails
          permission={detailsPermission}
          catalog={catalog.data}
          permissionLabels={permissionLabels}
          tags={tags}
          onClose={() => setDetailsKey(undefined)}
          onViewAdmins={() => {
            setGrantedKey(detailsKey);
            setDetailsKey(undefined);
          }}
          onManageTags={() => {
            openTagManager(detailsKey);
            setDetailsKey(undefined);
          }}
        />
      )}
      {audits && <PermissionAudits onClose={() => setAudits(false)} />}
    </AccountListPage>
  );
}
