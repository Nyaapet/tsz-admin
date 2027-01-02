import { HttpError } from "@tsz/api-client";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockNavigate = vi.fn();
let mockState: unknown = null;

vi.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ state: mockState })
}));

vi.mock("@/lib/auth", async () => {
  const { createAdminAuthStore } = await import("@tsz/shared/auth");
  return {
    useAuthStore: createAdminAuthStore(),
    api: { auth: { changePassword: vi.fn() } }
  };
});

const mockLogout = vi.fn();
vi.mock("./useAdminLogout", () => ({ useAdminLogout: () => mockLogout }));

import { ChangePassword } from "./ChangePassword";
import { api, useAuthStore } from "@/lib/auth";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import { adminShellResources } from "@/i18n/resources";

// 含 antd 表单校验 + 异步 mutation + message 门户，覆盖率插桩下偏慢，放宽超时。
vi.setConfig({ testTimeout: 15000 });

const mockChange = vi.mocked(api.auth.changePassword);

it("切换语言保留密码值并即时翻译已显示的校验错误，不发起修改", async () => {
  const content = (locale: "zh-Hans" | "en-US") => (
    <InterfaceI18nProvider locale={locale} resources={adminShellResources}>
      <FeedbackApp>
        <ChangePassword />
      </FeedbackApp>
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  fillCurrent("ExistingPassword2026");
  fillNew("short", "different");
  submit();
  await screen.findByText(
    adminShellResources["zh-Hans"].adminShell.password_too_short.replace(
      "{{min}}",
      "15"
    )
  );
  view.rerender(content("en-US"));
  expect(screen.getByDisplayValue("ExistingPassword2026")).toBeInTheDocument();
  expect(screen.getByDisplayValue("short")).toBeInTheDocument();
  expect(screen.getByDisplayValue("different")).toBeInTheDocument();
  expect(
    screen.getByText(
      adminShellResources.en.adminShell.password_too_short.replace(
        "{{min}}",
        "15"
      )
    )
  ).toBeInTheDocument();
  expect(
    screen.getByText(adminShellResources.en.adminShell.password_mismatch)
  ).toBeInTheDocument();
  expect(mockChange).not.toHaveBeenCalled();
});

const PROFILE = {
  id: "a1",
  phone: "13800138000",
  display_name: "审核员小王",
  role: "admin" as const,
  permission_version: 1,
  catalog_version: "catalog-v1",
  permissions: [],
  preferences: { dialect: "uk" as const }
};

// forced = profile 为空（登录/刷新两条强制路径）；自助改密时 profile 有值。
function renderForced() {
  render(
    <FeedbackApp>
      <ChangePassword />
    </FeedbackApp>
  );
}
function renderSelf() {
  useAuthStore.setState({ profile: PROFILE, role: PROFILE.role });
  renderForced();
}

function fillCurrent(v: string) {
  const el =
    screen.queryByPlaceholderText("管理员发给你的临时密码") ??
    screen.getByPlaceholderText("当前登录密码");
  fireEvent.change(el, { target: { value: v } });
}
function fillNew(v: string, confirm = v) {
  fireEvent.change(
    screen.getByPlaceholderText("15–128 个字符，区分大小写，支持符号和空格"),
    {
      target: { value: v }
    }
  );
  fireEvent.change(screen.getByPlaceholderText("再次输入新密码"), {
    target: { value: confirm }
  });
}
function submit() {
  fireEvent.click(screen.getByRole("button", { name: "确认修改" }));
}

let originalLocation: Location;
beforeEach(() => {
  vi.clearAllMocks();
  mockState = null;
  useAuthStore.setState({ profile: null, role: null });
  originalLocation = window.location;
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: { href: "", replace: vi.fn() }
  });
});
afterEach(async () => {
  cleanup();
  // antd Form 的 useDebounce 卸载后仍有 10ms 更新，须在 jsdom 销毁前结算。
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: originalLocation
  });
});

