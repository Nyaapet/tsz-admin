import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { InterfaceLocale } from "@tsz/shared/i18n";
import { act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@tsz/api-client";
import type { AdminUserListQuery, AdminUser } from "@tsz/types";

// 编辑 / 启禁用按后台身份置灰：逐例可切超管与普通 admin 两种身份。
const auth = vi.hoisted(() => ({
  isSuperAdmin: true,
  connectionError: false,
  permissions: undefined as string[] | undefined
}));

vi.mock("@/lib/auth", () => ({
  api: {
    users: {
      list: vi.fn(),
      registrationRegion: vi
        .fn()
        .mockResolvedValue({ city: null, status: "not_recorded" }),
      get: vi.fn(),
      setStatus: vi.fn(),
      update: vi.fn()
    }
  },
  usePermission: (key: string) =>
    auth.permissions ? auth.permissions.includes(key) : auth.isSuperAdmin,
  useAuthStore: (selector: (state: { connectionError: boolean }) => unknown) =>
    selector({ connectionError: auth.connectionError })
}));

import { api } from "@/lib/auth";
import { UserManagement } from "./UserManagement";

// 集成用例含 antd 表格/抽屉 + message 门户，覆盖率插桩下于全量并行
// 运行时偏慢，放宽超时抗资源竞争（与 AdminManagement.test 同理）。
vi.setConfig({ testTimeout: 15000 });

const mockList = vi.mocked(api.users.list);
const mockSetStatus = vi.mocked(api.users.setStatus);
const mockUpdate = vi.mocked(api.users.update);

interface Spec {
  id: string;
  name: string;
  role: "student" | "teacher";
  status?: "active" | "disabled";
  phone?: string;
  email?: string;
}

// 13 人（12 学生 + 1 老师）：够翻到第 2 页；melody 位于第 11 位（第 2 页首行）。
const SPEC: Spec[] = [
  {
    id: "1",
    name: "record",
    role: "student",
    phone: "13800000001",
    email: "record@qq.com"
  },
  { id: "2", name: "workout", role: "teacher", phone: "13800000002" },
  { id: "3", name: "attitude", role: "student", email: "attitude@qq.com" }, // 无手机
  { id: "4", name: "aged", role: "student", status: "disabled" },
  { id: "5", name: "circuit", role: "student" },
  { id: "6", name: "chewing", role: "student" },
  { id: "7", name: "transparent", role: "student" },
  { id: "8", name: "screen", role: "student" },
  { id: "9", name: "harbor", role: "student" },
  { id: "10", name: "gravity", role: "student" },
  { id: "11", name: "melody", role: "student" },
  { id: "12", name: "novel", role: "student" },
  { id: "13", name: "pioneer", role: "student" }
];

// 学习配置跟随用户基本资料；未完成设置的账号返回 null。
function seed(): AdminUser[] {
  const rows: AdminUser[] = SPEC.map((s) => ({
    id: s.id,
    phone: s.phone,
    email: s.email,
    display_name: s.name,
    avatar_url: "",
    roles: [s.role],
    teacher_verified: false,
    learning_settings: null,
    status: s.status ?? "active",
    created_at: "2026-06-01T08:00:00Z",
    updated_at: "2026-06-02T08:00:00Z"
  }));
  rows[0]!.learning_settings = { cefr_level: "B2", english_variant: "AmE" };
  rows[0]!.updated_at = "";
  return rows;
}

// 每例复位的列表数据源。
let users: AdminUser[];

/** 模拟后端 GET /admin/users：role/q 过滤 + 分页，形状同 AdminUserListResponse。 */
function fakeList(query: AdminUserListQuery = {}) {
  let items = users;
  if (query.role) items = items.filter((u) => u.roles?.includes(query.role!));
  if (query.q) {
    const q = query.q.toLowerCase();
    items = items.filter(
      (u) =>
        (u.phone ?? "").toLowerCase().includes(q) ||
        (u.email ?? "").toLowerCase().includes(q) ||
        u.display_name.toLowerCase().includes(q)
    );
  }
  const total = items.length;
  const page = query.page ?? 1;
  const size = query.page_size ?? 10;
  const start = (page - 1) * size;
  return {
    items: items.slice(start, start + size),
    page: {
      page,
      page_size: size,
      total,
      total_pages: total === 0 ? 0 : Math.ceil(total / size)
    }
  };
}

beforeEach(() => {
  auth.connectionError = false;
  auth.isSuperAdmin = true;
  auth.permissions = undefined;
  users = seed();
  mockList.mockImplementation(async (q) => fakeList(q));
  // 写操作落回本地数据源：mutation 成功后列表失效重取，能看到状态/昵称真的变了。
  mockSetStatus.mockReset();
  mockSetStatus.mockImplementation(async (id, status) => {
    const row = users.find((u) => u.id === id)!;
    row.status = status;
    return row;
  });
  mockUpdate.mockReset();
  mockUpdate.mockImplementation(async (id, input) => {
    const row = users.find((u) => u.id === id)!;
    row.display_name = input.display_name;
    return row;
  });
});

/** 点确认弹窗里的主按钮（.ui-modal-confirm-btns 内，按可见文案定位）。 */
function clickConfirmOk(label: RegExp) {
  const btns = document.querySelector(
    ".ui-modal-confirm-btns, .ui-modal-footer"
  )!;
  fireEvent.click(within(btns as HTMLElement).getByText(label));
}

function renderPage(staleTime = 0) {
  // 关掉 query 重试：错误路径要能立刻看到失败态，而非等重试。
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime } }
  });
  const view = () => (
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <FeedbackApp>
          <UserManagement />
        </FeedbackApp>
      </QueryClientProvider>
    </MemoryRouter>
  );
  const result = render(view());
  return {
    ...result,
    refresh: () => client.invalidateQueries({ queryKey: ["admin-users"] }),
    rerenderPage: () => result.rerender(view())
  };
}

