// 平台后台的应用级鉴权 runtime（单实例）。后台是与 web 学员/教师**完全独立**的身份体系：
// 独立 baseUrl（/api/v1/admin）、独立 token、独立 refresh cookie（path=/api/v1/admin）。
// 复用 @tsz/shared/auth 的底层无状态机制（token 管理 / single-flight refresh），
// 但端点与 store 都是 admin 专用的，与 web 端互不引用。
import {
  createAdminAuthRuntime,
  hasAdminPermission,
  hasAnyAdminPermission
} from "@tsz/shared/auth";
import type { AdminAuthState } from "@tsz/shared/auth";
import { env } from "./env";
import { readTestResourceRun } from "@tsz/shared";
import { createHttpClient } from "@tsz/api-client/http";
import {
  createLexiconWorkspace,
  createLexiconStudioEndpoints,
  createStudioScaleEndpoints,
  createReviewQuestions,
  createLookupIssuesEndpoints,
  createRecognition,
  getDeepSeekBalance,
  getSentenceReferencingEntries,
  getSentencesByReferencingEntry
} from "@tsz/api-client";
import type { NextSentenceQuery, TeacherApplicationStatus } from "@tsz/types";
import { interfacePreferences } from "./interface-preferences";
import { createDictationBulkApproval } from "./dictation-bulk";
import { installAdminPreviewMock } from "./admin-preview-mock";

const authOptions = {
  // 拼出后台前缀：login/refresh/profile 均落到 /api/v1/admin/*，refresh cookie path 天然匹配。
  baseUrl: `${env.API_BASE_URL}/admin`,
  getTestResourceRun: readTestResourceRun,
  getInterfaceLocale: () => interfacePreferences.getRequestLocale()
};

export const authRuntime = createAdminAuthRuntime({
  ...authOptions,
  reauthenticateInPlace: true
});

export const { api, tokens, persistSession, clearSession } = authRuntime;

// Reuse a profile just validated by login or session restoration across boot readers.
const readProfile = api.profile;
let confirmedProfile:
  | {
      value: Awaited<ReturnType<typeof readProfile>>;
      generation: number;
      expiresAt: number;
    }
  | undefined;

api.profile = async () => {
  const generation = tokens.getSessionGeneration();
  const value = await readProfile();
  if (generation === tokens.getSessionGeneration())
    confirmedProfile = { value, generation, expiresAt: Date.now() + 3_000 };
  return value;
};

if (import.meta.env.DEV && env.ADMIN_PERMISSION_MOCK) {
  // 仅 dev/test 的视觉验收入口。生产环境由 env-flags 和 Vite 双重拒绝。
  const { createPermissionMock, mockAdminProfile, mockAdminsResponse } =
    await import("@/features/permissions/permission-mock");
  Object.assign(api.permissionSystem, createPermissionMock());
  Object.assign(api.admins, {
    list: async () => mockAdminsResponse
  });
  api.profile = async () => mockAdminProfile;
  authRuntime.store.getState().setProfile(mockAdminProfile);
  authRuntime.store.getState().setHydrated(true);
}

export function recentlyConfirmedAdminProfile() {
  const current = authRuntime.store.getState().profile;
  if (
    confirmedProfile?.generation === tokens.getSessionGeneration() &&
    confirmedProfile.value.id === current?.id &&
    Date.now() < confirmedProfile.expiresAt
  )
    return confirmedProfile.value;
}

export function clearRecentlyConfirmedAdminProfile() {
  confirmedProfile = undefined;
}

const adminTransportOptions = {
  ...authOptions,
  getToken: tokens.getToken,
  getTokenForRequest: tokens.getTokenForRequest,
  getSessionGeneration: tokens.getSessionGeneration,
  onRefresh: tokens.refreshTokens,
  onSessionExpired: tokens.redirectToLogin
};

const activityClient = createHttpClient(adminTransportOptions);
const adminReadClient = createHttpClient({
  ...adminTransportOptions,
  getTokenForRequest: () =>
    authRuntime.store.getState().reauthenticationRequired
      ? undefined
      : tokens.getTokenForRequest(),
  onForbidden: () => {
    // 权限、账号状态和会话恢复仍由共享鉴权处理。
    if (tokens.getToken())
      void authRuntime.refreshProfile().catch(() => undefined);
  }
});

