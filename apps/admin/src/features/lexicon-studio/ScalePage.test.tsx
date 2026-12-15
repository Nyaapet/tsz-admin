import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { HttpError } from "@tsz/api-client";
import { studioStorage } from "./studioStorage";
import { recall, remember } from "./images";
import type { Draft } from "./useDesk";

import {
  render,
  screen,
  fireEvent,
  waitFor,
  within
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { StudioPage } from "./StudioPage";
import { freshThread } from "./model";
import type { NextStudioChatInput, NextStudioChanges } from "@tsz/types";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  save: vi.fn(),
  chat: vi.fn(),
  scale: {
    catalog: vi.fn(),
    threads: vi.fn(),
    thread: vi.fn(),
    estimate: vi.fn(),
    receipt: vi.fn(),
    changes: vi.fn()
  }
}));
vi.mock("@/lib/auth", () => ({
  lexiconStudio: api,
  useAuthStore: () => "isolated-paging",
  api: {}
}));
it("按需预估和账本查询不派发模型，真实 0、未知和搜索定位独立显示", async () => {
  const first = { ...freshThread(), title: "例句模板", rules: "使用校园场景" };
  const second = {
    ...freshThread(),
    title: "旧资料",
    turns: [
      {
        mode: "chat",
        question: "旧问题",
        answer: "ruler",
        status: "done",
        sources: []
      }
    ]
  };
  const row = (c: typeof first | typeof second) => ({
    id: c.id,
    title: c.title,
    pinned: false,
    archived: false,
    revision: 3,
    turn_count: c.turns.length
  });
  api.scale.catalog.mockResolvedValue({
    revision: 1,
    document: JSON.stringify({ format: 2, templates: [], library: [] })
  });
  api.scale.threads.mockImplementation(async ({ q }) => ({
    page: 1,
    page_size: 30,
    revision: 3,
    total: q ? 1 : 2,
    items: q
      ? [{ ...row(second), match_index: 0, match_text: "ruler" }]
      : [row(first), row(second)]
  }));
  api.scale.thread.mockImplementation(async (id) => ({
    revision: 3,
    document: JSON.stringify(id === first.id ? first : second)
  }));
  api.scale.estimate.mockResolvedValue({
    input_tokens: 340,
    sent_tokens: 340,
    window_tokens: 1048576,
    output_tokens: 8192,
    compressed: false,
    fixed_tokens: 340,
    image_tokens: 0,
    history_messages: 0,
    recent_messages: 0,
    excerpt_messages: 0
  });
  api.scale.receipt.mockImplementation(async ({ request_id }) => ({
    request_id,
    call_id: crypto.randomUUID(),
    input_tokens: 37,
    output_tokens: 4,
    duration_ms: 36,
    cache_hit_tokens: 0,
    cache_miss_tokens: 37
  }));
  api.scale.changes.mockImplementation(async (input: NextStudioChanges) => ({
    revision: 4,
    threads: input.upserts.map((doc) => ({
      id: JSON.parse(doc.document).id,
      revision: 4
    })),
    catalog_revision: 1
  }));
  api.chat.mockImplementation(
    async (_input: NextStudioChatInput, delta: (s: string) => void) => {
      delta("预览文本");
      return "预览文本";
    }
  );
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
  fireEvent.click(await screen.findByRole("radio", { name: "试词" }));
  fireEvent.change(screen.getByRole("textbox", { name: "试词" }), {
    target: { value: "lend" }
  });
  expect(api.scale.estimate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "预估输入" }));
  const view = within(await screen.findByRole("dialog"));
  expect(await view.findByText(/340 \/ 1,048,576/)).toBeVisible();
  expect(api.chat).not.toHaveBeenCalled();
  expect(api.scale.changes).not.toHaveBeenCalled();
  fireEvent.click(view.getAllByRole("button", { name: "关闭" }).at(-1)!);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "试 1 个词" }));
  await screen.findByText("预览文本");
  await waitFor(() => expect(api.scale.changes).toHaveBeenCalled());
  const { request_id, ...body } = api.chat.mock.calls[0]![0];
  expect(api.scale.estimate.mock.calls[0]![0]).toMatchObject(body);
  expect(api.scale.receipt).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "批次用量" }));
  const stats = within(await screen.findByRole("dialog"));
  expect(await stats.findByText(/缓存命中率 · 0%/)).toBeVisible();
  expect(api.scale.receipt.mock.calls[0]?.[0]).toEqual({ request_id });
  fireEvent.click(stats.getAllByRole("button", { name: "关闭" }).at(-1)!);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "ruler" }
  });
  fireEvent.click(await screen.findByRole("button", { name: /旧资料.*ruler/ }));
  expect(await screen.findByText("ruler")).toBeVisible();
  expect(api.scale.thread).toHaveBeenCalledTimes(2);
  expect(api.chat).toHaveBeenCalledOnce();
  expect(api.get).not.toHaveBeenCalled();
  expect(api.save).not.toHaveBeenCalled();
});

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  vi.stubGlobal("indexedDB", new IDBFactory());
});
afterEach(() => vi.unstubAllGlobals());

