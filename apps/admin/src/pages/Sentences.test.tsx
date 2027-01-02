import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App } from "@nyaapet/ui/admin/overlays";
import type {
  NextCapabilities,
  NextSentence,
  NextSentenceListItem,
  NextSentenceQuery,
  NextWorkspaceQuery
} from "@tsz/types";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { SentencesPage } from "./Sentences";

const mocks = vi.hoisted(() => ({
  legacyList: vi.fn(async () => ({ items: [], total: 0 })),
  list: vi.fn(),
  detail: vi.fn(),
  references: vi.fn(),
  searchByEntry: vi.fn(),
  workspaceList: vi.fn(),
  permissions: ["sentences.access", "words.access"]
}));

vi.mock("@/lib/auth", () => ({
  fetchSentenceReferencingEntries: mocks.references,
  searchSentencesByReferencingEntry: mocks.searchByEntry,
  api: {
    sentences: { list: mocks.legacyList },
    lexiconNext: {
      sentences: mocks.list,
      sentence: mocks.detail,
      workspaceList: mocks.workspaceList,
      capabilities: async (): Promise<NextCapabilities> => ({
        schema_version: 1,
        language_rules_version: "test",
        languages: [],
        manual_drafts: true,
        generation: false,
        publishing: true,
        sentence_details: true,
        sentence_associations: false
      }),
      equivalentCatalog: async () => ({ registers: [], domains: [] })
    }
  },
  useAuthStore: (select: (state: object) => unknown) =>
    select({
      profile: {
        id: "reader",
        role: "admin",
        permissions: mocks.permissions
      }
    }),
  usePermission: (permission: string) => permission === "sentences.access"
}));

it("搜索全部口音的新例句并从同一页面查看新版详情", async () => {
  const example: NextSentenceListItem = {
    id: "adbd9d91-1d42-467b-84b7-7850920cb3d5",
    owner_id: "editor",
    revision: 1,
    updated_at: "2026-12-08T01:00:00Z",
    reference_count: 2,
    locale: "en-GB",
    level: "B1",
    content: { version: 2, text: "The theatre is busy.", annotations: [] },
    translation_count: 1
  };
  const {
    id,
    owner_id,
    revision,
    updated_at,
    reference_count,
    locale,
    level,
    content
  } = example;
  const detail: NextSentence = {
    id,
    owner_id,
    revision,
    updated_at,
    reference_count,
    target_language: "en",
    draft: {
      schema_version: 1,
      variants: [
        {
          id: "uk",
          locale,
          level,
          content,
          translations: [
            {
              id: "translation",
              locale: "zh-Hans",
              style: "balanced_fluency",
              content: { version: 2, text: "剧院很热闹。", annotations: [] }
            }
          ]
        }
      ]
    }
  };
  mocks.detail.mockResolvedValue(detail);
  mocks.references.mockResolvedValue({
    items: [
      {
        sentence_id: id,
        entry_id: "word-id",
        headword: "theatre",
        kind: "word",
        medium_locale: "zh-Hans"
      },
      {
        sentence_id: id,
        entry_id: "phrase-id",
        headword: "go to the theatre",
        kind: "phrase",
        medium_locale: "zh-Hant"
      }
    ]
  });
  mocks.list.mockImplementation(async (query: NextSentenceQuery) => {
    const items =
      query.target_locale === "all" && query.keyword === "theatre"
        ? [example]
        : [];
    return {
      items,
      pagination: {
        page: query.page,
        page_size: query.page_size,
        total: items.length,
        total_pages: items.length
      }
    };
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <App>
          <SentencesPage />
        </App>
      </MemoryRouter>
    </QueryClientProvider>
  );

  await screen.findByText("暂无例句");
  fireEvent.change(screen.getByRole("textbox", { name: "例句关键词" }), {
    target: { value: " theatre " }
  });
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));
  const row = (await screen.findByText("The theatre is busy.")).closest("tr")!;
  expect(within(row).queryByRole("button", { name: "编辑" })).toBeNull();
  const word = await within(row).findByRole("link", { name: "theatre" });
  expect(word).toHaveAttribute(
    "href",
    "/lexicon-next/word-id?target_language=en&target_locale=en-GB&medium_locale=zh-Hans&step=meanings"
  );
  const phrase = within(row).getByRole("link", { name: "go to the theatre" });
  expect(phrase).toHaveAttribute(
    "href",
    "/lexicon-next/phrase-id?target_language=en&target_locale=en-GB&medium_locale=zh-Hant&step=meanings"
  );
  fireEvent.click(within(row).getByRole("button", { name: "查看" }));
  expect(await screen.findByText("剧院很热闹。")).toBeVisible();
  const drawer = screen.getByRole("dialog", { name: "查看例句" });
  expect(within(drawer).getByRole("link", { name: "theatre" })).toBeVisible();
  expect(
    within(drawer).getByRole("link", { name: "go to the theatre" })
  ).toBeVisible();
  expect(mocks.references).toHaveBeenCalledExactlyOnceWith([id]);
  expect(mocks.detail).toHaveBeenCalledWith(example.id);
  expect(mocks.legacyList).not.toHaveBeenCalled();
});

