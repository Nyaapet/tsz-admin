import { act, fireEvent, render, screen, within } from "@testing-library/react";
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
  localStorage.removeItem("tsz:admin:dashboard-theme");
});

const trigger = () => screen.getByRole("button", { name: /后台导航/ });

const appearance = () => screen.getByRole("button", { name: /^外观，当前/ });
async function chooseAppearance(label: string) {
  fireEvent.click(appearance());
  fireEvent.click(await screen.findByRole("menuitemradio", { name: label }));
}

describe("首页与管理列表共用宽屏布局", () => {
  it.each([
    "/",
    "/users/",
    "/teacher-applications",
    "/coins",
    "/sentences/legacy",
    "/voices/dictation-batches",
    "/voices/library",
    "/lexicon-next?status=draft",
    "/lexicon-next/trash/",
    "/lexicon-next/lookup-issues",
    "/words/registers",
    "/words/domains",
    "/words/tags",
    "/settings/parts-of-speech"
  ])("%s 的顶栏与正文同时使用列表宽度", (path) => {
    renderLayout(1920, path);
    const shell = screen.getByRole("main").closest(".console-shell");
    expect(shell).toContainElement(screen.getByRole("banner"));
    expect(shell).toHaveAttribute("data-wide-content", "management");
  });

  it.each([
    "/lexicon-next/new",
    "/lexicon-next/entry-id?step=meanings",
    "/lexicon-next/studio",
    "/voices",
    "/voices/dictation-batches?batch=batch-id",
    "/words/entry-id/v3/wizard/basics",
    "/settings/profile"
  ])("%s 保留独立工作区宽度", (path) => {
    renderLayout(1920, path);
    expect(
      screen.getByRole("main").closest(".console-shell")
    ).not.toHaveAttribute("data-wide-content");
  });
});

