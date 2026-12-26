import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App as FeedbackApp } from "@tsz/ui/admin/overlays";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@tsz/api-client";
import type { Admin } from "@tsz/types";

vi.mock("@/lib/auth", () => ({
  api: {
    admins: {
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      requestCreateCode: vi.fn(),
      setStatus: vi.fn(),
      resetPassword: vi.fn()
    }
  }
}));

import { api } from "@/lib/auth";
import { AdminManagement } from "./AdminManagement";

vi.setConfig({ testTimeout: 15000 });
const mockList = vi.mocked(api.admins.list);
const mockCreate = vi.mocked(api.admins.create);
const mockSetStatus = vi.mocked(api.admins.setStatus);
const mockResetPassword = vi.mocked(api.admins.resetPassword);

const plainAdmin: Admin = {
  id: "a1",
  phone: "13800138000",
  display_name: "审核员小王",
  role: "admin",
  can_publish_lexicon: false,
  status: "active",
  created_at: "2026-07-01T00:00:00Z",
  updated_at: "2026-07-01T00:00:00Z",
  created_by: null
};
const disabledAdmin: Admin = {
  ...plainAdmin,
  id: "a3",
  phone: "13900139000",
  status: "disabled"
};
const superAdmin: Admin = {
  id: "a2",
  phone: "13700137000",
  display_name: "总管阿强",
  role: "super_admin",
  can_publish_lexicon: true,
  status: "active",
  created_at: "2026-06-01T00:00:00Z",
  updated_at: "2026-06-01T00:00:00Z",
  created_by: null
};

function listResponse(items: Admin[], total = items.length) {
  return {
    items,
    pagination: {
      page: 1,
      page_size: 10,
      total,
      total_pages: Math.ceil(total / 10)
    }
  };
}
function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  return render(
    <QueryClientProvider client={client}>
      <FeedbackApp>
        <AdminManagement />
      </FeedbackApp>
    </QueryClientProvider>
  );
}
async function openMenu(index = 0) {
  const buttons = screen.getAllByRole("button", { name: /更多操作/ });
  fireEvent.click(buttons[index]!);
  return await screen.findByRole("menu");
}
function confirmButton(label: RegExp) {
  const footer = document.querySelector(".ui-modal-footer") as HTMLElement;
  fireEvent.click(within(footer).getByText(label));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockList.mockResolvedValue(listResponse([plainAdmin, superAdmin]));
});

describe("管理员列表", () => {
  it("页面只保留新建管理员一个主操作按钮", async () => {
    const { container } = renderPage();
    await screen.findByText("审核员小王");
    expect(container.querySelectorAll(".ui-btn-primary")).toHaveLength(1);
  });

  it("展示身份、状态、权限等级和受保护的超级管理员", async () => {
    renderPage();
    expect(await screen.findByText("审核员小王")).toBeInTheDocument();
    expect(screen.getByText("138 0013 8000")).toBeInTheDocument();
    expect(screen.getByText("总管阿强")).toBeInTheDocument();
    expect(screen.getByText("受保护")).toBeInTheDocument();
    expect(screen.getAllByText("超级管理员").length).toBeGreaterThan(0);
  });

  it("点击新建管理员打开建号弹窗", async () => {
    renderPage();
    await screen.findByText("审核员小王");
    fireEvent.click(screen.getByRole("button", { name: /新建管理员/ }));
    expect(
      await screen.findByRole("dialog", { name: "新建管理员" })
    ).toBeVisible();
  });

  it("创建成功后保留一次性密码结果弹窗", async () => {
    mockCreate.mockResolvedValue({
      admin: plainAdmin,
      temporary_password: "TempPassword123"
    });
    renderPage();
    await screen.findByText("审核员小王");
    fireEvent.click(screen.getByRole("button", { name: /新建管理员/ }));
    await screen.findByRole("dialog", { name: "新建管理员" });
    fireEvent.change(screen.getByPlaceholderText("用于登录的 11 位手机号"), {
      target: { value: "13900139000" }
    });
    fireEvent.change(screen.getByPlaceholderText("管理员昵称"), {
      target: { value: "新建验收管理员" }
    });
    fireEvent.change(
      screen.getByPlaceholderText("当前超管手机号收到的 6 位验证码"),
      { target: { value: "123456" } }
    );
    fireEvent.click(screen.getByRole("button", { name: /^创\s?建$/ }));

    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith({
        phone: "13900139000",
        display_name: "新建验收管理员",
        code: "123456"
      })
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "新建管理员" })
      ).not.toBeInTheDocument()
    );
    const passwordDialog = await screen.findByRole("dialog", {
      name: "临时密码已生成"
    });
    expect(passwordDialog).toBeVisible();
    expect(within(passwordDialog).getByText("TempPassword123")).toBeVisible();
  });

  it("昵称搜索后以 display_name 请求列表", async () => {
    renderPage();
    await screen.findByText("审核员小王");
    fireEvent.change(screen.getByPlaceholderText("昵称包含"), {
      target: { value: "小王" }
    });
    fireEvent.click(screen.getByRole("button", { name: /搜索/ }));
    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith(
        expect.objectContaining({ display_name: "小王", page: 1 })
      )
    );
  });

  it("手机号与昵称组合搜索同时传递", async () => {
    renderPage();
    await screen.findByText("审核员小王");
    fireEvent.change(screen.getByPlaceholderText("输入手机号或尾号"), {
      target: { value: "8000" }
    });
    fireEvent.change(screen.getByPlaceholderText("昵称包含"), {
      target: { value: "小王" }
    });
    fireEvent.click(screen.getByRole("button", { name: /搜索/ }));
    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith(
        expect.objectContaining({
          phone: "8000",
          display_name: "小王",
          page: 1
        })
      )
    );
  });

  it("列表加载失败提供重试", async () => {
    mockList.mockRejectedValueOnce(new Error("加载炸了"));
    renderPage();
    expect(await screen.findByText("管理员列表加载失败")).toBeInTheDocument();
    expect(screen.getByText("加载炸了")).toBeInTheDocument();
    mockList.mockResolvedValue(listResponse([plainAdmin, superAdmin]));
    fireEvent.click(screen.getByRole("button", { name: /重试/ }));
    expect(await screen.findByText("审核员小王")).toBeInTheDocument();
  });

  it("翻页请求新的页码", async () => {
    mockList.mockResolvedValue(listResponse([plainAdmin, superAdmin], 25));
    const { container } = renderPage();
    await screen.findByText("审核员小王");
    fireEvent.click(container.querySelector(".ui-pagination-item-2")!);
    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, page_size: 10 })
      )
    );
  });
});

