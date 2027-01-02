import { useAccessTranslation, accessLabel } from "./i18n";
import {
  BookOpen,
  Coins,
  Folder,
  GraduationCap,
  ListChecks,
  MessageSquareText,
  PlusIcon,
  Search,
  Settings2,
  Users,
  Volume2,
  XIcon,
  type LucideIcon
} from "lucide-react";
import { createPortal } from "react-dom";
import { AccountIdentity } from "@/components/AccountList";
import { AccountModal } from "@/components/AccountModal";
import { NavItem, SplitPane } from "@nyaapet/ui/admin/controls";
import { useQuery } from "@tanstack/react-query";
import { useReloadProtection } from "@tsz/shared/recovery";
import {
  EmptyState,
  Button,
  Card,
  Skeleton,
  RetryAlert
} from "@nyaapet/ui/admin/display";
import { Checkbox, Input } from "@nyaapet/ui/admin/forms";
import { Drawer } from "@nyaapet/ui/admin/overlays";
import { type ReactNode, useId, useState } from "react";
import type { AdminPermissions, UnifiedPermissionCatalog } from "@tsz/types";
import { api } from "@/lib/auth";
import { PermissionChangeDialog } from "./PermissionChangeDialog";
import { MODULE_LABELS, permissionModules } from "./labels";
import { PermissionLabel } from "./PermissionLabel";
import "./admin-permission-editor.css";

const moduleIcons: Record<string, LucideIcon> = {
  wordlists: ListChecks,
  coins: Coins,
  words: BookOpen,
  sentences: MessageSquareText,
  users: Users,
  teacherapply: GraduationCap,
  lexicon_settings: Settings2,
  speech: Volume2
};