const account = "isolated-paging";
async function seed(id: string, draft: Draft) {
  await studioStorage(indexedDB, "drafts", "readwrite", (s) => {
    s.put({ id, tab: "old", time: 1, draft }, [account, id, "old"]);
    return () => undefined;
  });
}
function setupPage(other = "B", outside = false) {
  const a = { ...freshThread(), id: "A", title: "首页会话" };
  const b = {
    ...freshThread(),
    id: other,
    title: "草稿会话",
    turns: [
      {
        question: "旧提问",
        answer: "旧回答",
        mode: "chat",
        status: "done",
        sources: []
      }
    ]
  };
  api.scale.catalog.mockResolvedValue({
    revision: 1,
    document: JSON.stringify({ format: 2, templates: [], library: [] })
  });
  api.scale.threads.mockImplementation(async ({ q }) => ({
    page: 1,
    page_size: 30,
    total: q ? 0 : outside ? 60 : 2,
    revision: 9,
    items: (q ? [] : outside ? [a] : [a, b]).map((c) => ({
      id: c.id,
      title: c.title,
      revision: 7,
      turn_count: c.turns.length,
      archived: false,
      pinned: false
    }))
  }));
  api.scale.thread.mockImplementation(async (id) => ({
    revision: 7,
    document: JSON.stringify(id === a.id ? a : b)
  }));
  api.chat.mockResolvedValue("新回答");
  api.scale.changes.mockResolvedValue({
    revision: 10,
    catalog_revision: 1,
    threads: [{ id: other, revision: 8 }]
  });
  return () =>
    render(
      <RouterProvider
        router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
      />
    );
}
it.each([true, false])(
  "无标签页记录时从本机草稿恢复云端详情和修订，跨页 %s",
  async (outside) => {
    await seed("B", { chat: "恢复问题" });
    setupPage("B", outside)();
    await screen.findByDisplayValue("恢复问题");
    expect(screen.queryByText("旧回答")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "发送" }));
    await waitFor(() => expect(api.scale.changes).toHaveBeenCalled());
    expect(api.scale.changes.mock.calls[0]![0].upserts[0]).toMatchObject({
      revision: 7,
      document: expect.stringContaining("旧回答")
    });
  }
);
it("摘要未读详情也能检索本机草稿和备注，点击先加载", async () => {
  sessionStorage.setItem("tsz:studio:" + account + ":active", "A");
  await seed("B", {
    chat: "本机例子",
    trials: [{ word: "cat", status: "done", selected: false, note: "测试备注" }]
  });
  setupPage()();
  const search = await screen.findByRole("searchbox");
  fireEvent.change(search, { target: { value: "测试备注" } });
  await screen.findByRole("button", { name: /草稿会话.*测试备注/ });
  fireEvent.change(search, { target: { value: "本机例子" } });
  fireEvent.click(
    await screen.findByRole("button", { name: /草稿会话.*本机例子/ })
  );
  await screen.findByText("旧回答");
  expect(screen.getByDisplayValue("本机例子")).toBeVisible();
});
it("跨页草稿读取失败不打开空壳，远端明确不存在后才允许本地编辑", async () => {
  sessionStorage.setItem("tsz:studio:" + account + ":active", "A");
  await seed("B", { chat: "等待核实" });
  setupPage("B", true)();
  const search = await screen.findByRole("searchbox");
  api.scale.thread
    .mockRejectedValueOnce(new HttpError(403, "denied"))
    .mockRejectedValueOnce(new HttpError(404, "missing"));
  fireEvent.change(search, { target: { value: "等待核实" } });
  fireEvent.click(await screen.findByRole("button", { name: /等待核实/ }));
  await waitFor(() => expect(api.scale.thread).toHaveBeenCalledTimes(2));
  const editor = screen.getByPlaceholderText("输入要求，或粘贴截图");
  expect(editor).toHaveValue("");
  fireEvent.click(await screen.findByRole("button", { name: "重试" }));
  await waitFor(() =>
    expect(screen.getByPlaceholderText("输入要求，或粘贴截图")).toHaveValue(
      "等待核实"
    )
  );
});
it("删除非当前会话发生冲突时隐藏待删摘要，放弃后保留原图", async () => {
  const img = {
    id: "img",
    name: "test.png",
    size: 8,
    data_url: "data:image/png;base64,iVBORw0KGgo="
  };
  await remember(account, "B", [img]);
  setupPage()();
  api.scale.changes.mockRejectedValueOnce(new HttpError(409, "changed"));
  fireEvent.click(await screen.findByRole("button", { name: /^草稿会话/ }));
  await screen.findByText("旧回答");
  fireEvent.click(screen.getByRole("button", { name: "首页会话" }));
  fireEvent.click(screen.getByRole("button", { name: "更多操作 · 草稿会话" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "删除会话" }));
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: "删除会话" })).getByRole(
      "button",
      { name: "删除会话" }
    )
  );
  const reload = "放弃本页改动并重新加载";
  const button = await screen.findByRole("button", { name: reload });
  expect.soft(screen.queryByRole("button", { name: /^草稿会话/ })).toBeNull();
  fireEvent.click(button);
  const pop = await screen.findByText(reload, {
    selector: ".ui-popover-title"
  });
  fireEvent.click(
    within(pop.parentElement!).getByRole("button", { name: /确定|确认/ })
  );
  await screen.findByRole("button", { name: /^草稿会话/ });
  expect(await recall(account, "B")).toEqual([img]);
});
it("继承属性名可正常打开会话", async () => {
  sessionStorage.setItem("tsz:studio:" + account + ":active", "constructor");
  setupPage("constructor")();
  await screen.findByText("旧回答");
});