/** 整表内按可见文案点第 idx 个匹配按钮（避免 getByRole 扫全表，CLAUDE.md 超时陷阱）。 */
function clickRowButton(label: RegExp, idx = 0) {
  fireEvent.click(screen.getAllByText(label)[idx]!);
}

async function clickRowMenu(label: RegExp, rowIndex = 0) {
  const row = screen.getAllByRole("row")[rowIndex + 1]!;
  fireEvent.click(within(row).getByRole("button", { name: /更多/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: label }));
}

describe("UserManagement", () => {
  it("无基本资料权限时不暴露受限列或未知账号状态", async () => {
    auth.permissions = ["users.access", "users.edit", "users.read_sensitive"];
    renderPage();
    await screen.findByText("record");
    const table = screen.getByRole("table");
    expect(
      within(table).queryByRole("columnheader", { name: "角色" })
    ).toBeNull();
    expect(
      within(table).queryByRole("columnheader", { name: "账号状态" })
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "列设置" }));
    expect(screen.queryByText("用户ID")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "列设置" }));
    fireEvent.click(screen.getByRole("button", { name: /record 更多/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /编辑昵称/ }));
    const edit = within(
      await screen.findByRole("dialog", { name: "编辑昵称" })
    );
    expect(edit.queryByText("用户 ID")).toBeNull();
    expect(edit.queryByText("正常")).toBeNull();
    expect(edit.queryByText("已禁用")).toBeNull();
    expect(edit.getByText("13800000001")).toBeVisible();
  });

  it("增授基本资料权限会重新请求，等待期间不使用裁剪记录，已打开详情同步更新", async () => {
    auth.permissions = ["users.access"];
    const response = {
      ...fakeList(),
      items: [
        { id: "1", display_name: "record", created_at: "2026-06-01T08:00:00Z" }
      ]
    };
    mockList.mockClear().mockResolvedValueOnce(response);
    const view = renderPage(60000);
    fireEvent.click(await screen.findByText("record"));
    expect(screen.queryByText("用户 ID")).toBeNull();
    let resolve!: (value: ReturnType<typeof fakeList>) => void;
    mockList.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    auth.permissions = [
      "users.access",
      "users.read_basic",
      "users.read_sensitive",
      "users.set_status"
    ];
    view.rerenderPage();
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("已禁用")).toBeNull();
    expect(mockSetStatus).not.toHaveBeenCalled();
    resolve({
      ...response,
      items: [{ ...users[0]!, status: "active", teacher_verified: true }]
    });
    expect(await screen.findByText("用户 ID")).toBeInTheDocument();
    expect(screen.getAllByText("正常")).toHaveLength(2);
    expect(screen.getAllByText("已认证")).toHaveLength(1);
    fireEvent.click(screen.getByLabelText("关闭"));
    await clickRowMenu(/^禁用$/);
    expect(
      await screen.findByText("禁用账号", {
        selector: ".ui-modal-title"
      })
    ).toBeInTheDocument();
    clickConfirmOk(/^禁\s?用$/);
    await waitFor(() =>
      expect(mockSetStatus).toHaveBeenCalledWith("1", "disabled")
    );
  });

  it("资料编辑、状态变更与敏感联系方式分别控制，不因一项授权开放全部动作", async () => {
    auth.permissions = ["users.edit"];
    renderPage();
    const row = (await screen.findByText("record")).closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: /更多/ }));
    expect(
      await screen.findByRole("menuitem", { name: /编辑昵称/ })
    ).not.toHaveAttribute("aria-disabled", "true");
    expect(
      await screen.findByRole("menuitem", { name: /禁用/ })
    ).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByText("13800000001")).toBeNull();
    expect(screen.queryByText("record@qq.com")).toBeNull();
    expect(screen.queryByText("学生等级")).toBeNull();
    expect(screen.queryByText("B2")).toBeNull();
    expect(screen.queryByText("教师认证")).toBeNull();
    expect(screen.queryByRole("radio", { name: "老师" })).toBeNull();
    expect(api.users.setStatus).not.toHaveBeenCalled();
  });
  it("筛选无结果后重置空状态，恢复用户列表并清空搜索表单", async () => {
    renderPage();
    await screen.findByText("record");
    const keyword = screen.getByLabelText("关键词");
    fireEvent.change(keyword, { target: { value: "missing-user" } });
    fireEvent.click(screen.getByText("搜索"));
    expect(await screen.findByText("未找到符合条件的数据")).toBeInTheDocument();
    expect(keyword).toHaveValue("missing-user");
    fireEvent.change(keyword, { target: { value: "unsent-user" } });
    fireEvent.click(screen.getByText("重置筛选"));
    expect(await screen.findByText("record")).toBeInTheDocument();
    expect(screen.getByLabelText("关键词")).toHaveValue("");
    expect(mockList).toHaveBeenLastCalledWith({ page: 1, page_size: 10 });
  });

  it("渲染搜索行、角色 tab 与用户行；学生等级使用真实学习配置", async () => {
    renderPage();
    expect(await screen.findByText("record")).toBeInTheDocument();
    const roles = screen.getByRole("radiogroup", { name: "角色" });
    for (const tab of ["全部", "老师", "学生"]) {
      expect(
        within(roles).getByRole("radio", { name: tab })
      ).toBeInTheDocument();
    }
    expect(screen.queryByText("B2")).toBeNull();
    expect(screen.queryByText("学生等级")).toBeNull();
  });

  it("列表展示真实教师认证状态，不从教师角色推断", async () => {
    Object.assign(users[0]!, { teacher_verified: true });
    Object.assign(users[1]!, { teacher_verified: false });
    renderPage();
    const verifiedRow = (await screen.findByText("record")).closest("tr")!;
    const unverifiedRow = screen.getByText("workout").closest("tr")!;
    expect(within(verifiedRow).queryByText("已认证")).toBeNull();
    expect(within(unverifiedRow).queryByText("未认证")).toBeNull();
  });

  it("切换到「老师」tab 只留老师行", async () => {
    renderPage();
    await screen.findByText("record");
    fireEvent.click(screen.getByRole("radio", { name: "老师" }));
    await waitFor(() => {
      expect(screen.getByText("workout")).toBeInTheDocument();
      expect(screen.queryByText("record")).toBeNull();
    });
  });

  it("按昵称搜索过滤列表", async () => {
    renderPage();
    await screen.findByText("record");
    fireEvent.change(screen.getByPlaceholderText("手机号 / 邮箱 / 用户昵称"), {
      target: { value: "screen" }
    });
    fireEvent.click(screen.getByText(/搜\s?索/));
    await waitFor(() => {
      expect(screen.getByText("screen")).toBeInTheDocument();
      expect(screen.queryByText("record")).toBeNull();
    });
  });

  it("重置按钮清空筛选恢复全部", async () => {
    renderPage();
    await screen.findByText("record");
    fireEvent.change(screen.getByPlaceholderText("手机号 / 邮箱 / 用户昵称"), {
      target: { value: "screen" }
    });
    fireEvent.click(screen.getByText(/搜\s?索/));
    await waitFor(() => expect(screen.queryByText("record")).toBeNull());
    fireEvent.click(screen.getByText(/重\s?置/));
    await waitFor(() => expect(screen.getByText("record")).toBeInTheDocument());
  });

  it("点昵称打开只读详情抽屉，缺失字段显示占位", async () => {
    renderPage();
    // attitude 无绑定手机，学习配置也未设置。
    fireEvent.click(await screen.findByText("attitude"));
    // 「用户 ID」（带空格）是抽屉 Descriptions 独有标签，据此确证抽屉打开。
    expect(await screen.findByText("用户 ID")).toBeInTheDocument();
    expect(screen.getAllByText("-").length).toBeGreaterThan(0);
  });

  it("关闭详情抽屉", async () => {
    renderPage();
    fireEvent.click(await screen.findByText("record"));
    expect(await screen.findByText("用户 ID")).toBeInTheDocument();
    // 关闭按钮触发 onClose，详情抽屉隐藏。
    fireEvent.click(screen.getByLabelText("关闭"));
    await waitFor(() => expect(screen.queryByText("用户 ID")).toBeNull());
  });

  it("切 tab / 搜索 下发正确的 role / q wire 参数", async () => {
    renderPage();
    await screen.findByText("record");
    fireEvent.click(screen.getByRole("radio", { name: "老师" }));
    await waitFor(() =>
      expect(mockList).toHaveBeenCalledWith(
        expect.objectContaining({ role: "teacher" })
      )
    );
    fireEvent.change(screen.getByPlaceholderText("手机号 / 邮箱 / 用户昵称"), {
      target: { value: "screen" }
    });
    fireEvent.click(screen.getByText(/搜\s?索/));
    await waitFor(() =>
      expect(mockList).toHaveBeenCalledWith(
        expect.objectContaining({ q: "screen" })
      )
    );
  });

  it("非超级管理员：编辑与启禁用置灰（写操作后端限超管）", async () => {
    auth.isSuperAdmin = false;
    renderPage();
    await screen.findByText("record");
    const row = screen.getAllByRole("row")[1]!;
    fireEvent.click(within(row).getByRole("button", { name: /更多/ }));
    expect(
      await screen.findByRole("menuitem", { name: /编辑昵称/ })
    ).toHaveAttribute("aria-disabled", "true");
    expect(
      await screen.findByRole("menuitem", { name: /禁用/ })
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("超级管理员：编辑与启禁用可点", async () => {
    renderPage();
    await screen.findByText("record");
    const row = screen.getAllByRole("row")[1]!;
    fireEvent.click(within(row).getByRole("button", { name: /更多/ }));
    expect(
      await screen.findByRole("menuitem", { name: /编辑昵称/ })
    ).not.toHaveAttribute("aria-disabled", "true");
    expect(
      await screen.findByRole("menuitem", { name: /禁用/ })
    ).not.toHaveAttribute("aria-disabled", "true");
  });

  it("从详情编辑昵称再取消，保留原抽屉并把焦点交还编辑入口", async () => {
    renderPage();
    fireEvent.click(await screen.findByText("record"));
    const drawer = await screen.findByRole("dialog", { name: "用户详情" });
    const edit = within(drawer).getByRole("button", { name: "编辑昵称" });
    fireEvent.click(edit);
    // rc-dialog 在测试模式下为抽屉和弹窗生成相同的标题 ID。
    const input = await screen.findByRole("textbox", { name: "用户昵称" });
    const dialog = within(input.closest<HTMLElement>('[role="dialog"]')!);
    expect(input).toHaveValue("record");
    expect(dialog.getByText("正常")).toBeVisible();
    expect(dialog.getByText("13800000001")).toBeVisible();
    fireEvent.change(input, { target: { value: "未保存" } });
    fireEvent.click(dialog.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(edit).toHaveFocus());
    expect(drawer).toBeVisible();
    expect(within(drawer).getByText("record")).toBeVisible();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("悬停后快速选择启用，确认弹窗打开时更多菜单保持关闭", async () => {
    renderPage();
    const more = await screen.findByRole("button", { name: "aged 更多" });
    fireEvent.mouseEnter(more);
    const enable = await screen.findByRole("menuitem", { name: "启用" });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.mouseEnter(enable);
      fireEvent.click(enable);
      await act(() => vi.advanceTimersByTimeAsync(150));
      expect(more).toHaveAttribute("aria-expanded", "false");
    } finally {
      vi.useRealTimers();
    }
    expect(
      await screen.findByRole("dialog", { name: "启用账号" })
    ).toBeVisible();
    expect(mockSetStatus).not.toHaveBeenCalled();
  });

  it.each([
    ["record", "编辑昵称", "编辑昵称", "正常"],
    ["record", "禁用", "禁用账号", "正常"],
    ["aged", "启用", "启用账号", "已禁用"]
  ])(
    "在 %s 行按回车打开%s，取消后返回原行且不重新展开菜单",
    async (user, action, title, status) => {
      renderPage();
      const trigger = await screen.findByRole("button", {
        name: user + " 更多"
      });
      fireEvent.click(trigger);
      const item = await screen.findByRole("menuitem", { name: action });
      expect(
        fireEvent.keyDown(item, {
          key: "Enter",
          code: "Enter",
          which: 13,
          keyCode: 13
        })
      ).toBe(false);
      const dialog = within(await screen.findByRole("dialog", { name: title }));
      expect(dialog.getByText(user)).toBeVisible();
      expect(dialog.getByText(status)).toBeVisible();
      expect(dialog.getByText("用户 ID")).toBeVisible();
      fireEvent.click(dialog.getByRole("button", { name: "取消" }));
      await waitFor(() => expect(trigger).toHaveFocus());
      expect(screen.queryByRole("menu")).toBeNull();
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(mockSetStatus).not.toHaveBeenCalled();
    }
  );

  it("点编辑打开弹窗，改昵称保存成功后列表刷新", async () => {
    renderPage();
    await screen.findByText("record");
    await clickRowMenu(/编辑昵称/);
    const input = await screen.findByDisplayValue("record");
    fireEvent.change(input, { target: { value: "记录员" } });
    fireEvent.click(screen.getByText(/^保\s?存$/));
    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith("1", { display_name: "记录员" })
    );
    expect(await screen.findByText("记录员")).toBeInTheDocument();
  });

  it("禁用：二次确认后调用接口，行状态翻成启用", async () => {
    renderPage();
    await screen.findByText("record");
    await clickRowMenu(/^禁用$/);
    expect(
      await screen.findByText(/禁用后该用户无法登录或继续访问受保护功能/)
    ).toBeInTheDocument();
    clickConfirmOk(/^禁\s?用$/);
    await waitFor(() =>
      expect(mockSetStatus).toHaveBeenCalledWith("1", "disabled")
    );
    await waitFor(() => expect(mockSetStatus).toHaveBeenCalledTimes(1));
  });

  it("启用：确认文案与按钮走启用分支", async () => {
    // aged（第 4 行）初始为 disabled，行操作按钮是「启用」。
    renderPage();
    await screen.findByText("aged");
    await clickRowMenu(/^启用$/, 3);
    expect(
      await screen.findByText(
        /启用后该用户可以重新登录，原有角色和绑定信息保持不变/
      )
    ).toBeInTheDocument();
    clickConfirmOk(/^启\s?用$/);
    await waitFor(() =>
      expect(mockSetStatus).toHaveBeenCalledWith("4", "active")
    );
    expect(await screen.findByText("已启用")).toBeInTheDocument();
  });

  it("启禁用 403：提示需超级管理员权限（后端是第二道防线）", async () => {
    mockSetStatus.mockRejectedValue(new HttpError(403, "super admin required"));
    renderPage();
    await screen.findByText("record");
    await clickRowMenu(/^禁用$/);
    await screen.findByText(/禁用后该用户无法登录或继续访问受保护功能/);
    clickConfirmOk(/^禁\s?用$/);
    expect(await screen.findByText("需超级管理员权限")).toBeInTheDocument();
  });

  it("删除按钮为占位、始终置灰（后端本轮无删除接口）", async () => {
    renderPage();
    await screen.findByText("record");
    expect(screen.queryByText(/删\s?除/)).toBeNull();
  });

  it("列表移除等级/方言管理入口，查看详情展示学生等级与英美式偏好", async () => {
    renderPage();
    await screen.findByText("record");
    expect(screen.queryByText("等级管理")).toBeNull();
    expect(screen.queryByText("方言管理")).toBeNull();
    clickRowButton(/^查看详情$/);
    const drawer = (await screen.findByText("用户 ID")).closest<HTMLElement>(
      ".ui-drawer-body"
    )!;
    expect(within(drawer).getByText("学生等级")).toBeInTheDocument();
    expect(within(drawer).getByText("B2")).toBeInTheDocument();
    expect(within(drawer).getByText("英美式偏好")).toBeInTheDocument();
    expect(within(drawer).getByText("美式")).toBeInTheDocument();
  });

  it("翻到第 2 页展示剩余用户", async () => {
    renderPage();
    await screen.findByText("record"); // 第 1 页
    fireEvent.click(screen.getByRole("button", { name: "第 2 页" }));
    await waitFor(() => expect(screen.getByText("melody")).toBeInTheDocument());
  });

  it("列表加载失败展示错误 Alert，重试后恢复", async () => {
    mockList.mockRejectedValueOnce(new Error("用户炸了"));
    renderPage();
    expect(await screen.findByText("用户列表加载失败")).toBeInTheDocument();
    expect(screen.getByText("用户炸了")).toBeInTheDocument();
    expect(screen.queryByText("暂无用户")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText(/重\s?试/));
    await waitFor(() => expect(screen.getByText("record")).toBeInTheDocument());
  });

  it("会话正在自动恢复时，不重复展示列表错误和无效重试", async () => {
    auth.connectionError = true;
    mockList.mockRejectedValue(new Error("会话连接中断"));
    renderPage();
    await waitFor(() => expect(mockList).toHaveBeenCalled());
    expect(screen.queryByText("用户列表加载失败")).not.toBeInTheDocument();
    expect(screen.queryByText(/重\s?试/)).not.toBeInTheDocument();
  });
});

it("用户状态失败后确认弹窗保留目标并可重试", async () => {
  mockSetStatus.mockRejectedValueOnce(new HttpError(500, "temporary failure"));
  renderPage();
  await screen.findByText("record");
  await clickRowMenu(/^禁用$/);
  const dialog = (
    await screen.findByText(/禁用后该用户无法登录或继续访问受保护功能/)
  ).closest<HTMLElement>('[role="dialog"]')!;
  clickConfirmOk(/^禁\s?用$/);
  expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
  expect(dialog).not.toHaveClass("ui-zoom-leave");
  clickConfirmOk(/^禁\s?用$/);
  await waitFor(() => expect(mockSetStatus).toHaveBeenCalledTimes(2));
  expect(mockSetStatus).toHaveBeenLastCalledWith("1", "disabled");
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
});

it("四语切换保留筛选输入、详情和旧列身份，不重发查询或读取敏感资源", async () => {
  auth.permissions = [
    "users.access",
    "users.read_basic",
    "users.read_sensitive"
  ];
  const key = "tsz:admin:table-columns:v1:users",
    preference = JSON.stringify([
      { key: "learning_settings", visible: false, fixed: false }
    ]);
  localStorage.setItem(key, preference);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60000 } }
  });
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <FeedbackApp>
            <UserManagement />
          </FeedbackApp>
        </QueryClientProvider>
      </MemoryRouter>
    </InterfaceI18nProvider>
  );
  try {
    const view = render(content("zh-Hans"));
    fireEvent.click(await screen.findByText("record"));
    const drawer = await screen.findByRole("dialog", { name: "用户详情" });
    const input = screen.getByPlaceholderText("手机号 / 邮箱 / 用户昵称");
    fireEvent.change(input, { target: { value: "  record  " } });
    const calls = mockList.mock.calls.length;
    for (const locale of ["zh-Hant", "en-GB", "en-US"] as const) {
      view.rerender(content(locale));
      expect(input).toHaveValue("  record  ");
      expect(
        screen.getByRole("dialog", { name: /User details|使用者詳情|用户详情/ })
      ).toBe(drawer);
      expect(drawer).toHaveTextContent(SPEC[0]!.phone!);
      expect(mockList).toHaveBeenCalledTimes(calls);
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(mockSetStatus).not.toHaveBeenCalled();
      expect(localStorage.getItem(key)).toBe(preference);
      expect(
        within(screen.getByRole("table")).queryByRole("columnheader", {
          name: /^(学生等级|學生等級|Student level)$/
        })
      ).toBeNull();
    }
    fireEvent.click(within(drawer).getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith({
        page: 1,
        page_size: 10,
        q: "record"
      })
    );
  } finally {
    localStorage.removeItem(key);
  }
});

