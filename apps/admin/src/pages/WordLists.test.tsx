import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { JSDOM, VirtualConsole } from "jsdom";
import { resourceRecoveryScript } from "@tsz/shared/recovery";
import type { AdminWordlist } from "@tsz/types";
import { browserQueryDefaults } from "@tsz/shared";
import { WordListsPage } from "./WordLists";
import { ReviewsPage } from "./Reviews";
import { WordlistEntryView } from "../features/wordlists/WordlistItems";
const permissions = vi.hoisted(() => ({
  allowed: true,
  access: true,
  onlyRecommend: false
}));
vi.mock("@/lib/auth", () => ({
  usePermission: (key: string) =>
    key === "wordlists.access"
      ? permissions.access
      : permissions.onlyRecommend
        ? key === "wordlists.recommend"
        : permissions.allowed,
  useAuthStore: (selector: (s: unknown) => unknown) =>
    selector({ profile: { id: "admin", permission_version: 1 } }),
  api: {
    wordlists: {
      management: vi.fn(),
      reviews: vi.fn(),
      items: vi.fn(),
      currentItems: vi.fn(),
      decision: vi.fn(),
      visibility: vi.fn(),
      recommend: vi.fn(),
      deleteImpact: vi.fn(),
      delete: vi.fn(),
      customAudio: vi.fn().mockResolvedValue({ items: [] }),
      reviewCustomAudio: vi.fn().mockResolvedValue({ items: [] }),
      customAudioUrl: vi.fn(),
      reviewCustomAudioUrl: vi.fn()
    }
  }
}));
import { api } from "@/lib/auth";
const pagination = { page: 1, page_size: 20, total: 1, total_pages: 1 };
const row: AdminWordlist = {
  wordlist: {
    id: "list",
    owner_user_id: "author",
    owner_name: "作者",
    name: "待审词表",
    state: "draft",
    revision: 4,
    item_count: 1,
    created_at: "2026-10-12T00:00:00Z",
    updated_at: "2026-10-12T00:00:00Z"
  },
  review_state: "pending",
  recommended: false,
  tip_amount: "5"
};
function mount(page = <WordListsPage />, client?: QueryClient) {
  return render(
    <MemoryRouter>
      <QueryClientProvider
        client={
          client ??
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <FeedbackApp>{page}</FeedbackApp>
      </QueryClientProvider>
    </MemoryRouter>
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  permissions.allowed = true;
  permissions.access = true;
  vi.mocked(api.wordlists.management).mockResolvedValue({
    items: [row],
    pagination
  });
  vi.mocked(api.wordlists.deleteImpact).mockResolvedValue({
    active_run_count: 2,
    active_task_count: 1,
    affected_user_count: 1,
    blocked_task_count: 1
  });
  vi.mocked(api.wordlists.currentItems).mockResolvedValue({
    items: [],
    revision: 4,
    pagination
  });
  vi.mocked(api.wordlists.items).mockResolvedValue({
    items: [{ entry_id: "entry", position: 0, entry: null }],
    revision: 2,
    pagination
  });
  vi.mocked(api.wordlists.reviews).mockResolvedValue({
    withdraw_reason: null,
    items: [
      {
        id: "request",
        wordlist_id: "list",
        name: "提交名称",
        submitted_revision: 2,
        state: "pending",
        reason: null,
        created_at: "",
        decided_at: null
      }
    ]
  });
});
it("关键词初始为空，清空后可继续输入且不会切换受控状态或自行提交", async () => {
  const errors = vi.spyOn(console, "error");
  onTestFinished(() => {
    errors.mockRestore();
  });
  mount();
  await screen.findByText("待审词表");
  const input = screen.getByLabelText("搜索词表");
  fireEvent.change(input, { target: { value: "第一个词表" } });
  fireEvent.click(screen.getByRole("button", { name: "清除" }));
  expect(input).toHaveValue("");
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: "第二个词表" } });
  expect(input).toHaveValue("第二个词表");
  expect(api.wordlists.management).toHaveBeenCalledTimes(1);
  expect(errors.mock.calls.flat().map(String).join(" ")).not.toMatch(
    /uncontrolled input|controlled input to be uncontrolled/
  );
});
it.each([WordListsPage, ReviewsPage])(
  "%s 的列表搜索不会拦住版本更新",
  async (Page) => {
    mount(<Page />);
    const search = await screen.findByLabelText("搜索词表");
    const dom = new JSDOM("<html><body></body></html>", {
      url: "https://example.test/wordlists",
      runScripts: "outside-only",
      virtualConsole: new VirtualConsole()
    });
    const { window } = dom;
    try {
      window.fetch = vi.fn(async () => Response.json({ release_id: "new" }));
      window.confirm = vi.fn(() => false);
      const field = window.document.importNode(
        search as HTMLInputElement,
        true
      );
      window.document.body.append(field);
      window.eval(
        resourceRecoveryScript("old", ["/assets/"], {
          protection: "registered"
        })
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
      window.dispatchEvent(new window.Event("tsz:app-ready"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      field.value = "centre";
      field.dispatchEvent(new window.Event("input", { bubbles: true }));
      const update = window.document.querySelector<HTMLButtonElement>(
        ".tsz-recovery-action"
      );
      expect(update).not.toBeNull();
      update!.click();
      expect(window.confirm).not.toHaveBeenCalled();
    } finally {
      window.close();
    }
  }
);

it("词表详情与审核中的释义保留 ExtraBold 用途", () => {
  mount(
    <WordlistEntryView
      entry={{
        entry_id: "entry",
        publication_id: "publication",
        label: "read",
        kind: "word",
        pos: [
          {
            pos_id: "verb",
            pos: "verb",
            grammar_structures: [],
            meanings: [
              {
                id: "meaning",
                sub_pos: "verb",
                level: "A1",
                definitions: [
                  {
                    id: "definition",
                    definition_mode: "en_definition",
                    level: "A1",
                    grammar_structure_id: null,
                    texts: [
                      {
                        dialect: "common",
                        content: {
                          version: 2,
                          text: "read a book",
                          annotations: [
                            { type: "bold", start: 0, end: 4 },
                            { type: "italic", start: 0, end: 4 }
                          ]
                        }
                      }
                    ]
                  }
                ]
              }
            ]
          }
        ]
      }}
    />
  );
  expect(screen.getByTestId("voice-rich-text-readonly")).toHaveAttribute(
    "data-text-role",
    "definition"
  );
  expect(
    document.querySelector(".tsz-ve-bold .tsz-ve-italic")
  ).toHaveTextContent("read");
});

it.each([
  [true, "1含自定义词"],
  [false, "1"],
  [undefined, "1自定义词 —"]
] as const)(
  "management renders custom-word presence %s as %s",
  async (value, label) => {
    vi.mocked(api.wordlists.management).mockResolvedValue({
      items: [{ ...row, has_custom_words: value }],
      pagination
    });
    mount();
    const cells = (await screen.findByText(row.wordlist.name))
      .closest("tr")!
      .querySelectorAll("td");
    expect(cells[2]?.textContent).toBe(label);
    expect(api.wordlists.management).toHaveBeenCalledWith(
      expect.objectContaining({ include_stats: true }),
      expect.objectContaining({ signal: expect.anything() })
    );
    expect(api.wordlists.currentItems).not.toHaveBeenCalled();
    expect(api.wordlists.items).not.toHaveBeenCalled();
    expect(api.wordlists.reviews).not.toHaveBeenCalled();
  }
);
it.each([
  [0, 0, "0", "0"],
  [12, 7, "12", "7"],
  [undefined, undefined, "—", "—"]
] as const)(
  "management renders interaction counts %s/%s without an undefined question count",
  async (likes, favorites, likeLabel, favoriteLabel) => {
    vi.mocked(api.wordlists.management).mockResolvedValue({
      items: [{ ...row, like_count: likes, favorite_count: favorites }],
      pagination
    });
    mount();
    const cells = (await screen.findByText(row.wordlist.name))
      .closest("tr")!
      .querySelectorAll("td");
    expect(screen.queryAllByText("题量")).toHaveLength(0);
    expect(cells[3]).toHaveTextContent(likeLabel);
    expect(cells[4]).toHaveTextContent(favoriteLabel);
    expect(api.wordlists.currentItems).not.toHaveBeenCalled();
    expect(api.wordlists.items).not.toHaveBeenCalled();
  }
);
it("management statistics do not reuse a fresh review-page cache", async () => {
  const client = new QueryClient({
    defaultOptions: {
      queries: { ...browserQueryDefaults.queries, retry: false }
    }
  });
  const enriched = {
    ...row,
    has_custom_words: true,
    like_count: 2,
    favorite_count: 1
  };
  vi.mocked(api.wordlists.management).mockImplementation(async (query) => ({
    items: [query?.include_stats ? enriched : row],
    pagination
  }));
  const reviews = mount(<ReviewsPage />, client);
  await screen.findByText(row.wordlist.name);
  expect(api.wordlists.management).toHaveBeenCalledTimes(1);
  reviews.unmount();
  const management = mount(<WordListsPage />, client);
  await screen.findByText(row.wordlist.name);
  fireEvent.mouseDown(screen.getByLabelText("审核状态"));
  fireEvent.click(await screen.findByTitle("待审核"));
  fireEvent.click(screen.getByRole("button", { name: /搜\s*索/ }));
  await waitFor(() =>
    expect(api.wordlists.management).toHaveBeenCalledWith(
      expect.objectContaining({ review_state: "pending", include_stats: true }),
      expect.anything()
    )
  );
  const cells = (await screen.findByText(row.wordlist.name))
    .closest("tr")!
    .querySelectorAll("td");
  expect(cells[2]).toHaveTextContent("含自定义词");
  expect(cells[3]).toHaveTextContent("2");
  expect(cells[4]).toHaveTextContent("1");
  expect(api.wordlists.management).toHaveBeenCalledTimes(3);
  management.unmount();
  mount(<ReviewsPage />, client);
  await screen.findByText(row.wordlist.name);
  expect(api.wordlists.management).toHaveBeenCalledTimes(3);
});
it("management shows one row per review without loading word details or decision controls", async () => {
  vi.mocked(api.wordlists.deleteImpact).mockResolvedValue({
    active_run_count: 2,
    active_task_count: 1,
    affected_user_count: 1,
    blocked_task_count: 1
  });
  vi.mocked(api.wordlists.currentItems).mockResolvedValue({
    items: [
      {
        entry_id: "entry",
        position: 0,
        entry: null,
        author_note: "当前词表注释"
      }
    ],
    revision: 4,
    pagination
  });
  vi.mocked(api.wordlists.items).mockResolvedValue({
    items: [
      {
        entry_id: "entry",
        position: 0,
        entry: null,
        author_note: "提交时冻结的注释"
      }
    ],
    revision: 2,
    pagination
  });
  vi.mocked(api.wordlists.reviews).mockResolvedValue({
    withdraw_reason: null,
    items: [
      {
        id: "request",
        wordlist_id: "list",
        name: "提交名称",
        submitted_revision: 2,
        state: "pending",
        reason: null,
        created_at: "2026-10-12T00:00:00Z",
        decided_at: null
      },
      {
        id: "previous",
        wordlist_id: "list",
        name: "旧申请名称",
        reviewer_id: "reviewer",
        reviewer_name: "审核老师",
        submitted_revision: 1,
        state: "rejected",
        reason: "内容不完整",
        created_at: "2026-10-11T00:00:00Z",
        decided_at: "2026-10-11T01:00:00Z"
      }
    ]
  });
  mount();
  fireEvent.click(await screen.findByText(/^查\s*看$/));
  expect(await screen.findByText("当前词表注释")).toBeVisible();
  fireEvent.click(await screen.findByText("审核记录"));
  expect(await screen.findByText("提交名称")).toBeVisible();
  expect(screen.getByText("已驳回")).toBeVisible();
  expect(screen.getByText("提交名称").closest("article")).toHaveTextContent(
    "待审核"
  );
  expect(screen.getByText("旧申请名称").closest("article")).toHaveTextContent(
    "内容不完整"
  );
  expect(screen.getByText("旧申请名称").closest("article")).toHaveTextContent(
    "审核老师"
  );
  expect(screen.queryByText("提交时冻结的注释")).not.toBeInTheDocument();
  expect(api.wordlists.items).not.toHaveBeenCalled();
  expect(screen.queryByText(/第\s*\d+\s*版/)).not.toBeInTheDocument();
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  expect(screen.queryByText("当前词表注释")).not.toBeInTheDocument();

  expect(screen.queryByText("通过并公开")).not.toBeInTheDocument();
  expect(screen.queryByText("驳回")).not.toBeInTheDocument();
  expect(api.wordlists.decision).not.toHaveBeenCalled();
});
it("review approval uses the submitted snapshot revision instead of the current revision", async () => {
  vi.mocked(api.wordlists.items).mockResolvedValue({
    items: [
      {
        entry_id: "entry",
        position: 0,
        entry: null,
        author_note: "提交时冻结的注释"
      }
    ],
    revision: 2,
    pagination
  });
  mount(<ReviewsPage />);
  fireEvent.click(await screen.findByText(/^审\s*核$/));
  expect(await screen.findByText("提交时冻结的注释")).toBeVisible();
  expect(api.wordlists.currentItems).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText("通过并公开"));
  fireEvent.click(
    within(decisionDialog("通过审核并公开词表？")).getByText("通过并公开")
  );
  await waitFor(() =>
    expect(api.wordlists.decision).toHaveBeenCalledWith("list", "request", {
      expected_revision: 2,
      approve: true,
      reason: null
    })
  );
  expect(vi.mocked(api.wordlists.management).mock.calls.length).toBeGreaterThan(
    1
  );
});
async function showActions(name = row.wordlist.name) {
  const more = await screen.findByRole("button", {
    name: "更多操作 · " + name
  });
  fireEvent.mouseEnter(more);
  await screen.findByRole("menu");
  return more;
}
async function requestDelete(name = row.wordlist.name) {
  await showActions(name);
  fireEvent.click(screen.getByRole("menuitem", { name: "删除词表" }));
}
it("更多只由悬停或键盘展开，离开与 Esc 收起，取消后回焦原行", async () => {
  mount();
  const more = await screen.findByRole("button", {
    name: "更多操作 · 待审词表"
  });
  fireEvent.click(more);
  expect(screen.queryByRole("menu")).toBeNull();
  await showActions();
  expect(screen.queryByRole("menuitem", { name: "设为公开" })).toBeNull();
  fireEvent.mouseLeave(more);
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  more.focus();
  fireEvent.keyDown(more, { key: "ArrowDown" });
  const action = await screen.findByRole("menuitem", { name: "删除词表" });
  fireEvent.keyDown(action, { key: "Escape" });
  expect(more).toHaveFocus();
  expect(screen.queryByRole("menu")).toBeNull();
  fireEvent.keyDown(more, { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "删除词表" }));
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "取消"
    })
  );
  await waitFor(() => expect(more).toHaveFocus());
  expect(screen.queryByRole("menu")).toBeNull();
  expect(api.wordlists.delete).not.toHaveBeenCalled();
});
it("快速跨行后只操作当前行，取消的影响请求不能覆盖新结果", async () => {
  const second = {
    ...row,
    wordlist: {
      ...row.wordlist,
      id: "second",
      name: "第二个词表",
      owner_user_id: null
    }
  };
  vi.mocked(api.wordlists.management).mockResolvedValue({
    items: [row, second],
    pagination: { ...pagination, total: 2 }
  });
  vi.mocked(api.wordlists.deleteImpact).mockReturnValueOnce(
    new Promise(() => {})
  );
  mount();
  await requestDelete();
  const old = vi.mocked(api.wordlists.deleteImpact).mock.calls[0]![1]?.signal;
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  expect(old?.aborted).toBe(true);
  const first = await showActions();
  fireEvent.mouseLeave(first);
  await showActions(second.wordlist.name);
  await screen.findByRole("menuitem", { name: "设为公开" });
  fireEvent.click(screen.getByRole("menuitem", { name: "删除词表" }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("第二个词表");
  await screen.findByText(/私密词表不保留/);
  expect(vi.mocked(api.wordlists.deleteImpact).mock.lastCall?.[0]).toBe(
    "second"
  );
});
it("删除影响可重试，无关联时明确提示，提交中禁止重复操作和退出", async () => {
  vi.mocked(api.wordlists.deleteImpact)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({
      active_run_count: 0,
      active_task_count: 0,
      affected_user_count: 0,
      blocked_task_count: 0
    });
  vi.mocked(api.wordlists.delete).mockReturnValueOnce(new Promise(() => {}));
  mount();
  await requestDelete();
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(await within(dialog).findByRole("button", { name: "重试" }));
  await within(dialog).findByText(/没有进行中的轮次/);
  const ok = within(dialog).getByRole("button", { name: "删除词表" });
  fireEvent.click(ok);
  expect(ok).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "取消" })).toBeDisabled();
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(dialog).toBeVisible();
  expect(api.wordlists.delete).toHaveBeenCalledTimes(1);
});
it("user private lists have no creation, edit or direct publication controls", async () => {
  mount();
  expect(await screen.findByLabelText("推荐 待审词表")).toBeDisabled();
  await showActions();
  for (const text of ["创建词表", "编 辑", "设为公开"]) {
    expect(screen.queryByText(text)).not.toBeInTheDocument();
  }
});
it("published user lists can be hidden without changing review semantics", async () => {
  vi.mocked(api.wordlists.management).mockResolvedValue({
    items: [{ ...row, wordlist: { ...row.wordlist, state: "published" } }],
    pagination
  });
  mount();
  await showActions();
  fireEvent.click(screen.getByRole("menuitem", { name: "设为私密" }));
  expect(await screen.findByText(/审核状态保持不变/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "设为私密" }));
  await waitFor(() =>
    expect(api.wordlists.visibility).toHaveBeenCalledWith("list", {
      expected_revision: 4,
      public: false
    })
  );
});
it("search commits filters and reset requests page one without stale query", async () => {
  mount();
  await screen.findByText("待审词表");
  fireEvent.change(screen.getByLabelText("搜索词表"), {
    target: { value: "作者" }
  });
  fireEvent.click(screen.getByRole("button", { name: /搜\s*索/ }));
  await waitFor(() =>
    expect(api.wordlists.management).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: "作者", page: 1 }),
      expect.anything()
    )
  );
  fireEvent.click(screen.getByRole("button", { name: /重\s*置$/ }));
  await waitFor(() =>
    expect(screen.getByLabelText("搜索词表")).toHaveValue("")
  );
  expect(api.wordlists.management).toHaveBeenLastCalledWith(
    { page: 1, page_size: 20, include_stats: true },
    expect.anything()
  );
});
it("read-only administrators cannot create, edit, publish, recommend or delete", async () => {
  permissions.allowed = false;
  mount();
  await screen.findByText("待审词表");
  expect(screen.getByLabelText("更多操作 · 待审词表")).toBeDisabled();
  expect(screen.getByLabelText("推荐 待审词表")).toBeDisabled();
});
it("failed mutation reports unconfirmed state and refetches", async () => {
  vi.mocked(api.wordlists.delete).mockRejectedValue(new Error("offline"));
  mount();
  await requestDelete();
  const dialog = await screen.findByRole("dialog");
  expect(
    await within(dialog).findByText(/私密词表不保留进行中的轮次/)
  ).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "删除词表" }));
  expect(await screen.findByText(/操作失败或结果未确认/)).toBeInTheDocument();
  expect(api.wordlists.delete).toHaveBeenCalledWith("list", {
    expected_revision: 4
  });
  expect(vi.mocked(api.wordlists.management).mock.calls.length).toBeGreaterThan(
    1
  );
});

