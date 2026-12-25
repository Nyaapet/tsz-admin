import "fake-indexeddb/auto";
import {
  within,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { HttpError } from "@tsz/api-client";
import { StudioPage } from "./StudioPage";
import { decode, encode, freshThread } from "./model";

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  vi.stubGlobal("indexedDB", new IDBFactory());
});
afterEach(() => {
  vi.unstubAllGlobals();
});
const api = vi.hoisted(() => ({
  draftEntry: vi.fn(),
  publication: vi.fn(),
  publicationPreview: vi.fn(),
  list: vi.fn(async ({ headword }: { headword: string }) => ({
    items: [
      {
        id: headword === "bank" ? "private-id" : "center-id",
        headword,
        revision: 9,
        target_language: "en",
        kind: "word",
        part_of_speech: ["n"],
        gloss: headword === "bank" ? "银行" : "中心"
      }
    ],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  })),
  entryStates: vi.fn(async (ids: string[]) =>
    ids.map((entry_id) => ({
      entry_id,
      status: "published",
      revision: 9,
      current: { revision: 7 },
      has_unpublished_changes: true
    }))
  ),
  get: vi.fn(async () => ({ revision: 0, document: "" })),
  save: vi.fn(
    async ({ revision, document }: { revision: number; document: string }) => ({
      revision: revision + 1,
      document
    })
  ),
  chat: vi.fn(async (_input: unknown, delta: (text: string) => void) => {
    delta("分级规则");
    return "分级规则";
  })
}));
vi.mock("@/lib/auth", () => ({
  lexiconStudio: api,
  useAuthStore: () => "actor-1",
  lexiconWorkspace: {
    entryStates: api.entryStates,
    get: api.draftEntry,
    publication: api.publication,
    publicationPreview: api.publicationPreview
  },
  api: { lexiconNext: { list: api.list } }
}));

function studio() {
  return render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
}
function action(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}
function givenThread() {
  const thread = { ...freshThread(), title: "校园规则", rules: "校园" };
  api.get.mockResolvedValueOnce({
    revision: 1,
    document: encode({
      format: 1,
      threads: [thread],
      templates: [],
      library: []
    })
  });
  return thread;
}

async function attachEntry(word: string) {
  fireEvent.click(await screen.findByRole("button", { name: "引用词条" }));
  fireEvent.change(screen.getByLabelText("搜索词头"), {
    target: { value: word }
  });
  action("查找");
  fireEvent.click(await screen.findByText(new RegExp(word + " · ")));
  await screen.findByRole("textbox", { name: "核对引用文字" });
  action("确认");
}
async function askStatus(question: string) {
  const box = await screen.findByPlaceholderText("输入要求，或粘贴截图");
  fireEvent.change(box, { target: { value: question } });
  action("发送");
}
it("引用词条后保持追问，发布状态每次回读，历史和内部 ID 不进入模型", async () => {
  studio();
  await attachEntry("center");
  await waitFor(() =>
    expect(api.entryStates).toHaveBeenCalledWith(["center-id"])
  );
  await askStatus("当前这个词条发布了没？");
  const result = await screen.findByRole("group", { name: "center 发布状态" });
  expect(result).toHaveTextContent("已发布");
  expect(result).toHaveTextContent(/生效版本\s*v7/);
  expect(result).toHaveTextContent(/最新草稿\s*v9/);
  expect(result).toHaveTextContent("未发布修改");
  expect(
    screen.getAllByRole("button", { name: /移除引用 center/ })
  ).toHaveLength(1);
  expect(screen.queryByText("当前词条 center")).toBeNull();
  expect(api.entryStates).toHaveBeenCalledTimes(2);
  api.entryStates.mockResolvedValueOnce([
    {
      entry_id: "center-id",
      revision: 9,
      current: { revision: 9 },
      status: "published",
      has_unpublished_changes: false
    }
  ]);
  await askStatus("现在呢？");
  await screen.findByText(/没有未发布修改/);
  expect(api.chat).not.toHaveBeenCalled();
  await askStatus("解释这个词的词义");
  await screen.findByText("分级规则");
  expect(api.chat.mock.calls[0]?.[0]).toMatchObject({
    history: [],
    references: [{ name: "center · v9" }]
  });
  expect(JSON.stringify(api.chat.mock.calls)).not.toContain("center-id");
});
it("按名查询后重查第一条，仍读取原词，刷新后必须重新选择", async () => {
  const page = studio();
  await askStatus("center 发布了吗？");
  await screen.findByRole("group", { name: "center 发布状态" });
  await askStatus("bank 有未发布的修改吗？");
  await screen.findByRole("group", { name: "bank 发布状态" });
  fireEvent.click(screen.getAllByRole("button", { name: "刷新结果" })[0]!);
  await waitFor(() =>
    expect(api.entryStates).toHaveBeenNthCalledWith(3, ["center-id"])
  );
  await waitFor(() =>
    expect(
      JSON.parse(api.save.mock.calls.at(-1)?.[0].document || "{}")?.threads?.[0]
        .turns
    ).toHaveLength(2)
  );
  expect(screen.getAllByRole("article")).toHaveLength(2);
  const saved = api.save.mock.calls.at(-1)![0];
  expect(saved.document).not.toContain("center-id");
  page.unmount();
  api.get.mockResolvedValueOnce(saved);
  studio();
  fireEvent.click(
    (await screen.findAllByRole("button", { name: "刷新结果" }))[0]!
  );
  await screen.findByLabelText("搜索词头");
  expect(api.entryStates).toHaveBeenCalledTimes(3);
  expect(api.chat).not.toHaveBeenCalled();
});
it("候选分页未完不自动选词，点选后无权限也不交给模型猜", async () => {
  const result = await api.list({ headword: "center" });
  api.list.mockResolvedValueOnce({
    ...result,
    pagination: { ...result.pagination, total: 25, total_pages: 2 }
  });
  api.entryStates.mockRejectedValueOnce(new HttpError(403, "denied"));
  studio();
  await askStatus("帮我看看 center 发布了吗");
  await screen.findByRole("button", { name: "下一页" });
  expect(api.entryStates).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText(/center · 中心/));
  await screen.findByText(/无权查看/);
  expect(api.chat).not.toHaveBeenCalled();
});
it("切换对话丢弃迟到的查询结果", async () => {
  let finish!: (rows: Awaited<ReturnType<typeof api.entryStates>>) => void;
  api.entryStates.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  studio();
  await askStatus("center 现在是什么状态？");
  await waitFor(() => expect(api.entryStates).toHaveBeenCalled());
  action("新对话");
  finish([
    {
      entry_id: "center-id",
      revision: 9,
      current: { revision: 9 },
      status: "published",
      has_unpublished_changes: false
    }
  ]);
  await askStatus("bank 发布了吗");
  await screen.findByRole("group", { name: "bank 发布状态" });
  expect(
    screen.queryByRole("group", { name: "center 发布状态" })
  ).not.toBeInTheDocument();
  expect(api.chat).not.toHaveBeenCalled();
});