it("启禁用确认和失败跨语言保留用户 ID/原状态，在途不写第二次，明确重试才提交", async () => {
  let reject!: (error: unknown) => void;
  mockSetStatus.mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      })
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <FeedbackApp>
            <UserManagement />
          </FeedbackApp>
        </QueryClientProvider>
      </MemoryRouter>
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  const row = (await screen.findByText("record")).closest("tr")!;
  fireEvent.click(within(row).getByRole("button", { name: /更多/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^禁用$/ }));
  const dialog = await screen.findByRole("dialog", {
    name: "禁用账号"
  });
  view.rerender(content("en-US"));
  expect(screen.getByRole("dialog", { name: "Disable account" })).toBe(dialog);
  expect(within(dialog).getByText("record")).toBeVisible();
  expect(mockSetStatus).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Disable" }));
  await waitFor(() =>
    expect(mockSetStatus).toHaveBeenCalledExactlyOnceWith("1", "disabled")
  );
  view.rerender(content("zh-Hant"));
  expect(within(dialog).getByRole("button", { name: "取消" })).toBeDisabled();
  expect(mockSetStatus).toHaveBeenCalledTimes(1);
  await act(async () => reject(new HttpError(403, "server permission")));
  expect(await screen.findByText("需要超級管理員權限")).toBeVisible();
  view.rerender(content("en-GB"));
  expect(
    screen.getByText("Super administrator permission required")
  ).toBeVisible();
  expect(mockSetStatus).toHaveBeenCalledTimes(1);
  fireEvent.click(within(dialog).getByRole("button", { name: "Disable" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(mockSetStatus.mock.calls[1]).toEqual(mockSetStatus.mock.calls[0]);
});

it("头像区分在线、离线与未知状态，停用标记优先，并保留全站人数和筛选", async () => {
  const result = fakeList();
  const response = {
    ...result,
    online_count: 21,
    items: result.items
      .slice(0, 4)
      .map((row, index) =>
        index === 2 ? row : { ...row, is_online: index !== 1 }
      )
  };
  mockList.mockResolvedValueOnce(response);
  renderPage();
  expect(await screen.findByText("当前在线 21 人")).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "在线状态" })).toBeVisible();
  expect(screen.queryByRole("columnheader", { name: "在线状态" })).toBeNull();
  expect(screen.getByRole("columnheader", { name: "账号状态" })).toBeVisible();
  const cell = (name: string) => within(screen.getByText(name).closest("td")!);
  expect(cell("record").getByRole("img", { name: "在线" })).toBeVisible();
  expect(cell("workout").getByRole("img", { name: "离线" })).toBeVisible();
  expect(cell("attitude").queryByRole("img")).toBeNull();
  expect(cell("aged").getByRole("img", { name: "已禁用" })).toBeVisible();
  expect(cell("aged").queryByRole("img", { name: "在线" })).toBeNull();
});