it("delete preview explains in-flight and blocked task impact", async () => {
  vi.mocked(api.wordlists.management).mockResolvedValue({
    items: [{ ...row, wordlist: { ...row.wordlist, state: "published" } }],
    pagination
  });
  mount();
  await requestDelete();
  const dialog = await screen.findByRole("dialog");
  expect(
    (await within(dialog).findByText("进行中轮次")).parentElement
  ).toHaveTextContent("2");
  expect(
    within(dialog).getByText(/1 个引用该词表但没有可继续轮次的任务/)
  ).toBeInTheDocument();
  expect(api.wordlists.deleteImpact).toHaveBeenCalledWith(
    "list",
    expect.objectContaining({ signal: expect.anything() })
  );
});

it("non-public delete does not promise grace", async () => {
  mount();
  await requestDelete();
  const dialog = await screen.findByRole("dialog");
  expect(
    await within(dialog).findByText(/私密词表不保留进行中的轮次/)
  ).toBeInTheDocument();
  expect(
    within(dialog).queryByText(/可在删除后继续完成/)
  ).not.toBeInTheDocument();
});

it("impact loading can be cancelled", async () => {
  vi.mocked(api.wordlists.deleteImpact).mockReturnValue(new Promise(() => {}));
  mount();
  await requestDelete();
  const dialog = await screen.findByRole("dialog");
  expect(
    within(dialog).getByRole("button", { name: "删除词表" })
  ).toBeDisabled();
  fireEvent.click(within(dialog).getByRole("button", { name: /取\s*消/ }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  );
});

it("delete impact failure is visible and does not strand the confirmation", async () => {
  vi.mocked(api.wordlists.deleteImpact).mockRejectedValue(new Error("offline"));
  mount();
  await requestDelete();
  const dialog = await screen.findByRole("dialog");
  expect(
    await within(dialog).findByText(/任务影响读取失败/)
  ).toBeInTheDocument();
  expect(
    within(dialog).getByRole("button", { name: "删除词表" })
  ).toBeEnabled();
});

it("review queue defaults to pending and filters on the server", async () => {
  const scrollIntoView = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  onTestFinished(() => {
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
  });
  mount(<ReviewsPage />);
  await screen.findByText("待审词表");
  expect(api.wordlists.management).toHaveBeenLastCalledWith(
    { page: 1, page_size: 20, include_stats: true, review_state: "pending" },
    expect.anything()
  );
  const status = screen.getByRole("radiogroup", { name: "审核状态" });
  const pending = within(status).getByRole("radio", { name: "待审核" });
  pending.focus();
  fireEvent.keyDown(pending, { key: "ArrowRight" });
  await waitFor(() =>
    expect(within(status).getByRole("radio", { name: "已通过" })).toBeChecked()
  );
  expect(screen.getByText(/筛选条件已修改/)).toBeVisible();
  expect(api.wordlists.management).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: /搜\s*索/ }));
  await waitFor(() =>
    expect(api.wordlists.management).toHaveBeenLastCalledWith(
      expect.objectContaining({ review_state: "approved", page: 1 }),
      expect.anything()
    )
  );
  fireEvent.click(screen.getByRole("button", { name: /重\s*置$/ }));
  await waitFor(() =>
    expect(api.wordlists.management).toHaveBeenLastCalledWith(
      { page: 1, page_size: 20, include_stats: true, review_state: "pending" },
      expect.anything()
    )
  );
});

