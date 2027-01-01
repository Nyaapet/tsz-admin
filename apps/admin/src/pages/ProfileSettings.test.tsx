import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { api } from "@/lib/auth";
import { ProfileSettingsPage } from "./ProfileSettings";

const auth = vi.hoisted(() => ({
  profile: { id: "admin-1", role: "super_admin" }
}));
vi.mock("@/lib/auth", () => ({
  useAuthStore: (selector: (state: typeof auth) => unknown) => selector(auth),
  api: {
    chatgpt: { setup: vi.fn(), accounts: vi.fn() },
    aiModels: { currentModel: vi.fn(), probeReport: vi.fn() }
  }
}));
function Location() {
  const location = useLocation();
  return (
    <output aria-label="页面地址">
      {location.pathname}
      {location.search}
    </output>
  );
}
function page() {
  return (
    <>
      <ProfileSettingsPage />
      <Location />
    </>
  );
}
function mount(entry = "/settings/profile") {
  const client = new QueryClient();
  return render(
    <MemoryRouter initialEntries={[entry]}>{page()}</MemoryRouter>,
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      )
    }
  );
}
beforeEach(() => {
  auth.profile = { id: "admin-1", role: "super_admin" };
  vi.resetAllMocks();
  vi.mocked(api.chatgpt.setup).mockResolvedValue({ login_method: "local" });
  vi.mocked(api.chatgpt.accounts).mockResolvedValue({
    configured: true,
    active: null,
    accounts: [],
    pending_login: null
  });
  vi.mocked(api.aiModels.currentModel).mockResolvedValue({
    source: "direct",
    provider_id: "deepseek",
    model_id: "deepseek-flash"
  });
  vi.mocked(api.aiModels.probeReport).mockResolvedValue({
    state: "idle",
    models: []
  });
});

it("默认只加载偏好，账号和模型分组按需打开，地址保留当前分组", async () => {
  mount();
  expect(screen.getByRole("heading", { name: "使用偏好" })).toBeVisible();
  const tabs = document.querySelector(".profile-settings__tabs");
  expect(tabs?.querySelector(".ui-tabs-nav")).not.toBeNull();
  const preferences = screen.getByRole("region", { name: "使用偏好" });
  expect(preferences.querySelector(".ui-card-head")).not.toBeNull();
  expect(preferences.querySelector(".ui-card-body")).not.toBeNull();
  expect(api.chatgpt.accounts).not.toHaveBeenCalled();
  expect(api.aiModels.probeReport).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("tab", { name: "模型账号" }));
  const accounts = within(
    await screen.findByRole("region", { name: "模型账号" })
  );
  expect(accounts.getAllByRole("region")).toHaveLength(1);
  expect(accounts.getByRole("region", { name: "ChatGPT 账号" })).toBeVisible();
  expect(screen.getByLabelText("页面地址")).toHaveTextContent(
    "?section=accounts"
  );
  fireEvent.click(screen.getByRole("tab", { name: "出题模型" }));
  expect(await screen.findByText("deepseek-flash")).toBeVisible();
});

it("刷新 ChatGPT 账号会同步更新已经打开的模型列表和当前选择", async () => {
  mount("/settings/profile?section=models");
  await screen.findByText("deepseek-flash");
  fireEvent.click(screen.getByRole("tab", { name: "模型账号" }));
  await screen.findByText("未登录");
  fireEvent.click(
    screen.getByRole("button", { name: "刷新 ChatGPT 账号状态" })
  );
  await waitFor(() => {
    expect(api.aiModels.probeReport).toHaveBeenCalledTimes(2);
    expect(api.aiModels.currentModel).toHaveBeenCalledTimes(2);
  });
});

it("地址可直接打开模型组，普通管理员不能通过地址挂载模型管理", async () => {
  const view = mount("/settings/profile?section=models");
  expect(await screen.findByText("deepseek-flash")).toBeVisible();
  auth.profile = { id: "admin-1", role: "admin" };
  view.rerender(
    <MemoryRouter initialEntries={["/settings/profile?section=models"]}>
      {page()}
    </MemoryRouter>
  );
  expect(
    screen.queryByRole("combobox", { name: "出题模型" })
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("tab", { name: "模型账号" })
  ).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "使用偏好" })).toBeVisible();
});

it("模型账号分组打开后撤权会移除账号管理", async () => {
  const view = mount("/settings/profile?section=accounts");
  expect(
    await screen.findByRole("button", { name: "登录 ChatGPT" })
  ).toBeVisible();
  auth.profile = { id: "admin-1", role: "admin" };
  view.rerender(<MemoryRouter>{page()}</MemoryRouter>);
  expect(
    screen.queryByRole("region", { name: "ChatGPT 账号" })
  ).not.toBeInTheDocument();
});

it("修改密码使用现有页面，未知分组回到偏好", () => {
  mount("/settings/profile?section=unknown");
  expect(screen.getByRole("heading", { name: "使用偏好" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "修改密码" }));
  expect(screen.getByLabelText("页面地址")).toHaveTextContent(
    "/change-password"
  );
});
