import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { AdminProfile } from "@tsz/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/lib/auth";
import { RootProviders } from "./providers";
import { ConsoleLayout } from "./layouts/ConsoleLayout";
import { WordCreatePage } from "./pages/WordCreate";
import { LoginPage } from "./pages/Login";
import { ADMIN_PERMISSION_UPGRADE_MESSAGE } from "@tsz/api-client";

const sessionRestore = vi.hoisted(() => ({ retry: vi.fn(), retrying: false }));
const localeBoot = vi.hoisted(() => ({ ready: true }));

// 此文件只验证已完成语言初始化后的授权与连接恢复行为。
vi.mock("@/i18n/boot", () => ({
  useAdminLocaleReady: () => localeBoot.ready,
  AdminBootFallback: () => <div>初始化语言</div>
}));

vi.mock("@/features/recovery/RecoverySession", () => ({
  RecoverySession: () => null
}));
vi.mock("@/features/auth/hooks/useAdminSessionRestore", () => ({
  useAdminSessionRestore: () => sessionRestore
}));
vi.mock("@/features/auth/AdminRouteGuard", () => ({
  AdminRouteGuard: ({ children }: { children: React.ReactNode }) => children
}));
vi.mock("@/features/auth/AdminHeader", () => ({ AdminHeader: () => null }));
vi.mock("@/features/console/ConsoleSidebar", () => ({
  ConsoleSidebar: () => null
}));
vi.mock("@/features/dictionary/part-of-speech/FormTypeLabels", () => ({
  DictionaryFormTypeLabels: ({ children }: { children: React.ReactNode }) =>
    children,
  useFormTypeLabel: () => (value: string) => value
}));
vi.mock("@/features/dictionary/part-of-speech/PartOfSpeechLabels", () => ({
  DictionaryPartOfSpeechLabels: ({ children }: { children: React.ReactNode }) =>
    children
}));
vi.mock("@/features/dictionary/part-of-speech/api", async () => {
  const { partOfSpeechCatalogFixture } =
    await import("./features/dictionary/word-creation/partOfSpeech.test.helper");
  return {
    usePartOfSpeechCatalog: () => ({
      data: partOfSpeechCatalogFixture,
      isError: false,
      isPending: false
    })
  };
});

const profile: AdminProfile = {
  id: "word-owner",
  role: "admin",
  phone: "13800138000",
  display_name: "编辑",
  preferences: { dialect: "uk" },
  permission_version: 7,
  catalog_version: "v1",
  permissions: ["words.access", "words.create", "words.edit"]
};
const input = () => screen.getByPlaceholderText("例如 center 或 give up");
function EditorHarness() {
  return (
    <MemoryRouter initialEntries={["/words/new"]}>
      <Routes>
        <Route element={<RootProviders />}>
          <Route element={<ConsoleLayout />}>
            <Route path="words/new" element={<WordCreatePage />} />
          </Route>
        </Route>
      </Routes>
    </MemoryRouter>
  );
}
function show() {
  return render(<EditorHarness />);
}
beforeEach(() => {
  localStorage.clear();
  localeBoot.ready = true;
  vi.clearAllMocks();
  sessionRestore.retrying = false;
  useAuthStore.setState({
    connectionError: false,
    refreshUnconfirmed: false,
    reauthenticationRequired: false,
    permissionModelIncompatible: false
  });
  useAuthStore.getState().setProfile(profile);
});

describe("授权变化与未保存词条表单", () => {
  it("需要手动重登时保留编辑器实例和输入", () => {
    const prototype = HTMLDialogElement.prototype;
    const originalShowModal = Object.getOwnPropertyDescriptor(
      prototype,
      "showModal"
    );
    if (!originalShowModal) {
      Object.defineProperty(prototype, "showModal", {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = true;
        }
      });
    }
    try {
      show();
      const original = input();
      fireEvent.change(original, {
        target: { value: "unsaved beyond midnight" }
      });
      localeBoot.ready = false;
      act(() => useAuthStore.setState({ reauthenticationRequired: true }));
      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByText("登录已过期，请重新登录")).toBeVisible();
      expect(within(dialog).getByLabelText("手机号")).toHaveAttribute(
        "readonly"
      );
      act(() => useAuthStore.setState({ reauthenticationRequired: false }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(input()).toBe(original);
      expect(input()).toHaveValue("unsaved beyond midnight");
    } finally {
      if (!originalShowModal) Reflect.deleteProperty(prototype, "showModal");
    }
  });
  it("不相关增权和撤权不重挂当前仍有权的真实词条表单，也不借保存备份恢复", () => {
    show();
    fireEvent.change(input(), { target: { value: "unsaved center" } });
    const original = input();
    act(() =>
      useAuthStore.getState().setProfile({
        ...profile,
        permission_version: 8,
        permissions: [...profile.permissions, "users.access"]
      })
    );
    expect(input()).toBe(original);
    expect(input()).toHaveValue("unsaved center");
    act(() =>
      useAuthStore.getState().setProfile({ ...profile, permission_version: 9 })
    );
    expect(input()).toBe(original);
    expect(input()).toHaveValue("unsaved center");
    expect(localStorage.length).toBe(0);
  });
  it("当前页失权卸载输入；换账号必须得到空的新表单，不沿用旧编辑内容", () => {
    show();
    fireEvent.change(input(), { target: { value: "private draft" } });
    act(() =>
      useAuthStore.getState().setProfile({
        ...profile,
        permission_version: 8,
        permissions: ["words.access"]
      })
    );
    expect(screen.queryByPlaceholderText("例如 center 或 give up")).toBeNull();
    expect(screen.getByText("没有访问权限")).toBeInTheDocument();
    act(() =>
      useAuthStore.getState().setProfile({ ...profile, id: "another-owner" })
    );
    expect(input()).toHaveValue("");
    expect(localStorage.length).toBe(0);
  });
});

