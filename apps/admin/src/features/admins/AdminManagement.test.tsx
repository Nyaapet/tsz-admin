import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@tsz/api-client";
import type { Admin } from "@tsz/types";
import { renderListStyles } from "@/list-layout.test-helper";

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
  mockList
    .mockReset()
    .mockResolvedValue(listResponse([plainAdmin, superAdmin]));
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

  it("新建管理员的标签关联弹窗内的输入框，不指向列表筛选框", async () => {
    renderPage();
    await screen.findByText("审核员小王");
    fireEvent.click(screen.getByRole("button", { name: /新建管理员/ }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "新建管理员" })
    );
    for (const name of ["手机号", "昵称", "超管手机验证码"]) {
      expect(dialog.getByRole("textbox", { name })).toBeRequired();
    }
    expect(
      dialog.getByRole("textbox", { name: "超管手机验证码" })
    ).toHaveAttribute("autocomplete", "one-time-code");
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

  it("表格工具栏按权限等级切换，保留已提交的条件并回到第一页", async () => {
    mockList.mockResolvedValue(listResponse([plainAdmin, superAdmin], 25));
    renderPage();
    await screen.findByText("审核员小王");
    const toolbar = within(screen.getByRole("group", { name: "表格操作" }));
    expect(toolbar.getByText("共 25 人")).toBeVisible();
    const levels = within(
      toolbar.getByRole("radiogroup", { name: "权限等级" })
    );
    expect(levels.getByRole("radio", { name: "全部" })).toBeChecked();
    const name = screen.getByLabelText("昵称");
    fireEvent.change(name, { target: { value: "  王 " } });
    fireEvent.click(screen.getByRole("button", { name: "搜索" }));
    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith(
        expect.objectContaining({ display_name: "王" })
      )
    );
    fireEvent.click(screen.getByRole("button", { name: "第 2 页" }));
    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 })
      )
    );
    fireEvent.change(name, { target: { value: "未提交" } });
    mockList.mockResolvedValue(listResponse([plainAdmin]));
    fireEvent.click(levels.getByRole("radio", { name: "普通管理员" }));
    expect(await toolbar.findByText("共 1 人")).toBeVisible();
    expect(mockList).toHaveBeenLastCalledWith({
      display_name: "王",
      role: "admin",
      page: 1,
      page_size: 10
    });
    expect(name).toHaveValue("未提交");
    fireEvent.click(levels.getByRole("radio", { name: "全部" }));
    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith({
        display_name: "王",
        page: 1,
        page_size: 10
      })
    );
  });

  it("在权限分组下搜索无结果，重置筛选同时恢复全部分组和表单", async () => {
    renderPage();
    await screen.findByText("总管阿强");
    mockList.mockResolvedValueOnce(listResponse([superAdmin]));
    fireEvent.click(screen.getByRole("radio", { name: "超级管理员" }));
    await screen.findByText("共 1 人");
    mockList.mockResolvedValueOnce(listResponse([]));
    fireEvent.change(screen.getByLabelText("手机号"), {
      target: { value: "80 00" }
    });
    fireEvent.click(screen.getByRole("button", { name: "搜索" }));
    const reset = await screen.findByRole("button", { name: "重置筛选" });
    expect(mockList).toHaveBeenLastCalledWith({
      phone: "8000",
      role: "super_admin",
      page: 1,
      page_size: 10
    });
    fireEvent.click(reset);
    expect(await screen.findByText("审核员小王")).toBeVisible();
    expect(screen.getByRole("radio", { name: "全部" })).toBeChecked();
    expect(screen.getByLabelText("手机号")).toHaveValue("");
    expect(mockList).toHaveBeenLastCalledWith({ page: 1, page_size: 10 });
  });

  it("页头刷新当前列表，不清空待搜索的输入", async () => {
    renderPage();
    await screen.findByText("审核员小王");
    const phone = screen.getByLabelText("手机号");
    fireEvent.change(phone, { target: { value: "8000" } });
    mockList.mockResolvedValue(listResponse([superAdmin]));
    fireEvent.click(screen.getByRole("button", { name: "刷新" }));
    expect(await screen.findByText("共 1 人")).toBeVisible();
    expect(screen.queryByText("审核员小王")).toBeNull();
    expect(phone).toHaveValue("8000");
    expect(mockList).toHaveBeenLastCalledWith({ page: 1, page_size: 10 });
  });

  it("刷新后末页消失时回到最后一个有效页", async () => {
    mockList
      .mockResolvedValueOnce(listResponse([plainAdmin], 11))
      .mockResolvedValueOnce(listResponse([superAdmin], 11))
      .mockResolvedValueOnce(listResponse([], 10))
      .mockResolvedValue(listResponse([plainAdmin], 10));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "第 2 页" }));
    await screen.findByText("总管阿强");
    fireEvent.click(screen.getByRole("button", { name: "刷新" }));
    expect(await screen.findByText("共 10 人")).toBeVisible();
    expect(await screen.findByText("审核员小王")).toBeVisible();
    expect(mockList).toHaveBeenLastCalledWith({ page: 1, page_size: 10 });
  });

  it("列表加载失败提供重试", async () => {
    mockList.mockRejectedValueOnce(new Error("加载炸了"));
    renderPage();
    expect(await screen.findByText("管理员列表加载失败")).toBeInTheDocument();
    expect(screen.getByText("加载炸了")).toBeInTheDocument();
    expect(screen.queryByText("暂无管理员")).not.toBeInTheDocument();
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
  it("更多菜单和用户列表一样带图标和分隔符，图标不改变操作名称", async () => {
    renderPage();
    await screen.findByText("审核员小王");
    const menu = within(await openMenu());
    for (const name of ["编辑昵称", "重置密码", "禁用账号"]) {
      const item = menu.getByRole("menuitem", { name });
      expect(
        item.querySelector('[aria-hidden="true"] svg')
      ).toBeInTheDocument();
    }
    expect(menu.getAllByRole("separator")).toHaveLength(2);
  });

  it("更多按钮保留焦点时，两侧固定列使用不透明的表格底色", async () => {
    renderPage();
    const more = await screen.findByRole("button", {
      name: /更多操作.*审核员小王/
    });
    more.focus();
    expect(more).toHaveFocus();
    // 聚焦后再挂载样式，避免 jsdom 复用聚焦前的计算结果。
    renderListStyles("components/AccountList.css");
    const row = more.closest("tr")!;
    const pinned = row.querySelectorAll(".ui-table-cell-fix");
    expect(pinned).toHaveLength(2);
    for (const cell of pinned) {
      expect(getComputedStyle(cell).background).toBe(
        "var(--ui-color-table-fill)"
      );
    }
  });

  it("编辑昵称从更多菜单打开并提交显示名称", async () => {
    vi.mocked(api.admins.update).mockResolvedValue({
      ...plainAdmin,
      display_name: "新昵称"
    });
    renderPage();
    await screen.findByText("审核员小王");
    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "编辑昵称" }));
    const dialog = await screen.findByRole("dialog", { name: "编辑昵称" });
    expect(within(dialog).getByText("138 0013 8000")).toBeVisible();
    expect(within(dialog).getByText("正常")).toBeVisible();
    const name = within(dialog).getByLabelText("昵称");
    fireEvent.change(name, { target: { value: "新昵称" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));
    await waitFor(() =>
      expect(api.admins.update).toHaveBeenCalledWith("a1", {
        display_name: "新昵称"
      })
    );
  });

  it.each(["编辑昵称", "重置密码"])(
    "取消%s后焦点回到目标账号的更多按钮",
    async (name) => {
      mockList.mockResolvedValue(listResponse([plainAdmin, disabledAdmin]));
      renderPage();
      const trigger = await screen.findByRole("button", {
        name: /更多操作.*13900139000/
      });
      const menu = await openMenu(1);
      fireEvent.click(within(menu).getByRole("menuitem", { name }));
      const dialog = within(await screen.findByRole("dialog", { name }));
      expect(dialog.getByText("139 0013 9000")).toBeVisible();
      expect(dialog.getByText("已禁用")).toBeVisible();
      expect(dialog.getByRole("img", { name: "已禁用" })).toBeVisible();
      expect(dialog.queryByText("审")).toBeNull();
      fireEvent.click(dialog.getByRole("button", { name: "取消" }));
      await waitFor(() => expect(trigger).toHaveFocus());
      expect(api.admins.update).not.toHaveBeenCalled();
      expect(mockResetPassword).not.toHaveBeenCalled();
    }
  );

  it.each(["编辑昵称", "重置密码"])(
    "在菜单按回车打开%s时阻止同一次按键继续激活弹窗按钮",
    async (name) => {
      renderPage();
      await screen.findByText("审核员小王");
      const menu = await openMenu();
      const item = within(menu).getByRole("menuitem", { name });
      const allowDefault = fireEvent.keyDown(item, {
        key: "Enter",
        code: "Enter",
        which: 13,
        keyCode: 13
      });
      expect(allowDefault).toBe(false);
      expect(await screen.findByRole("dialog", { name })).toBeVisible();
      expect(api.admins.update).not.toHaveBeenCalled();
      expect(mockResetPassword).not.toHaveBeenCalled();
    }
  );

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

  it("同名管理员中仅禁用账号使用整枚禁止头像，启用后恢复昵称首字", async () => {
    const enabled = { ...disabledAdmin, status: "active" as const };
    mockList
      .mockResolvedValueOnce(listResponse([plainAdmin, disabledAdmin]))
      .mockResolvedValue(listResponse([plainAdmin, enabled]));
    mockSetStatus.mockResolvedValue(enabled);
    renderPage();
    const current = within(
      (await screen.findByText("138 0013 8000")).closest("td")!
    );
    const target = within(screen.getByText("139 0013 9000").closest("td")!);
    expect(current.getByText("审")).toBeVisible();
    expect(current.queryByRole("img")).toBeNull();
    expect(target.getByRole("img", { name: "已禁用" })).toBeVisible();
    expect(target.queryByText("审")).toBeNull();
    const menu = await openMenu(1);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "启用账号" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "启用账号" })
    );
    expect(dialog.getByRole("img", { name: "已禁用" })).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "启用" }));
    expect(await target.findByText("审")).toBeVisible();
    expect(target.queryByRole("img")).toBeNull();
    expect(mockSetStatus).toHaveBeenCalledWith("a3", "active");
  });

  it("超级管理员没有更多操作菜单", async () => {
    renderPage();
    await screen.findByText("总管阿强");
    expect(
      screen.queryByRole("button", { name: /更多操作.*总管阿强/ })
    ).not.toBeInTheDocument();
    expect(screen.getByText("受保护")).toBeInTheDocument();
  });

  it("悬停更多直接展开，继续点击保持展开，移出后关闭", async () => {
    renderPage();
    const more = await screen.findByRole("button", {
      name: /更多操作.*审核员小王/
    });
    fireEvent.mouseEnter(more);
    expect(await screen.findByRole("menu")).toBeVisible();
    fireEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    fireEvent.mouseLeave(more);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("从悬停菜单进入编辑，取消后焦点回到对应行且菜单收起", async () => {
    mockList.mockResolvedValue(listResponse([plainAdmin, disabledAdmin]));
    renderPage();
    const more = await screen.findByRole("button", {
      name: /更多操作.*13900139000/
    });
    fireEvent.mouseEnter(more);
    const edit = await screen.findByRole("menuitem", { name: "编辑昵称" });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.mouseLeave(more, { relatedTarget: edit });
      fireEvent.mouseEnter(edit);
      fireEvent.click(edit);
      // 菜单项立即打开弹窗，随后执行浮层的悬停延迟回调。
      await act(() => vi.advanceTimersByTimeAsync(150));
      expect(more).toHaveAttribute("aria-expanded", "false");
    } finally {
      vi.useRealTimers();
    }
    const dialog = await screen.findByRole("dialog", { name: "编辑昵称" });
    expect(within(dialog).getByText("139 0013 9000")).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
    await waitFor(() => expect(more).toHaveFocus());
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("更多按钮普通聚焦不展开，按回车展开", async () => {
    renderPage();
    await screen.findByText("审核员小王");
    const more = screen.getAllByRole("button", { name: /更多操作/ })[0]!;

    more.focus();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.keyDown(more, { key: "Enter" });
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
    const dialog = await screen.findByRole("dialog", { name: "重置密码" });
    fireEvent.click(within(dialog).getByRole("button", { name: "重置密码" }));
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
