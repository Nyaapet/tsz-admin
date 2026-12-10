import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientResponseError } from "@tsz/api-client";
import type { AdminAuthState } from "@tsz/shared/auth";
import type { AdminProfile } from "@tsz/types";
import {
  api,
  fetchDeepSeekBalance,
  fetchSentenceReferencingEntries,
  persistSession,
  searchSentencesByReferencingEntry,
  selectIsSuperAdmin,
  tokens,
  useAuthStore
} from "./auth";

// 只关心 selectIsSuperAdmin 读的 profile.role，其余 store 字段用最小桩填充。
function stateWith(level: AdminProfile["role"] | null): AdminAuthState {
  return {
    profile: level
      ? {
          id: "a-1",
          phone: "13800138000",
          display_name: "管理员",
          role: level,
          permission_version: 1,
          catalog_version: "catalog-v1",
          permissions: [],
          preferences: { dialect: "uk" as const }
        }
      : null,
    role: level,
    hydrated: true,
    connectionError: false,
    refreshUnconfirmed: false,
    reauthenticationRequired: false,
    permissionModelIncompatible: false,
    setProfile: () => {},
    setHydrated: () => {}
  };
}

// 冒烟：模块加载时即装配 admin runtime（baseUrl=/api/v1/admin），
// 校验导出面齐全且 store 初始为未登录，守住装配错误这类回归。
describe("lib/auth", () => {
  it("导出 admin runtime 的 api / tokens / store / persistSession", () => {
    expect(api.auth.login).toBeTypeOf("function");
    expect(api.profile).toBeTypeOf("function");
    expect(tokens.getToken).toBeTypeOf("function");
    expect(persistSession).toBeTypeOf("function");
    expect(useAuthStore.getState().profile).toBeNull();
  });
});

it("关联词条查询被拒绝时，通过共享鉴权刷新当前权限", async () => {
  const stale = {
    ...stateWith("admin").profile!,
    permissions: ["words.access", "sentences.access"]
  };
  const current = {
    ...stale,
    permissions: ["sentences.access"],
    permission_version: 2
  };
  const network = vi.fn(async (path: string) => {
    if (path.endsWith("/profile")) return Response.json(current);
    return Response.json(
      {
        type: "urn:tsz:problem:forbidden",
        title: "Forbidden",
        status: 403,
        detail: "permission required",
        code: "forbidden"
      },
      { status: 403 }
    );
  });
  vi.stubGlobal("fetch", network);
  persistSession({ access_token: "test-token", expires_in: 900 });
  useAuthStore.getState().setProfile(stale);
  try {
    await expect(
      fetchSentenceReferencingEntries(["a-sentence"])
    ).rejects.toMatchObject({ status: 403 });
    await vi.waitFor(() => {
      expect(useAuthStore.getState().profile?.permissions).toEqual([
        "sentences.access"
      ]);
    });
  } finally {
    tokens.setAccessToken(null);
    useAuthStore.getState().setProfile(null);
    vi.unstubAllGlobals();
  }
});

it("关联词条搜索拒绝缺少分页结构的成功响应", async () => {
  const network = vi.fn(async () => Response.json({ items: [] }));
  vi.stubGlobal("fetch", network);
  persistSession({ access_token: "test-token", expires_in: 900 });
  try {
    await expect(
      searchSentencesByReferencingEntry("entry-id", {
        target_language: "en",
        target_locale: "all",
        medium_locale: "zh-Hans"
      })
    ).rejects.toBeInstanceOf(ClientResponseError);
    expect(network).toHaveBeenCalledWith(
      "/api/v1/admin/lexicon-next/sentences/by-referencing-entry/entry-id?target_language=en&target_locale=all&medium_locale=zh-Hans",
      expect.anything()
    );
  } finally {
    tokens.setAccessToken(null);
    useAuthStore.getState().setProfile(null);
    vi.unstubAllGlobals();
  }
});

it("余额使用同源后台鉴权，不将非法响应当成真实金额", async () => {
  const balance = {
    balance_infos: [{ currency: "CNY", total_balance: "0.00" }]
  };
  const network = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(balance))
    .mockResolvedValueOnce(Response.json({ balance_infos: [] }));
  vi.stubGlobal("fetch", network);
  persistSession({ access_token: "test-balance-session", expires_in: 900 });
  try {
    const { signal } = new AbortController();
    await expect(fetchDeepSeekBalance({ signal })).resolves.toEqual(balance);
    expect(network).toHaveBeenCalledWith(
      "/api/v1/admin/ai-ledger/deepseek-balance",
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(
      new Headers(network.mock.calls[0]?.[1]?.headers).get("Authorization")
    ).toBe("Bearer test-balance-session");
    await expect(fetchDeepSeekBalance()).rejects.toBeInstanceOf(
      ClientResponseError
    );
  } finally {
    tokens.setAccessToken(null);
    vi.unstubAllGlobals();
  }
});

describe("selectIsSuperAdmin", () => {
  it("super_admin → true", () => {
    expect(selectIsSuperAdmin(stateWith("super_admin"))).toBe(true);
  });

  it("普通 admin → false", () => {
    expect(selectIsSuperAdmin(stateWith("admin"))).toBe(false);
  });

  it("未登录（profile 为 null）→ false", () => {
    expect(selectIsSuperAdmin(stateWith(null))).toBe(false);
  });
});

// dev-only 的 window.__authStore 是本地无后端时注入登录态的后门，
// 生产构建必须整段消失——这条分支只有换掉 import.meta.env.DEV 才走得到。
// 代价：每次 resetModules + 重新 import 都会新建一个 auth runtime，其 tokenManager 会注册
// 一个不再解绑的 document visibilitychange 监听器。本文件不派发该事件故无害；若日后要在
// 这里加派发 visibilitychange 的用例，先注意会有多个历史 handler 一起跑。
describe("dev-only 调试入口", () => {
  type DevWindow = { __authStore?: unknown };

  afterEach(() => {
    vi.unstubAllEnvs();
    delete (window as unknown as DevWindow).__authStore;
    vi.resetModules();
  });

  it("生产构建（DEV=false）不把 store 挂到 window", async () => {
    delete (window as unknown as DevWindow).__authStore;
    vi.stubEnv("DEV", false);
    vi.resetModules();
    await import("./auth");
    expect((window as unknown as DevWindow).__authStore).toBeUndefined();
  });

  it("开发构建把 store 挂到 window，便于控制台注入登录态", async () => {
    delete (window as unknown as DevWindow).__authStore;
    vi.stubEnv("DEV", true);
    vi.resetModules();
    const mod = await import("./auth");
    expect((window as unknown as DevWindow).__authStore).toBe(mod.useAuthStore);
  });
});