it("审核队列仅在提交时查询，清除关键字后可继续输入", async () => {
  mount(<ReviewsPage />);
  await screen.findByText("待审词表");
  const keyword = screen.getByRole("textbox", { name: "搜索词表" });
  fireEvent.change(keyword, { target: { value: "  作者  " } });
  expect(api.wordlists.management).toHaveBeenCalledTimes(1);
  const search = screen.getByRole("button", { name: /搜\s*索/ });
  expect(search).toHaveAttribute("type", "submit");
  fireEvent.submit(search.closest("form")!);
  await waitFor(() =>
    expect(api.wordlists.management).toHaveBeenLastCalledWith(
      {
        page: 1,
        page_size: 20,
        include_stats: true,
        review_state: "pending",
        q: "作者"
      },
      expect.anything()
    )
  );

  fireEvent.click(screen.getByRole("button", { name: "清除" }));
  expect(keyword).toHaveValue("");
  expect(keyword).toHaveFocus();
  expect(api.wordlists.management).toHaveBeenCalledTimes(2);
  fireEvent.click(search);
  await waitFor(() => expect(screen.queryByText(/筛选条件已修改/)).toBeNull());
  fireEvent.change(keyword, { target: { value: "    " } });
  fireEvent.click(search);
  await waitFor(() => expect(screen.queryByText(/筛选条件已修改/)).toBeNull());
  expect(api.wordlists.management).toHaveBeenCalledTimes(3);
  await waitFor(() =>
    expect(api.wordlists.management).toHaveBeenLastCalledWith(
      {
        page: 1,
        page_size: 20,
        include_stats: true,
        review_state: "pending"
      },
      expect.anything()
    )
  );
});

it("review readers cannot decide applications", async () => {
  permissions.allowed = false;
  mount(<ReviewsPage />);
  fireEvent.click(await screen.findByText(/^查\s*看$/));
  expect(
    await screen.findByRole("button", { name: /待审核.*提交名称/ })
  ).toHaveAttribute("aria-current", "location");
  expect(screen.queryByText("通过并公开")).not.toBeInTheDocument();
  expect(screen.queryByText("驳回")).not.toBeInTheDocument();
});
it("rejection requires a reason and sends the inspected request revision", async () => {
  mount(<ReviewsPage />);
  fireEvent.click(await screen.findByText(/^审\s*核$/));
  fireEvent.click(await screen.findByText(/^驳\s*回$/));
  const dialog = (await screen.findByText("驳回公开申请")).closest<HTMLElement>(
    '[role="dialog"]'
  )!;
  fireEvent.click(within(dialog).getByText("确认驳回"));
  await waitFor(() => expect(screen.getByText("请填写驳回原因")).toBeVisible());
  expect(api.wordlists.decision).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("驳回原因"), {
    target: { value: " 内容不完整 " }
  });
  fireEvent.click(within(dialog).getByText("确认驳回"));
  await waitFor(() =>
    expect(api.wordlists.decision).toHaveBeenCalledWith("list", "request", {
      expected_revision: 2,
      approve: false,
      reason: "内容不完整"
    })
  );
});