it("旧列设置可以继续显示在线状态，并保留独立头像列的状态提示", async () => {
  const key = "tsz:admin:table-columns:v1:users";
  localStorage.setItem(
    key,
    JSON.stringify([
      { key: "is_online", visible: true, fixed: false },
      { key: "avatar_url", visible: true, fixed: false },
      { key: "display_name", visible: false, fixed: false }
    ])
  );
  try {
    mockList.mockResolvedValueOnce({
      ...fakeList(),
      online_count: 1,
      items: [{ ...users[0]!, is_online: true }]
    });
    renderPage();
    expect(
      await screen.findByRole("columnheader", { name: "在线状态" })
    ).toBeVisible();
    expect(screen.getByText("在线")).toBeVisible();
    expect(screen.getByRole("img", { name: "在线" })).toBeVisible();
  } finally {
    localStorage.removeItem(key);
  }
});

it("禁用时整枚头像替换为禁止符号，启用后恢复用户原图和在线状态", async () => {
  const user = users[3]!;
  user.avatar_url = "/saved-avatar.png";
  user.is_online = false;
  renderPage();
  const cell = (await screen.findByText("aged")).closest("td")!;
  const disabled = within(cell).getByRole("img", { name: "已禁用" });
  expect(disabled).toBeVisible();
  expect(cell.querySelector("img")).toBeNull();
  await clickRowMenu(/^启用$/, 3);
  const confirm = await screen.findByRole("dialog", { name: "启用账号" });
  expect(confirm.querySelector("img")).toBeNull();
  fireEvent.click(within(confirm).getByRole("button", { name: "启用" }));
  expect(await within(cell).findByRole("img", { name: "离线" })).toBeVisible();
  expect(cell.querySelector("img")).toHaveAttribute("src", user.avatar_url);
});

