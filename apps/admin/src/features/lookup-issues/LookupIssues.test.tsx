import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import { beforeEach, expect, it, vi } from "vitest";
import { LookupIssues } from "./LookupIssues";

const requests = {
  list: vi.fn(),
  update: vi.fn()
};
const findPublications = vi.fn();
const loadExample = vi.fn();
const issue = {
  id: "issue-1",
  term: "give up",
  entry_id: "entry-1",
  publication_id: "publication-1",
  target_id: null,
  category: "missing_word",
  status: "pending",
  revision: 3,
  assignee_id: null,
  reason: null,
  report_count: 2,
  created_at: "2026-12-17T00:00:00Z",
  updated_at: "2026-12-17T00:00:00Z"
};
const page = {
  items: [issue],
  pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
};

function show(canEdit = true, url = "/lexicon-next/lookup-issues") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <LookupIssues
          requests={requests}
          canEdit={canEdit}
          currentAdminId="admin-1"
          findPublications={findPublications}
          loadExample={loadExample}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  requests.list.mockResolvedValue(page);
  requests.update.mockResolvedValue({ ...issue, status: "in_progress" });
  loadExample.mockResolvedValue(["I see a bird.", "我看见一只鸟。"]);
  findPublications.mockResolvedValue([
    {
      entryId: "entry-1",
      publicationId: "new-publication",
      headword: "give up"
    }
  ]);
});

it("工作台深链首个请求就限定本人和状态，取消只看我的保留状态", async () => {
  show(true, "/lexicon-next/lookup-issues?status=verification&mine=1");
  await screen.findByText("give up");
  expect(requests.list).toHaveBeenNthCalledWith(1, {
    page: 1,
    page_size: 20,
    status: "verification",
    assignee_id: "admin-1"
  });
  const mine = screen.getByRole("button", { name: "只看我的" });
  expect(mine).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(mine);
  await waitFor(() =>
    expect(requests.list).toHaveBeenLastCalledWith({
      page: 1,
      page_size: 20,
      status: "verification"
    })
  );
});

it("返回本人待回查时不沿用其他列表的分类和页码，且刷新旧缓存", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 60000 } }
  });
  const mine = {
    page: 1,
    page_size: 20,
    status: "verification",
    assignee_id: "admin-1"
  };
  client.setQueryData(["admin-lookup-issues", mine], { ...page, items: [] });
  requests.list.mockImplementation(async (query) => ({
    items: [
      { ...issue, term: query.status === "verification" ? "bank" : "other" }
    ],
    pagination: { page: query.page, page_size: 20, total: 30, total_pages: 2 }
  }));
  function Previous() {
    const navigate = useNavigate();
    return <button onClick={() => navigate(-1)}>返回</button>;
  }
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter
        initialEntries={[
          "/lexicon-next/lookup-issues?status=verification&mine=1",
          "/lexicon-next/lookup-issues"
        ]}
      >
        <Previous />
        <LookupIssues
          requests={requests}
          canEdit
          currentAdminId="admin-1"
          findPublications={findPublications}
          loadExample={loadExample}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await screen.findByText("other");
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "问题类型" }));
  fireEvent.click(await screen.findByTitle("发音有误"));
  fireEvent.click(await screen.findByRole("button", { name: "第 2 页" }));
  await waitFor(() =>
    expect(requests.list).toHaveBeenLastCalledWith({
      page: 2,
      page_size: 20,
      category: "audio"
    })
  );
  fireEvent.click(screen.getByText("返回"));
  expect(await screen.findByText("bank")).toBeVisible();
  expect(requests.list).toHaveBeenLastCalledWith(mine);
});

it.each([
  [2, 1, 1],
  [3, 2, 21]
])(
  "队列缩短后从失效的第 %i 页回到第 %i 页并保留筛选",
  async (requested, last, total) => {
    requests.list.mockImplementation(async ({ page }) => ({
      items:
        page === last
          ? [{ ...issue, status: "verification", assignee_id: "admin-1" }]
          : [],
      pagination: { page, page_size: 20, total, total_pages: last }
    }));
    show(
      true,
      `/lexicon-next/lookup-issues?status=verification&category=missing_word&mine=1&page=${requested}`
    );
    expect(await screen.findByText("give up")).toBeVisible();
    expect(requests.list).toHaveBeenLastCalledWith({
      page: last,
      page_size: 20,
      status: "verification",
      category: "missing_word",
      assignee_id: "admin-1"
    });
  }
);

it("忽略无效状态和直链传入的他人负责人 ID", async () => {
  show(true, "/lexicon-next/lookup-issues?status=unknown&assignee_id=other");
  await screen.findByText("give up");
  expect(requests.list).toHaveBeenCalledWith({ page: 1, page_size: 20 });
});