it("review queue rejects direct access without wordlist read permission", async () => {
  permissions.access = false;
  mount(<ReviewsPage />);
  expect(await screen.findByText("未开通词表查看权限")).toBeVisible();
  expect(api.wordlists.management).not.toHaveBeenCalled();
});
it("completed review records remain readable without decision controls", async () => {
  vi.mocked(api.wordlists.reviews).mockResolvedValue({
    withdraw_reason: null,
    items: [
      {
        id: "request",
        wordlist_id: "list",
        name: "提交名称",
        submitted_revision: 2,
        state: "rejected",
        reason: "内容不完整",
        created_at: "",
        decided_at: "2026-10-17T08:30:00Z"
      },
      {
        id: "approved-request",
        wordlist_id: "list",
        name: "第一版提交名称",
        submitted_revision: 1,
        state: "approved",
        reason: null,
        created_at: "",
        decided_at: ""
      }
    ]
  });
  mount(<ReviewsPage />);
  fireEvent.click(await screen.findByText(/^审\s*核$/));
  expect(await screen.findByText("内容不完整")).toBeVisible();
  expect(screen.getByTitle(/2026-10-17/)).toHaveAttribute(
    "dateTime",
    "2026-10-17T08:30:00Z"
  );
  expect(screen.queryByText("通过并公开")).not.toBeInTheDocument();
  expect(screen.queryByText("驳回")).not.toBeInTheDocument();
  const selected = screen.getByRole("button", { name: /已驳回.*提交名称/ });
  expect(selected).toHaveAttribute("aria-current", "location");
  const approved = screen.getByRole("button", {
    name: /已通过.*第一版提交名称/
  });
  fireEvent.click(approved);
  expect(approved).toHaveAttribute("aria-current", "location");
  expect(selected).not.toHaveAttribute("aria-current");
  await waitFor(() =>
    expect(api.wordlists.items).toHaveBeenLastCalledWith(
      "list",
      "approved-request",
      { page: 1, page_size: 20 },
      expect.anything()
    )
  );
  expect(api.wordlists.decision).not.toHaveBeenCalled();
});
it("failed review decision preserves the dialog and reports an unconfirmed result", async () => {
  vi.mocked(api.wordlists.decision).mockRejectedValue(new Error("conflict"));
  mount(<ReviewsPage />);
  fireEvent.click(await screen.findByText(/^审\s*核$/));
  fireEvent.click(await screen.findByText("通过并公开"));
  const dialog = (
    await screen.findByText("通过审核并公开词表？")
  ).closest<HTMLElement>('[role="dialog"]')!;
  fireEvent.click(within(dialog).getByText("通过并公开"));
  await waitFor(() =>
    expect(within(dialog).getByText(/结果尚未确认/)).toBeVisible()
  );
});

it.each(["approve", "reject"] as const)(
  "returns to the last valid page after %s removes the only pending item on page two",
  async (decision) => {
    let decided = false;
    const remaining = Array.from({ length: 20 }, (_, i) => ({
      ...row,
      wordlist: {
        ...row.wordlist,
        id: `remaining-${i}`,
        name: `剩余词表${i + 1}`
      }
    }));
    vi.mocked(api.wordlists.management).mockImplementation(
      async (query = {}) => ({
        items: query.page === 2 ? (decided ? [] : [row]) : remaining,
        pagination: {
          page: query.page ?? 1,
          page_size: 20,
          total: decided ? 20 : 21,
          total_pages: decided ? 1 : 2
        }
      })
    );
    vi.mocked(api.wordlists.decision).mockImplementation(async () => {
      decided = true;
      return row.wordlist;
    });
    mount(<ReviewsPage />);
    await screen.findByText("剩余词表1");
    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    await screen.findByText("待审词表");
    fireEvent.click(screen.getByText(/^审\s*核$/));
    fireEvent.click(
      await screen.findByText(
        decision === "approve" ? "通过并公开" : /^驳\s*回$/
      )
    );
    if (decision === "reject") {
      fireEvent.change(screen.getByLabelText("驳回原因"), {
        target: { value: "内容不完整" }
      });
    }
    fireEvent.click(
      within(
        decisionDialog(
          decision === "approve" ? "通过审核并公开词表？" : "驳回公开申请"
        )
      ).getByText(decision === "approve" ? "通过并公开" : "确认驳回")
    );
    await waitFor(() => expect(api.wordlists.decision).toHaveBeenCalled());
    await waitFor(() =>
      expect(api.wordlists.management).toHaveBeenLastCalledWith(
        {
          page: 1,
          page_size: 20,
          include_stats: true,
          review_state: "pending"
        },
        expect.anything()
      )
    );
    expect(await screen.findByText("剩余词表1")).toBeVisible();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "审核「剩余词表1」" })
      ).toHaveFocus()
    );
    expect(screen.queryByText("待审词表")).not.toBeInTheDocument();
  }
);

it("keeps snapshot pagination scoped to the selected application and hides decisions on current content", async () => {
  const pending = (await api.wordlists.reviews("list")).items[0]!;
  vi.mocked(api.wordlists.reviews).mockResolvedValue({
    withdraw_reason: null,
    items: [
      pending,
      { ...pending, id: "old-request", name: "旧申请", state: "rejected" }
    ]
  });
  vi.mocked(api.wordlists.items).mockResolvedValue({
    items: [],
    revision: 2,
    pagination: { ...pagination, total: 21, total_pages: 2 }
  });
  mount(<ReviewsPage />);
  fireEvent.click(await screen.findByText(/^审\s*核$/));
  await screen.findByText("暂无词项");
  const drawer = screen.getByRole("dialog");
  fireEvent.click(within(drawer).getByRole("button", { name: "下一页" }));
  await waitFor(() =>
    expect(api.wordlists.items).toHaveBeenLastCalledWith(
      "list",
      "request",
      { page: 2, page_size: 20 },
      expect.anything()
    )
  );
  fireEvent.click(
    within(drawer).getByRole("button", { name: /已驳回.*旧申请/ })
  );
  await waitFor(() =>
    expect(api.wordlists.items).toHaveBeenLastCalledWith(
      "list",
      "old-request",
      { page: 1, page_size: 20 },
      expect.anything()
    )
  );
  expect(within(drawer).queryByText("通过并公开")).not.toBeInTheDocument();
  fireEvent.click(
    within(drawer).getByRole("button", { name: /待审核.*提交名称/ })
  );
  expect(await within(drawer).findByText("通过并公开")).toBeVisible();
  fireEvent.click(within(drawer).getByRole("tab", { name: "当前内容" }));
  await waitFor(() => expect(api.wordlists.currentItems).toHaveBeenCalled());
  expect(within(drawer).queryByText("通过并公开")).not.toBeInTheDocument();
  expect(within(drawer).queryByText("驳回")).not.toBeInTheDocument();
});

it.each([false, true])(
  "plays custom audio using the current or review signature route review=%s",
  async (review) => {
    const items = {
      revision: 4,
      pagination,
      items: [
        {
          item_id: "custom",
          entry_id: null,
          entry: null,
          position: 0,
          custom_word: { word: " phrase ", definition: "释义" }
        }
      ]
    };
    vi.mocked(api.wordlists.currentItems).mockResolvedValue(items);
    vi.mocked(api.wordlists.items).mockResolvedValue({ ...items, revision: 2 });
    const status = {
      items: [
        {
          item_id: "custom",
          job_id: "job",
          word: "phrase",
          status: "ready" as const,
          locales: ["en-GB", "en-US"] as ("en-GB" | "en-US")[]
        }
      ]
    };
    vi.mocked(api.wordlists.customAudio).mockResolvedValue(status);
    vi.mocked(api.wordlists.reviewCustomAudio).mockResolvedValue(status);
    const sign = review
      ? api.wordlists.reviewCustomAudioUrl
      : api.wordlists.customAudioUrl;
    vi.mocked(sign).mockResolvedValue({
      url: "https://example.com/audio",
      expires_at: "2026-10-23T10:00:00Z",
      url_expires_in_seconds: 300
    });
    const play = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal(
      "Audio",
      class {
        play = play;
        pause = vi.fn();
        onerror = null;
      }
    );
    try {
      mount(review ? <ReviewsPage /> : <WordListsPage />);
      fireEvent.click(
        await screen.findByText(review ? /^审\s*核$/ : /^查\s*看$/)
      );
      await screen.findByRole("heading", { name: "phrase" });
      fireEvent.click(
        await screen.findByRole("button", { name: /播放英式语音/ })
      );
      await waitFor(() => expect(play).toHaveBeenCalledOnce());
      const args = vi.mocked(sign).mock.calls[0]!;
      expect(args[0]).toBe("list");
      expect(args[review ? 2 : 1]).toBe("custom");
      expect(args[review ? 3 : 2]).toBe("en-GB");
      if (review)
        expect(args[1]).toBe(vi.mocked(api.wordlists.items).mock.calls[0]![1]);
    } finally {
      vi.unstubAllGlobals();
    }
  }
);