it("本页新建且已保存的会话被淘汰后，点草稿会重新取回原问答", async () => {
  const mount = setupPage();
  const rows = Array.from({ length: 10 }, (_, i) => ({
    ...freshThread(),
    id: "older-" + i,
    title: "历史会话 " + i
  }));
  api.scale.threads.mockResolvedValue({
    page: 1,
    page_size: 30,
    total: rows.length,
    revision: 20,
    items: rows.map((c) => ({
      id: c.id,
      title: c.title,
      revision: 7,
      pinned: false,
      archived: false,
      turn_count: 0
    }))
  });
  let created: { id: string; title: string } | undefined;
  api.scale.thread.mockImplementation(async (id) => ({
    revision: 21,
    document: JSON.stringify(rows.find((c) => c.id === id) ?? created)
  }));
  api.scale.changes.mockImplementation(async (input: NextStudioChanges) => {
    created = JSON.parse(input.upserts[0]!.document);
    return {
      revision: 21,
      catalog_revision: 1,
      threads: [{ id: created!.id, revision: 21 }]
    };
  });
  mount();
  await screen.findByPlaceholderText("输入要求，或粘贴截图");
  fireEvent.click(await screen.findByRole("button", { name: "新对话" }));
  const editor = () => screen.getByPlaceholderText("输入要求，或粘贴截图");
  fireEvent.change(editor(), { target: { value: "本页新建" } });
  fireEvent.click(screen.getByRole("button", { name: "发送" }));
  await screen.findByText("新回答");
  await waitFor(() => expect(created).toBeDefined());
  fireEvent.change(editor(), { target: { value: "保留此稿" } });
  for (const c of rows.slice(1)) {
    fireEvent.click(await screen.findByTitle(c.title));
    await waitFor(() =>
      expect(screen.getByTitle(c.title)).toHaveAttribute("aria-current", "true")
    );
  }
  fireEvent.click(screen.getByTitle("本页新建"));
  await waitFor(() =>
    expect(api.scale.thread.mock.calls.at(-1)?.[0]).toBe(created!.id)
  );
  expect(await screen.findByText("新回答")).toBeVisible();
  expect(editor()).toHaveValue("保留此稿");
});