function PermissionSelection({
  snapshot,
  catalog,
  displayName,
  avatar,
  footer,
  onClose
}: {
  footer: HTMLDivElement | null;
  snapshot: AdminPermissions;
  catalog: UnifiedPermissionCatalog;
  displayName: string;
  avatar?: ReactNode;
  onClose: () => void;
}) {
  const { t } = useAccessTranslation();
  const detailsId = useId();
  const labels = Object.fromEntries(
    catalog.permissions.map((p) => [p.key, accessLabel(p.label, t)])
  );
  const modules = [...new Set(catalog.permissions.flatMap(permissionModules))];
  const [selected, setSelected] = useState<string[]>(snapshot.permissions);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTagIds, setPickerTagIds] = useState<string[]>([]);
  const [tagSearch, setTagSearch] = useState("");
  const [activeModule, setActiveModule] = useState(
    modules.find((module) =>
      catalog.permissions.some(
        (permission) =>
          permissionModules(permission).includes(module) &&
          snapshot.permissions.includes(permission.key)
      )
    ) ??
      modules[0] ??
      ""
  );
  const [previewing, setPreviewing] = useState(false);
  const activePermissions = catalog.permissions.filter((permission) =>
    permissionModules(permission).includes(activeModule)
  );
  const availableTags = catalog.tags.filter(
    (tag) => tag.permissions.length > 0
  );
  const matchingTags = availableTags.filter((tag) =>
    tag.name.includes(tagSearch.trim())
  );
  const selectedTags = availableTags.filter((tag) =>
    selectedTagIds.includes(tag.id)
  );
  const applyTagSelection = (nextTagIds: string[]) => {
    const removedKeys = new Set(
      selectedTags
        .filter((tag) => !nextTagIds.includes(tag.id))
        .flatMap((tag) => tag.permissions)
    );
    const retainedKeys = availableTags
      .filter((tag) => nextTagIds.includes(tag.id))
      .flatMap((tag) => tag.permissions);
    setSelected((current) => [
      ...new Set([
        ...current.filter((key) => !removedKeys.has(key)),
        ...retainedKeys
      ])
    ]);
    setSelectedTagIds(nextTagIds);
  };
  const grant = selected.filter((key) => !snapshot.permissions.includes(key));
  const revoke = snapshot.permissions.filter((key) => !selected.includes(key));
  useReloadProtection(
    "admin-permission-editor",
    grant.length || revoke.length ? "dirty" : "clean"
  );
  const hasChanges = grant.length > 0 || revoke.length > 0;
  const openPicker = () => {
    setPickerTagIds(selectedTagIds);
    setTagSearch("");
    setPickerOpen(true);
  };
  const togglePermission = (key: string, checked: boolean) => {
    setSelected((current) =>
      checked
        ? [...new Set([...current, key])]
        : current.filter((item) => item !== key)
    );
    if (!checked) {
      setSelectedTagIds((current) =>
        current.filter(
          (id) =>
            !availableTags
              .find((tag) => tag.id === id)
              ?.permissions.includes(key)
        )
      );
    }
  };

  return (
    <>
      <Card size="small" className="permission-editor-summary">
        <div className="permission-editor-account">
          <AccountIdentity name={displayName} avatar={avatar}>
            <span className="permission-editor-caption">
              {t("grant_access_to")}
            </span>
          </AccountIdentity>
          <div className="permission-editor-total">
            <span>{t("selected_permissions_label")}</span>
            <strong>
              {selected.length} / {catalog.permissions.length}
            </strong>
          </div>
        </div>
        <div className="permission-editor-tags">
          <h3>{t("permission_tags")}</h3>
          <div
            className="permission-editor-selected"
            role="group"
            aria-label={t("selected_permission_tags")}
          >
            {selectedTags.length === 0 ? (
              <EmptyState
                description={
                  availableTags.length
                    ? t("no_tags_selected")
                    : t("no_tags_available")
                }
              />
            ) : (
              selectedTags.map((tag) => (
                <PermissionLabel key={tag.id} color={tag.color}>
                  <Button
                    type="text"
                    size="small"
                    aria-label={t("view_tag_permissions", { name: tag.name })}
                    title={tag.name}
                    onClick={() =>
                      setActiveModule(
                        catalog.permissions.find(
                          (permission) => permission.key === tag.permissions[0]
                        )?.module_key ?? activeModule
                      )
                    }
                  >
                    {tag.name}
                  </Button>
                  <Button
                    type="text"
                    size="small"
                    icon={<XIcon aria-hidden />}
                    aria-label={t("remove_tag_permissions", { name: tag.name })}
                    title={t("remove_tag_permissions_title", {
                      name: tag.name
                    })}
                    onClick={() =>
                      applyTagSelection(
                        selectedTagIds.filter((id) => id !== tag.id)
                      )
                    }
                  />
                </PermissionLabel>
              ))
            )}
          </div>
          <Button
            icon={<PlusIcon aria-hidden />}
            disabled={availableTags.length === 0}
            onClick={openPicker}
          >
            {t("tag_pool")}
          </Button>
        </div>
      </Card>

      <Card size="small" className="permission-editor-workspace">
        {modules.length === 0 ? (
          <EmptyState description={t("no_permissions")} />
        ) : (
          <SplitPane
            className="permission-editor-split"
            aside={
              <div
                className="permission-editor-sidebar"
                role="group"
                aria-label={t("permission_modules")}
              >
                <h3>{t("permission_modules")}</h3>
                <div className="permission-editor-nav">
                  {modules.map((module) => {
                    const permissions = catalog.permissions.filter(
                      (permission) =>
                        permissionModules(permission).includes(module)
                    );
                    const count = permissions.filter((permission) =>
                      selected.includes(permission.key)
                    ).length;
                    const title = accessLabel(
                      MODULE_LABELS[module] ?? module,
                      t
                    );
                    const Icon = moduleIcons[module] ?? Folder;
                    return (
                      <NavItem
                        key={module}
                        title={title}
                        tooltip={title}
                        marker={<Icon aria-hidden />}
                        badge={`${count} / ${permissions.length}`}
                        active={activeModule === module}
                        onClick={() => setActiveModule(module)}
                      />
                    );
                  })}
                </div>
              </div>
            }
          >
            <section
              className="permission-editor-detail"
              aria-label={t("permission_details")}
            >
              <div className="permission-editor-heading">
                <h3>
                  {accessLabel(MODULE_LABELS[activeModule] ?? activeModule, t)}
                </h3>
                <span className="permission-editor-caption">
                  {t("selected_permissions_ratio", {
                    selected: activePermissions.filter((permission) =>
                      selected.includes(permission.key)
                    ).length,
                    total: activePermissions.length
                  })}
                </span>
              </div>
              <div key={activeModule} className="permission-editor-list">
                {activePermissions.map((permission, index) => {
                  const name = labels[permission.key];
                  const description = accessLabel(permission.description, t);
                  const showDescription = description && description !== name;
                  const requires = permission.requires.length > 0;
                  const id = `${detailsId}-${index}`;
                  return (
                    <Checkbox
                      key={permission.key}
                      className="permission-editor-option"
                      checked={selected.includes(permission.key)}
                      aria-label={name}
                      aria-describedby={
                        showDescription || requires ? id : undefined
                      }
                      onChange={(event) =>
                        togglePermission(permission.key, event.target.checked)
                      }
                    >
                      <span className="permission-editor-name">{name}</span>
                      {(showDescription || requires) && (
                        <span id={id} className="permission-editor-description">
                          {showDescription && <span>{description}</span>}{" "}
                          {requires && (
                            <span className="permission-editor-requires">
                              {t("required_permissions", {
                                permissions: permission.requires
                                  .map((key) => labels[key] ?? key)
                                  .join(t("list_separator"))
                              })}
                            </span>
                          )}
                        </span>
                      )}
                    </Checkbox>
                  );
                })}
              </div>
            </section>
          </SplitPane>
        )}
      </Card>

      {footer &&
        createPortal(
          <>
            <div
              role="status"
              aria-label={t("pending_changes")}
              className="permission-editor-changes"
            >
              {hasChanges && <strong>{t("pending_changes")}</strong>}
              <span>
                {hasChanges
                  ? t("changes_summary", {
                      grant: grant.length,
                      revoke: revoke.length
                    })
                  : t("no_changes")}
              </span>
            </div>
            <Button
              type="primary"
              disabled={!hasChanges}
              onClick={() => setPreviewing(true)}
            >
              {t("preview_changes")}
            </Button>
          </>,
          footer
        )}
      <AccountModal
        open={pickerOpen}
        title={t("tag_pool")}
        okText={t("confirm_selection")}
        cancelText={t("cancel")}
        okButtonProps={{
          disabled:
            pickerTagIds.length === selectedTagIds.length &&
            pickerTagIds.every((id) => selectedTagIds.includes(id))
        }}
        onCancel={() => setPickerOpen(false)}
        onOk={() => {
          const firstAdded = availableTags.find(
            (tag) =>
              pickerTagIds.includes(tag.id) && !selectedTagIds.includes(tag.id)
          );
          if (firstAdded) {
            const focusKey =
              firstAdded.permissions.find((key) => !selected.includes(key)) ??
              firstAdded.permissions[0];
            setActiveModule(
              catalog.permissions.find(
                (permission) => permission.key === focusKey
              )?.module_key ?? activeModule
            );
          }
          applyTagSelection(pickerTagIds);
          setPickerOpen(false);
        }}
      >
        <div className="permission-editor-search">
          <Input
            type="search"
            prefix={<Search aria-hidden />}
            aria-label={t("search_tags")}
            placeholder={t("search_tags")}
            allowClear
            value={tagSearch}
            onChange={(event) => setTagSearch(event.target.value)}
          />
          <span className="permission-editor-caption" role="status">
            {t("selected_count", { count: pickerTagIds.length })}
          </span>
        </div>
        <div
          className="permission-editor-tag-options"
          role="group"
          aria-label={t("available_tags")}
        >
          {matchingTags.map((tag) => (
            <Checkbox
              key={tag.id}
              aria-label={t("tag_permission_count", {
                name: tag.name,
                count: tag.permissions.length
              })}
              checked={pickerTagIds.includes(tag.id)}
              onChange={(event) =>
                setPickerTagIds((current) =>
                  event.target.checked
                    ? [...current, tag.id]
                    : current.filter((id) => id !== tag.id)
                )
              }
            >
              <PermissionLabel color={tag.color}>{tag.name}</PermissionLabel>
              <span className="permission-editor-caption">
                {t("permission_count", { count: tag.permissions.length })}
              </span>
            </Checkbox>
          ))}
          {matchingTags.length === 0 && (
            <EmptyState description={t("no_matching_tags")} />
          )}
        </div>
      </AccountModal>
      {previewing && (
        <PermissionChangeDialog
          catalogVersion={catalog.catalog_version}
          adminIds={[snapshot.admin_id]}
          adminNames={{ [snapshot.admin_id]: displayName }}
          permissionLabels={labels}
          expectedVersions={{
            [snapshot.admin_id]: snapshot.permission_version
          }}
          grant={grant}
          revoke={revoke}
          onClose={() => setPreviewing(false)}
          onCommitted={onClose}
        />
      )}
    </>
  );
}