it("一次批量读取所有关联词条，缺失记录不影响已归档的另一项", async () => {
  studio();
  await attachEntry("bank");
  await screen.findByText(/已发布 v7/);
  await attachEntry("center");
  await waitFor(() => expect(api.entryStates).toHaveBeenCalledTimes(2));
  api.entryStates.mockResolvedValueOnce([
    {
      entry_id: "center-id",
      revision: 9,
      current: { revision: 7 },
      status: "archived",
      has_unpublished_changes: true
    }
  ]);
  await askStatus("这些都发布了吗？");
  expect(
    await screen.findByRole("group", { name: "bank 发布状态" })
  ).toHaveTextContent(/未找到/);
  expect(
    screen.getByRole("group", { name: "center 发布状态" })
  ).toHaveTextContent(/已归档.*上次发布\s*v7/);
  expect(api.entryStates).toHaveBeenLastCalledWith(["private-id", "center-id"]);
  expect(api.chat).not.toHaveBeenCalled();
});
it("重试只重查目标，保留失败后新输入的文本", async () => {
  api.entryStates.mockRejectedValueOnce(new Error("offline"));
  studio();
  await askStatus("center 发布了吗");
  await screen.findByText(/无法读取发布状态/);
  const input = screen.getByPlaceholderText("输入要求，或粘贴截图");
  fireEvent.change(input, { target: { value: "下一条问题" } });
  action("重试");
  await screen.findByRole("group", { name: "center 发布状态" });
  expect(input).toHaveValue("下一条问题");
  expect(api.entryStates).toHaveBeenCalledTimes(2);
  expect(api.list).toHaveBeenCalledTimes(1);
  expect(api.chat).not.toHaveBeenCalled();
});
it("同名选择后继续追问，按用户选定的 ID 回读", async () => {
  const result = await api.list({ headword: "bank" });
  api.list.mockResolvedValueOnce({
    ...result,
    items: [
      ...result.items,
      { ...result.items[0]!, id: "riverside", gloss: "河岸" }
    ],
    pagination: { ...result.pagination, total: 2 }
  });
  studio();
  await askStatus("bank 的发布状态");
  fireEvent.click(await screen.findByText(/bank · 河岸/));
  await screen.findByRole("group", { name: "bank 发布状态" });
  expect(api.entryStates).toHaveBeenCalledWith(["riverside"]);
  await askStatus("它现在发布了吗？");
  await waitFor(() =>
    expect(api.entryStates).toHaveBeenNthCalledWith(2, ["riverside"])
  );
  expect(api.chat).not.toHaveBeenCalled();
});

it("状态请求期间给旧回答评分，追加新结论不能覆盖旧轮改动", async () => {
  studio();
  await askStatus("说明词义");
  await screen.findByText("分级规则");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "发送" })).toBeInTheDocument()
  );
  let finish!: (rows: Awaited<ReturnType<typeof api.entryStates>>) => void;
  api.entryStates.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  await askStatus("center 发布了吗");
  await waitFor(() => expect(api.entryStates).toHaveBeenCalled());
  action("符合预期");
  finish([
    {
      entry_id: "center-id",
      revision: 9,
      current: { revision: 9 },
      status: "published",
      has_unpublished_changes: false
    }
  ]);
  await screen.findByRole("group", { name: "center 发布状态" });
  expect(screen.getByRole("button", { name: "符合预期" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
});

it("重新进入会话后继续查询上次点名的词，其他引用没有查过时不显示缺失", async () => {
  const c = givenThread();
  studio();
  await screen.findByRole("button", { name: c.title });
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  await askStatus("bank 发布了吗");
  await screen.findByRole("group", { name: "bank 发布状态" });
  action("新对话");
  await waitFor(() =>
    expect(screen.queryByRole("group", { name: "bank 发布状态" })).toBeNull()
  );
  action(c.title);
  await screen.findByRole("group", { name: "bank 发布状态" });
  await askStatus("现在呢？");
  await waitFor(() =>
    expect(api.entryStates).toHaveBeenNthCalledWith(3, ["private-id"])
  );
  expect(screen.queryByText(/未找到该词条/)).toBeNull();
});
it("移除查询目标后不将追问自动转到另一个引用", async () => {
  studio();
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  await askStatus("bank 发布了吗");
  await screen.findByRole("group", { name: "bank 发布状态" });
  action("清除追问对象 bank");
  await askStatus("现在呢？");
  await screen.findByRole("textbox", { name: "搜索词头" });
  expect(api.entryStates).toHaveBeenCalledTimes(2);
  expect(api.chat).not.toHaveBeenCalled();
});
it("多条引用后问这个呢，需要先选择，不走模型", async () => {
  studio();
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  await attachEntry("bank");
  await waitFor(() => expect(api.entryStates).toHaveBeenCalledTimes(2));
  await askStatus("这个呢？");
  const modal = (await screen.findByText("选择词条")).closest<HTMLElement>(
    '[role="dialog"]'
  )!;
  fireEvent.click(within(modal).getByText(/bank · 银行/));
  await screen.findByRole("group", { name: "bank 发布状态" });
  expect(api.entryStates).toHaveBeenLastCalledWith(["private-id"]);
  expect(api.chat).not.toHaveBeenCalled();
});
it("已有引用切换会话后只查其他词，不应给原词误报缺失", async () => {
  const c = givenThread();
  studio();
  await screen.findByRole("button", { name: c.title });
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  action("新对话");
  await waitFor(() => expect(screen.queryByText(/已发布 v7/)).toBeNull());
  action(c.title);
  await screen.findByRole("link", { name: "查看词条 center" });
  await askStatus("bank 发布了吗");
  await screen.findByRole("group", { name: "bank 发布状态" });
  expect(screen.queryByText(/未找到该词条/)).toBeNull();
});

it("旧摘录重新关联须手动确认同一词头，不能换成其他词条并标错状态", async () => {
  const c = {
    ...freshThread(),
    title: "旧资料",
    references: [{ name: "center · v7", text: "center" }]
  };
  api.get.mockResolvedValueOnce({
    revision: 1,
    document: encode({ format: 2, threads: [c], library: [], templates: [] })
  });
  studio();
  fireEvent.click(
    await screen.findByRole("button", { name: "重新关联 center" })
  );
  const box = await screen.findByRole("textbox", { name: "搜索词头" });
  expect(box).toHaveValue("center");
  action("查找");
  expect(api.entryStates).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText(/center · 中心/));
  await screen.findByText(/已发布 v7/);
  expect(screen.getByText("引用 v7")).toBeVisible();
  expect(screen.queryByRole("article")).toBeNull();
  expect(api.entryStates).toHaveBeenCalledWith(["center-id"]);
  expect(api.chat).not.toHaveBeenCalled();
});