it("选择部分词头匹配，按同名词条 ID 与关键词搜索并从第 1 页计数", async () => {
  mocks.permissions = ["sentences.access", "words.access"];
  mocks.list
    .mockClear()
    .mockImplementation(async (query: NextSentenceQuery) => ({
      items: [],
      pagination: { page: query.page, page_size: 10, total: 21, total_pages: 3 }
    }));
  mocks.searchByEntry.mockClear();
  mocks.workspaceList.mockImplementation(async (query: NextWorkspaceQuery) => ({
    items:
      query.headword === "overw"
        ? [{ id: "word-id", headword: "overwhelmed", gloss: "不知所措" }]
        : [
            { id: "first-id", headword: "small talk", gloss: "闲聊" },
            { id: "second-id", headword: "small talk", gloss: "寒暄" }
          ],
    pagination: { page: 1, page_size: 20, total: 2, total_pages: 1 }
  }));
  mocks.searchByEntry.mockResolvedValue({
    items: [
      {
        id: "b14e2865-f97a-46da-9b1f-854880cc2a33",
        owner_id: "other",
        revision: 1,
        updated_at: "2026-12-08T01:00:00Z",
        reference_count: 1,
        locale: "en-US",
        level: "B1",
        content: {
          version: 2,
          text: "She avoided the discussion.",
          annotations: []
        },
        translation_count: 0
      }
    ],
    pagination: { page: 1, page_size: 10, total: 1, total_pages: 1 }
  });
  mocks.references.mockResolvedValue({ items: [] });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <App>
          <SentencesPage />
        </App>
      </MemoryRouter>
    </QueryClientProvider>
  );
  await screen.findByText("暂无例句");
  fireEvent.click(screen.getByTitle("2"));
  await waitFor(() =>
    expect(mocks.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2 })
    )
  );

  const picker = screen.getByRole("combobox", { name: "引用此句的词条" });
  fireEvent.change(picker, { target: { value: "overw" } });
  fireEvent.click(await screen.findByRole("option", { name: /overwhelmed/ }));
  expect(mocks.searchByEntry).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));
  await waitFor(() =>
    expect(mocks.searchByEntry).toHaveBeenLastCalledWith(
      "word-id",
      expect.objectContaining({ page: 1 })
    )
  );
  await screen.findByText("She avoided the discussion.");

  fireEvent.change(picker, { target: { value: " small ta " } });
  expect(
    await screen.findByRole("option", { name: /small talk.*闲聊/ })
  ).toBeVisible();
  fireEvent.click(
    await screen.findByRole("option", { name: /small talk.*寒暄/ })
  );
  fireEvent.change(screen.getByRole("textbox", { name: "例句关键词" }), {
    target: { value: " avoided " }
  });
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));
  expect(await screen.findByText("She avoided the discussion.")).toBeVisible();
  await waitFor(() =>
    expect(mocks.searchByEntry).toHaveBeenLastCalledWith(
      "second-id",
      expect.objectContaining({
        keyword: "avoided",
        page: 1
      })
    )
  );
  expect(mocks.searchByEntry.mock.lastCall?.[1]).not.toHaveProperty(
    "referencing_entry"
  );

  fireEvent.click(screen.getByRole("button", { name: "清除" }));
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));
  await waitFor(() =>
    expect(mocks.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ keyword: "avoided", page: 1 })
    )
  );
  fireEvent.click(screen.getByRole("button", { name: "重置" }));
  expect(await screen.findByText("暂无例句")).toBeVisible();
  expect(mocks.list).toHaveBeenLastCalledWith(
    expect.objectContaining({ keyword: undefined, page: 1 })
  );
});