export function AdminPermissionEditor({
  adminId,
  displayName,
  avatar,
  onClose
}: {
  adminId: string;
  displayName: string;
  avatar?: ReactNode;
  onClose: () => void;
}) {
  const { t } = useAccessTranslation();
  // 草稿随目录和账号版本重建，抽屉与焦点在加载、重试期间保持不变。
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const catalog = useQuery({
    queryKey: ["permission-system", "catalog"],
    queryFn: api.permissionSystem.catalog
  });
  const snapshot = useQuery({
    queryKey: ["permission-system", "admin", adminId],
    queryFn: () => api.permissionSystem.forAdmin(adminId)
  });
  return (
    <Drawer
      open
      fillHeight
      size={800}
      classNames={{ body: "permission-editor-body" }}
      title={t("configure_permissions_2ee440")}
      onClose={onClose}
      footer={
        catalog.isSuccess && snapshot.isSuccess ? (
          <div className="permission-editor-footer" ref={setFooter} />
        ) : null
      }
    >
      {catalog.isPending || snapshot.isPending ? (
        <Skeleton active paragraph={{ rows: 5 }} />
      ) : catalog.isError || snapshot.isError ? (
        <RetryAlert
          title={t("could_not_load_permissions")}
          retryLabel={t("try_again")}
          onRetry={() => {
            void catalog.refetch();
            void snapshot.refetch();
          }}
        />
      ) : (
        <PermissionSelection
          key={`${snapshot.data.permission_version}:${catalog.data.catalog_version}`}
          footer={footer}
          snapshot={snapshot.data}
          catalog={catalog.data}
          displayName={displayName}
          avatar={avatar}
          onClose={onClose}
        />
      )}
    </Drawer>
  );
}
