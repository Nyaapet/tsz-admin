import { StrictMode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App as FeedbackApp } from "@tsz/ui/admin/overlays";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { HomePage } from "./Home";
import { ProfileSettingsPage } from "./ProfileSettings";
import { ReviewsPage } from "./Reviews";
import { UsersPage } from "./Users";
import { WordCreatePage } from "./WordCreate";
import { WordsPage } from "./Words";
import { api, lookupIssues, usePermission } from "@/lib/auth";

const smokeProfile = vi.hoisted(() => ({
  id: "smoke-admin",
  phone: "13800138000",
  display_name: "测试超管",
  role: "super_admin" as const,
  permission_version: 1,
  catalog_version: "v1",
  permissions: ["words.access"],
  preferences: { dialect: "uk" as const }
}));

const dashboardOverview = vi.hoisted(() => ({
  generated_at: "2026-10-24T00:00:00Z",
  users: { total: 12335, today: 234, last_3_days: 25, last_7_days: 10 },
  tasks: { total: 231, completed: 78, today: 3, week: 25 },
  lexicon: { total: 233, today: 23, week: 55, month: 100 },
  coins: {
    circulation: "2313",
    today_net: "23",
    week_net: "-55",
    month_net: "100"
  },
  user_growth: [{ date: "2026-10-23", value: 10 }],
  coin_flow: [{ date: "2026-10-23", grant: "10", deduct: "2" }],
  learning_progress: { completed: 34, in_progress: 41, not_started: 25 },
  lexicon_creation: [{ week_start: "2026-10-19", value: 12 }]
}));

vi.mock("@/lib/env", () => ({
  env: {
    API_BASE_URL: "/api/v1",
    ADMIN_WORDS_MOCK: false
  }
}));

vi.mock("@/features/dictionary/word-creation/UnifiedCreateEntryStep", () => ({
  UnifiedCreateEntryStep: () => <div>unified-create-entry</div>
}));

// 智能词库页走真实数据层(React Query + api.words),烟雾测试只验渲染,
// 把请求端点 mock 成稳定响应,避免触网。
vi.mock("@/lib/auth", () => ({
  lookupIssues: {
    list: vi.fn().mockResolvedValue({
      items: [],
      pagination: { page: 1, page_size: 1, total: 0, total_pages: 0 }
    })
  },
  api: {
    aiLedger: {
      costOverview: vi.fn().mockResolvedValue({
        generated_at: "2026-10-28T04:00:00Z",
        timezone: "Asia/Shanghai",
        currency: "CNY",
        pricing_version: "fixture",
        pricing_valid_until: "2027-01-01",
        ...Object.fromEntries(
          ["total", "today", "week", "month"].map((key) => [
            key,
            {
              start: null,
              end: "2026-10-28T04:00:00Z",
              estimated_cost_cny: "0",
              total_calls: 0,
              priced_calls: 0,
              unknown_calls: 0
            }
          ])
        )
      })
    },
    teacherCertification: {
      list: vi.fn().mockResolvedValue({ items: [], total: 2 })
    },
    dashboard: {
      overview: vi.fn().mockResolvedValue(dashboardOverview)
    },
    words: {
      list: vi.fn().mockResolvedValue({
        words: [],
        page: { page: 1, page_size: 20, total: 0 }
      }),
      stats: vi.fn().mockResolvedValue({ total: 0, today: 0, month: 0 })
    },
    wordlists: {
      management: vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 }
      })
    },
    users: {
      list: vi.fn().mockResolvedValue({
        items: [],
        page: { page: 1, page_size: 20, total: 0 }
      })
    }
  },
  // 既要能当 hook 调（个人设置页取 profile.id），也要保留 getState/subscribe 静态用法。
  useAuthStore: Object.assign(
    (selector: (state: { profile: typeof smokeProfile }) => unknown) =>
      selector({ profile: smokeProfile }),
    {
      getState: () => ({ profile: smokeProfile }),
      subscribe: vi.fn(() => vi.fn())
    }
  ),
  // 用户管理页据 useIsSuperAdmin 决定写操作是否置灰；烟雾测试给个超管即可。
  usePermission: vi.fn(() => true),
  useIsSuperAdmin: () => true
}));