it("空白对话点查状态走选词入口，不进入生成", async () => {
  studio();
  fireEvent.click(await screen.findByRole("button", { name: "查词条状态" }));
  fireEvent.change(screen.getByLabelText("搜索词头"), {
    target: { value: "center" }
  });
  action("查找");
  fireEvent.click(await screen.findByText(/center · 中心/));
  await screen.findByText(/已发布 v7/);
  expect(screen.queryByRole("article")).toBeNull();
  expect(api.save).not.toHaveBeenCalled();
  expect(api.chat).not.toHaveBeenCalled();
  await askStatus("现在呢？");
  await screen.findByRole("group", { name: "center 发布状态" });
  expect(api.entryStates).toHaveBeenNthCalledWith(2, ["center-id"]);
});

it("引用刷新原地更新，不产生假对话，摘录与收藏仍可用", async () => {
  studio();
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  const row = screen.getByRole("group", { name: "词条引用 center" });
  expect(
    within(row).getByRole("link", { name: "查看词条 center" })
  ).toHaveAttribute("href", "/lexicon-next/center-id");
  expect(row).toHaveTextContent("引用 v9");
  api.entryStates.mockResolvedValueOnce([
    {
      entry_id: "center-id",
      status: "archived",
      revision: 9,
      current: { revision: 7 },
      has_unpublished_changes: true
    }
  ]);
  action("刷新状态 center");
  await within(row).findByText("已归档");
  expect(screen.queryByRole("article")).toBeNull();
  action("词条操作 center");
  fireEvent.click(await screen.findByRole("menuitem", { name: "编辑摘录" }));
  fireEvent.change(
    await screen.findByRole("textbox", { name: "核对引用文字" }),
    { target: { value: "中心" } }
  );
  action("确认");
  expect(
    await screen.findByRole("button", { name: "刷新状态 center" })
  ).toBeEnabled();
  action("词条操作 center");
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "保存到资料库" })
  );
  await waitFor(() =>
    expect(decode(api.save.mock.calls.at(-1)![0].document).library).toEqual([
      { name: "center · v9", text: "中心" }
    ])
  );
  expect(api.chat).not.toHaveBeenCalled();
});
it("删掉 center 引用不影响另一个按名查到的 bank", async () => {
  studio();
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  await askStatus("bank 发布了吗");
  await screen.findByRole("group", { name: "bank 发布状态" });
  action("移除引用 center · v9");
  expect(
    screen.getByRole("button", { name: "清除追问对象 bank" })
  ).toBeVisible();
  await askStatus("现在呢？");
  await waitFor(() =>
    expect(api.entryStates).toHaveBeenNthCalledWith(3, ["private-id"])
  );
});
it("刷新后仅关联一条时不能漏查另一条，保留提问并允许补齐后一起查", async () => {
  const c = {
    ...freshThread(),
    title: "双词",
    references: [
      { name: "center · v9", text: "center" },
      { name: "bank · v9", text: "bank" }
    ]
  };
  api.get.mockResolvedValueOnce({
    revision: 1,
    document: encode({ format: 2, threads: [c], library: [], templates: [] })
  });
  studio();
  const connect = async (word: string, choice: RegExp) => {
    fireEvent.click(
      await screen.findByRole("button", { name: "重新关联 " + word })
    );
    action("查找");
    fireEvent.click(await screen.findByText(choice));
    await screen.findByRole("button", { name: "刷新状态 " + word });
  };
  await connect("center", /center · 中心/);
  await askStatus("这些都发布了吗？");
  await screen.findByText(/请先重新关联.*bank/);
  expect(api.entryStates).toHaveBeenCalledTimes(1);
  expect(screen.getByPlaceholderText("输入要求，或粘贴截图")).toHaveValue(
    "这些都发布了吗？"
  );
  await connect("bank", /bank · 银行/);
  action("发送");
  await screen.findByRole("group", { name: "bank 发布状态" });
  expect(api.entryStates).toHaveBeenLastCalledWith(["center-id", "private-id"]);
  expect(screen.getAllByRole("article")).toHaveLength(1);
});
it("历史批量答复刷新时逐词确认，所有词都确认之前不发出状态请求", async () => {
  const page = studio();
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  await attachEntry("bank");
  await waitFor(() => expect(api.entryStates).toHaveBeenCalledTimes(2));
  await askStatus("这些都发布了吗？");
  await waitFor(() =>
    expect(
      decode(api.save.mock.calls.at(-1)![0].document).threads[0]?.turns
    ).toHaveLength(1)
  );
  const saved = api.save.mock.calls.at(-1)![0];
  page.unmount();
  api.get.mockResolvedValueOnce(saved);
  studio();
  fireEvent.click(await screen.findByRole("button", { name: "刷新结果" }));
  expect(screen.getByLabelText("搜索词头")).toHaveValue("center");
  action("查找");
  fireEvent.click(await screen.findByText(/center · 中心/));
  expect(api.entryStates).toHaveBeenCalledTimes(3);
  expect(screen.getByLabelText("搜索词头")).toHaveValue("bank");
  action("查找");
  fireEvent.click(await screen.findByText(/bank · 银行/));
  await waitFor(() =>
    expect(api.entryStates).toHaveBeenNthCalledWith(4, [
      "center-id",
      "private-id"
    ])
  );
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(api.chat).not.toHaveBeenCalled();
});

