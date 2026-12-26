import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/lib/auth";
import { CONSOLE_HEADER_Z_INDEX, ConsoleLayout } from "./ConsoleLayout";

vi.mock("@/features/dictionary/part-of-speech/FormTypeLabels", () => ({
  DictionaryFormTypeLabels: ({ children }: { children: React.ReactNode }) =>
    children
}));
vi.mock("@/features/dictionary/part-of-speech/PartOfSpeechLabels", () => ({
  DictionaryPartOfSpeechLabels: ({ children }: { children: React.ReactNode }) =>
    children
}));
vi.mock("@/features/auth/AdminRouteGuard", () => ({
  AdminRouteGuard: ({ children }: { children: React.ReactNode }) => children
}));
vi.mock("@/features/auth/AdminHeader", () => ({
  AdminHeader: () => <div>header</div>
}));

function renderLayout(width: number, path = "/words", users = true) {
  vi.stubGlobal("innerWidth", width);
  useAuthStore.getState().setProfile({
    id: "admin-1",
    phone: "",
    display_name: "管理员",
    role: "admin",
    permission_version: 1,
    catalog_version: "catalog-v1",
    permissions: users ? ["words.access", "users.access"] : ["words.access"],
    preferences: { dialect: "uk" }
  });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ConsoleLayout />
    </MemoryRouter>
  );
}

afterEach(() => {
  useAuthStore.getState().setProfile(null);
  vi.unstubAllGlobals();
});

const trigger = () => screen.getByRole("button", { name: /后台导航/ });

describe("ConsoleLayout 顶部导航", () => {
  it.each([1440, 900, 375])(
    "%ipx 下浏览分类不改变顶栏，跳转后更新所属模块并关闭面板",
    async (width) => {
      const { container } = renderLayout(width);
      expect(container.querySelector("aside")).not.toBeInTheDocument();
      const button = trigger();
      expect(button).toHaveTextContent("词库管理");
      expect(button).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      fireEvent.click(button);
      const panel = within(
        await screen.findByRole("dialog", { name: "后台导航" })
      );
      expect(panel.getByRole("button", { name: "词库管理" })).toHaveAttribute(
        "aria-pressed",
        "true"
      );
      fireEvent.click(panel.getByRole("button", { name: "用户与权限" }));
      expect(button).toHaveTextContent("词库管理");
      expect(panel.queryByRole("link", { name: "旧版智能词库" })).toBeNull();
      expect(panel.queryByRole("link", { name: "权限管理" })).toBeNull();
      fireEvent.click(panel.getByRole("link", { name: "用户管理" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(button).toHaveAttribute("aria-expanded", "false");
      expect(button).toHaveTextContent("用户与权限");
    }
  );

  it.each([
    ["/words/trash", "垃圾桶"],
    ["/", "首页"]
  ])("%s 打开时焦点落在当前页，Escape 关闭并归还焦点", async (path, label) => {
    renderLayout(1440, path);
    const button = trigger();
    fireEvent.click(button);
    const panel = await screen.findByRole("dialog", { name: "后台导航" });
    const current = within(panel).getByRole("link", { name: label });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current).toHaveFocus();
    fireEvent.keyDown(current, { key: "Escape" });
    await vi.waitFor(() => expect(button).toHaveFocus());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("面板没有当前入口时聚焦可见分类，不显示无权限的模块", async () => {
    renderLayout(900, "/settings/profile", false);
    const button = trigger();
    expect(button).toHaveTextContent("个人设置");
    fireEvent.click(button);
    const panel = within(await screen.findByRole("dialog"));
    expect(panel.queryByRole("button", { name: "用户与权限" })).toBeNull();
    expect(panel.getByRole("button", { name: "词库管理" })).toHaveFocus();
    expect(panel.queryByRole("link", { current: "page" })).toBeNull();
  });

  it("工作台首次跟随系统外观，记住手动切换，不影响其他业务页", async () => {
    const original = window.matchMedia;
    vi.stubGlobal("matchMedia", (query: string) =>
      query === "(prefers-color-scheme: dark)"
        ? {
            matches: true,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn()
          }
        : original(query)
    );
    localStorage.clear();
    const first = renderLayout(1440, "/");
    const toggle = screen.getByRole("button", { name: "切换到浅色" });
    expect(toggle.closest(".console-shell")).toHaveAttribute(
      "data-dashboard-theme",
      "dark"
    );
    fireEvent.click(toggle);
    expect(toggle.closest(".console-shell")).toHaveAttribute(
      "data-dashboard-theme",
      "light"
    );
    first.unmount();
    const next = renderLayout(1440, "/");
    expect(screen.getByRole("button", { name: "切换到深色" })).toBeVisible();
    fireEvent.click(trigger());
    const panel = within(await screen.findByRole("dialog"));
    fireEvent.click(panel.getByRole("button", { name: "词库管理" }));
    fireEvent.click(panel.getByRole("link", { name: "智能词库" }));
    const shell = next.container.querySelector(".console-shell");
    expect(shell).toHaveAttribute("data-dashboard-theme", "light");
    fireEvent.click(screen.getByRole("button", { name: "切换到深色" }));
    expect(shell).toHaveAttribute("data-dashboard-theme", "dark");
    expect(document.body).toHaveAttribute("data-dashboard-theme", "dark");
    fireEvent.click(trigger());
    fireEvent.click(await screen.findByRole("button", { name: "用户与权限" }));
    fireEvent.click(screen.getByRole("link", { name: "用户管理" }));
    expect(shell).not.toHaveAttribute("data-dashboard-theme");
    expect(document.body).not.toHaveAttribute("data-dashboard-theme");
    expect(screen.queryByRole("button", { name: "切换到浅色" })).toBeNull();
    localStorage.clear();
  });

  it.each([
    "new",
    "entry-id",
    "entry-id?step=forms",
    "entry-id?step=basics",
    "entry-id?step=meanings",
    "entry-id?step=preview",
    "entry-id?published_meaning=first",
    "entry-id?published_sense=first",
    "entry-id?meaning=first"
  ])("词库编辑 %s 与列表共用主题和弹窗配色", (route) => {
    const { container } = renderLayout(1440, `/lexicon-next/${route}`);
    expect(container.querySelector(".console-shell")).toHaveAttribute(
      "data-dashboard-theme",
      "light"
    );
    fireEvent.click(screen.getByRole("button", { name: "切换到深色" }));
    expect(document.body).toHaveAttribute("data-dashboard-theme", "dark");
    localStorage.clear();
  });

  it.each(["trash", "studio", "lookup-issues?step=basics"])(
    "词库的 %s 子页仍使用原有外观",
    (route) => {
      const { container } = renderLayout(1440, `/lexicon-next/${route}`);
      expect(container.querySelector(".console-shell")).not.toHaveAttribute(
        "data-dashboard-theme"
      );
    }
  );

  it("禁用本地存储时仍能切换工作台外观", () => {
    const read = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new Error("storage denied");
      });
    const write = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("storage denied");
      });
    try {
      renderLayout(1440, "/");
      fireEvent.click(screen.getByRole("button", { name: "切换到深色" }));
      expect(screen.getByRole("button", { name: "切换到浅色" })).toBeVisible();
    } finally {
      read.mockRestore();
      write.mockRestore();
    }
  });

  it("顶栏层级高于表格固定列", () => {
    const { container } = renderLayout(1440);
    expect(CONSOLE_HEADER_Z_INDEX).toBeGreaterThan(12);
    expect(
      Number(getComputedStyle(container.querySelector("header")!).zIndex)
    ).toBe(CONSOLE_HEADER_Z_INDEX);
  });
});