it("reads custom and platform words with their own definitions and author notes", async () => {
  vi.mocked(api.wordlists.currentItems).mockResolvedValue({
    revision: 4,
    pagination: { ...pagination, total: 2 },
    items: [
      {
        item_id: "custom",
        entry_id: null,
        position: 0,
        entry: null,
        custom_word: {
          word: "a moment of clarity",
          definition: "恍然大悟\n思路突然清晰"
        },
        author_note: "自定义词的作者注"
      },
      {
        item_id: "platform",
        entry_id: "entry",
        position: 1,
        author_note: "平台词的作者注",
        entry: {
          entry_id: "entry",
          publication_id: "publication",
          label: "clarity",
          kind: "word",
          pos: [
            {
              pos_id: "noun",
              pos: "n.",
              label: "名词",
              grammar_structures: [],
              meanings: [
                {
                  id: "meaning",
                  sub_pos: "",
                  level: "",
                  definitions: [
                    {
                      id: "definition",
                      definition_mode: "unified",
                      level: "",
                      grammar_structure_id: null,
                      texts: [
                        {
                          dialect: "common",
                          content: {
                            version: 2,
                            text: "清晰；清楚",
                            annotations: []
                          }
                        }
                      ]
                    }
                  ]
                }
              ]
            }
          ]
        }
      }
    ]
  });
  mount();
  fireEvent.click(await screen.findByText(/^查\s*看$/));
  const custom = (
    await screen.findByRole("heading", { name: "a moment of clarity" })
  ).closest("article")!;
  expect(within(custom).getByText("自定义词条")).toBeVisible();
  expect(within(custom).getByText("恍然大悟 思路突然清晰")).toBeVisible();
  expect(within(custom).getByText("作者备注")).toBeVisible();
  expect(within(custom).getByText("自定义词的作者注")).toBeVisible();
  const platform = screen
    .getByRole("heading", { name: /^clarity$/ })
    .closest("article")!;
  expect(within(platform).getByText("平台词条")).toBeVisible();
  expect(within(platform).getByText("名词")).toBeVisible();
  expect(within(platform).getByText("清晰；清楚")).toBeVisible();
  expect(within(platform).getByText("平台词的作者注")).toBeVisible();
});

it("驳回提交等待期间锁定原因，失败后保留原输入", async () => {
  let fail!: (error: Error) => void;
  vi.mocked(api.wordlists.decision).mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = reject;
    })
  );
  mount(<ReviewsPage />);
  fireEvent.click(await screen.findByText(/^审\s*核$/));
  fireEvent.click(await screen.findByText(/^驳\s*回$/));
  const reason = screen.getByLabelText("驳回原因");
  fireEvent.change(reason, { target: { value: "保留的驳回原因" } });
  expect(
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
  ).toBe(false);
  const dialog = reason.closest<HTMLElement>('[role="dialog"]')!;
  fireEvent.click(within(dialog).getByText("确认驳回"));
  await waitFor(() => expect(api.wordlists.decision).toHaveBeenCalledTimes(1));
  expect(reason).toBeDisabled();
  fail(new Error("temporary failure"));
  await waitFor(() => expect(reason).toBeEnabled());
  expect(reason).toHaveValue("保留的驳回原因");
  expect(
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
  ).toBe(false);
  expect(within(dialog).getByText(/结果尚未确认/)).toBeInTheDocument();
});

it("切换四语保留分页、未提交搜索、列身份与删除确认，只显式确认提交原 revision", async () => {
  const { InterfaceI18nProvider } = await import("@tsz/shared/i18n/react");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } }
  });
  const fixture = {
    ...row,
    tip_amount: "9007199254740993",
    wordlist: {
      ...row.wordlist,
      name: "原文 centre",
      state: "published" as const
    }
  };
  vi.mocked(api.wordlists.management).mockResolvedValue({
    items: [fixture],
    pagination: { ...pagination, total: 21, total_pages: 2 }
  });
  const content = (locale: import("@tsz/shared/i18n").InterfaceLocale) => (
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <InterfaceI18nProvider locale={locale}>
          <FeedbackApp>
            <WordListsPage />
          </FeedbackApp>
        </InterfaceI18nProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  const columnStorageKey = "tsz:admin:table-columns:v1:wordlists";
  const originalColumns = localStorage.getItem(columnStorageKey);
  localStorage.setItem(
    columnStorageKey,
    JSON.stringify([{ key: "创建人", visible: false, fixed: false }])
  );
  const view = render(content("zh-Hans"));
  await screen.findByText("原文 centre");
  fireEvent.click(screen.getByRole("button", { name: "下一页" }));
  await waitFor(() =>
    expect(api.wordlists.management).toHaveBeenCalledTimes(2)
  );
  await requestDelete("原文 centre");
  await screen.findByText("进行中轮次");
  const input = screen.getByLabelText("搜索词表");
  fireEvent.change(input, { target: { value: "未提交 search" } });
  input.focus();
  for (const locale of ["en-GB", "zh-Hant", "en-US", "zh-Hans"] as const) {
    view.rerender(content(locale));
    const current = screen.getByLabelText(
      locale.startsWith("en")
        ? "Search word lists"
        : locale === "zh-Hant"
          ? "搜尋詞表"
          : "搜索词表"
    );
    expect(current).toBe(input);
    expect(input).toHaveFocus();
    expect(input).toHaveValue("未提交 search");
    expect(screen.getByRole("dialog")).toHaveTextContent("原文 centre");
    expect(screen.getByText("9007199254740993")).toBeVisible();
    expect(
      screen.queryByRole("columnheader", {
        name: locale.startsWith("en")
          ? "Creator"
          : locale === "zh-Hant"
            ? "建立者"
            : "创建人"
      })
    ).not.toBeInTheDocument();
    expect(api.wordlists.management).toHaveBeenCalledTimes(2);
    expect(api.wordlists.deleteImpact).toHaveBeenCalledTimes(1);
    expect(api.wordlists.delete).not.toHaveBeenCalled();
  }
  expect(
    vi.mocked(api.wordlists.management).mock.calls.at(-1)![0]
  ).toMatchObject({ page: 2, include_stats: true });
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "删除词表"
    })
  );
  await waitFor(() =>
    expect(api.wordlists.delete).toHaveBeenCalledWith("list", {
      expected_revision: 4
    })
  );
  view.unmount();
  if (originalColumns === null) localStorage.removeItem(columnStorageKey);
  else localStorage.setItem(columnStorageKey, originalColumns);
});

it("审核确认、已显示错误和原因输入随语言重绘，冻结快照与在途请求保持原值", async () => {
  const { InterfaceI18nProvider } = await import("@tsz/shared/i18n/react");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } }
  });
  let finish!: () => void;
  vi.mocked(api.wordlists.decision).mockImplementation(
    () =>
      new Promise<import("@tsz/types").Wordlist>((resolve) => {
        finish = () => resolve(row.wordlist);
      })
  );
  const content = (locale: import("@tsz/shared/i18n").InterfaceLocale) => (
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <InterfaceI18nProvider locale={locale}>
          <FeedbackApp>
            <ReviewsPage />
          </FeedbackApp>
        </InterfaceI18nProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  const view = render(content("zh-Hans"));
  fireEvent.click(await screen.findByText(/^审\s*核$/));
  fireEvent.click(await screen.findByRole("button", { name: /^驳\s*回$/ }));
  fireEvent.click(
    within(
      screen.getByText("驳回公开申请").closest('[role="dialog"]')!
    ).getByRole("button", { name: "确认驳回" })
  );
  await screen.findByText("请填写驳回原因");
  const reason = screen.getByLabelText("驳回原因");
  view.rerender(content("en-GB"));
  expect(screen.getByText("Enter a reason for rejection")).toBeVisible();
  view.rerender(content("zh-Hans"));
  fireEvent.change(reason, { target: { value: "保留原文 reason" } });
  reason.focus();
  const reads = [
    vi.mocked(api.wordlists.management).mock.calls.length,
    vi.mocked(api.wordlists.reviews).mock.calls.length,
    vi.mocked(api.wordlists.items).mock.calls.length
  ];
  view.rerender(content("en-GB"));
  expect(screen.getByLabelText("Reason for rejection")).toBe(reason);
  expect(reason).toHaveValue("保留原文 reason");
  expect(reason).toHaveFocus();
  expect(screen.queryByText("Enter a reason for rejection")).toBeNull();
  expect(
    screen.getByText("Reject publication request").closest('[role="dialog"]')!
  ).toHaveTextContent("提交名称");
  fireEvent.click(
    within(
      screen.getByText("Reject publication request").closest('[role="dialog"]')!
    ).getByRole("button", { name: "Confirm rejection" })
  );
  await waitFor(() =>
    expect(api.wordlists.decision).toHaveBeenCalledWith("list", "request", {
      expected_revision: 2,
      approve: false,
      reason: "保留原文 reason"
    })
  );
  view.rerender(content("zh-Hant"));
  expect(screen.getByLabelText("駁回原因")).toBe(reason);
  expect(reason).toBeDisabled();
  expect(
    screen.getByText("駁回公開申請").closest('[role="dialog"]')!
  ).toBeVisible();
  expect(api.wordlists.decision).toHaveBeenCalledTimes(1);
  expect([
    vi.mocked(api.wordlists.management).mock.calls.length,
    vi.mocked(api.wordlists.reviews).mock.calls.length,
    vi.mocked(api.wordlists.items).mock.calls.length
  ]).toEqual(reads);
  finish();
  await waitFor(() =>
    expect(screen.queryByText("駁回公開申請")).not.toBeInTheDocument()
  );
});