it("刷新旧答案仅时间变化时不堆叠旧记录，发生变化才可对照，且不会改动云端原文", async () => {
  const c = {
    ...freshThread(),
    title: "查询记录",
    turns: [
      {
        mode: "chat" as const,
        status: "done" as const,
        scope: "exclude" as const,
        question: "center 发布了吗？",
        answer:
          "center 已发布，当前生效的是 v7。最新草稿 v9 尚未发布。\n查询于 2026-01-01 12:00:00",
        sources: ["智能词库 · 状态查询", "center"]
      }
    ]
  };
  api.get.mockResolvedValueOnce({
    revision: 1,
    document: encode({ format: 2, threads: [c], library: [], templates: [] })
  });
  studio();
  fireEvent.click(await screen.findByRole("button", { name: "刷新结果" }));
  action("查找");
  fireEvent.click(await screen.findByText(/center · 中心/));
  const group = await screen.findByRole("group", { name: "center 发布状态" });
  expect(screen.queryByText("查看原查询记录")).toBeNull();
  api.entryStates.mockResolvedValueOnce([
    {
      entry_id: "center-id",
      revision: 9,
      current: { revision: 9 },
      status: "published",
      has_unpublished_changes: false
    }
  ]);
  action("刷新结果");
  await within(group).findByText("没有未发布修改");
  fireEvent.click(screen.getByText("查看原查询记录"));
  expect(screen.getByText(/center 已发布.*v7/)).toBeVisible();
  expect(api.save).not.toHaveBeenCalled();
  expect(screen.getAllByRole("article")).toHaveLength(1);
});
it("询问此前发布情况时，结构化答复保留无法判断历史的限定", async () => {
  studio();
  await askStatus("center v6 发布过吗");
  const group = await screen.findByRole("group", { name: "center 发布状态" });
  expect(group).toHaveTextContent(/v6 .*无法据此判断是否曾发布/);
});
it("快捷查询未找到记录时明确提示，不静默消失", async () => {
  api.entryStates.mockResolvedValueOnce([]);
  studio();
  fireEvent.click(await screen.findByRole("button", { name: "查词条状态" }));
  fireEvent.change(screen.getByLabelText("搜索词头"), {
    target: { value: "center" }
  });
  action("查找");
  fireEvent.click(await screen.findByText(/center · 中心/));
  await screen.findByText(/未找到该词条/);
  expect(screen.queryByRole("article")).toBeNull();
  expect(api.chat).not.toHaveBeenCalled();
});
it("引用后再选相同 ID 不重复插入一组操作", async () => {
  studio();
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  action("引用词条");
  fireEvent.change(screen.getByLabelText("搜索词头"), {
    target: { value: "center" }
  });
  action("查找");
  expect(
    await screen.findByRole("button", { name: /center · 中心.*已引用/ })
  ).toBeDisabled();
  expect(
    screen.getAllByRole("group", { name: "词条引用 center" })
  ).toHaveLength(1);
});
it("刷新旧答案不应该把当前追问对象的状态从输入区抹掉", async () => {
  studio();
  await askStatus("center 发布了吗");
  await screen.findByRole("group", { name: "center 发布状态" });
  await askStatus("bank 发布了吗");
  const focus = await screen.findByRole("group", { name: "追问对象 bank" });
  expect(focus).toHaveTextContent(/已发布 v7/);
  fireEvent.click(screen.getAllByRole("button", { name: "刷新结果" })[0]!);
  await waitFor(() => expect(api.entryStates).toHaveBeenCalledTimes(3));
  expect(focus).toHaveTextContent(/已发布 v7/);
  await askStatus("现在呢？");
  await waitFor(() =>
    expect(api.entryStates).toHaveBeenNthCalledWith(4, ["private-id"])
  );
});

it("同形不同义的旧引用必须选择不同 ID，批量结果保留各自的释义", async () => {
  const c = {
    ...freshThread(),
    title: "两个 bank",
    references: [
      { name: "bank · v9", text: "银行" },
      { name: "bank · v9", text: "河岸" }
    ]
  };
  api.get.mockResolvedValueOnce({
    revision: 1,
    document: encode({ format: 2, threads: [c], library: [], templates: [] })
  });
  const result = await api.list({ headword: "bank" });
  api.list.mockResolvedValue({
    ...result,
    items: [
      ...result.items,
      { ...result.items[0]!, id: "river-id", gloss: "河岸" }
    ],
    pagination: { ...result.pagination, total: 2 }
  });
  studio();
  fireEvent.click(
    (await screen.findAllByRole("button", { name: "重新关联 bank" }))[0]!
  );
  action("查找");
  fireEvent.click(await screen.findByText(/bank · 银行/));
  await screen.findByText(/已发布 v7/);
  action("重新关联 bank");
  action("查找");
  expect(
    await screen.findByRole("button", { name: /bank · 银行/ })
  ).toBeDisabled();
  fireEvent.click(await screen.findByText(/bank · 河岸/));
  await waitFor(() => expect(api.entryStates).toHaveBeenCalledTimes(2));
  await askStatus("这些都发布了吗");
  const article = await screen.findByRole("article");
  expect(api.entryStates).toHaveBeenNthCalledWith(3, [
    "private-id",
    "river-id"
  ]);
  expect(article).toHaveTextContent(/银行.*河岸/);
});
it("普通对话后的省略问句不被旧引用拦截，新的状态提问仍可查询", async () => {
  studio();
  await attachEntry("bank");
  await screen.findByText(/已发布 v7/);
  await askStatus("解释 bank 在句子里的意思");
  await screen.findByText("分级规则");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "发送" })).toBeInTheDocument()
  );
  await askStatus("这个呢？");
  await waitFor(() => expect(api.chat).toHaveBeenCalledTimes(2));
  expect(api.entryStates).toHaveBeenCalledTimes(1);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "发送" })).toBeInTheDocument()
  );
  await askStatus("这个词条发布了吗");
  expect(
    await screen.findByRole("group", { name: "bank 发布状态" })
  ).toBeVisible();
});
it("预览回读不能覆盖引用版本，后续提问能区分引用 v9、草稿 v10 和生效 v7", async () => {
  studio();
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  api.entryStates.mockResolvedValueOnce([
    {
      entry_id: "center-id",
      status: "published",
      revision: 10,
      current: { revision: 7 },
      has_unpublished_changes: true
    }
  ]);
  await askStatus("当前这个词条发布了吗");
  const group = await screen.findByRole("group", { name: "center 发布状态" });
  expect(group).toHaveTextContent(/生效版本\s*v7.*最新草稿\s*v10.*引用时为 v9/);
  await waitFor(() =>
    expect(
      decode(api.save.mock.calls.at(-1)![0].document).threads[0]?.turns[0]
        ?.answer
    ).toContain("引用时为 v9")
  );
});