// 平台后台各模块页。烟雾测试保证：页面能正常渲染、关键内容正确，
// 守住「导入错误 / 渲染时抛错」这类回归；待其余模块功能落地后在此补充业务测试。
function renderHome() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("admin 页面烟雾测试", () => {
  it("审核空队列按已提交条件展示空状态，重置后恢复待审核条件并清空输入", async () => {
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ReviewsPage />
      </QueryClientProvider>
    );
    expect(await screen.findByText("暂无待审核词表")).toBeInTheDocument();
    const search = screen.getByLabelText("搜索词表");
    fireEvent.change(search, { target: { value: "missing-list" } });
    expect(screen.getByText("暂无待审核词表")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /搜\s*索/ }));
    expect(
      await screen.findByText("没有符合筛选条件的词表")
    ).toBeInTheDocument();
    expect(api.wordlists.management).toHaveBeenLastCalledWith(
      expect.objectContaining({
        q: "missing-list",
        review_state: "pending",
        page: 1
      }),
      expect.anything()
    );
    fireEvent.click(screen.getByText("重置筛选"));
    expect(await screen.findByText("暂无待审核词表")).toBeInTheDocument();
    expect(screen.getByLabelText("搜索词表")).toHaveValue("");
    expect(api.wordlists.management).toHaveBeenLastCalledWith(
      expect.objectContaining({ review_state: "pending", page: 1 }),
      expect.anything()
    );
    expect(screen.queryByText("共 0 条")).not.toBeInTheDocument();
  });
  it("首页呈现内容建设、真实待办和任务进度", async () => {
    renderHome();
    expect(screen.getByRole("heading", { name: "工作台" })).toBeInTheDocument();
    // 等待真实聚合数据返回后展示。
    for (const label of ["累计用户", "学习任务", "词库累计", "天生币流通"]) {
      expect(await screen.findByText(label)).toBeInTheDocument();
    }
    // 内容与运营分区。
    for (const title of ["词库建设", "待处理", "今日学习", "内容工作区"]) {
      expect(
        await screen.findByRole("heading", { name: title })
      ).toBeInTheDocument();
    }
    // 天生币收支卡不再保留无行为的「发放 / 扣除」，改为跳转流水。
    expect(screen.getByRole("link", { name: "查看流水" })).toHaveAttribute(
      "href",
      "/coins"
    );
    expect(
      screen.queryByRole("button", { name: "发放" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "扣除" })
    ).not.toBeInTheDocument();
    expect(api.dashboard.overview).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByRole("link", { name: /教师申请/ })
    ).toHaveTextContent("2");
    expect(api.teacherCertification.list).toHaveBeenCalledWith(1, 1, "pending");
    fireEvent.click(screen.getByRole("radio", { name: "数据" }));
    expect(screen.getByRole("table")).toHaveTextContent("2026-10-19");
    expect(screen.getByRole("table")).toHaveTextContent("12");
  });

  it("筛选无结果时保留待办范围控件并使用专用空态容器", async () => {
    renderHome();
    expect(await screen.findByText("待处理")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("radio", { name: /^分给我\s*0$/ }));

    const emptyText = await screen.findByText("暂无待处理事项");
    expect(
      screen.getByRole("radiogroup", { name: "待办范围" })
    ).toHaveAttribute("data-view", "mine");
    expect(emptyText.closest(".dashboard-queue-empty")).not.toBeNull();
    expect(screen.queryByText("暂无待办")).not.toBeInTheDocument();
  });

  it("大额天生币保留精确分组，净投放为正数时明确标识方向", async () => {
    vi.mocked(api.dashboard.overview).mockResolvedValueOnce({
      ...dashboardOverview,
      coins: {
        ...dashboardOverview.coins,
        circulation: "900719925474099312345",
        week_net: "1240"
      }
    });
    renderHome();
    const coins = (await screen.findByText("天生币流通")).closest(
      ".dashboard-kpi"
    )!;
    expect(coins).toHaveTextContent("900,719,925,474,099,312,345");
    expect(coins).toHaveTextContent("+1,240");
    expect(coins.querySelector("dd wbr")).not.toBeNull();
  });

  it("没有天生币查询权限时不渲染查看流水入口", async () => {
    vi.mocked(usePermission).mockReturnValueOnce(false);
    renderHome();
    expect(await screen.findByText("累计用户")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "查看流水" })
    ).not.toBeInTheDocument();
  });

  it("概览未返回就可进新版词库和个人草稿，费用首次展开才读取", async () => {
    vi.mocked(api.dashboard.overview).mockReturnValueOnce(
      new Promise<never>(() => {})
    );
    vi.mocked(api.aiLedger.costOverview).mockClear();
    renderHome();
    expect(screen.getByRole("link", { name: "管理词库" })).toHaveAttribute(
      "href",
      "/lexicon-next"
    );
    expect(screen.getByRole("link", { name: "我创建的草稿" })).toHaveAttribute(
      "href",
      "/lexicon-next?created_by=smoke-admin&status=draft"
    );
    expect(screen.getByRole("link", { name: "AI 词库工作台" })).toHaveAttribute(
      "href",
      "/lexicon-next/studio"
    );
    expect(await screen.findByText("2 项")).toBeInTheDocument();
    expect(api.aiLedger.costOverview).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("AI 用量与费用"));
    expect(
      await screen.findByRole("link", { name: "查看账本" })
    ).toHaveAttribute("href", "/ai-ledger");
  });

  it("首项沿用各自队列的筛选和总数，不展示申请人或内部标识", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });
    const first = {
      id: "private-issue-id",
      entry_id: "private-entry-id",
      category: "definition" as const,
      status: "verification" as const,
      revision: 1,
      report_count: 1,
      created_at: "2026-10-23T16:10:00Z",
      updated_at: "2026-10-23T16:10:00Z"
    };
    const page = { page: 1, page_size: 1, total: 3, total_pages: 3 };
    vi.mocked(lookupIssues.list)
      .mockResolvedValueOnce({
        items: [{ ...first, term: "bank", headword: "fallback" }],
        pagination: page
      })
      .mockResolvedValueOnce({
        items: [
          {
            ...first,
            term: null,
            headword: "record",
            category: "audio",
            status: "in_progress"
          }
        ],
        pagination: page
      })
      .mockResolvedValueOnce({
        items: [{ ...first, category: "example", status: "pending" }],
        pagination: page
      });
    vi.mocked(api.wordlists.management).mockResolvedValueOnce({
      items: [
        {
          wordlist: {
            id: "wordlist-id",
            owner_user_id: null,
            owner_name: "private-author",
            name: "小学英语 · 校园生活",
            state: "draft",
            revision: 2,
            item_count: 36,
            created_at: first.created_at,
            updated_at: first.updated_at
          },
          review_state: "pending",
          recommended: false,
          tip_amount: "0"
        }
      ],
      pagination: page
    });
    vi.mocked(api.teacherCertification.list).mockResolvedValueOnce({
      items: [
        {
          id: "private-application",
          user_id: "private-user",
          real_name: "private-name",
          contact: "private-contact",
          statement: "private-statement",
          status: "pending",
          submitted_at: "2024-04-01T16:18:00Z",
          reviewed_at: null,
          review_reason: null,
          revoked_at: null,
          revoke_reason: null
        }
      ],
      total: 1
    });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </QueryClientProvider>
    );
    await screen.findByText("13 项");
    const verify = screen.getByRole("link", { name: /待回查/ });
    expect(verify).toHaveTextContent("bank");
    expect(verify).toHaveTextContent("释义有误");
    expect(verify).not.toHaveTextContent("fallback");
    expect(verify).toHaveAttribute(
      "href",
      "/lexicon-next/lookup-issues?status=verification&mine=1"
    );
    expect(screen.getByRole("link", { name: /处理中/ })).toHaveTextContent(
      /record.*发音有误/
    );
    expect(screen.getByRole("link", { name: /待分流/ })).toHaveTextContent(
      "例句有误"
    );
    expect(screen.getByRole("link", { name: /词表审核/ })).toHaveTextContent(
      "小学英语 · 校园生活"
    );
    expect(screen.getByRole("link", { name: /教师申请/ })).toHaveTextContent(
      /2024.*4.*2.*00:18.*提交/
    );
    expect(document.body.innerHTML).not.toContain("private-");
    expect(
      JSON.stringify(client.getQueriesData({ queryKey: ["admin-dashboard"] }))
    ).not.toContain("private-");
  });

  it("刷新失败时撤掉过期首项并保留本行重试", async () => {
    const list = vi.mocked(api.teacherCertification.list);
    list.mockResolvedValueOnce({
      items: [
        {
          id: "1",
          user_id: "1",
          real_name: "测试",
          contact: "test",
          statement: "",
          status: "pending",
          submitted_at: "2024-04-01T16:18:00Z",
          reviewed_at: null,
          review_reason: null,
          revoked_at: null,
          revoke_reason: null
        }
      ],
      total: 1
    });
    renderHome();
    await screen.findByText(/00:18.*提交/);
    list.mockRejectedValueOnce(new Error("network"));
    fireEvent.click(screen.getByRole("button", { name: "刷新首页" }));
    await screen.findByRole("button", { name: /重试.*教师申请/ });
    expect(screen.queryByText(/00:18.*提交/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /教师申请/ })).toHaveTextContent(
      "—"
    );
  });

  it("按负责人和状态统计查词问题，切换范围同时更新数量和目标链接", async () => {
    const list = vi.mocked(lookupIssues.list);
    list.mockClear();
    for (const total of [2, 3, 8]) {
      list.mockResolvedValueOnce({
        items: [],
        pagination: { page: 1, page_size: 1, total, total_pages: total }
      });
    }
    renderHome();
    await screen.findByText("15 项");
    expect(list).toHaveBeenCalledWith({
      status: "verification",
      assignee_id: "smoke-admin",
      page: 1,
      page_size: 1
    });
    expect(list).toHaveBeenCalledWith({
      status: "in_progress",
      assignee_id: "smoke-admin",
      page: 1,
      page_size: 1
    });
    expect(list).toHaveBeenCalledWith({
      status: "pending",
      page: 1,
      page_size: 1
    });
    const all = screen.getByRole("radio", { name: /^全部\s*15$/ });
    const mine = screen.getByRole("radio", { name: /^分给我\s*5$/ });
    expect(mine).toBeVisible();
    expect(screen.getByRole("radio", { name: /^团队\s*10$/ })).toBeVisible();
    // Radix 在下一轮移焦并触发选中，等焦点到达后由 act 刷新路由状态。
    await act(async () => {
      all.focus();
      fireEvent.keyDown(all, { key: "ArrowRight" });
      await vi.waitUntil(() => document.activeElement === mine);
    });
    expect(screen.getByText("5 项")).toBeInTheDocument();
    expect(mine).toHaveFocus();
    expect(mine).toBeChecked();
    fireEvent.keyUp(mine, { key: "ArrowRight" });
    expect(screen.getByRole("link", { name: /待回查/ })).toHaveAttribute(
      "href",
      "/lexicon-next/lookup-issues?status=verification&mine=1"
    );
    expect(screen.getByRole("link", { name: /处理中/ })).toHaveAttribute(
      "href",
      "/lexicon-next/lookup-issues?status=in_progress&mine=1"
    );
    expect(
      screen.queryByRole("link", { name: /教师申请/ })
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /^团队\s*10$/ }));
    expect(screen.getByText("10 项")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /待分流/ })).toHaveAttribute(
      "href",
      "/lexicon-next/lookup-issues?status=pending"
    );
    expect(list).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole("button", { name: "刷新首页" }));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(6));
    expect(await screen.findByText("2 项")).toBeInTheDocument();
  });

  it("按筛选后的队列行数而非待办总数收紧布局，切换时保留统计视图", async () => {
    for (const total of [3, 4]) {
      vi.mocked(lookupIssues.list).mockResolvedValueOnce({
        items: [],
        pagination: { page: 1, page_size: 1, total, total_pages: total }
      });
    }
    renderHome();
    await screen.findByText("9 项");
    const work = screen.getByRole("region", { name: "运营与工作入口" });
    expect(work).not.toHaveAttribute("data-compact");
    fireEvent.click(screen.getByRole("radio", { name: "数据" }));
    for (const name of [/^分给我/, /^团队/]) {
      fireEvent.click(screen.getByRole("radio", { name }));
      expect(work).toHaveAttribute("data-compact");
    }
    fireEvent.click(screen.getByRole("radio", { name: /^全部/ }));
    expect(work).not.toHaveAttribute("data-compact");
    expect(screen.getByRole("table")).toHaveTextContent("2026-10-19");
    expect(screen.getByText("累计用户")).toBeVisible();
  });

  it("严格模式重复挂载时复用未完成且不支持取消的计数请求", async () => {
    vi.mocked(lookupIssues.list).mockClear();
    vi.mocked(api.teacherCertification.list).mockClear();
    render(
      <StrictMode>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter>
            <HomePage />
          </MemoryRouter>
        </QueryClientProvider>
      </StrictMode>
    );
    await screen.findByText("2 项");
    expect(lookupIssues.list).toHaveBeenCalledTimes(3);
    expect(api.teacherCertification.list).toHaveBeenCalledTimes(1);
  });

  it("从待办打开词表审核，重查缓存期内的空队列", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: 60000, retry: false } }
    });
    const open = (path: string) =>
      render(
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/reviews" element={<ReviewsPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      );
    const first = open("/reviews");
    await screen.findByText("暂无待审核词表");
    first.unmount();
    const management = vi.mocked(api.wordlists.management);
    management.mockResolvedValueOnce({
      items: [],
      pagination: { page: 1, page_size: 1, total: 1, total_pages: 1 }
    });
    open("/");
    await screen.findByText("3 项");
    management.mockClear();
    fireEvent.click(screen.getByRole("link", { name: /词表审核/ }));
    await waitFor(() =>
      expect(management).toHaveBeenCalledWith(
        {
          page: 1,
          page_size: 20,
          review_state: "pending",
          include_stats: true
        },
        expect.anything()
      )
    );
  });

  it("所有授权队列均为零时在日期后提示暂无待办，刷新出待办后撤掉提示", async () => {
    vi.mocked(api.teacherCertification.list).mockResolvedValueOnce({
      items: [],
      total: 0
    });
    renderHome();
    const header = screen.getByRole("banner");
    expect(screen.queryByText("暂无待办")).not.toBeInTheDocument();
    expect(await within(header).findByRole("status")).toHaveTextContent(
      "暂无待办"
    );
    expect(header).toHaveTextContent(/10月24日.*暂无待办/);
    expect(screen.queryByText("暂无待处理事项")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "我创建的草稿" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "刷新首页" }));
    expect(
      await screen.findByRole("link", { name: /教师申请/ })
    ).toHaveTextContent("2");
    expect(screen.queryByText("暂无待办")).not.toBeInTheDocument();
  });

  it("概览尚未返回且没有工作入口时，页头仍独立显示已确认的待办状态", async () => {
    const { role, permissions } = smokeProfile;
    smokeProfile.role = "admin" as never;
    smokeProfile.permissions = ["teacherapply.access", "teacherapply.review"];
    vi.mocked(api.dashboard.overview).mockReturnValueOnce(
      new Promise<never>(() => {})
    );
    vi.mocked(api.teacherCertification.list).mockResolvedValueOnce({
      items: [],
      total: 0
    });
    try {
      renderHome();
      const header = screen.getByRole("banner");
      expect(await within(header).findByText("暂无待办")).toBeVisible();
      expect(
        screen.queryByRole("region", { name: "运营与工作入口" })
      ).not.toBeInTheDocument();
    } finally {
      Object.assign(smokeProfile, { role, permissions });
    }
  });

  it("单项失败保留其他队列，不误报合计，支持单独重试", async () => {
    vi.mocked(api.wordlists.management).mockRejectedValueOnce(
      new Error("network")
    );
    vi.mocked(api.teacherCertification.list).mockClear();
    renderHome();
    const retry = await screen.findByRole("button", { name: /重试.*词表审核/ });
    expect(screen.queryByText("暂无待办")).not.toBeInTheDocument();
    expect(screen.queryByText("暂无待处理事项")).not.toBeInTheDocument();
    expect(screen.queryByText("2 项")).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^全部\s*—$/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /^团队\s*—$/ })).toBeVisible();
    expect(screen.getByRole("radio", { name: /^分给我\s*0$/ })).toBeVisible();
    expect(screen.getByRole("link", { name: /词表审核/ })).toHaveTextContent(
      "—"
    );
    expect(screen.getByRole("link", { name: /教师申请/ })).toHaveTextContent(
      "2"
    );
    fireEvent.click(retry);
    expect(await screen.findByText("2 项")).toBeInTheDocument();
    expect(api.teacherCertification.list).toHaveBeenCalledTimes(1);
  });

  it("仅有访问权限时只给查看入口，不请求待办或显示创建与编辑入口", async () => {
    const { role, permissions } = smokeProfile;
    smokeProfile.role = "admin" as never;
    smokeProfile.permissions = [
      "teacherapply.access",
      "wordlists.access",
      "words.access"
    ];
    vi.mocked(api.teacherCertification.list).mockClear();
    vi.mocked(api.wordlists.management).mockClear();
    vi.mocked(lookupIssues.list).mockClear();
    try {
      renderHome();
      await screen.findByText("累计用户");
      expect(screen.queryByText("暂无待办")).not.toBeInTheDocument();
      expect(api.teacherCertification.list).not.toHaveBeenCalled();
      expect(api.wordlists.management).not.toHaveBeenCalled();
      expect(lookupIssues.list).not.toHaveBeenCalled();
      expect(
        screen.queryByRole("heading", { name: "待处理" })
      ).not.toBeInTheDocument();
      for (const path of [
        "/reviews",
        "/teacher-applications",
        "/lexicon-next/lookup-issues"
      ]) {
        expect(
          document.querySelector(`.dashboard a[href="${path}"]`)
        ).toBeVisible();
      }
      expect(
        screen.queryByRole("link", {
          name: /创建词条|AI 词库工作台|我创建的草稿/
        })
      ).not.toBeInTheDocument();
    } finally {
      Object.assign(smokeProfile, { role, permissions });
    }
  });

  it("进度环使用今日任务而非累计任务，焦点和悬停可查看分项并恢复总数", async () => {
    renderHome();
    const summary = await screen.findByRole("status", { name: "学习进度" });
    expect(summary).toHaveTextContent(/100.*任务总数/);
    const completed = screen.getByText("已完成一轮").closest("li")!;
    expect(completed).toHaveTextContent("34%");
    fireEvent.focus(completed);
    expect(summary).toHaveTextContent(/34.*已完成一轮/);
    fireEvent.blur(completed);
    expect(summary).toHaveTextContent(/100.*任务总数/);
    const ongoing = screen.getByText("进行中").closest("li")!;
    fireEvent.pointerEnter(ongoing);
    expect(summary).toHaveTextContent(/41.*进行中/);
    fireEvent.pointerLeave(ongoing);
    expect(summary).toHaveTextContent(/100.*任务总数/);
  });

  it("极小的非零进度不显示成零或全部完成", async () => {
    vi.mocked(api.dashboard.overview).mockResolvedValueOnce({
      ...dashboardOverview,
      learning_progress: { completed: 99999, in_progress: 1, not_started: 0 }
    });
    renderHome();
    await screen.findByRole("status", { name: "学习进度" });
    expect(screen.getByText("已完成一轮").closest("li")).toHaveTextContent(
      ">99.9%"
    );
    expect(screen.getByText("进行中").closest("li")).toHaveTextContent("<0.1%");
    expect(screen.getByText("未开始").closest("li")).toHaveTextContent("0%");
  });

  it("仅一类任务时保留零值图例，进度比例不丢失", async () => {
    vi.mocked(api.dashboard.overview).mockResolvedValueOnce({
      ...dashboardOverview,
      learning_progress: { completed: 0, in_progress: 0, not_started: 37 }
    });
    renderHome();
    const summary = await screen.findByRole("status", { name: "学习进度" });
    expect(summary).toHaveTextContent(/37.*任务总数/);
    expect(screen.getByText("未开始").closest("li")).toHaveTextContent("100%");
    expect(screen.getByText("已完成一轮").closest("li")).toHaveTextContent(
      "0%"
    );
  });

  it("学习进度全为零时展示空状态", async () => {
    vi.mocked(api.dashboard.overview).mockResolvedValueOnce({
      ...dashboardOverview,
      learning_progress: { completed: 0, in_progress: 0, not_started: 0 }
    });
    renderHome();
    expect(await screen.findByText("暂无学习数据")).toBeInTheDocument();
  });

  it("首页加载中展示骨架屏，不提前渲染 KPI", () => {
    vi.mocked(api.dashboard.overview).mockReturnValueOnce(
      new Promise<never>(() => {})
    );
    const { container } = renderHome();
    expect(screen.getByRole("heading", { name: "工作台" })).toBeInTheDocument();
    expect(container.querySelector(".ui-skeleton")).not.toBeNull();
    expect(screen.queryByText("累计用户")).not.toBeInTheDocument();
  });

  it("首页加载失败时展示可重试错误，点击重试后恢复", async () => {
    vi.mocked(api.dashboard.overview)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(dashboardOverview);
    renderHome();
    expect(await screen.findByText("平台概览加载失败")).toBeInTheDocument();
    expect(screen.queryByText("累计用户")).not.toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: /教师申请/ })
    ).toHaveAttribute("href", "/teacher-applications");
    expect(screen.getByRole("link", { name: "管理词库" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /重\s*试/ }));
    expect(await screen.findByText("累计用户")).toBeInTheDocument();
    expect(screen.queryByText("平台概览加载失败")).not.toBeInTheDocument();
  });

  it.each([[ReviewsPage, "词表审核"]] as const)(
    "%o 显示可识别的页面主标题 %s",
    (Page, title) => {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <Page />
        </QueryClientProvider>
      );
      expect(
        screen.getByRole("heading", { name: title, level: 1 })
      ).toBeInTheDocument();
    }
  );

  it("用户管理页渲染搜索行、角色 tab 与表格列", () => {
    // 已接真实数据层（React Query + api.users.list，此处返回空列表），需 antd App context 与路由。
    // 用文本查询而非 getByRole：表格每行含多个操作按钮，getByRole 会极慢。
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <FeedbackApp>
            <UsersPage />
          </FeedbackApp>
        </QueryClientProvider>
      </MemoryRouter>
    );
    // 搜索行与角色 tab。
    expect(screen.getByText("关键词")).toBeInTheDocument();
    for (const tab of ["全部", "老师", "学生"]) {
      expect(screen.getByText(tab)).toBeInTheDocument();
    }
    // 列表请求仍在进行时只验证页面骨架。真实列在数据返回后由 AdminTable 渲染。
    expect(
      screen.getByRole("heading", { name: "用户管理" })
    ).toBeInTheDocument();
  });

  it("智能词库真实模式开放 V2 短语与批量归档，隐藏物理删除", () => {
    // 依赖 antd App context（App.useApp）与路由（列表用 useNavigate 跳创建页）。
    // 用基于文本的查询而非 getByRole：表格有上百个按钮，getByRole 会逐个计算
    // 可访问名（jsdom 下大量 getComputedStyle）导致极慢。
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <FeedbackApp>
            <WordsPage />
            <LocationProbe />
          </FeedbackApp>
        </QueryClientProvider>
      </MemoryRouter>
    );
    expect(screen.getByText("创建词条")).toBeInTheDocument();
    expect(screen.queryByText("创建单词")).toBeNull();
    expect(screen.queryByText("创建短语")).toBeNull();
    expect(screen.getByText("移入垃圾桶")).toBeInTheDocument();
    expect(screen.queryByText(/^删除/)).toBeNull();
    // 面包屑末级为「智能词库」。
    expect(screen.getAllByText("智能词库V1").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText("创建词条"));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/lexicon-next/new"
    );
  });

  it("个人设置页保留改密入口，不再显示全局英美偏好", () => {
    // 依赖路由与 antd App context。
    render(
      <MemoryRouter>
        <FeedbackApp>
          <ProfileSettingsPage />
          <LocationProbe />
        </FeedbackApp>
      </MemoryRouter>
    );
    expect(
      screen.getByRole("heading", { name: "个人设置" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "英语偏好" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "修改密码" }));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/change-password"
    );
  });

  it("创建页挂载统一创建入口", () => {
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <WordCreatePage />
        </QueryClientProvider>
      </MemoryRouter>
    );
    expect(screen.getByText("unified-create-entry")).toBeInTheDocument();
  });
});

function LocationProbe() {
  const location = useLocation();
  return (
    <span data-testid="location">
      {location.pathname}
      {location.search}
    </span>
  );
}