describe("ConsoleLayout 顶部导航", () => {
  it("三种外观默认跟随系统，手动选择可以回到系统并在重载后继续跟随", async () => {
    const key = "tsz:admin:dashboard-theme";
    const media = Object.assign(new EventTarget(), { matches: false });
    const original = window.matchMedia;
    vi.stubGlobal("matchMedia", (q: string) =>
      q === "(prefers-color-scheme: dark)" ? media : original(q)
    );
    const system = (dark: boolean) =>
      act(() => {
        media.matches = dark;
        media.dispatchEvent(new Event("change"));
      });
    localStorage.removeItem(key);
    const view = renderLayout(1000, "/lexicon-next");
    expect(appearance()).toHaveAccessibleName("外观，当前跟随系统");
    expect(localStorage.getItem(key)).toBeNull();
    system(true);
    expect(document.documentElement.dataset.adminCanvas).toBe("dark");
    fireEvent.click(appearance());
    expect(
      await screen.findByRole("menuitemradio", { checked: true })
    ).toHaveTextContent("跟随系统");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "浅色" }));
    expect(localStorage.getItem(key)).toBe("light");
    expect(document.body.dataset.dashboardTheme).toBe("light");
    system(false);
    await chooseAppearance("深色");
    expect(localStorage.getItem(key)).toBe("dark");
    expect(document.documentElement.dataset.adminCanvas).toBe("dark");
    await chooseAppearance("跟随系统");
    expect(document.documentElement.dataset.adminCanvas).toBe("light");
    expect(document.body.dataset.dashboardTheme).toBe("light");
    expect(localStorage.getItem(key)).toBe("system");
    view.unmount();
    renderLayout(1000, "/users");
    expect(appearance()).toHaveAccessibleName("外观，当前跟随系统");
    system(true);
    expect(document.body.dataset.dashboardTheme).toBe("dark");
    expect(document.documentElement.dataset.adminCanvas).toBe("dark");
  });

  it("仅同步其他标签页的后台外观，清除偏好时恢复系统", () => {
    const key = "tsz:admin:dashboard-theme";
    localStorage.setItem(key, "light");
    renderLayout(1000);
    const sync = (name: string | null) =>
      act(() => {
        window.dispatchEvent(
          new StorageEvent("storage", { key: name, storageArea: localStorage })
        );
      });
    localStorage.setItem(key, "dark");
    sync("tsz:admin:catalog-appearance");
    expect(document.body.dataset.dashboardTheme).toBe("light");
    sync(key);
    expect(document.body.dataset.dashboardTheme).toBe("dark");
    expect(appearance()).toHaveAccessibleName("外观，当前深色");
    localStorage.removeItem(key);
    sync(null);
    expect(appearance()).toHaveAccessibleName("外观，当前跟随系统");
    expect(document.body.dataset.dashboardTheme).toBe("light");
  });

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

  it.each([
    "/ai-ledger",
    "/wordlists/",
    "/sentences?level=B1",
    "/permissions",
    "/sentences/legacy?sentence=entry",
    "/sentences/trash/",
    "/lexicon-next/multi-select-reviews?review=new",
    "/lexicon-next/lookup-issues?status=pending",
    "/lexicon-next/studio",
    "/users",
    "/admins",
    "/teacher-applications",
    "/reviews",
    "/coins",
    "/account/coins",
    "/settings/profile?section=models",
    "/voices",
    "/voices/library",
    "/voices/dictation-batches",
    "/words",
    "/words/trash",
    "/words/entry/v3/wizard/meanings",
    "/words/registers",
    "/words/domains",
    "/words/tags",
    "/settings/parts-of-speech"
  ])("管理列表 %s 与弹层同步明暗，离开后还原原有外观", async (path) => {
    localStorage.setItem("tsz:admin:dashboard-theme", "light");
    const { container } = renderLayout(1440, path);
    const shell = container.querySelector(".console-shell");
    for (const host of [shell, document.body]) {
      expect(host).toHaveAttribute("data-admin-skin", "apple");
      expect(host).toHaveAttribute("data-dashboard-theme", "light");
    }
    await chooseAppearance("深色");
    for (const host of [shell, document.body]) {
      expect(host).toHaveAttribute("data-dashboard-theme", "dark");
    }
    fireEvent.click(trigger());
    const nav = within(await screen.findByRole("dialog", { name: "后台导航" }));
    fireEvent.click(nav.getByRole("button", { name: "词库管理" }));
    fireEvent.click(nav.getByRole("link", { name: "智能词库" }));
    for (const host of [shell, document.body]) {
      expect(host).not.toHaveAttribute("data-admin-skin");
      expect(host).toHaveAttribute("data-dashboard-theme", "dark");
    }
    expect(document.body.style.getPropertyValue("--admin-accent-fill")).toBe(
      ""
    );
    localStorage.removeItem("tsz:admin:dashboard-theme");
  });

  it.each(["/permissions/other", "/sentences/unknown", "/voices/unknown"])(
    "未迁移的 %s 不继承列表主题",
    (path) => {
      const { container } = renderLayout(1440, path);
      expect(container.querySelector(".console-shell")).not.toHaveAttribute(
        "data-dashboard-theme"
      );
      expect(document.body).not.toHaveAttribute("data-admin-skin");
    }
  );

  it("工作台、词库和管理页共用明暗偏好，切换路由后恢复各自的外观", async () => {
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
    expect(document.documentElement.dataset.adminCanvas).toBe("dark");
    expect(document.body).toHaveAttribute("data-dashboard-theme", "dark");
    expect(document.body).not.toHaveAttribute("data-admin-skin");
    const toggle = appearance();
    expect(toggle.closest(".console-shell")).toHaveAttribute(
      "data-dashboard-theme",
      "dark"
    );
    await chooseAppearance("浅色");
    expect(document.documentElement.dataset.adminCanvas).toBe("light");
    expect(toggle.closest(".console-shell")).toHaveAttribute(
      "data-dashboard-theme",
      "light"
    );
    first.unmount();
    const next = renderLayout(1440, "/");
    expect(
      screen.getByRole("button", { name: "外观，当前浅色" })
    ).toBeVisible();
    fireEvent.click(trigger());
    const panel = within(await screen.findByRole("dialog"));
    fireEvent.click(panel.getByRole("button", { name: "词库管理" }));
    fireEvent.click(panel.getByRole("link", { name: "智能词库" }));
    const shell = next.container.querySelector(".console-shell");
    expect(shell).toHaveAttribute("data-dashboard-theme", "light");
    await chooseAppearance("深色");
    expect(shell).toHaveAttribute("data-dashboard-theme", "dark");
    expect(document.body).toHaveAttribute("data-dashboard-theme", "dark");
    fireEvent.click(trigger());
    fireEvent.click(await screen.findByRole("button", { name: "用户与权限" }));
    fireEvent.click(screen.getByRole("link", { name: "用户管理" }));
    for (const host of [shell, document.body]) {
      expect(host).toHaveAttribute("data-dashboard-theme", "dark");
      expect(host).toHaveAttribute("data-admin-skin", "apple");
    }
    expect(
      screen.getByRole("button", { name: "外观，当前深色" })
    ).toBeVisible();
    next.unmount();
    expect(document.body).not.toHaveAttribute("data-admin-skin");
    expect(document.body).not.toHaveAttribute("data-dashboard-theme");
    localStorage.clear();
  });

  it.each([
    "new",
    "trash",
    "entry-id",
    "entry-id?step=forms",
    "entry-id?step=basics",
    "entry-id?step=meanings",
    "entry-id?step=preview",
    "entry-id?published_meaning=first",
    "entry-id?published_sense=first",
    "entry-id?meaning=first"
  ])("词库编辑 %s 与列表共用主题和弹窗配色", async (route) => {
    const { container } = renderLayout(1440, `/lexicon-next/${route}`);
    expect(document.body).not.toHaveAttribute("data-admin-skin");
    expect(container.querySelector(".console-shell")).toHaveAttribute(
      "data-dashboard-theme",
      "light"
    );
    await chooseAppearance("深色");
    expect(document.body).toHaveAttribute("data-dashboard-theme", "dark");
    localStorage.clear();
  });

  it("禁用本地存储时仍能切换工作台外观", async () => {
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
      await chooseAppearance("深色");
      expect(
        screen.getByRole("button", { name: "外观，当前深色" })
      ).toBeVisible();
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