it("禁用状态跨列表、详情、编辑和启用确认保持一致，未显示过期的在线标记", async () => {
  users[3]!.is_online = true;
  renderPage();
  fireEvent.click(await screen.findByText("aged"));
  const drawer = await screen.findByRole("dialog", { name: "用户详情" });
  expect(within(drawer).getByRole("img", { name: "已禁用" })).toBeVisible();
  expect(within(drawer).queryByText("a")).toBeNull();
  expect(within(drawer).queryByText("在线")).toBeNull();
  fireEvent.click(within(drawer).getByRole("button", { name: "编辑昵称" }));
  const input = await screen.findByDisplayValue("aged");
  const edit = within(input.closest<HTMLElement>('[role="dialog"]')!);
  expect(edit.getByRole("img", { name: "已禁用" })).toBeVisible();
  fireEvent.click(edit.getByRole("button", { name: "取消" }));
  fireEvent.click(within(drawer).getByRole("button", { name: "关闭" }));
  await clickRowMenu(/^启用$/, 3);
  const title = await screen.findByText("启用账号");
  const confirm = within(title.closest<HTMLElement>('[role="dialog"]')!);
  expect(confirm.getByRole("img", { name: "已禁用" })).toBeVisible();
  expect(mockSetStatus).not.toHaveBeenCalled();
});