// Teacher application search/material summaries are served by the current backend
// before the bundled frontend-core release is updated.
Object.assign(api.teacherCertification, {
  list: (
    page = 1,
    pageSize = 20,
    status?: TeacherApplicationStatus,
    search?: string
  ) =>
    adminReadClient.get<{
      items: unknown[];
      total: number;
    }>(
      `/teacher-applications?page=${page}&page_size=${pageSize}${status ? `&status=${encodeURIComponent(status)}` : ""}${search?.trim() ? `&search=${encodeURIComponent(search.trim())}` : ""}`
    )
});

export const dictationBulkApproval =
  createDictationBulkApproval(adminReadClient);

export const lexiconStudio = {
  ...createLexiconStudioEndpoints(adminReadClient),
  scale: createStudioScaleEndpoints(adminReadClient)
};

export const reviewQuestions = createReviewQuestions(
  adminReadClient,
  readTestResourceRun
);

export const recognition = createRecognition(adminReadClient);
export const lookupIssues = createLookupIssuesEndpoints(adminReadClient);

export const lexiconWorkspace = createLexiconWorkspace(
  adminReadClient,
  api.lexiconNext,
  tokens.getSessionGeneration
);

export function fetchDeepSeekBalance(options?: { signal?: AbortSignal }) {
  return getDeepSeekBalance(adminReadClient, options);
}

export function fetchSentenceReferencingEntries(
  sentenceIds: readonly string[]
) {
  return getSentenceReferencingEntries(adminReadClient, sentenceIds);
}

export function searchSentencesByReferencingEntry(
  entryId: string,
  query: NextSentenceQuery
) {
  return getSentencesByReferencingEntry(adminReadClient, entryId, query);
}

export async function recordAdminSessionActivity(): Promise<void> {
  if (import.meta.env.DEV && env.ADMIN_PERMISSION_MOCK) return;
  try {
    await activityClient.post<void>("/auth/activity");
  } catch {
    // 活动上报随下一次交互重试。请求层已接管会话过期，旧后端也可能尚无此端点。
  }
}

/** 后台用户态 store（含 profile / role，门禁据 profile 是否存在判定）。 */
export const useAuthStore = authRuntime.store;

/** 仅在显式 VITE_ADMIN_MOCK=1 的开发服务中注入管理员管理预览数据。 */
export const isAdminMockMode =
  import.meta.env.DEV && import.meta.env.VITE_ADMIN_MOCK === "1";

if (isAdminMockMode) {
  const mock = installAdminPreviewMock(api);
  useAuthStore.setState({
    profile: mock.profile,
    role: mock.profile.role,
    hydrated: true,
    connectionError: false,
    refreshUnconfirmed: false,
    permissionModelIncompatible: false
  });
}

/** 「当前登录管理员是否超级管理员」选择器（纯函数，可单测）。 */
export const selectIsSuperAdmin = (s: AdminAuthState): boolean =>
  s.profile?.role === "super_admin";

/**
 * 当前登录管理员是否超级管理员。写操作门禁 / 侧栏入口可见性 / 页面守卫共用同一判定，
 * 避免 `profile?.role === "super_admin"` 散落各处——身份模型变化时只改这里一处。
 */
export const useIsSuperAdmin = (): boolean => useAuthStore(selectIsSuperAdmin);

export const usePermission = (key: string): boolean =>
  useAuthStore((s) => hasAdminPermission(s.profile, key));
export const useAnyPermission = (keys: readonly string[]): boolean =>
  useAuthStore((s) => hasAnyAdminPermission(s.profile, keys));

// dev-only：把 store 挂到 window，便于本地无后端时在控制台注入登录态调试受保护页。
// 生产构建（import.meta.env.DEV=false）下整段被 tree-shake 掉，不会泄露。
if (import.meta.env.DEV) {
  (window as unknown as { __authStore?: typeof useAuthStore }).__authStore =
    useAuthStore;
}