it("可加载超出首屏的词条并切换到归档候选", async () => {
  mocks.permissions = ["sentences.access", "words.access"];
  const empty = {
    items: [],
    pagination: { page: 1, page_size: 10, total: 0, total_pages: 0 }
  };
  mocks.list.mockResolvedValue(empty);
  mocks.searchByEntry.mockClear().mockResolvedValue(empty);
  mocks.workspaceList
    .mockClear()
    .mockImplementation(async (query: NextWorkspaceQuery) => {
      if (query.status === "archived") {
        return {
          items: [{ id: "archived-id", headword: "be", status: "archived" }],
          pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
        };
      }
      return {
        items:
          query.page === 1
            ? Array.from({ length: 20 }, (_, key) => ({
                id: `new-${key}`,
                headword: `be ${key}`
              }))
            : [{ id: "older-id", headword: "be" }],
        pagination: {
          page: query.page,
          page_size: 20,
          total: 21,
          total_pages: 2
        }
      };
    });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <App>
          <SentencesPage />
        </App>
      </MemoryRouter>
    </QueryClientProvider>
  );

  const picker = screen.getByRole("combobox", { name: "引用此句的词条" });
  act(() => picker.focus());
  fireEvent.change(picker, { target: { value: "be" } });
  const loadMore = await screen.findByRole("button", { name: "加载更多词条" });
  const dialect = screen.getByRole("combobox", { name: "口音" });
  expect(picker.compareDocumentPosition(loadMore)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING
  );
  expect(loadMore.compareDocumentPosition(dialect)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING
  );
  expect(fireEvent.keyDown(picker, { key: "Tab", keyCode: 9, which: 9 })).toBe(
    true
  );
  expect(picker).toHaveValue("be");
  act(() => loadMore.focus());
  expect(loadMore).toHaveFocus();
  expect(
    fireEvent.keyDown(loadMore, { key: "Enter", keyCode: 13, which: 13 })
  ).toBe(true);
  fireEvent.click(loadMore);
  expect(picker).toHaveFocus();
  await waitFor(() =>
    expect(mocks.workspaceList).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2 })
    )
  );
  expect(await screen.findByRole("option", { name: "be" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "加载更多词条" })).toBeNull();

  const archived = screen.getByRole("button", { name: "查看归档词条" });
  act(() => archived.focus());
  expect(
    fireEvent.keyDown(archived, { key: "Enter", keyCode: 13, which: 13 })
  ).toBe(true);
  fireEvent.click(archived);
  expect(picker).toHaveFocus();
  fireEvent.click(await screen.findByRole("option", { name: "be · 已归档" }));
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));
  await waitFor(() =>
    expect(mocks.searchByEntry).toHaveBeenCalledExactlyOnceWith(
      "archived-id",
      expect.objectContaining({ page: 1 })
    )
  );
  expect(
    mocks.workspaceList.mock.calls.map(([query]) => [query.page, query.status])
  ).toEqual([
    [1, undefined],
    [2, undefined],
    [1, "archived"]
  ]);
});

it("快速换词和清空时忽略迟到的关联词条候选", async () => {
  mocks.permissions = ["sentences.access", "words.access"];
  mocks.list.mockResolvedValue({
    items: [],
    pagination: { page: 1, page_size: 10, total: 0, total_pages: 0 }
  });
  const delayed = new Map<string, (data: unknown) => void>();
  mocks.workspaceList.mockClear().mockImplementation(
    (query: NextWorkspaceQuery) =>
      new Promise((resolve) => {
        delayed.set(query.headword!, resolve);
      })
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <App>
          <SentencesPage />
        </App>
      </MemoryRouter>
    </QueryClientProvider>
  );

  const picker = screen.getByRole("combobox", { name: "引用此句的词条" });
  fireEvent.change(picker, { target: { value: "over" } });
  await waitFor(() => expect(delayed.has("over")).toBe(true));
  fireEvent.change(picker, { target: { value: "small" } });
  await waitFor(() => expect(delayed.has("small")).toBe(true));
  const response = (headword: string) => ({
    items: [{ id: headword, headword }],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
  });
  await act(async () => delayed.get("small")!(response("small talk")));
  expect(
    await screen.findByRole("option", { name: "small talk" })
  ).toBeVisible();
  await act(async () => delayed.get("over")!(response("overwhelmed")));
  expect(screen.queryByRole("option", { name: "overwhelmed" })).toBeNull();
  expect(screen.getByRole("option", { name: "small talk" })).toBeVisible();

  fireEvent.change(picker, { target: { value: "stran" } });
  expect(screen.queryByRole("option", { name: "small talk" })).toBeNull();
  await waitFor(() => expect(delayed.has("stran")).toBe(true));
  fireEvent.change(picker, { target: { value: "" } });
  await act(async () => delayed.get("stran")!(response("stranger")));
  expect(screen.queryByRole("option")).toBeNull();
  expect(mocks.workspaceList).toHaveBeenCalledTimes(3);
});

it("撤销写权限保留已输入的例句，关闭时可继续编辑", async () => {
  mocks.permissions = [
    "words.access",
    "words.edit",
    "sentences.access",
    "sentences.create"
  ];
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const workspace = () => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <App>
          <SentencesPage />
        </App>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(workspace());
  try {
    fireEvent.click(screen.getByRole("button", { name: "新建例句" }));
    const content = await screen.findByRole("textbox", {
      name: "美式英语例句"
    });
    content.textContent = "An unsaved sentence.";
    fireEvent.input(content);
    await screen.findByText("An unsaved sentence.");
    mocks.permissions = ["sentences.access"];
    view.rerender(workspace());
    expect(
      screen.queryByRole("combobox", { name: "引用此句的词条" })
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText("当前没有保存权限，已保留修改。")
    ).toBeVisible();
    expect(
      screen.getByRole("textbox", { name: "美式英语例句" })
    ).toHaveTextContent("An unsaved sentence.");
    expect(screen.getByRole("button", { name: "保存例句" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(await screen.findByText("放弃例句修改？")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "继续编辑" }));
    expect(
      screen.getByRole("textbox", { name: "美式英语例句" })
    ).toHaveTextContent("An unsaved sentence.");
  } finally {
    mocks.permissions = ["sentences.access"];
  }
});