it.each([
  [
    "definition",
    "反馈词义",
    "/lexicon-next/entry-1?published_meaning=target-1"
  ],
  ["example", "反馈例句", "/lexicon-next/entry-1"],
  ["audio", "反馈音频目标", "/lexicon-next/entry-1"]
] as const)("%s 反馈使用对应目标类型和跳转", async (category, label, href) => {
  requests.list.mockResolvedValue({
    ...page,
    items: [
      { ...issue, category, target_id: "target-1", assignee_id: "admin-1" }
    ]
  });
  show();
  expect(await screen.findByRole("link", { name: "查看词条" })).toHaveAttribute(
    "href",
    href
  );
  expect(screen.getByText("我")).toBeVisible();
  expect(
    screen.getByText(dayjs(issue.created_at).format("YYYY-MM-DD HH:mm:ss"))
  ).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "处理" }));
  expect(screen.getByText(new RegExp(label))).toHaveTextContent("target-1");
  if (category === "example")
    expect(await screen.findByText("I see a bird.")).toBeVisible();
});

it("结案前选择回查词条，发送其当前发布版本", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "处理" }));
  const dialog = screen.getByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("处理理由"), {
    target: { value: "已重查" }
  });
  fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: "状态" }));
  fireEvent.click(await screen.findByTitle("已解决"));
  expect(
    within(dialog).getByRole("button", { name: "保存处理" })
  ).toBeDisabled();
  fireEvent.click(
    within(dialog).getByRole("button", { name: "查找已发布词条" })
  );
  const select = await within(dialog).findByRole("combobox", {
    name: "选择回查词条"
  });
  fireEvent.mouseDown(select);
  fireEvent.click(await screen.findByTitle("give up"));
  fireEvent.click(within(dialog).getByRole("button", { name: "保存处理" }));
  await waitFor(() =>
    expect(requests.update).toHaveBeenCalledWith("issue-1", {
      expected_revision: 3,
      status: "resolved",
      reason: "已重查",
      publication_id: "new-publication"
    })
  );
});

it("展示问题并提供按词面查重和查看词条入口", async () => {
  show();
  expect(await screen.findByText("give up")).toBeVisible();
  expect(screen.getByRole("link", { name: "查重" })).toHaveAttribute(
    "href",
    "/lexicon-next?headword=give+up"
  );
  expect(screen.getByRole("link", { name: "查看词条" })).toHaveAttribute(
    "href",
    "/lexicon-next/entry-1"
  );
});

it("处理问题时提交记录版本和理由，成功后重新读取", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "处理" }));
  fireEvent.change(screen.getByLabelText("处理理由"), {
    target: { value: "已确认并开始补词" }
  });
  fireEvent.click(screen.getByRole("button", { name: "由我处理" }));
  fireEvent.click(screen.getByRole("button", { name: "保存处理" }));
  await waitFor(() =>
    expect(requests.update).toHaveBeenCalledWith("issue-1", {
      expected_revision: 3,
      status: "in_progress",
      reason: "已确认并开始补词",
      assignee_id: "admin-1"
    })
  );
  await waitFor(() => expect(requests.list).toHaveBeenCalledTimes(2));
});

it("更新失败保留理由和问题上下文", async () => {
  requests.update.mockRejectedValueOnce(new Error("版本已变化，请重新读取"));
  requests.list
    .mockResolvedValueOnce(page)
    .mockResolvedValue({ ...page, items: [{ ...issue, revision: 4 }] });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "处理" }));
  fireEvent.change(screen.getByLabelText("处理理由"), {
    target: { value: "待复核" }
  });
  fireEvent.click(screen.getByRole("button", { name: "保存处理" }));
  expect(await screen.findByText("版本已变化，请重新读取")).toBeVisible();
  expect(screen.getByLabelText("处理理由")).toHaveValue("待复核");
  fireEvent.click(screen.getByRole("button", { name: "重新读取问题" }));
  await screen.findByText("已重新读取，请核对状态后保存");
  expect(screen.getByLabelText("处理理由")).toHaveValue("待复核");
  fireEvent.click(screen.getByRole("button", { name: "保存处理" }));
  await waitFor(() =>
    expect(requests.update).toHaveBeenLastCalledWith(
      "issue-1",
      expect.objectContaining({ expected_revision: 4, reason: "待复核" })
    )
  );
});

