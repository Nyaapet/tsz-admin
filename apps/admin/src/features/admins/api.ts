// 管理员管理数据层：按 tsz-rust 当前已落地契约封装列表、建号发码、建号、启禁用与重置密码。
// 全部端点要求 super_admin；改动列表内容的写操作成功后失效列表重取。
import type {
  AdminListQuery,
  PermissionPreviewResponse,
  UnifiedPermissionCatalog,
  AdminStatus,
  CreateAdminInput,
  UpdateAdminInput
} from "@tsz/types";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import { api } from "@/lib/auth";

export const adminKeys = {
  all: ["admin-admins"] as const,
  list: (query: AdminListQuery) => [...adminKeys.all, "list", query] as const,
  permissionSummary: (ids: string[]) =>
    [...adminKeys.all, "permission-summary", ids] as const
};

export function useAdminList(query: AdminListQuery) {
  return useQuery({
    queryKey: adminKeys.list(query),
    queryFn: () => api.admins.list(query),
    placeholderData: keepPreviousData
  });
}

export function useInvalidateAdmins() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: adminKeys.all });
}

export function useUpdateAdmin() {
  const invalidate = useInvalidateAdmins();
  return useMutation({
    mutationFn: (vars: { id: string; input: UpdateAdminInput }) =>
      api.admins.update(vars.id, vars.input),
    onSuccess: invalidate
  });
}

export function useCreateAdmin() {
  const invalidate = useInvalidateAdmins();
  return useMutation({
    mutationFn: (input: CreateAdminInput) => api.admins.create(input),
    onSuccess: invalidate
  });
}

export function useRequestCreateAdminCode() {
  return useMutation({
    mutationFn: () => api.admins.requestCreateCode()
  });
}

/** PATCH /admin/admins/{id}/status — 启用/禁用某普通管理员（超管不可被操作 → 403）。 */
export function useSetAdminStatus() {
  const invalidate = useInvalidateAdmins();
  return useMutation({
    mutationFn: (vars: { id: string; status: AdminStatus }) =>
      api.admins.setStatus(vars.id, vars.status),
    onSuccess: invalidate
  });
}

/**
 * POST /admin/admins/{id}/reset-password — 重置为一次性临时密码（明文仅返回一次）。
 * 不动列表里的任何字段（只吊销目标会话），故无需失效列表。
 */
export function useResetAdminPassword() {
  return useMutation({
    mutationFn: (id: string) => api.admins.resetPassword(id)
  });
}

export interface AdminPermissionSummary {
  count: number;
  modules: string[];
}

export function buildAdminPermissionSummary(
  catalog: UnifiedPermissionCatalog,
  preview: PermissionPreviewResponse
): Record<string, AdminPermissionSummary> {
  const definitions = new Map(
    catalog.permissions.map((permission) => [permission.key, permission])
  );
  return Object.fromEntries(
    preview.targets.map((target) => {
      const modules = [
        ...new Set(
          target.before
            .map((key) => definitions.get(key)?.module_key)
            .filter((module): module is string => Boolean(module))
        )
      ];
      return [target.admin_id, { count: target.before.length, modules }];
    })
  );
}

export function useAdminPermissionSummary(
  admins: readonly { id: string; role: string }[]
) {
  const ids = admins
    .filter((admin) => admin.role !== "super_admin")
    .map((admin) => admin.id);
  const permissionSystem = api.permissionSystem;
  return useQuery<Record<string, AdminPermissionSummary>>({
    queryKey: adminKeys.permissionSummary(ids),
    enabled: ids.length > 0 && Boolean(permissionSystem),
    staleTime: 30_000,
    queryFn: async () => {
      if (!permissionSystem) return {};
      const catalog: UnifiedPermissionCatalog =
        await permissionSystem.catalog();
      const preview: PermissionPreviewResponse = await permissionSystem.preview(
        {
          catalog_version: catalog.catalog_version,
          targets: ids.map((admin_id) => ({ admin_id })),
          grant: [],
          revoke: []
        }
      );
      const definitions = new Map(
        catalog.permissions.map((permission) => [permission.key, permission])
      );
      return Object.fromEntries(
        preview.targets.map((target) => {
          const modules = [
            ...new Set(
              target.before
                .map((key) => definitions.get(key)?.module_key)
                .filter((module): module is string => Boolean(module))
            )
          ];
          return [target.admin_id, { count: target.before.length, modules }];
        })
      );
    }
  });
}