function showLogin(path = "/login") {
  useAuthStore.setState({ profile: null, role: null, hydrated: false });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<RootProviders />}>
          <Route path="login" element={<LoginPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

function showBoot(path = "/words") {
  useAuthStore.setState({ profile: null, role: null, hydrated: false });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="*"
          element={
            <RootProviders>
              <div>后台内容</div>
            </RootProviders>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

describe("后台初次连接状态", () => {
  it("初次恢复会话时只显示一张连接状态卡片", () => {
    useAuthStore.setState({
      profile: null,
      role: null,
      hydrated: false,
      connectionError: false
    });
    render(
      <MemoryRouter initialEntries={["/words"]}>
        <Routes>
          <Route
            path="/words"
            element={
              <RootProviders>
                <div>后台内容</div>
              </RootProviders>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: "正在连接…" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("正在恢复后台会话，连接成功后会自动打开页面。")
    ).toBeInTheDocument();
    expect(screen.queryByText("加载中...")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("初次恢复失败显示重试入口并调用恢复逻辑", () => {
    useAuthStore.setState({ connectionError: true });
    showBoot();
    expect(
      screen.getByRole("heading", { name: "暂时无法连接" })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重试连接" }));
    expect(sessionRestore.retry).toHaveBeenCalledTimes(1);
  });

  it("初始会话未确认时在改密路由也显示重新登录入口", () => {
    useAuthStore.setState({ refreshUnconfirmed: true });
    showBoot("/change-password");
    expect(
      screen.getByRole("heading", { name: "需要重新登录" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "重新登录" })
    ).toBeInTheDocument();
    expect(screen.queryByText("后台内容")).toBeNull();
  });
});

describe("登录页连接提示", () => {
  it.each(["/login", "/login/", "/LOGIN"])(
    "%s 在登录区域内重试，恢复后移除提示且保留已填写内容",
    (path) => {
      useAuthStore.setState({ connectionError: true });
      showLogin(path);
      const login = within(screen.getByRole("region", { name: "管理员登录" }));
      const notice = login.getByRole("status");
      expect(within(notice).getByText("连接暂不可用")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
      const phone = login.getByLabelText("手机号");
      fireEvent.change(phone, { target: { value: "13800138000" } });
      fireEvent.click(within(notice).getByRole("button", { name: "重试" }));
      expect(sessionRestore.retry).toHaveBeenCalledTimes(1);

      sessionRestore.retrying = true;
      act(() => useAuthStore.setState({ hydrated: true }));
      expect(within(notice).getByText("正在重试…")).toBeInTheDocument();

      sessionRestore.retrying = false;
      act(() => useAuthStore.setState({ connectionError: false }));
      expect(screen.queryByRole("status")).toBeNull();
      expect(login.getByLabelText("手机号")).toBe(phone);
      expect(phone).toHaveValue("13800138000");
    }
  );

  it("未确认会话保留重新登录入口，权限不兼容时只显示升级提示", () => {
    useAuthStore.setState({ refreshUnconfirmed: true });
    showLogin();
    const notice = screen.getByRole("status");
    expect(within(notice).getByText("登录状态待确认")).toBeInTheDocument();
    expect(
      within(notice).getByRole("button", { name: "重新登录" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "重试" })).toBeNull();
    act(() => useAuthStore.setState({ permissionModelIncompatible: true }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(
      screen.getByText(ADMIN_PERMISSION_UPGRADE_MESSAGE)
    ).toBeInTheDocument();
  });

  it("后台在导航中重试连接，状态切换不重挂或清空正在编辑的表单", async () => {
    useAuthStore.setState({ connectionError: true });
    const view = show();
    fireEvent.change(input(), { target: { value: "unsaved center" } });
    const original = input();
    const header = screen.getByRole("banner");
    const trigger = within(header).getByRole("button", { name: "无法连接" });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    const retry = await screen.findByRole("button", { name: "重试" });
    fireEvent.click(retry);
    expect(sessionRestore.retry).toHaveBeenCalledTimes(1);

    sessionRestore.retrying = true;
    view.rerender(<EditorHarness />);
    expect(trigger).toHaveAccessibleName("正在连接…");
    expect(retry).toBeDisabled();
    fireEvent.click(retry);
    expect(sessionRestore.retry).toHaveBeenCalledTimes(1);

    sessionRestore.retrying = false;
    act(() => useAuthStore.setState({ connectionError: false }));
    expect(trigger).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "重试" })).toBeNull();
    expect(input()).toBe(original);
    expect(input()).toHaveValue("unsaved center");
  });

  it.each(["change-password", "route-error"])(
    "没有导航的 %s 页面仍保留连接恢复入口",
    (page) => {
      useAuthStore.setState({ connectionError: true });
      render(
        <MemoryRouter initialEntries={[`/${page}`]}>
          <Routes>
            <Route
              element={
                page === "route-error" ? (
                  <RootProviders>
                    <div>资源加载失败</div>
                  </RootProviders>
                ) : (
                  <RootProviders />
                )
              }
            >
              <Route path={page} element={<div>修改密码</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      );
      const notice = screen.getByRole("alert");
      fireEvent.click(within(notice).getByRole("button", { name: "重试连接" }));
      expect(sessionRestore.retry).toHaveBeenCalledTimes(1);
    }
  );
});