it.each([WordListsPage, ReviewsPage])(
  "%s 关闭详情后焦点回到打开它的查看按钮",
  async (Page) => {
    mount(<Page />);
    const view = await screen.findByRole("button", {
      name: Page === WordListsPage ? "查看「待审词表」" : "审核「待审词表」"
    });
    view.focus();
    fireEvent.click(view);
    const panel = await screen.findByRole("dialog");
    const close = within(panel).getByRole("button", { name: "关闭" });
    close.focus();
    fireEvent.click(close);
    await waitFor(() => expect(view).toHaveFocus());
  }
);

it("默认合并短 ID、时间和自定义词标记，仍能通过原列设置独立显示", async () => {
  const key = "tsz:admin:table-columns:v1:wordlists";
  const original = localStorage.getItem(key);
  onTestFinished(() => {
    if (original === null) localStorage.removeItem(key);
    else localStorage.setItem(key, original);
  });
  localStorage.removeItem(key);
  mount();
  const name = await screen.findByText("待审词表");
  expect(screen.getAllByRole("columnheader")).toHaveLength(10);
  expect(name.closest("td")).toHaveTextContent("list");
  expect(screen.getByText("作者").closest("td")).toHaveTextContent(
    "2026-10-12"
  );
  fireEvent.click(screen.getByRole("button", { name: "列设置" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "ID" }));
  expect(screen.getByRole("columnheader", { name: "ID" })).toBeVisible();
  expect(name.closest("td")).not.toHaveTextContent("list");
  expect(screen.getByText("list")).toBeVisible();
});
it("待搜索的关键词只在提交时生效，移除私密条件保留其余草稿和未推荐筛选", async () => {
  mount();
  await screen.findByText("待审词表");
  fireEvent.mouseDown(screen.getByLabelText("公开状态"));
  fireEvent.click(await screen.findByTitle("私密"));
  fireEvent.mouseDown(screen.getByLabelText("是否推荐"));
  fireEvent.click(await screen.findByTitle("否"));
  expect(api.wordlists.management).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));
  const chip = await screen.findByRole("button", { name: "移除筛选 私密" });
  expect(api.wordlists.management).toHaveBeenLastCalledWith(
    expect.objectContaining({ public: false, recommended: false }),
    expect.anything()
  );
  const input = screen.getByLabelText("搜索词表");
  fireEvent.change(input, { target: { value: "待提交" } });
  expect(await screen.findByText(/筛选条件已修改/)).toBeVisible();
  fireEvent.click(chip);
  await waitFor(() =>
    expect(api.wordlists.management).toHaveBeenCalledTimes(3)
  );
  expect(vi.mocked(api.wordlists.management).mock.lastCall?.[0]).toEqual({
    include_stats: true,
    page: 1,
    page_size: 20,
    recommended: false
  });
  expect(input).toHaveValue("待提交");
});
it("首次读取失败不显示空表，重试恢复后刷新失败保留上次结果", async () => {
  vi.mocked(api.wordlists.management).mockRejectedValueOnce(
    new Error("offline")
  );
  mount();
  await screen.findByText("词表加载失败");
  expect(screen.queryByText("暂无词表")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  await screen.findByText("待审词表");
  vi.mocked(api.wordlists.management).mockRejectedValueOnce(
    new Error("offline")
  );
  fireEvent.click(screen.getByRole("button", { name: "刷新" }));
  expect(await screen.findByText(/刷新失败/)).toBeVisible();
  expect(screen.getByText("待审词表")).toBeVisible();
});
it("无匹配结果的重置保留每页条数，筛选区重置恢复默认", async () => {
  vi.mocked(api.wordlists.management).mockImplementation(async (query) => ({
    items: query?.q ? [] : [row],
    pagination: { ...pagination, total: query?.q ? 0 : 1 }
  }));
  mount();
  await screen.findByText("待审词表");
  fireEvent.mouseDown(screen.getByLabelText("每页条数"));
  fireEvent.click(await screen.findByTitle(/50 条/));
  fireEvent.change(screen.getByLabelText("搜索词表"), {
    target: { value: "missing" }
  });
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));
  await screen.findByText("没有符合筛选条件的词表");
  fireEvent.click(screen.getByRole("button", { name: "重置筛选" }));
  await screen.findByText("待审词表");
  expect(vi.mocked(api.wordlists.management).mock.lastCall?.[0]).toEqual({
    include_stats: true,
    page: 1,
    page_size: 50
  });
  fireEvent.click(screen.getByRole("button", { name: "重置" }));
  await waitFor(() =>
    expect(vi.mocked(api.wordlists.management).mock.lastCall?.[0]).toEqual({
      include_stats: true,
      page: 1,
      page_size: 20
    })
  );
});

it("仅允许推荐时不能展开菜单，推荐只写入一次原版本并刷新状态", async () => {
  const published = {
    ...row,
    wordlist: { ...row.wordlist, state: "published" as const }
  };
  permissions.onlyRecommend = true;
  onTestFinished(() => {
    permissions.onlyRecommend = false;
  });
  let recommended = false;
  vi.mocked(api.wordlists.management).mockImplementation(async () => ({
    items: [{ ...published, recommended }],
    pagination
  }));
  vi.mocked(api.wordlists.recommend).mockImplementationOnce(async () => {
    recommended = true;
    return { ...published, recommended };
  });
  mount();
  expect(await screen.findByText("仅可查看和推荐")).toBeVisible();
  const more = await screen.findByRole("button", { name: /更多操作/ });
  expect(more).toBeDisabled();
  const toggle = screen.getByRole("switch");
  fireEvent.click(toggle);
  expect(toggle).toBeDisabled();
  await waitFor(() => expect(screen.getByRole("switch")).toBeChecked());
  expect(api.wordlists.recommend).toHaveBeenCalledTimes(1);
  expect(api.wordlists.recommend).toHaveBeenCalledWith("list", {
    expected_revision: 4,
    recommended: true
  });
  expect(await screen.findByText("已推荐词表")).toBeVisible();
});
it("删除末页唯一一条后按回读总页数返回上一页", async () => {
  let removed = false;
  const first = {
    ...row,
    wordlist: { ...row.wordlist, id: "prev", name: "上一页词表" }
  };
  vi.mocked(api.wordlists.management).mockImplementation(async (query) => ({
    items: query?.page === 2 ? (removed ? [] : [row]) : [first],
    pagination: {
      ...pagination,
      page: query?.page ?? 1,
      total: removed ? 20 : 21,
      total_pages: removed ? 1 : 2
    }
  }));
  vi.mocked(api.wordlists.delete).mockImplementationOnce(async () => {
    removed = true;
  });
  mount();
  await screen.findByText("上一页词表");
  fireEvent.click(screen.getByRole("button", { name: "下一页" }));
  await requestDelete();
  await screen.findByText(/私密词表不保留/);
  fireEvent.click(screen.getByRole("button", { name: "删除词表" }));
  expect(await screen.findByText("上一页词表")).toBeVisible();
  expect(screen.getByRole("button", { name: "下一页" })).toBeDisabled();
  expect(vi.mocked(api.wordlists.management).mock.lastCall?.[0]?.page).toBe(1);
});