it("重新读取失败时不把旧版本当成新版本", async () => {
  requests.update.mockRejectedValueOnce(new Error("版本已变化"));
  requests.list
    .mockResolvedValueOnce(page)
    .mockRejectedValueOnce(new Error("网络中断"));
  show();
  fireEvent.click(await screen.findByRole("button", { name: "处理" }));
  fireEvent.change(screen.getByLabelText("处理理由"), {
    target: { value: "待复核" }
  });
  fireEvent.click(screen.getByRole("button", { name: "保存处理" }));
  await screen.findByText("版本已变化");
  fireEvent.click(screen.getByRole("button", { name: "重新读取问题" }));
  expect(
    await within(screen.getByRole("dialog")).findByText("加载失败，请重试")
  ).toBeVisible();
  expect(screen.queryByText("已重新读取，请核对状态后保存")).toBeNull();
  expect(screen.getByLabelText("处理理由")).toHaveValue("待复核");
});

it("只有查看权限时不能处理问题", async () => {
  show(false);
  await screen.findByText("give up");
  expect(screen.queryByRole("button", { name: "处理" })).toBeNull();
});

it("冲突重读只保留理由，不能以旧负责人、状态和回查版本覆盖他人结案", async () => {
  requests.update.mockRejectedValueOnce(new Error("版本冲突"));
  requests.list.mockResolvedValueOnce(page).mockResolvedValue({
    ...page,
    items: [
      {
        ...issue,
        revision: 4,
        status: "resolved",
        assignee_id: "admin-2",
        reason: "另一位编辑已回查"
      }
    ]
  });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "处理" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("处理理由"), {
    target: { value: "原草稿" }
  });
  fireEvent.click(dialog.getByRole("button", { name: "由我处理" }));
  fireEvent.click(dialog.getByRole("button", { name: "查找已发布词条" }));
  fireEvent.mouseDown(
    await dialog.findByRole("combobox", { name: "选择回查词条" })
  );
  fireEvent.click(await screen.findByTitle("give up"));
  fireEvent.click(dialog.getByRole("button", { name: "保存处理" }));
  fireEvent.click(await dialog.findByRole("button", { name: "重新读取问题" }));
  await dialog.findByText("已重新读取，请核对状态后保存");
  expect(dialog.getByLabelText("处理理由")).toHaveValue("原草稿");
  expect(dialog.getByText("另一位编辑已回查")).toBeVisible();
  expect(dialog.getByRole("button", { name: "由我处理" })).toBeVisible();
  expect(dialog.queryByRole("combobox", { name: "选择回查词条" })).toBeNull();
  expect(dialog.getByRole("button", { name: "保存处理" })).toBeDisabled();
  expect(requests.update).toHaveBeenCalledTimes(1);
});

it("回查同名词条时可区分发布记录", async () => {
  findPublications.mockResolvedValue([
    { entryId: "entry-1", publicationId: "one", headword: "give up" },
    { entryId: "entry-2", publicationId: "two", headword: "give up" }
  ]);
  show();
  fireEvent.click(await screen.findByRole("button", { name: "处理" }));
  fireEvent.click(screen.getByRole("button", { name: "查找已发布词条" }));
  fireEvent.mouseDown(
    await screen.findByRole("combobox", { name: "选择回查词条" })
  );
  expect(await screen.findByTitle("give up · entry-2")).toBeVisible();
  expect(screen.getByTitle("give up · entry-1")).toBeVisible();
});

it("补词可以按原词查找发布版，保留反馈的实际词面", async () => {
  const alias = {
    ...issue,
    term: "colour",
    entry_id: null,
    publication_id: null
  };
  requests.list.mockResolvedValue({ ...page, items: [alias] });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "处理" }));
  const dialog = within(screen.getByRole("dialog"));
  const field = dialog.getByRole("textbox", { name: "回查词头" });
  expect(field).toHaveValue("colour");
  fireEvent.change(field, { target: { value: "color" } });
  fireEvent.click(dialog.getByRole("button", { name: "查找已发布词条" }));
  await waitFor(() =>
    expect(findPublications).toHaveBeenCalledWith(alias, "color")
  );
  expect(dialog.getByText("colour")).toBeVisible();
});

it("旧缺义筛选收藏保留分类、状态、负责人和页码，只发送新版枚举", async () => {
  requests.list.mockResolvedValue({
    ...page,
    pagination: { page: 2, page_size: 20, total: 28, total_pages: 2 }
  });
  show(
    true,
    "/lexicon-next/lookup-issues?category=missing_sense&status=verification&mine=1&page=2"
  );
  await screen.findByText("give up");
  expect(requests.list).toHaveBeenCalledExactlyOnceWith({
    page: 2,
    page_size: 20,
    status: "verification",
    category: "missing_meaning",
    assignee_id: "admin-1"
  });
});
