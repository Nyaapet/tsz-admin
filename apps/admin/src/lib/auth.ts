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
  getDeepSeekBalance,
  getSentenceReferencingEntries,
  getSentencesByReferencingEntry
} from "@tsz/api-client";
import type { NextSentenceQuery } from "@tsz/types";
import { interfacePreferences } from "./interface-preferences";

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

export interface Campus {
  id: string;
  name: string;
  enabled: boolean;
}

export const campusApi = {
  list(q: string, page: number, pageSize: number, signal: AbortSignal) {
    const params = new URLSearchParams({
      q,
      page: String(page),
      page_size: String(pageSize)
    });
    return adminReadClient.get<{ items: Campus[]; total: number }>(
      `/campuses?${params}`,
      { signal }
    );
  },
  create: (name: string) => adminReadClient.post<Campus>("/campuses", { name }),
  update: (id: string, patch: { name: string } | { enabled: boolean }) =>
    adminReadClient.patch<Campus>(`/campuses/${encodeURIComponent(id)}`, patch)
};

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
  try {
    await activityClient.post<void>("/auth/activity");
  } catch {
    // 活动上报随下一次交互重试。请求层已接管会话过期，旧后端也可能尚无此端点。
  }
}

/** 后台用户态 store（含 profile / role，门禁据 profile 是否存在判定）。 */
export const useAuthStore = authRuntime.store;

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