describe("管理员行操作", () => {
  it("编辑昵称从更多菜单打开并提交显示名称", async () => {
    vi.mocked(api.admins.update).mockResolvedValue({
      ...plainAdmin,
      display_name: "新昵称"
    });
    renderPage();
    await screen.findByText("审核员小王");
    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "编辑昵称" }));
    const dialog = (await screen.findByText("编辑管理员资料")).closest(
      "[role=dialog]"
    ) as HTMLElement;
    const name = within(dialog).getByLabelText("昵称");
    fireEvent.change(name, { target: { value: "新昵称" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));
    await waitFor(() =>
      expect(api.admins.update).toHaveBeenCalledWith("a1", {
        display_name: "新昵称"
      })
    );
  });

  it("禁用确认显示完整手机号与保留权限说明", async () => {
    mockSetStatus.mockResolvedValue({ ...plainAdmin, status: "disabled" });
    renderPage();
    await screen.findByText("审核员小王");
    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "禁用账号" }));
    expect(screen.getAllByText("138 0013 8000").length).toBeGreaterThan(0);
    expect(screen.getByText(/已配置的业务权限会保留/)).toBeInTheDocument();
    confirmButton(/^禁用$/);
    await waitFor(() =>
      expect(mockSetStatus).toHaveBeenCalledWith("a1", "disabled")
    );
  });

  it("已禁用管理员显示启用动作", async () => {
    mockList.mockResolvedValue(listResponse([disabledAdmin, superAdmin]));
    renderPage();
    await screen.findByText("已禁用");
    const menu = await openMenu();
    expect(
      within(menu).getByRole("menuitem", { name: "启用账号" })
    ).toBeInTheDocument();
  });

  it("超级管理员没有更多操作菜单", async () => {
    renderPage();
    await screen.findByText("总管阿强");
    expect(
      screen.queryByRole("button", { name: /更多操作.*总管阿强/ })
    ).not.toBeInTheDocument();
    expect(screen.getByText("受保护")).toBeInTheDocument();
  });

  it("仅点击或键盘激活更多菜单，普通聚焦不展开", async () => {
    renderPage();
    await screen.findByText("审核员小王");
    const more = screen.getAllByRole("button", { name: /更多操作/ })[0]!;

    fireEvent.focus(more);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.click(more);
    expect(await screen.findByRole("menu")).toBeInTheDocument();
  });

  it("重置密码确认后展示一次性密码并锁定新建入口", async () => {
    mockResetPassword.mockResolvedValue({
      temporary_password: "TempPassword123"
    });
    renderPage();
    await screen.findByText("审核员小王");
    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "重置密码" }));
    expect(
      await screen.findByText(/全部登录会话将立即失效/)
    ).toBeInTheDocument();
    confirmButton(/^重置$/);
    await waitFor(() => expect(mockResetPassword).toHaveBeenCalledWith("a1"));
    expect(await screen.findByText("TempPassword123")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /新建管理员/ })).toBeDisabled();
  });

  it("状态请求 403 保留确认弹窗并显示错误", async () => {
    mockSetStatus.mockRejectedValue(
      new HttpError(403, "cannot change a super admin")
    );
    renderPage();
    await screen.findByText("审核员小王");
    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "禁用账号" }));
    confirmButton(/^禁用$/);
    expect(await screen.findByText("不能启禁用超级管理员")).toBeInTheDocument();
  });
});