it("管理详情显示完整 ID、互动统计，分页不串到申请快照，返回当前内容重置到第一页", async () => {
  const list = {
    ...row,
    like_count: 0,
    tip_amount: "9007199254740993",
    wordlist: { ...row.wordlist, id: "full-wordlist-id", item_count: 21 }
  };
  vi.mocked(api.wordlists.management).mockResolvedValue({
    items: [list],
    pagination
  });
  vi.mocked(api.wordlists.currentItems).mockImplementation(async (_, q) => ({
    items: [
      {
        entry_id: "item",
        entry: null,
        position: 0,
        author_note: q?.page === 2 ? "最后一条" : "第一条"
      }
    ],
    revision: 4,
    pagination: { ...pagination, page: q?.page ?? 1, total: 21, total_pages: 2 }
  }));
  mount();
  fireEvent.click(
    await screen.findByRole("button", { name: /查看「待审词表/ })
  );
  const drawer = within(await screen.findByRole("dialog"));
  expect(drawer.getByText("full-wordlist-id")).toBeVisible();
  expect(drawer.getByText("点赞 0")).toBeVisible();
  expect(drawer.getByText("收藏 —")).toBeVisible();
  expect(drawer.getByText("投币 9007199254740993")).toBeVisible();
  await drawer.findByText("第一条");
  fireEvent.click(drawer.getByRole("button", { name: "下一页" }));
  expect(await drawer.findByText("最后一条")).toBeVisible();
  expect(drawer.getByText(/21–21.*21 个词条/)).toBeVisible();
  fireEvent.click(drawer.getByRole("tab", { name: "审核记录" }));
  await drawer.findByText("提交名称");
  expect(drawer.queryByRole("button", { name: "下一页" })).toBeNull();
  expect(api.wordlists.items).not.toHaveBeenCalled();
  fireEvent.click(drawer.getByRole("tab", { name: "当前内容" }));
  expect(await drawer.findByText("第一条")).toBeVisible();
  expect(drawer.queryByText("最后一条")).toBeNull();
});
it("审核记录失败后单独重试，不请求快照或展示审核操作", async () => {
  vi.mocked(api.wordlists.reviews)
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce({ withdraw_reason: null, items: [] });
  mount();
  fireEvent.click(
    await screen.findByRole("button", { name: /查看「待审词表/ })
  );
  const drawer = within(await screen.findByRole("dialog"));
  fireEvent.click(drawer.getByRole("tab", { name: "审核记录" }));
  await drawer.findByText("审核记录加载失败");
  expect(drawer.queryByText("尚未提交公开审核")).toBeNull();
  fireEvent.click(drawer.getByRole("button", { name: "重试" }));
  await drawer.findByText("尚未提交公开审核");
  expect(api.wordlists.items).not.toHaveBeenCalled();
  expect(drawer.queryByRole("button", { name: "通过并公开" })).toBeNull();
});

it("跨行查看关闭后不会重开上一行的键盘菜单", async () => {
  const other = {
    ...row,
    wordlist: { ...row.wordlist, id: "other", name: "其他词表" }
  };
  vi.mocked(api.wordlists.management).mockResolvedValue({
    items: [row, other],
    pagination: { ...pagination, total: 2 }
  });
  mount();
  const more = await screen.findByRole("button", {
    name: "更多操作 · 待审词表"
  });
  fireEvent.keyDown(more, { key: "Enter" });
  await screen.findByRole("menuitem", { name: "删除词表" });
  fireEvent.click(screen.getByRole("button", { name: "查看「其他词表」" }));
  const drawer = await screen.findByRole("dialog");
  fireEvent.click(within(drawer).getByRole("button", { name: "关闭" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(more).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("menu")).toBeNull();
});

it("驳回确认绑定原申请和版本，回读换单时禁止把理由交给新申请", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } }
  });
  mount(<ReviewsPage />, client);
  fireEvent.click(await screen.findByText(/^审\s*核$/));
  fireEvent.click(await screen.findByText(/^驳\s*回$/));
  const reason = await screen.findByLabelText("驳回原因");
  fireEvent.change(reason, { target: { value: "原申请的理由" } });
  const confirm = within(reason.closest<HTMLElement>('[role="dialog"]')!);
  vi.mocked(api.wordlists.items).mockResolvedValueOnce({
    items: [{ entry_id: "new", position: 0, entry: null }],
    revision: 3,
    pagination
  });
  vi.mocked(api.wordlists.reviews).mockResolvedValue({
    withdraw_reason: null,
    items: [
      {
        id: "new-request",
        wordlist_id: "list",
        name: "新申请",
        submitted_revision: 3,
        state: "pending",
        reason: null,
        created_at: "",
        decided_at: null
      }
    ]
  });
  await client.invalidateQueries({
    queryKey: ["admin-wordlists", "admin", "list", "reviews"]
  });
  await screen.findByRole("button", { name: /新申请/ });
  expect(confirm.getByText("提交名称")).toBeVisible();
  expect(confirm.queryByRole("button", { name: "确认驳回" })).toBeNull();
  expect(confirm.getByRole("alert")).toHaveTextContent(/重新核对/);
  expect(reason).toHaveValue("原申请的理由");
  fireEvent.click(confirm.getByRole("button", { name: "返回审核记录" }));
  fireEvent.click(await screen.findByText(/^驳\s*回$/));
  expect(await screen.findByLabelText("驳回原因")).toHaveValue("");
  expect(api.wordlists.decision).not.toHaveBeenCalled();
});

it("后台回读重排审核记录后，确认仍提交已查看的申请和版本", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } }
  });
  mount(<ReviewsPage />, client);
  fireEvent.click(await screen.findByText(/^审\s*核$/));
  fireEvent.click(await screen.findByText("通过并公开"));
  const confirm = within(decisionDialog("通过审核并公开词表？")).getByRole(
    "button",
    { name: "通过并公开" }
  );
  const record = {
    id: "request",
    wordlist_id: "list",
    name: "提交名称",
    submitted_revision: 2,
    state: "pending",
    reason: null,
    created_at: "",
    decided_at: null
  };
  vi.mocked(api.wordlists.reviews).mockResolvedValue({
    withdraw_reason: null,
    items: [
      { ...record, id: "new-request", name: "新申请", submitted_revision: 3 },
      record
    ]
  });
  await client.invalidateQueries({
    queryKey: ["admin-wordlists", "admin", "list", "reviews"]
  });
  await screen.findByRole("button", { name: /新申请/ });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  expect(api.wordlists.decision).toHaveBeenCalledWith("list", "request", {
    expected_revision: 2,
    approve: true,
    reason: null
  });
});

it("审核列表仅高亮生效关键词，移除后保留另一个未提交的关键词和状态", async () => {
  vi.mocked(api.wordlists.management).mockResolvedValue({
    items: [{ ...row, has_custom_words: true }],
    pagination
  });
  mount(<ReviewsPage />);
  const item = await screen.findByRole("button", { name: "审核「待审词表」" });
  expect(item.closest("tr")).toHaveTextContent("含自定义词");
  expect(screen.getByText("共 1 个词表")).toBeVisible();
  const q = screen.getByLabelText("搜索词表");
  fireEvent.change(q, { target: { value: "词表" } });
  fireEvent.click(screen.getByRole("button", { name: /搜\s*索/ }));
  await screen.findByText("词表", { selector: "mark" });
  fireEvent.change(q, { target: { value: "作者" } });
  fireEvent.click(screen.getByRole("radio", { name: "已驳回" }));
  fireEvent.click(screen.getByRole("button", { name: /移除筛选 词表/ }));
  await waitFor(() =>
    expect(api.wordlists.management).toHaveBeenCalledTimes(3)
  );
  expect(api.wordlists.management).toHaveBeenLastCalledWith(
    { page: 1, page_size: 20, include_stats: true, review_state: "pending" },
    expect.anything()
  );
  expect(q).toHaveValue("作者");
  expect(screen.getByRole("radio", { name: "已驳回" })).toBeChecked();
  expect(screen.queryByText("词表", { selector: "mark" })).toBeNull();
});

it("首次请求失败不显示空队列，重试与刷新失败保留原结果和输入", async () => {
  let fail!: (e: Error) => void;
  vi.mocked(api.wordlists.management).mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = reject;
    })
  );
  mount(<ReviewsPage />);
  expect(screen.getByRole("status", { name: "正在加载词表" })).toBeVisible();
  fail(new Error("offline"));
  expect(await screen.findByText("审核队列加载失败")).toBeVisible();
  expect(screen.queryByText("暂无待审核词表")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /重\s*试/ }));
  await screen.findByText("待审词表");
  const q = screen.getByLabelText("搜索词表");
  fireEvent.change(q, { target: { value: "保留" } });
  vi.mocked(api.wordlists.management).mockRejectedValueOnce(
    new Error("offline")
  );
  fireEvent.click(screen.getByRole("button", { name: /刷\s*新/ }));
  expect(
    await screen.findByText(/刷新失败，当前显示上次加载的词表/)
  ).toBeVisible();
  expect(screen.getByText("待审词表")).toBeVisible();
  expect(q).toHaveValue("保留");
});

