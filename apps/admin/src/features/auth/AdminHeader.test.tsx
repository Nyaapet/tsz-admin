import type { AdminProfile } from "@tsz/api-client";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockNavigate = vi.fn();

vi.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate
}));

vi.mock("@/lib/auth", async () => {
  const { createAdminAuthStore } = await import("@tsz/shared/auth");
  const useAuthStore = createAdminAuthStore();
  const tokens = { setAccessToken: vi.fn() };
  return {
    useAuthStore,
    clearSession: vi.fn(() => {
      tokens.setAccessToken(null);
      useAuthStore.getState().setProfile(null);
    }),
    api: {
      auth: {
        logout: vi.fn().mockResolvedValue(undefined),
        logoutAll: vi.fn().mockResolvedValue(undefined)
      }
    },
    tokens
  };
});

import { AdminHeader } from "./AdminHeader";
import { api, tokens, useAuthStore } from "@/lib/auth";
import { adminReleaseId, adminVersion } from "@/lib/release";

const mockLogout = vi.mocked(api.auth.logout);
const mockLogoutAll = vi.mocked(api.auth.logoutAll);
const mockSetToken = vi.mocked(tokens.setAccessToken);

const PROFILE: AdminProfile = {
  id: "a1",
  phone: "13800138000",
  display_name: "审核员小王",
  role: "admin",
  permission_version: 1,
  catalog_version: "catalog-v1",
  permissions: [],
  preferences: { dialect: "uk" as const }
};

// 「退出所有设备」用 modal.confirm，须挂在 AntApp 的 context 下才有 modal 实例。
function renderHeader() {
  return render(
    <FeedbackApp>
      <AdminHeader />
    </FeedbackApp>
  );
}

// 身份与账户操作收进头像 Popover：先点头像展开，内容才进 DOM。
async function openAccountMenu() {
  fireEvent.click(screen.getByRole("button", { name: "账户菜单" }));
  // 等 Popover 内容挂载。
  await screen.findByRole("button", { name: /退出登录/ });
}

// 登出走整页跳转 window.location.replace("/login")，jsdom 里桩掉以便断言。
let originalLocation: Location;
beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ profile: null, role: null });
  originalLocation = window.location;
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: { replace: vi.fn() }
  });
});
afterEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: originalLocation
  });
});

describe("AdminHeader", () => {
  it("头像菜单里展示 store 里的 display_name 与角色文案", async () => {
    useAuthStore.setState({ profile: PROFILE, role: PROFILE.role });
    renderHeader();
    await openAccountMenu();
    expect(screen.getByText("审核员小王")).toBeInTheDocument();
    expect(screen.getByText("普通管理员")).toBeInTheDocument();
    expect(screen.getByText(adminVersion)).toBeInTheDocument();
  });

  it("账户操作在版本信息之前，复制时保留完整的版本与构建 ID", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("isSecureContext", true);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    try {
      renderHeader();
      await openAccountMenu();
      const menu = within(screen.getByRole("dialog", { name: "账户菜单" }));
      const settings = menu.getByRole("button", { name: "个人设置" });
      expect(settings).toHaveFocus();
      expect(menu.getByTitle(adminReleaseId)).toHaveTextContent(adminReleaseId);
      const buttons = menu.getAllByRole("button");
      const copy = menu.getAllByRole("button", { name: /复制/ });
      expect(buttons.slice(-2)).toEqual(copy);
      fireEvent.click(copy[0]!);
      fireEvent.click(copy[1]!);
      await waitFor(() =>
        expect(writeText.mock.calls).toEqual([[adminVersion], [adminReleaseId]])
      );
      fireEvent.keyDown(settings, { key: "Escape" });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "账户菜单" })).toHaveFocus()
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("超级管理员展示超管角色文案", async () => {
    const superProfile: AdminProfile = { ...PROFILE, role: "super_admin" };
    useAuthStore.setState({ profile: superProfile, role: superProfile.role });
    renderHeader();
    await openAccountMenu();
    expect(screen.getByText("超级管理员")).toBeInTheDocument();
  });

  it("未映射的 level（后端将来新增等级）角色行回退「管理员」而非空白", async () => {
    const unknownProfile = {
      ...PROFILE,
      role: "moderator" as AdminProfile["role"]
    };
    useAuthStore.setState({
      profile: unknownProfile,
      role: unknownProfile.role
    });
    renderHeader();
    await openAccountMenu();
    // 名称仍来自 display_name，角色行兜底为「管理员」。
    expect(screen.getByText("审核员小王")).toBeInTheDocument();
    expect(screen.getByText("管理员")).toBeInTheDocument();
  });

  it("无 profile 时回退到「管理员」", async () => {
    renderHeader();
    await openAccountMenu();
    // 名称与角色文案双双回退到「管理员」。
    expect(screen.getAllByText("管理员")).toHaveLength(2);
  });

  it("点「个人设置」跳个人设置页", async () => {
    useAuthStore.setState({ profile: PROFILE, role: PROFILE.role });
    renderHeader();
    await openAccountMenu();
    expect(screen.queryByRole("button", { name: "我的天生币" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /个人设置/ }));
    expect(mockNavigate).toHaveBeenCalledWith("/settings/profile");
  });

  it("点退出：吊销会话、清 token、清 profile、整页跳登录页", async () => {
    useAuthStore.setState({ profile: PROFILE, role: PROFILE.role });
    renderHeader();
    await openAccountMenu();

    fireEvent.click(screen.getByRole("button", { name: /退出登录/ }));

    // 整页跳裸 /login（不带 redirect）：保证再次登录从首页进，且避开门禁抢注 redirect 的竞态。
    await waitFor(() =>
      expect(window.location.replace).toHaveBeenCalledWith("/login")
    );
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(mockSetToken).toHaveBeenCalledWith(null);
    expect(useAuthStore.getState().profile).toBeNull();
  });

  it("后端吊销失败也完成本地登出", async () => {
    mockLogout.mockRejectedValueOnce(new Error("network"));
    useAuthStore.setState({ profile: PROFILE, role: PROFILE.role });
    renderHeader();
    await openAccountMenu();

    fireEvent.click(screen.getByRole("button", { name: /退出登录/ }));

    await waitFor(() =>
      expect(window.location.replace).toHaveBeenCalledWith("/login")
    );
    expect(mockSetToken).toHaveBeenCalledWith(null);
  });
});