it("点名多个已关联的词时一次查询所有目标，不要求选其中一个", async () => {
  studio();
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  await attachEntry("bank");
  await waitFor(() => expect(api.entryStates).toHaveBeenCalledTimes(2));
  await askStatus("bank 和 center 都发布了吗？");
  const article = await screen.findByRole("article");
  expect(api.entryStates).toHaveBeenNthCalledWith(3, [
    "private-id",
    "center-id"
  ]);
  expect(within(article).getAllByRole("group")).toHaveLength(2);
  expect(api.chat).not.toHaveBeenCalled();
});
it("两个点名词条没有引用时逐个确认，取消第二项不保存半份答案", async () => {
  studio();
  await askStatus("center、bank 发布了吗？");
  const first = await screen.findByRole("textbox", { name: "搜索词头" });
  expect(first).toHaveValue("center");
  action("查找");
  fireEvent.click(await screen.findByText(/center · 中心/));
  expect(screen.getByLabelText("搜索词头")).toHaveValue("bank");
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "关闭" })
  );
  expect(screen.getByPlaceholderText("输入要求，或粘贴截图")).toHaveValue(
    "center、bank 发布了吗？"
  );
  expect(api.entryStates).not.toHaveBeenCalled();
  expect(api.chat).not.toHaveBeenCalled();
  expect(api.save).not.toHaveBeenCalled();
});

it("助手入口以对话为默认，斜杠菜单可键盘选择或取消，资料文字不会自行执行", async () => {
  studio();
  const input = await screen.findByRole("textbox", { name: "对话" });
  expect(screen.queryByRole("radiogroup", { name: "工作模式" })).toBeNull();
  fireEvent.change(input, { target: { value: "/" } });
  expect(screen.getByRole("listbox", { name: "技能" })).toBeVisible();
  fireEvent.keyDown(input, { key: "Escape" });
  expect(screen.queryByRole("listbox")).toBeNull();
  fireEvent.change(input, { target: { value: "/试" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(screen.getByRole("textbox", { name: "试生成" })).toBeVisible();
  action("返回对话");
  await attachEntry("bank");
  await screen.findByText(/已发布 v7/);
  expect(api.chat).not.toHaveBeenCalled();
  await askStatus("/status center");
  await screen.findByRole("group", { name: "center 发布状态" });
  expect(api.entryStates).toHaveBeenLastCalledWith(["center-id"]);
  expect(api.chat).not.toHaveBeenCalled();
});
it("自动选择提炼规则，使用上一条未采纳的候选批量确认后临时试生成", async () => {
  studio();
  api.chat
    .mockResolvedValueOnce("仅使用校园场景")
    .mockResolvedValueOnce("苹果")
    .mockResolvedValueOnce("银行");
  await askStatus("帮我把这段讨论整理成可复用的释义规则");
  await screen.findByRole("button", { name: "采用并试生成" });
  expect(api.chat.mock.calls[0]?.[0]).toMatchObject({ mode: "template" });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "发送" })).toBeInTheDocument()
  );
  await askStatus("用刚才的规则试一下 apple、bank、apple");
  const confirm = within(
    await screen.findByRole("dialog", { name: "确认试生成" })
  );
  expect(confirm.getByText(/预计调用 2 次/)).toBeVisible();
  expect(api.chat).toHaveBeenCalledTimes(1);
  fireEvent.click(confirm.getByRole("button", { name: "开始试生成" }));
  await screen.findByText("银行");
  expect(api.chat.mock.calls.slice(1).map((c) => c[0])).toMatchObject([
    {
      mode: "preview",
      instructions: "仅使用校园场景",
      question: expect.stringContaining("apple"),
      history: [],
      references: []
    },
    {
      mode: "preview",
      instructions: "仅使用校园场景",
      question: expect.stringContaining("bank"),
      history: [],
      references: []
    }
  ]);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "发送" })).toBeInTheDocument()
  );
  await askStatus("解释刚才的区别");
  await waitFor(() =>
    expect(api.chat.mock.calls.at(-1)?.[0]).toMatchObject({
      mode: "chat",
      instructions: ""
    })
  );
});
it("斜杠指令指定工具，未知技能与缺少参数不会误调用模型", async () => {
  studio();
  for (const value of [
    "/publish center",
    "/preview",
    "/unknown xyz",
    "帮我直接发布 center"
  ]) {
    await askStatus(value);
    if (value === "/preview") {
      expect(screen.getByRole("textbox", { name: "试生成" })).toHaveValue("");
      action("返回对话");
    }
    expect(api.chat).not.toHaveBeenCalled();
    expect(api.entryStates).not.toHaveBeenCalled();
  }
  await askStatus("/rules 按小学难度");
  await waitFor(() =>
    expect(api.chat.mock.calls[0]?.[0]).toMatchObject({
      mode: "template",
      question: "按小学难度"
    })
  );
});
it("批量确认取消保留输入，不派发预估或模型请求", async () => {
  givenThread();
  studio();
  await screen.findByText("校园规则");
  const q = "按当前规则试生成 center、bank";
  await askStatus(q);
  const dialog = within(
    await screen.findByRole("dialog", { name: "确认试生成" })
  );
  fireEvent.click(dialog.getByRole("button", { name: "取消" }));
  expect(screen.getByRole("textbox", { name: "对话" })).toHaveValue(q);
  expect(api.chat).not.toHaveBeenCalled();
});
it("模型给出的技能建议只填入编辑框，必须由用户主动发送", async () => {
  studio();
  api.chat.mockResolvedValueOnce("可以试写。\n/preview apple");
  await askStatus("你觉得 apple 应该怎么处理？");
  const button = await screen.findByRole("button", {
    name: /使用建议.*preview apple/
  });
  fireEvent.click(button);
  expect(screen.getByRole("textbox", { name: "对话" })).toHaveValue(
    "/preview apple"
  );
  expect(api.chat).toHaveBeenCalledTimes(1);
  action("发送");
  await waitFor(() =>
    expect(api.chat.mock.calls[1]?.[0]).toMatchObject({
      mode: "preview",
      question: expect.stringContaining("apple")
    })
  );
});
it("多步请求先提炼，规则确认前不会继续派发试生成", async () => {
  studio();
  api.chat.mockResolvedValueOnce("每个词义只写一条例句");
  await askStatus("先把材料整理成规则，再试一下 apple、bank");
  const next = await screen.findByRole("button", {
    name: /用这版规则试生成 2 个词/
  });
  expect(api.chat).toHaveBeenCalledTimes(1);
  fireEvent.click(next);
  expect(
    await screen.findByRole("dialog", { name: "确认试生成" })
  ).toBeVisible();
  expect(api.chat).toHaveBeenCalledTimes(1);
  action("开始试生成");
  await waitFor(() => expect(api.chat).toHaveBeenCalledTimes(3));
  await waitFor(() =>
    expect(screen.getByRole("textbox", { name: "对话" })).toBeEnabled()
  );
  expect(screen.getByRole("textbox", { name: "对话" })).toHaveValue("");
  expect(screen.getByRole("button", { name: "发送" })).toBeDisabled();
});
it("不把工具内部指令显示成用户消息，重试预览使用原规则而非当前模板", async () => {
  studio();
  api.chat
    .mockResolvedValueOnce("仅用校园里的例子")
    .mockResolvedValueOnce("一份候选");
  await askStatus("根据这段要求提炼规则，再试一下 center");
  fireEvent.click(
    await screen.findByRole("button", { name: /用这版规则试生成 1 个词/ })
  );
  action("开始试生成");
  await screen.findByText("一份候选");
  expect(screen.queryByText(/^按照当前规则生成词条数据/)).toBeNull();
  expect(screen.getByText(/词条预览 · center/)).toBeVisible();
  await waitFor(() =>
    expect(
      screen.getAllByRole("button", { name: "重新生成" }).at(-1)
    ).toBeEnabled()
  );
  fireEvent.click(screen.getAllByRole("button", { name: "重新生成" }).at(-1)!);
  await waitFor(() =>
    expect(api.chat.mock.calls[2]?.[0]).toMatchObject({
      mode: "preview",
      instructions: "仅用校园里的例子",
      history: [],
      references: []
    })
  );
});
it("空命令选项点击发送与回车一致，技能按钮可直接触发键盘导航", async () => {
  studio();
  const textbox = await screen.findByRole("textbox", { name: "对话" });
  fireEvent.change(textbox, { target: { value: "/试" } });
  action("发送");
  expect(screen.getByRole("textbox", { name: "试生成" })).toBeVisible();
  action("返回对话");
  action("技能");
  const button = screen.getByRole("button", { name: "技能" });
  fireEvent.keyDown(button, { key: "ArrowDown" });
  fireEvent.keyDown(button, { key: "Enter" });
  expect(screen.getByRole("textbox", { name: "提炼规则" })).toBeVisible();
  expect(api.chat).not.toHaveBeenCalled();
});
it("自动批量中断后保留剩余词，未开始项不触发模型", async () => {
  givenThread();
  studio();
  await screen.findByText("校园规则");
  api.chat
    .mockResolvedValueOnce("第一条")
    .mockRejectedValueOnce(new HttpError(429, "稍后"));
  await askStatus("试生成 apple、bank、center");
  fireEvent.click(await screen.findByRole("button", { name: "开始试生成" }));
  await waitFor(() => expect(api.chat).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "发送" })).toBeInTheDocument()
  );
  expect(screen.getByRole("textbox", { name: "对话" })).toHaveValue(
    "/preview bank, center"
  );
  expect(api.chat).toHaveBeenCalledTimes(2);
});
it("使用临时规则的批量预览失败后保留剩余词和临时规则，重新发送须确认", async () => {
  studio();
  api.chat
    .mockResolvedValueOnce("使用小学校园词汇")
    .mockResolvedValueOnce("苹果")
    .mockRejectedValueOnce(new HttpError(429, "稍后"));
  await askStatus("提炼释义规则，再试一下 apple、bank、center");
  fireEvent.click(
    await screen.findByRole("button", { name: /用这版规则试生成 3 个词/ })
  );
  action("开始试生成");
  await waitFor(() => expect(api.chat).toHaveBeenCalledTimes(3));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "发送" })).toBeInTheDocument()
  );
  expect(screen.getByRole("textbox", { name: "对话" })).toHaveValue(
    "/preview bank, center"
  );
  action("发送");
  const dialog = await screen.findByRole("dialog", { name: "确认试生成" });
  expect(dialog).toHaveTextContent(/使用小学校园词汇/);
  expect(api.chat).toHaveBeenCalledTimes(3);
});