// rc-dialog 在测试环境给多层浮窗分配相同的标题 ID，按实际标题限定按钮所在的弹窗。
function decisionDialog(title: string) {
  return screen.getByText(title).closest<HTMLElement>('[role="dialog"]')!;
}
async function openReview() {
  fireEvent.click(
    await screen.findByRole("button", { name: "审核「待审词表」" })
  );
  return within(await screen.findByRole("dialog", { name: /待审词表/ }));
}
it("未申请的词表只读取当前内容，记录暂时失败不会误判为未申请", async () => {
  vi.mocked(api.wordlists.reviews)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ withdraw_reason: null, items: [] });
  mount(<ReviewsPage />);
  const drawer = await openReview();
  await drawer.findByText("审核记录加载失败");
  expect(drawer.queryByText("尚未提交公开审核")).toBeNull();
  expect(api.wordlists.currentItems).not.toHaveBeenCalled();
  fireEvent.click(drawer.getByRole("button", { name: /重\s*试/ }));
  await drawer.findByText("尚未提交公开审核");
  await waitFor(() => expect(api.wordlists.currentItems).toHaveBeenCalled());
  expect(api.wordlists.items).not.toHaveBeenCalled();
  expect(drawer.queryByText("通过并公开")).toBeNull();
});
it("快照读取失败或版本不符时不能审核，可单独重试", async () => {
  vi.mocked(api.wordlists.items)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({
      items: [{ entry_id: "old", position: 0, entry: null }],
      revision: 1,
      pagination
    });
  mount(<ReviewsPage />);
  const drawer = await openReview();
  await drawer.findByText("词条加载失败");
  expect(drawer.queryByText("通过并公开")).toBeNull();
  fireEvent.click(drawer.getByRole("button", { name: /重\s*试/ }));
  await drawer.findByText(/快照版本/);
  expect(drawer.queryByText("通过并公开")).toBeNull();
  fireEvent.click(drawer.getByRole("button", { name: /重\s*试/ }));
  expect(await drawer.findByText("通过并公开")).toBeEnabled();
});
it("驳回校验聚焦、同版本草稿和结果不明后单独核对，禁止自动重发", async () => {
  vi.mocked(api.wordlists.decision).mockRejectedValueOnce(new Error("network"));
  mount(<ReviewsPage />);
  const drawer = await openReview();
  fireEvent.click(await drawer.findByRole("button", { name: /驳\s*回/ }));
  const reason = screen.getByRole("textbox", { name: "驳回原因" });
  expect(reason).toHaveAttribute("maxlength", "1000");
  fireEvent.change(reason, { target: { value: "   " } });
  fireEvent.click(screen.getByText("确认驳回"));
  expect(reason).toHaveFocus();
  fireEvent.change(reason, { target: { value: "核对释义" } });
  expect(screen.queryByText("请填写驳回原因")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /取\s*消/ }));
  fireEvent.click(drawer.getByRole("button", { name: /驳\s*回/ }));
  expect(screen.getByLabelText("驳回原因")).toHaveValue("核对释义");
  fireEvent.click(screen.getByText("确认驳回"));
  const check = await screen.findByRole("button", { name: "重新核对" });
  expect(screen.queryByText("确认驳回")).toBeNull();
  fireEvent.click(check);
  await screen.findByText(/原申请仍待审核/);
  expect(api.wordlists.decision).toHaveBeenCalledTimes(1);
  expect(api.wordlists.reviews).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText("驳回原因")).toHaveValue("核对释义");
  expect(screen.getByText("确认驳回")).toBeEnabled();
});
it("提交结果不明，核对发现已被他人处理就退回只读记录", async () => {
  const record = (await api.wordlists.reviews("list")).items[0]!;
  vi.mocked(api.wordlists.decision).mockRejectedValueOnce(new Error("network"));
  mount(<ReviewsPage />);
  const drawer = await openReview();
  fireEvent.click(await drawer.findByText("通过并公开"));
  const modal = within(decisionDialog("通过审核并公开词表？"));
  fireEvent.click(modal.getByText("通过并公开"));
  vi.mocked(api.wordlists.reviews).mockResolvedValue({
    withdraw_reason: null,
    items: [{ ...record, state: "approved", reviewer_name: "另一位审核员" }]
  });
  fireEvent.click(await modal.findByText("重新核对"));
  fireEvent.click(await modal.findByText("返回审核记录"));
  await drawer.findByText(/另一位审核员/);
  expect(drawer.queryByText("通过并公开")).toBeNull();
  expect(api.wordlists.decision).toHaveBeenCalledOnce();
});
it.each([false, true])(
  "权限收回不能继续确认，仍可读取原理由，恢复权限=%s",
  async (restore) => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } }
    });
    const renderPage = () => (
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <FeedbackApp>
            <ReviewsPage />
          </FeedbackApp>
        </QueryClientProvider>
      </MemoryRouter>
    );
    const app = render(renderPage());
    const drawer = await openReview();
    fireEvent.click(await drawer.findByRole("button", { name: /驳\s*回/ }));
    fireEvent.change(screen.getByLabelText("驳回原因"), {
      target: { value: "核对释义" }
    });
    permissions.allowed = false;
    app.rerender(renderPage());
    expect(screen.getByText(/审核权限已被收回/)).toBeVisible();
    expect(screen.getByLabelText("驳回原因")).toHaveValue("核对释义");
    expect(screen.queryByText("确认驳回")).toBeNull();
    if (restore) {
      permissions.allowed = true;
      app.rerender(renderPage());
      expect(screen.queryByText("确认驳回")).toBeNull();
      expect(screen.getByLabelText("驳回原因")).toHaveAttribute("readonly");
    }
    fireEvent.click(screen.getByText("返回审核记录"));
    if (restore) {
      const fresh = await drawer.findByRole("button", { name: /驳\s*回/ });
      await waitFor(() => expect(fresh).toBeEnabled());
      fireEvent.click(fresh);
      expect(screen.getByLabelText("驳回原因")).toHaveValue("");
    } else expect(drawer.queryByText("通过并公开")).toBeNull();
    expect(api.wordlists.decision).not.toHaveBeenCalled();
  }
);

it("回读审核记录时不把缓存的当前内容作为快照显示", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } }
  });
  vi.mocked(api.wordlists.currentItems).mockResolvedValueOnce({
    items: [
      {
        entry_id: "current",
        position: 0,
        entry: null,
        author_note: "只在当前内容出现"
      }
    ],
    revision: 4,
    pagination
  });
  const management = mount(<WordListsPage />, client);
  fireEvent.click(
    await screen.findByRole("button", { name: "查看「待审词表」" })
  );
  await screen.findByText("只在当前内容出现");
  management.unmount();
  vi.mocked(api.wordlists.reviews).mockReturnValueOnce(new Promise(() => {}));
  mount(<ReviewsPage />, client);
  const drawer = await openReview();
  expect(drawer.getByRole("tab", { name: "提交快照" })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  expect(drawer.queryByText("只在当前内容出现")).toBeNull();
  expect(drawer.queryByText("通过并公开")).toBeNull();
});
it("提交成功后只刷新队列，切换状态时收起上一次的成功提示", async () => {
  vi.mocked(api.wordlists.decision).mockResolvedValueOnce(row.wordlist);
  mount(<ReviewsPage />);
  const drawer = await openReview();
  fireEvent.click(await drawer.findByText("通过并公开"));
  fireEvent.click(
    within(decisionDialog("通过审核并公开词表？")).getByText("通过并公开")
  );
  await screen.findByText(/词表已公开。/);
  expect(api.wordlists.items).toHaveBeenCalledTimes(1);
  expect(api.wordlists.management).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("radio", { name: "已通过" }));
  fireEvent.click(screen.getByRole("button", { name: /搜\s*索/ }));
  await waitFor(() =>
    expect(api.wordlists.management).toHaveBeenCalledTimes(3)
  );
  expect(screen.queryByText(/词表已公开。/)).toBeNull();
});
it("语音失败不阻止查阅快照，局部重试后只显示可用口音与生成状态", async () => {
  const ids = ["alpha", "beta", "gamma", "delta", "epsilon"];
  vi.mocked(api.wordlists.items).mockResolvedValueOnce({
    revision: 2,
    items: ids.map((word, position) => ({
      item_id: word,
      entry_id: null,
      entry: null,
      position,
      custom_word: { word, definition: "释义 " + word }
    })),
    pagination: { ...pagination, total: 5 }
  });
  vi.mocked(api.wordlists.reviewCustomAudio)
    .mockRejectedValueOnce(new Error("audio"))
    .mockResolvedValueOnce({
      items: (
        ["ready", "queued", "processing", "refunding", "refunded"] as const
      ).map((status, i) => ({
        status,
        word: ids[i]!,
        item_id: ids[i]!,
        job_id: "job" + i,
        locales: i ? [] : ["en-US"]
      }))
    });
  mount(<ReviewsPage />);
  const drawer = await openReview();
  await drawer.findByText(/语音暂不可用/);
  expect(drawer.getByText("释义 alpha")).toBeVisible();
  fireEvent.click(drawer.getByRole("button", { name: /重\s*试/ }));
  await drawer.findByRole("button", { name: "播放美式语音" });
  expect(drawer.queryByRole("button", { name: "播放英式语音" })).toBeNull();
  for (const state of ["语音等待生成", "语音生成中", "退款处理中", "已退款"])
    expect(drawer.getByText(state)).toBeVisible();
  expect(api.wordlists.items).toHaveBeenCalledTimes(1);
  expect(api.wordlists.customAudio).not.toHaveBeenCalled();
});