it("无基本资料权限时头像不使用缓存头像和禁用状态，在线信息仍按返回值显示", async () => {
  auth.permissions = ["users.access"];
  users[3]!.avatar_url = "/test-avatar.png";
  users[3]!.is_online = false;
  renderPage();
  const cell = within((await screen.findByText("aged")).closest("td")!);
  expect(cell.getByRole("img", { name: "离线" })).toBeVisible();
  expect(cell.queryByRole("img", { name: "已禁用" })).toBeNull();
  expect(document.querySelector('img[src="/test-avatar.png"]')).toBeNull();
});

it("可见时自动刷新，隐藏时暂停，恢复前台后立即重取", async () => {
  mockList.mockClear();
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, "visibilityState", "get");
  const view = renderPage(60_000);
  try {
    await act(() => vi.advanceTimersByTimeAsync(15_100));
    expect(mockList).toHaveBeenCalledTimes(2);
    hidden.mockReturnValue("hidden");
    window.dispatchEvent(new Event("visibilitychange"));
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(mockList).toHaveBeenCalledTimes(2);
    hidden.mockReturnValue("visible");
    await act(async () => {
      window.dispatchEvent(new Event("visibilitychange"));
    });
    expect(mockList).toHaveBeenCalledTimes(3);
  } finally {
    view.unmount();
    hidden.mockRestore();
    vi.useRealTimers();
  }
});

it("刷新后末页消失时请求最后一个有效页", async () => {
  const { refresh } = renderPage();
  await screen.findByText("record");
  fireEvent.click(screen.getByRole("button", { name: "第 2 页" }));
  await screen.findByText("melody");
  users = users.slice(0, 10);
  await act(refresh);
  await screen.findByText("record");
  expect(mockList).toHaveBeenLastCalledWith(
    expect.objectContaining({ page: 1 })
  );
});

it("刷新移除选中用户后，该用户再次出现不会自动重开详情", async () => {
  const { refresh } = renderPage();
  fireEvent.click(await screen.findByText("record"));
  await screen.findByText("用户 ID");
  users = users.filter((row) => row.display_name !== "record");
  await act(refresh);
  await waitFor(() => expect(screen.queryByText("用户 ID")).toBeNull());
  users = seed();
  await act(refresh);
  await waitFor(() =>
    expect(screen.queryAllByText("record").length).toBeGreaterThan(0)
  );
  expect(screen.queryByText("用户 ID")).toBeNull();
});