function inspectionEntry() {
  const row = {
    entry_id: "center-id",
    revision: 9,
    lifecycle_revision: 4,
    medium_locale: "zh-Hans",
    status: "published",
    has_unpublished_changes: true,
    current: { revision: 7, id: "publication-private" }
  };
  api.entryStates.mockResolvedValue([row]);
  const draft = {
    schema_version: 1,
    headword: "center",
    forms: [],
    meanings: [
      {
        id: "private-meaning-key",
        part_of_speech: "noun",
        level: "B1",
        definitions: [
          {
            id: "internal-definition",
            locale: "en",
            text: "the middle of something",
            style: "definition",
            level: "B1",
            voice_profile: { opaque: "private-audio-location" }
          }
        ],
        equivalents: []
      }
    ]
  };
  const entry = {
    id: row.entry_id,
    owner_id: "private-owner",
    revision: 9,
    target_language: "en",
    draft
  };
  api.draftEntry.mockResolvedValue(entry);
  const old = structuredClone(draft);
  old.meanings[0]!.definitions[0]!.text = "the midpoint";
  api.publication.mockResolvedValue({
    ...row,
    current: {
      ...row.current,
      entry_id: row.entry_id,
      snapshot: { draft: old, sentence_resources: [] }
    }
  });
  api.publicationPreview.mockResolvedValue({
    entry_id: row.entry_id,
    revision: 9,
    lifecycle_revision: 4,
    can_publish: false,
    issues: [
      {
        field: "level",
        node_id: "private-meaning-key",
        message: "请选择词义等级"
      }
    ],
    warnings: [{ field: "audio", node_id: "a", message: "缺少读音" }],
    preview_token: "private-token"
  });
  return { entry, row };
}
it("词条诊断、版本对比与发布检查沿用同一目标，不请求模型或存内部信息", async () => {
  inspectionEntry();
  studio();
  await askStatus("center 还缺什么？");
  await screen.findByText(/添加基本词性和原形/);
  await askStatus("草稿和发布版有什么区别？");
  await screen.findByText(/the midpoint/);
  await screen.findByText(/the middle of something/);
  await askStatus("为什么还不能发布？");
  await screen.findByText(/请选择词义等级/);
  await screen.findByText(/缺少读音/);
  expect(api.publicationPreview).toHaveBeenCalledExactlyOnceWith("center-id", {
    base_revision: 9,
    base_lifecycle_revision: 4,
    poll_only: true
  });
  expect(api.chat).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(
      decode(api.save.mock.calls.at(-1)![0].document).threads[0]?.turns
    ).toHaveLength(3)
  );
  const saved = api.save.mock.calls.at(-1)![0].document;
  expect(saved).not.toMatch(
    /private-|internal-definition|the midpoint|the middle/
  );
  expect(
    decode(saved).threads[0]?.turns.every((t) => t.scope === "exclude")
  ).toBe(true);
});
it("发布检查禁止在拒绝访问后使用模型或旧结论兜底，重试走原只读请求", async () => {
  inspectionEntry();
  api.publicationPreview.mockRejectedValueOnce(new HttpError(403, "denied"));
  studio();
  await askStatus("/check center");
  await screen.findByText(/无权执行这项检查/);
  expect(screen.queryByRole("article")).toBeNull();
  action("重试");
  await screen.findByText(/暂不能发布/);
  expect(api.chat).not.toHaveBeenCalled();
  expect(
    api.publicationPreview.mock.calls.every((c) => c[1]?.poll_only === true)
  ).toBe(true);
});
it("内容审查先展示可见问题，AI 审查二次确认且不带旧对话、图片和私有标识", async () => {
  inspectionEntry();
  givenThread();
  studio();
  await screen.findByText("校园规则");
  await askStatus("/review center");
  fireEvent.click(await screen.findByRole("button", { name: "AI 审查" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "确认 AI 审查" })
  );
  await dialog.findByText(/the middle of something/);
  expect(api.chat).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "开始审查" }));
  await screen.findByText("分级规则");
  expect(api.chat).toHaveBeenCalledTimes(1);
  const body = api.chat.mock.calls[0]![0];
  expect(body).toMatchObject({
    mode: "chat",
    history: [],
    instructions: "",
    references: [{ text: expect.stringContaining("the middle of something") }]
  });
  expect(JSON.stringify(body)).not.toMatch(
    /private-|internal-definition|校园|images|center-id/
  );
});
it("AI 审查确认前草稿被改动时必须重新核对，不得把过期文字发给模型", async () => {
  const { entry } = inspectionEntry();
  studio();
  await askStatus("审查 center 的释义");
  fireEvent.click(await screen.findByRole("button", { name: "AI 审查" }));
  await screen.findByText(/the middle of something/);
  api.draftEntry.mockResolvedValue({ ...entry, revision: 10 });
  action("开始审查");
  await screen.findByText(/检查期间词条或关联例句已变化/);
  expect(api.chat).not.toHaveBeenCalled();
});
it("从技能菜单发起版本对比，同名词条必须选定后才能加载草稿", async () => {
  inspectionEntry();
  const res = await api.list({ headword: "center" });
  api.list.mockResolvedValueOnce({
    ...res,
    items: [...res.items, { ...res.items[0]!, id: "second", gloss: "中锋" }],
    pagination: { ...res.pagination, total: 2 }
  });
  studio();
  fireEvent.click(await screen.findByRole("button", { name: "技能" }));
  fireEvent.click(screen.getByRole("option", { name: "版本对比" }));
  const input = await screen.findByRole("textbox", { name: "搜索词头" });
  fireEvent.change(input, { target: { value: "center" } });
  action("查找");
  await screen.findByText(/center · 中锋/);
  expect(api.draftEntry).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText(/center · 中心/));
  await screen.findByText(/the midpoint/);
  expect(api.publication).toHaveBeenCalledWith("center-id");
});
it("从引用旁直接做发布检查，阻塞与提醒分别计数并避免重复对话", async () => {
  inspectionEntry();
  studio();
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  action("词条操作 center");
  fireEvent.click(await screen.findByRole("menuitem", { name: "发布检查" }));
  await screen.findByText(/1 项阻塞/);
  expect(screen.getByText(/1 条提醒/)).toBeVisible();
  action("刷新结果");
  await waitFor(() => expect(api.publicationPreview).toHaveBeenCalledTimes(2));
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(api.chat).not.toHaveBeenCalled();
});
it("AI 审查恢复原问题时不暴露历史详情，刷新后先重新确认目标", async () => {
  inspectionEntry();
  const page = studio();
  await askStatus("/review center");
  fireEvent.click(await screen.findByRole("button", { name: "AI 审查" }));
  await screen.findByText(/the middle of something/);
  expect(screen.getByRole("dialog")).toHaveTextContent("DeepSeek Flash · 关闭");
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "取消" })
  );
  await waitFor(() => expect(api.save).toHaveBeenCalled());
  const saved = api.save.mock.calls.at(-1)![0];
  page.unmount();
  api.get.mockResolvedValueOnce(saved);
  studio();
  fireEvent.click(await screen.findByRole("button", { name: "刷新结果" }));
  expect(screen.getByLabelText("搜索词头")).toHaveValue("center");
  action("查找");
  fireEvent.click(await screen.findByText(/center · 中心/));
  expect(await screen.findByRole("button", { name: "AI 审查" })).toBeVisible();
  expect(api.chat).not.toHaveBeenCalled();
});
it("检查词条期间切换会话，迟到详情不能进入新会话或继续预检", async () => {
  const { entry } = inspectionEntry();
  let finish!: (row: typeof entry) => void;
  api.draftEntry.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  studio();
  await askStatus("/check center");
  await waitFor(() => expect(api.draftEntry).toHaveBeenCalled());
  action("新对话");
  finish(entry);
  await askStatus("apple 发布了吗");
  await screen.findByRole("group", { name: "apple 发布状态" });
  expect(api.publicationPreview).not.toHaveBeenCalled();
  expect(screen.getAllByRole("article")).toHaveLength(1);
});
it("AI 审查重复点击和停止不能产生第二次请求或展示迟到回答", async () => {
  inspectionEntry();
  let finish!: (text: string) => void;
  api.chat.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  studio();
  await askStatus("/review center");
  fireEvent.click(await screen.findByRole("button", { name: "AI 审查" }));
  const begin = await screen.findByRole("button", { name: "开始审查" });
  fireEvent.click(begin);
  fireEvent.click(begin);
  await waitFor(() => expect(api.chat).toHaveBeenCalledTimes(1));
  action("停止生成");
  finish("迟到审查结果");
  await screen.findByText("已停止");
  expect(screen.queryByText("迟到审查结果")).toBeNull();
  expect(api.chat).toHaveBeenCalledTimes(1);
});
it("工作台请求下一步建议，AI 审查不携带同一要求", async () => {
  inspectionEntry();
  studio();
  await askStatus("解释 apple 的用法");
  await waitFor(() => expect(api.chat).toHaveBeenCalledTimes(1));
  expect(api.chat.mock.calls[0]?.[0]).toMatchObject({
    requirements: [
      "本轮是工作台普通对话，可在回答后提出一个需编辑确认的技能建议。"
    ]
  });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "发送" })).toBeInTheDocument()
  );
  await askStatus("/review center");
  fireEvent.click(await screen.findByRole("button", { name: "AI 审查" }));
  fireEvent.click(await screen.findByRole("button", { name: "开始审查" }));
  await waitFor(() => expect(api.chat).toHaveBeenCalledTimes(2));
  expect(api.chat.mock.calls[1]?.[0]).not.toHaveProperty("requirements");
});