describe("ChangePassword · 本地校验", () => {
  it("新密码不足 15 个字符被拦截，不打后端", async () => {
    renderSelf();
    fillCurrent("current-real-pw-1");
    fillNew("short");
    submit();
    expect(
      await screen.findByText("密码至少需要 15 个字符")
    ).toBeInTheDocument();
    expect(mockChange).not.toHaveBeenCalled();
  });

  it("不设置字符组合门槛，保留原样密码提交", async () => {
    mockChange.mockResolvedValue(undefined);
    renderSelf();
    fillCurrent("current-real-pw-1");
    fillNew(" Mixed!密码🙂 river cloud ");
    submit();
    await waitFor(() =>
      expect(mockChange).toHaveBeenCalledWith(
        "current-real-pw-1",
        " Mixed!密码🙂 river cloud "
      )
    );
  });

  it("泄露密码由后端拒绝并按错误码翻译", async () => {
    mockChange.mockRejectedValue(
      new HttpError(400, "changed detail", [], "password_compromised")
    );
    renderSelf();
    fillCurrent("current-real-pw-1");
    fillNew("brand-new-pw-2026");
    submit();
    expect(
      await screen.findByText("该密码已出现在泄露记录中，请换一个")
    ).toBeInTheDocument();
  });

  it("新密码与当前相同被拦截", async () => {
    renderSelf();
    fillCurrent("brand-new-pw-2026");
    fillNew("brand-new-pw-2026");
    submit();
    expect(
      await screen.findByText("新密码不能与当前密码相同")
    ).toBeInTheDocument();
    expect(mockChange).not.toHaveBeenCalled();
  });

  it("两次输入不一致被拦截", async () => {
    renderSelf();
    fillCurrent("current-real-pw-1");
    fillNew("brand-new-pw-2026", "brand-new-pw-XXXX");
    submit();
    expect(await screen.findByText("两次输入的密码不一致")).toBeInTheDocument();
    expect(mockChange).not.toHaveBeenCalled();
  });
});

describe("ChangePassword · 强制改密（forced）", () => {
  it("标题与临时密码字段：profile 为空判定为强制改密", () => {
    renderForced();
    expect(screen.getByText("请先修改初始密码")).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("管理员发给你的临时密码")
    ).toBeInTheDocument();
  });

  it("登录带来的临时密码经路由 state 预填当前密码", () => {
    mockState = { currentPassword: "temp-pass-123456" };
    renderForced();
    expect(screen.getByPlaceholderText("管理员发给你的临时密码")).toHaveValue(
      "temp-pass-123456"
    );
  });

  it("成功：整页回登录重新认证", async () => {
    mockState = { currentPassword: "temp-pass-123456" };
    mockChange.mockResolvedValue(undefined);
    renderForced();
    fillNew("brand-new-pw-2026");
    submit();
    await waitFor(() =>
      expect(mockChange).toHaveBeenCalledWith(
        "temp-pass-123456",
        "brand-new-pw-2026"
      )
    );
    await waitFor(() =>
      expect(window.location.replace).toHaveBeenCalledWith(
        "/login?reset=success"
      )
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("提供「退出登录」逃生口：点了调 logout", () => {
    renderForced();
    fireEvent.click(screen.getByRole("button", { name: "退出登录" }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it("临时密码错(401)：就地标红临时密码字段", async () => {
    mockChange.mockRejectedValue(
      new HttpError(
        401,
        "current password is incorrect",
        [],
        "invalid_credentials"
      )
    );
    renderForced();
    fillCurrent("wrong-temp-pw");
    fillNew("brand-new-pw-2026");
    submit();
    expect(await screen.findByText("临时密码不正确")).toBeInTheDocument();
    expect(window.location.href).toBe("");
  });
});

describe("ChangePassword · 自助改密", () => {
  it("标题为「修改密码」，当前密码字段常规文案，且无逃生口（顶栏已有登出）", () => {
    renderSelf();
    expect(screen.getByText("修改密码")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("当前登录密码")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "退出登录" })
    ).not.toBeInTheDocument();
  });

  it("成功：撤销会话后整页回登录", async () => {
    mockChange.mockResolvedValue(undefined);
    renderSelf();
    fillCurrent("current-real-pw-1");
    fillNew("brand-new-pw-2026");
    submit();
    await waitFor(() =>
      expect(mockChange).toHaveBeenCalledWith(
        "current-real-pw-1",
        "brand-new-pw-2026"
      )
    );
    await waitFor(() =>
      expect(window.location.replace).toHaveBeenCalledWith(
        "/login?reset=success"
      )
    );
    expect(window.location.href).toBe("");
  });

  it("当前密码错(401)：就地标红当前密码字段", async () => {
    mockChange.mockRejectedValue(
      new HttpError(
        401,
        "current password is incorrect",
        [],
        "invalid_credentials"
      )
    );
    renderSelf();
    fillCurrent("wrong-pass-123");
    fillNew("brand-new-pw-2026");
    submit();
    expect(await screen.findByText("当前密码不正确")).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("弱密码错误使用稳定中文提示", async () => {
    mockChange.mockRejectedValue(
      new HttpError(400, "changed detail", [], "password_too_weak")
    );
    renderSelf();
    fillCurrent("current-real-pw-1");
    // 用一个能过前端预检的密码,以确保打到后端、验证 400 文案透传（而非被前端拦下）。
    fillNew("brand-new-pw-2026");
    submit();
    expect(
      await screen.findByText("该密码过于常见或容易猜测，请换一个")
    ).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