describe("AdminHeader — 退出所有设备", () => {
  /** 展开账户菜单并点「退出所有设备」，返回后等确认弹窗上屏。 */
  async function openLogoutAllConfirm() {
    useAuthStore.setState({ profile: PROFILE, role: PROFILE.role });
    renderHeader();
    await openAccountMenu();
    fireEvent.click(screen.getByRole("button", { name: /退出所有设备/ }));
    // 文案要说清当前这台也会被踢下线。
    await screen.findByText(/包括当前这台/);
  }

  function clickConfirmOk() {
    const btns = document.querySelector(".ui-modal-confirm-btns")!;
    fireEvent.click(within(btns as HTMLElement).getByText(/全部退出/));
  }

  it("确认后等待后端成功再清 token、清 profile、整页跳登录页", async () => {
    let completeLogout!: () => void;
    mockLogoutAll.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        completeLogout = resolve;
      })
    );
    await openLogoutAllConfirm();
    clickConfirmOk();

    expect(mockLogoutAll).toHaveBeenCalledTimes(1);
    expect(mockSetToken).not.toHaveBeenCalled();
    expect(window.location.replace).not.toHaveBeenCalled();
    expect(useAuthStore.getState().profile).toEqual(PROFILE);
    // 请求进行中再次点击不能重复提交。
    clickConfirmOk();
    expect(mockLogoutAll).toHaveBeenCalledTimes(1);
    await act(async () => completeLogout());

    await waitFor(() =>
      expect(window.location.replace).toHaveBeenCalledWith("/login")
    );
    expect(mockLogoutAll).toHaveBeenCalledTimes(1);
    // 全部退出走独立端点，不应顺带调用单会话 logout。
    expect(mockLogout).not.toHaveBeenCalled();
    expect(mockSetToken).toHaveBeenCalledWith(null);
    expect(useAuthStore.getState().profile).toBeNull();
  });

  it("取消确认：不发请求也不登出", async () => {
    await openLogoutAllConfirm();
    const btns = document.querySelector(".ui-modal-confirm-btns")!;
    fireEvent.click(within(btns as HTMLElement).getByText(/取\s?消/));

    // 取消是同步的；给一个 tick 让潜在的异步动作有机会发生后再断言什么都没做。
    // （antd confirm 关闭后节点仍留在 jsdom 里，故不据 DOM 判定关闭。）
    await waitFor(() => expect(mockLogoutAll).not.toHaveBeenCalled());
    expect(window.location.replace).not.toHaveBeenCalled();
    expect(useAuthStore.getState().profile).not.toBeNull();
  });

  it("全部退出失败保留登录并提示未确认完成，重试成功后才清态跳转", async () => {
    mockLogoutAll.mockRejectedValueOnce(new Error("network"));
    await openLogoutAllConfirm();
    clickConfirmOk();

    const failure = await screen.findByText("未能确认所有设备已退出，请重试。");
    expect(mockLogoutAll).toHaveBeenCalledTimes(1);
    expect(mockSetToken).not.toHaveBeenCalled();
    expect(window.location.replace).not.toHaveBeenCalled();
    expect(useAuthStore.getState().profile).toEqual(PROFILE);

    const dialog = failure.closest(".ui-modal-confirm")!;
    const retry = within(dialog as HTMLElement).getByRole("button", {
      name: /全部退出/
    });
    await waitFor(() => {
      expect(retry).toBeEnabled();
      expect(retry).not.toHaveClass("ui-btn-loading");
    });
    fireEvent.click(retry);
    await waitFor(() =>
      expect(window.location.replace).toHaveBeenCalledWith("/login")
    );
    expect(mockLogoutAll).toHaveBeenCalledTimes(2);
    expect(mockLogout).not.toHaveBeenCalled();
    expect(mockSetToken).toHaveBeenCalledWith(null);
    expect(useAuthStore.getState().profile).toBeNull();
  });
});