it("交付回归：点名多个目标时不限制为已有无关引用", async () => {
  studio();
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  await attachEntry("bank");
  await waitFor(() => expect(api.entryStates).toHaveBeenCalledTimes(2));
  await askStatus("/check apple, banana");
  const input = await screen.findByLabelText("搜索词头");
  expect(input).not.toHaveAttribute("readonly");
  expect(api.publicationPreview).not.toHaveBeenCalled();
});
it("交付回归：AI 审查和普通生成共用运行及停止状态", async () => {
  inspectionEntry();
  studio();
  await askStatus("/review center");
  await screen.findByRole("button", { name: "AI 审查" });
  await askStatus("/review center");
  api.chat.mockImplementationOnce(() => new Promise<string>(() => {}));
  fireEvent.click(
    (await screen.findAllByRole("button", { name: "AI 审查" }))[0]!
  );
  fireEvent.click(await screen.findByRole("button", { name: "开始审查" }));
  await waitFor(() => expect(api.chat).toHaveBeenCalledTimes(1));
  expect(screen.getByRole("textbox", { name: "对话" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "AI 审查" })).toBeDisabled();
  action("停止生成");
  await waitFor(() =>
    expect(screen.getByRole("textbox", { name: "对话" })).toBeEnabled()
  );
  expect(api.chat).toHaveBeenCalledTimes(1);
});
it("交付回归：重新生成手动普通问答保留原任务", async () => {
  studio();
  await askStatus("/chat 试生成 run");
  await screen.findByText("分级规则");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "重新生成" })).toBeEnabled()
  );
  action("重新生成");
  await waitFor(() => expect(api.chat).toHaveBeenCalledTimes(2));
  expect(api.chat.mock.calls[1]?.[0]).toMatchObject({
    mode: "chat",
    question: "试生成 run"
  });
});
it.each([false, true])(
  "交付回归：编辑旧问题校验不通过或取消后保留输入，已有规则 %s",
  async (hasRules) => {
    if (hasRules) givenThread();
    studio();
    await askStatus("讲解一个用法");
    await screen.findByText("分级规则");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "编辑并再次发送" })
      ).toBeEnabled()
    );
    action("编辑并再次发送");
    fireEvent.change(screen.getByRole("textbox", { name: "编辑并再次发送" }), {
      target: { value: "试生成 apple、bank" }
    });
    action("发送修改");
    if (hasRules)
      fireEvent.click(
        within(
          await screen.findByRole("dialog", { name: "确认试生成" })
        ).getByRole("button", { name: "取消" })
      );
    expect(screen.getByDisplayValue("试生成 apple、bank")).toBeVisible();
    expect(api.chat).toHaveBeenCalledTimes(1);
  }
);
it("交付回归：仅有排除的状态查询不能作为提炼资料", async () => {
  studio();
  await askStatus("center 发布了吗");
  await screen.findByRole("group", { name: "center 发布状态" });
  await askStatus("/rules ");
  expect(api.chat).not.toHaveBeenCalled();
  await screen.findByText(/补充问题或添加参考资料/);
});
it("交付回归：试生成结果页从引用检查发布后直接看到报告，保留词单", async () => {
  inspectionEntry();
  studio();
  await attachEntry("center");
  await screen.findByText(/已发布 v7/);
  action("技能");
  fireEvent.click(screen.getByRole("option", { name: "试生成" }));
  fireEvent.change(screen.getByRole("textbox", { name: "试生成" }), {
    target: { value: "apple" }
  });
  action("试 1 个词");
  await screen.findByText("分级规则");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "词条操作 center" })
    ).toBeEnabled()
  );
  action("词条操作 center");
  fireEvent.click(await screen.findByRole("menuitem", { name: "发布检查" }));
  await screen.findByText("暂不能发布");
  action("技能");
  fireEvent.click(screen.getByRole("option", { name: "试生成" }));
  expect(screen.getByRole("textbox", { name: "试生成" })).toHaveValue("apple");
});

it("旧问题查询失败后修改输入，点击旧请求的重试不能清空新编辑", async () => {
  studio();
  await askStatus("先解释 bank");
  await screen.findByText("分级规则");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "编辑并再次发送" })).toBeEnabled()
  );
  action("编辑并再次发送");
  api.entryStates.mockRejectedValueOnce(new Error("offline"));
  const editor = screen.getByRole("textbox", { name: "编辑并再次发送" });
  fireEvent.change(editor, { target: { value: "/status apple" } });
  action("发送修改");
  await screen.findByText(/无法读取发布状态/);
  fireEvent.change(editor, { target: { value: "另一条尚未发送的问题" } });
  action("重试");
  await screen.findByRole("group", { name: "apple 发布状态" });
  expect(screen.getByDisplayValue("另一条尚未发送的问题")).toBeVisible();
});
it("复查回归：没有执行预检时不显示零阻塞或零提醒", async () => {
  inspectionEntry();
  studio();
  await askStatus("center v8 能发布吗");
  await screen.findByText(/本次未检查/);
  expect(screen.queryByText(/0 项阻塞|0 条提醒/)).toBeNull();
  expect(api.publicationPreview).not.toHaveBeenCalled();
});

it("复查回归：版本角色不符时首次查询和刷新都不能读取其他版本", async () => {
  inspectionEntry();
  studio();
  await askStatus("对比 center 的草稿 v7 vs 发布版 v9");
  await screen.findByText(/只能比较最新草稿/);
  const count = api.entryStates.mock.calls.length;
  action("刷新结果");
  await waitFor(() =>
    expect(api.entryStates.mock.calls.length).toBeGreaterThan(count)
  );
  await screen.findByText(/只能比较最新草稿/);
  expect(api.publication).not.toHaveBeenCalled();
  await askStatus("对比 center 的草稿 v9 vs 发布版 v7");
  await screen.findByText(/the midpoint/);
  expect(api.publication).toHaveBeenCalledTimes(1);
});
