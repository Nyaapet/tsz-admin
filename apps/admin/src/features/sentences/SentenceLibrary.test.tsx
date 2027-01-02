import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { InterfaceLocale } from "@tsz/shared/i18n";
import { act } from "@testing-library/react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "@nyaapet/ui/admin/overlays";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SharedSentence } from "@tsz/types";
import { SentenceLibrary } from "./SentenceLibrary";
import { newSentence } from "./model";
import { api } from "@/lib/auth";
const ownerId = "11111111-1111-4111-8111-111111111111";
const auth = vi.hoisted(() => ({
  role: "admin",
  permissions: ["sentences.access"]
}));
vi.mock("@/lib/auth", () => ({
  useAuthStore: (
    select: (state: {
      profile: { id: string; role: string; permissions: string[] };
    }) => unknown
  ) =>
    select({
      profile: {
        id: "11111111-1111-4111-8111-111111111111",
        role: auth.role,
        permissions: auth.permissions
      }
    }),
  api: {
    sentences: {
      list: vi.fn(),
      get: vi.fn(),
      delete: vi.fn(),
      trash: vi.fn(),
      untrash: vi.fn(),
      setVisibility: vi.fn(),
      publications: vi.fn(),
      rollback: vi.fn()
    }
  }
}));
vi.mock("./SentenceEditor", () => ({
  SentenceEditor: ({
    sentence,
    onSaved
  }: {
    sentence?: SharedSentence;
    onSaved: (item: SharedSentence) => void;
  }) => (
    <div>
      {sentence ? "独立例句编辑器" : "新建例句编辑器"}
      <button onClick={() => onSaved(fixture())}>保存测试例句</button>
    </div>
  )
}));
function fixture(): SharedSentence {
  const content = newSentence();
  if (content.sentence.en_text.mode === "unified")
    content.sentence.en_text.common.value.text = "A wonderful flower.";
  content.annotations = [
    {
      id: "pending-flower",
      source_dialect: "common",
      source_segments: [{ start: 12, end: 18, surface: "flower" }],
      target: {
        state: "pending",
        kind: "word",
        headword: "flower",
        gloss: "植物的花"
      }
    }
  ];
  return {
    id: content.sentence.id,
    revision: 3,
    lifecycle_revision: 1,
    view: "draft",
    content,
    entries: [],
    created_by: "测试管理员",
    created_by_admin_id: ownerId,
    created_at: "2026-09-12T10:00:00Z",
    updated_at: "2026-09-12T10:00:00Z"
  };
}
function show(entryId?: string, trash = false, readOnly = false) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <App>
          <SentenceLibrary
            entryId={entryId}
            trash={trash}
            readOnly={readOnly}
          />
        </App>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.role = "admin";
  auth.permissions = ["sentences.access"];
});

describe("独立多维例句库", () => {
  it("独立创建保存后刷新列表，未关联例句有提示", async () => {
    auth.permissions = ["sentences.access", "sentences.create"];
    const item = fixture();
    item.content.annotations = [];
    vi.mocked(api.sentences.list).mockResolvedValue({
      items: [item],
      total: 1
    });
    show();
    await screen.findByText("A wonderful flower.");
    expect(screen.getByText("未关联")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /新建例句/ }));
    expect(screen.getByText("新建例句编辑器")).toBeVisible();
    const calls = vi.mocked(api.sentences.list).mock.calls.length;
    fireEvent.click(screen.getByText("保存测试例句"));
    await waitFor(() =>
      expect(vi.mocked(api.sentences.list).mock.calls.length).toBeGreaterThan(
        calls
      )
    );
    expect(screen.queryByText("新建例句编辑器")).toBeNull();
  });
  it.each([
    {
      permissions: ["sentences.access"],
      entryId: undefined,
      trash: false,
      readOnly: false
    },
    {
      permissions: ["sentences.access", "sentences.create"],
      entryId: "entry",
      trash: false,
      readOnly: false
    },
    {
      permissions: ["sentences.access", "sentences.create"],
      entryId: undefined,
      trash: true,
      readOnly: false
    },
    {
      permissions: ["sentences.access", "sentences.create"],
      entryId: undefined,
      trash: false,
      readOnly: true
    }
  ])(
    "无创建权、词条内、垃圾桶或只读时不显示独立新建入口：%j",
    async ({ permissions, entryId, trash, readOnly }) => {
      auth.permissions = permissions;
      vi.mocked(api.sentences.list).mockResolvedValue({ items: [], total: 0 });
      show(entryId, trash, readOnly);
      await waitFor(() => expect(api.sentences.list).toHaveBeenCalled());
      expect(screen.queryByRole("button", { name: /新建例句/ })).toBeNull();
    }
  );
  it.each([false, true])(
    "昵称与UUID不同的本人例句仍有编辑、发布和生命周期操作（下架=%s）",
    async (withdrawn) => {
      auth.permissions = [
        "sentences.access",
        "sentences.edit",
        "words.access",
        "sentences.publish",
        "sentences.withdraw",
        "sentences.rollback"
      ];
      const item = {
        ...fixture(),
        current_publication_id: "publication",
        withdrawn_at: withdrawn ? "2026-10-01T00:00:00Z" : null
      };
      vi.mocked(api.sentences.list).mockResolvedValue({
        items: [item],
        total: 1
      });
      show();
      await screen.findByText("A wonderful flower.");
      expect(screen.getByText(/^编\s*辑$/).closest("button")).toBeVisible();
      expect(screen.getByText(/^发\s*布$/).closest("button")).toBeVisible();
      fireEvent.click(screen.getByLabelText("更多操作"));
      await waitFor(() =>
        expect(
          screen
            .getByText(withdrawn ? "重新展示原发布" : /^撤\s*回$/)
            .closest("li")
        ).toBeVisible()
      );
    }
  );
  it.each([true, false])(
    "历史回滚按真实创建者UUID，不按发布者或昵称（本人=%s）",
    async (own) => {
      auth.permissions = [
        "sentences.access",
        "sentences.edit",
        "words.access",
        "sentences.edit_others",
        "sentences.publish",
        "sentences.rollback"
      ];
      const item = {
        ...fixture(),
        created_by_admin_id: own
          ? ownerId
          : "22222222-2222-4222-8222-222222222222",
        current_publication_id: "publication",
        withdrawn_at: "2026-10-01T00:00:00Z"
      };
      vi.mocked(api.sentences.list).mockResolvedValue({
        items: [item],
        total: 1
      });
      vi.mocked(api.sentences.get).mockResolvedValue(item);
      vi.mocked(api.sentences.publications).mockResolvedValue([
        {
          id: "old-publication",
          sentence_id: item.id,
          publication_number: 1,
          source_revision: 1,
          snapshot: item.content,
          published_at: item.created_at,
          published_by_admin_id: own ? "other-publisher" : ownerId,
          created_by_admin_id: item.created_by_admin_id
        }
      ]);
      show();
      fireEvent.click(await screen.findByLabelText("更多操作"));
      fireEvent.click(screen.getByText(/^历\s*史$/));
      await screen.findByText(/版本 1/);
      if (own) {
        fireEvent.click(screen.getByText("选择恢复").closest("button")!);
        expect(
          screen.getByText("恢复所选历史到草稿").closest("button")
        ).toBeEnabled();
      } else {
        expect(screen.queryByText("选择恢复")).toBeNull();
        expect(
          screen.getByText("恢复所选历史到草稿").closest("button")
        ).toBeDisabled();
      }
      expect(api.sentences.rollback).not.toHaveBeenCalled();
    }
  );
  it("编辑他人只扩展编辑，不扩展发布与生命周期", async () => {
    auth.permissions = [
      "sentences.access",
      "sentences.edit",
      "words.access",
      "sentences.edit_others",
      "sentences.publish",
      "sentences.withdraw",
      "sentences.rollback"
    ];
    const item = {
      ...fixture(),
      created_by_admin_id: "22222222-2222-4222-8222-222222222222",
      current_publication_id: "publication"
    };
    vi.mocked(api.sentences.list).mockResolvedValue({
      items: [item],
      total: 1
    });
    show();
    await screen.findByText("A wonderful flower.");
    expect(screen.getByText(/^编\s*辑$/).closest("button")).toBeVisible();
    expect(screen.queryByText(/^发\s*布$/)).toBeNull();
    fireEvent.click(screen.getByLabelText("更多操作"));
    expect(screen.queryByText(/^撤\s*回$/)).toBeNull();
  });
  it("列表与查看详情保留连读标注及英文展示字体类", async () => {
    const item = fixture();
    if (item.content.sentence.en_text.mode === "unified") {
      item.content.sentence.en_text.common.value = {
        version: 2,
        text: "He is looking for a job.",
        annotations: [{ type: "liaison", start: 12, end: 15 }]
      };
    }
    vi.mocked(api.sentences.list).mockResolvedValue({
      items: [item],
      total: 1
    });
    vi.mocked(api.sentences.get).mockResolvedValue(item);
    show();
    await screen.findByText(/查\s*看/);
    const reader = document.querySelector(".tsz-ve-readonly");
    expect(reader).toHaveClass("tsz-entry-en", "has-liaison");
    expect(
      reader?.querySelectorAll(".tsz-ve-liaison-anchor").length
    ).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByText(/查\s*看/).closest("button")!);
    await screen.findByText("查看例句");
    expect(document.querySelector(".ui-modal .tsz-ve-readonly")).toHaveClass(
      "tsz-entry-en",
      "has-liaison"
    );
  });
  it("查看时保留同档多条译文，省略空白模板", async () => {
    const item = fixture();
    const translations = item.content.sentence.zh_translations;
    const advanced = translations.filter(
      (row) => row.band === "adapted_creation"
    );
    advanced[0]!.content.text = "花开得真美。";
    advanced[1]!.content.text = "好一朵娇艳的花！";
    vi.mocked(api.sentences.list).mockResolvedValue({
      items: [item],
      total: 1
    });
    vi.mocked(api.sentences.get).mockResolvedValue(item);
    show();
    fireEvent.click(await screen.findByRole("button", { name: "查看" }));
    const detail = within(
      await screen.findByRole("dialog", { name: "查看例句" })
    );
    expect(detail.getByText("花开得真美。")).toBeVisible();
    expect(detail.getByText("好一朵娇艳的花！")).toBeVisible();
    expect(detail.queryByText("初阶")).toBeNull();
  });
  it("首次加载失败时可重试，保留未提交的关键词并显示例句译文", async () => {
    const item = fixture();
    item.content.sentence.zh_text.text = "一朵美丽的花。";
    vi.mocked(api.sentences.list)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ items: [item], total: 1 });
    show();
    const retry = await screen.findByRole("button", { name: "重试" });
    expect(screen.queryByText("暂无例句")).toBeNull();
    const input = screen.getByLabelText("例句关键词");
    fireEvent.change(input, { target: { value: "flower" } });
    fireEvent.click(retry);
    const row = (await screen.findByText("A wonderful flower.")).closest("tr")!;
    expect(within(row).getByText("一朵美丽的花。")).toBeVisible();
    expect(input).toHaveValue("flower");
    expect(api.sentences.list).toHaveBeenCalledTimes(2);
  });
  it("词条的例句列表不再提供创编入口，添加由 voice-editor 承接", async () => {
    vi.mocked(api.sentences.list).mockResolvedValue({ items: [], total: 0 });
    show("source-entry");
    await waitFor(() => expect(api.sentences.list).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "创编例句" })).toBeNull();
  });
  it("普通管理员可查询查看，但不能编辑删除或发布", async () => {
    const item = fixture();
    vi.mocked(api.sentences.list).mockResolvedValue({
      items: [item],
      total: 1
    });
    show();
    await screen.findByText("A wonderful flower.");
    expect(
      [...document.querySelectorAll("button")].some((button) =>
        /创编|新增|审核|发布/.test(button.textContent ?? "")
      )
    ).toBe(false);
    expect(screen.getByText(/查\s*看/).closest("button")).toBeVisible();
    expect(screen.queryByText(/^编\s*辑$/)).toBeNull();
    expect(screen.queryByText(/^删\s*除$/)).toBeNull();
    expect(screen.queryByText("移入垃圾桶所选")).toBeNull();
    expect(api.sentences.delete).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("例句关键词"), {
      target: { value: "flower" }
    });
    fireEvent.click(screen.getByText(/搜\s*索/).closest("button")!);
    await waitFor(() =>
      expect(api.sentences.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: "flower", page: 1 })
      )
    );
  });
  it("词条汇总保留查看入口，解除关联在具体词义区块处理", async () => {
    vi.mocked(api.sentences.list).mockResolvedValue({
      items: [fixture()],
      total: 1
    });
    show("specific-flower-entry");
    await screen.findByText("A wonderful flower.");
    expect(screen.queryByText("确认收录")).toBeNull();
    expect(screen.queryByText("从当前词条解除关联")).toBeNull();
    expect(api.sentences.setVisibility).not.toHaveBeenCalled();
  });
});

it("已发布例句不提供永久删除，超管编辑读取草稿而不是发布快照", async () => {
  auth.role = "super_admin";
  const item = { ...fixture(), current_publication_id: "publication" };
  vi.mocked(api.sentences.list).mockResolvedValue({ items: [item], total: 1 });
  vi.mocked(api.sentences.get).mockResolvedValue(item);
  show();
  await screen.findByText("已发布");
  fireEvent.click(screen.getByLabelText("更多操作"));
  expect(screen.queryByText(/^删\s*除$/)).toBeNull();
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  fireEvent.click(screen.getByText(/^编\s*辑$/).closest("button")!);
  await screen.findByText("独立例句编辑器");
  expect(api.sentences.get).toHaveBeenLastCalledWith(item.id, "draft");
  expect(api.sentences.delete).not.toHaveBeenCalled();
});

it("只有已发布查看权限时列表和详情只请求公开快照，不显示管理历史", async () => {
  auth.permissions = ["sentences.read_published"];
  const item = {
    ...fixture(),
    view: "published" as const,
    current_publication_id: "publication"
  };
  vi.mocked(api.sentences.list).mockResolvedValue({ items: [item], total: 1 });
  vi.mocked(api.sentences.get).mockResolvedValue(item);
  show();
  await screen.findByText("A wonderful flower.");
  expect(api.sentences.list).toHaveBeenCalledWith(
    expect.objectContaining({ view: "published" })
  );
  expect(screen.queryByText(/^历\s*史$/)).toBeNull();
  expect(screen.queryByLabelText("更多操作")).toBeNull();
  expect(screen.queryByText(/^编\s*辑$/)).toBeNull();
  fireEvent.click(screen.getByText(/^查\s*看$/).closest("button")!);
  await screen.findByText("查看例句");
  expect(api.sentences.get).toHaveBeenLastCalledWith(item.id, "published");
});

it("已公开例句即使有历史恢复权限也不能恢复", async () => {
  auth.permissions = ["sentences.access", "sentences.rollback"];
  const item = { ...fixture(), current_publication_id: "publication" };
  vi.mocked(api.sentences.list).mockResolvedValue({ items: [item], total: 1 });
  vi.mocked(api.sentences.get).mockResolvedValue(item);
  vi.mocked(api.sentences.publications).mockResolvedValue([]);
  show();
  fireEvent.click(await screen.findByLabelText("更多操作"));
  fireEvent.click(screen.getByText(/^历\s*史$/));
  await waitFor(() =>
    expect(screen.getByText("恢复所选历史到草稿")).toBeVisible()
  );
  expect(
    screen.getByText("恢复所选历史到草稿").closest("button")
  ).toBeDisabled();
  expect(api.sentences.rollback).not.toHaveBeenCalled();
});

it("批量选择显示数量并可取消，草稿删除仍先确认", async () => {
  auth.role = "super_admin";
  vi.mocked(api.sentences.list).mockResolvedValue({
    items: [fixture()],
    total: 1
  });
  show();
  await screen.findByText("A wonderful flower.");
  fireEvent.click(screen.getByRole("checkbox", { name: "选择本页" }));
  expect(screen.getByText("已选 1 条")).toBeVisible();
  expect(screen.getByText("发布所选").closest("button")).toBeEnabled();
  const clearSelection = screen.getByText("取消选择").closest("button")!;
  clearSelection.focus();
  fireEvent.click(clearSelection);
  const selectPage = screen.getByRole("checkbox", { name: "选择本页" });
  expect(selectPage).not.toBeChecked();
  expect(selectPage).toHaveFocus();
  expect(screen.queryByText("已选 1 条")).toBeNull();
  expect(screen.queryByText("发布所选")).toBeNull();
  fireEvent.click(screen.getByLabelText("更多操作"));
  fireEvent.click(screen.getByText("移入垃圾桶"));
  await waitFor(() => expect(screen.getByRole("dialog")).toBeVisible());
  expect(api.sentences.delete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("dialog").querySelector(".ui-btn-primary")!);
  await waitFor(() =>
    expect(api.sentences.trash).toHaveBeenCalledWith(expect.any(String), {
      base_revision: 3
    })
  );
  expect(api.sentences.delete).not.toHaveBeenCalled();
});

it("回收站批量操作保留已发布引用限制，清空后焦点回到本页全选", async () => {
  auth.role = "super_admin";
  vi.mocked(api.sentences.list).mockResolvedValue({
    items: [
      fixture(),
      { ...fixture(), id: "linked", current_publication_id: "publication" }
    ],
    total: 2
  });
  show(undefined, true);
  const selectPage = await screen.findByRole("checkbox", { name: "选择本页" });
  fireEvent.click(selectPage);
  const selection = within(screen.getByRole("group", { name: "例句批量操作" }));
  expect(selection.getByRole("status")).toHaveTextContent("已选 2 条");
  expect(selection.getByRole("button", { name: "恢复所选" })).toBeEnabled();
  expect(
    selection.getByRole("button", { name: "永久删除所选" })
  ).toBeDisabled();
  fireEvent.click(selection.getByRole("button", { name: "取消选择" }));
  expect(selectPage).toHaveFocus();
  expect(screen.queryByRole("group", { name: "例句批量操作" })).toBeNull();
  expect(api.sentences.delete).not.toHaveBeenCalled();
  expect(api.sentences.untrash).not.toHaveBeenCalled();
});

it("垃圾桶固定查询并隐藏编辑发布，恢复携带当前版本", async () => {
  auth.role = "super_admin";
  const item = fixture();
  vi.mocked(api.sentences.list).mockResolvedValue({ items: [item], total: 1 });
  vi.mocked(api.sentences.untrash).mockResolvedValue(undefined);
  show(undefined, true);
  await screen.findByText("A wonderful flower.");
  expect(api.sentences.list).toHaveBeenCalledWith(
    expect.objectContaining({ trash: true, view: "draft" })
  );
  expect(screen.queryByText("发布所选")).toBeNull();
  expect(screen.queryByText(/^编\s*辑$/)).toBeNull();
  const row = screen.getByText("A wonderful flower.").closest("tr")!;
  fireEvent.click(
    within(row)
      .getByText(/^恢\s*复$/)
      .closest("button")!
  );
  const title = await screen.findByText("恢复 1 条未发布草稿？", {
    selector: "span"
  });
  const dialog = title.closest<HTMLElement>('[role="dialog"]')!;
  fireEvent.click(
    within(dialog)
      .getByText(/^确\s*定$/)
      .closest("button")!
  );
  await waitFor(() =>
    expect(api.sentences.untrash).toHaveBeenCalledWith(item.id, {
      base_revision: item.revision
    })
  );
  expect(api.sentences.delete).not.toHaveBeenCalled();
});

it("普通管理员查看垃圾桶时不提供恢复或永久删除行操作", async () => {
  vi.mocked(api.sentences.list).mockResolvedValue({
    items: [fixture()],
    total: 1
  });
  show(undefined, true);
  await screen.findByText("A wonderful flower.");
  const row = screen.getByText("A wonderful flower.").closest("tr")!;
  expect(within(row).queryByText(/^恢\s*复$/)).toBeNull();
  expect(within(row).queryByText("永久删除")).toBeNull();
});

it("四语切换保留筛选输入、选择、详情节点与既有列偏好，不改写查询或正文", async () => {
  auth.role = "super_admin";
  auth.permissions = ["sentences.access", "sentences.edit"];
  const item = fixture();
  vi.mocked(api.sentences.list).mockResolvedValue({ items: [item], total: 25 });
  vi.mocked(api.sentences.get).mockResolvedValue(item);
  const preferenceKey = "tsz:admin:table-columns:v1:sentences";
  const preference = JSON.stringify([
    { key: "等级", visible: false, fixed: false }
  ]);
  localStorage.setItem(preferenceKey, preference);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <App>
            <SentenceLibrary />
          </App>
        </MemoryRouter>
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  const row = (await screen.findByText("A wonderful flower.")).closest("tr")!;
  const selected = within(row).getByRole("checkbox");
  fireEvent.click(selected);
  const input = screen.getByRole("textbox", { name: "例句关键词" });
  fireEvent.change(input, { target: { value: "原文 centre" } });
  fireEvent.click(within(row).getByRole("button", { name: "查看" }));
  const detail = await screen.findByRole("dialog", { name: "查看例句" });
  const original = within(detail).getByText("A wonderful flower.");
  const calls = vi.mocked(api.sentences.list).mock.calls.length;
  for (const locale of ["zh-Hant", "en-GB", "en-US"] as const) {
    view.rerender(content(locale));
    expect(input).toHaveValue("原文 centre");
    expect(selected).toBeChecked();
    expect(within(detail).getByText("A wonderful flower.")).toBe(original);
    expect(localStorage.getItem(preferenceKey)).toBe(preference);
    expect(
      within(screen.getByRole("table")).queryByRole("columnheader", {
        name: /^(等级|等級|Level)$/
      })
    ).toBeNull();
    expect(api.sentences.list).toHaveBeenCalledTimes(calls);
    expect(api.sentences.get).toHaveBeenCalledTimes(1);
  }
  fireEvent.click(within(detail).getAllByRole("button", { name: "Close" })[0]!);
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await waitFor(() =>
    expect(api.sentences.list).toHaveBeenLastCalledWith(
      expect.objectContaining({
        q: "原文 centre",
        page: 1,
        page_size: 10,
        view: "draft"
      })
    )
  );
  fireEvent.click(await screen.findByRole("button", { name: "Page 2" }));
  await waitFor(() =>
    expect(api.sentences.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: "原文 centre", page: 2, page_size: 10 })
    )
  );
  const updatedRow = (await screen.findByText("A wonderful flower.")).closest(
    "tr"
  )!;
  expect(within(updatedRow).getByRole("checkbox")).not.toBeChecked();
  expect(api.sentences.trash).not.toHaveBeenCalled();
  localStorage.removeItem(preferenceKey);
});

it("垃圾桶确认中切换语言保持目标和 pending，点击确认才发送原 ID/revision", async () => {
  auth.role = "super_admin";
  auth.permissions = ["sentences.access"];
  const item = fixture();
  vi.mocked(api.sentences.list).mockResolvedValue({ items: [item], total: 1 });
  let resolve!: () => void;
  vi.mocked(api.sentences.untrash).mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      })
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <App>
            <SentenceLibrary trash />
          </App>
        </MemoryRouter>
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  const row = (await screen.findByText("A wonderful flower.")).closest("tr")!;
  fireEvent.click(within(row).getByRole("button", { name: "恢复" }));
  const dialog = await screen.findByRole("dialog", {
    name: "恢复 1 条未发布草稿？"
  });
  view.rerender(content("en-US"));
  expect(
    screen.getByRole("dialog", { name: "Restore 1 unpublished draft?" })
  ).toBe(dialog);
  expect(api.sentences.untrash).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
  expect(api.sentences.untrash).toHaveBeenCalledWith(item.id, {
    base_revision: item.revision
  });
  view.rerender(content("zh-Hant"));
  expect(screen.getByRole("dialog", { name: "恢復 1 筆未發布草稿？" })).toBe(
    dialog
  );
  expect(within(dialog).getByRole("button", { name: "取消" })).toBeDisabled();
  expect(api.sentences.untrash).toHaveBeenCalledTimes(1);
  await act(async () => resolve());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("取消不提交，失败提示跨语言保留后端原文且不重复删除", async () => {
  auth.role = "super_admin";
  auth.permissions = ["sentences.access"];
  const item = fixture();
  vi.mocked(api.sentences.list).mockResolvedValue({ items: [item], total: 1 });
  vi.mocked(api.sentences.trash).mockRejectedValue(
    new Error("后端原始错误 centre")
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <App>
            <SentenceLibrary />
          </App>
        </MemoryRouter>
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  const view = render(content("en-US"));
  const row = (await screen.findByText("A wonderful flower.")).closest("tr")!;
  fireEvent.click(within(row).getByRole("checkbox"));
  fireEvent.click(
    screen.getByRole("button", { name: "Move selected to trash" })
  );
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" })
  );
  expect(api.sentences.trash).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(
    screen.getByRole("button", { name: "Move selected to trash" })
  );
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "OK" })
  );
  const failure = await screen.findByRole("dialog", {
    name: "Some sentence operations failed"
  });
  expect(failure).toHaveTextContent("后端原始错误 centre");
  view.rerender(content("zh-Hant"));
  expect(screen.getByRole("dialog", { name: "部分例句操作失敗" })).toBe(
    failure
  );
  expect(failure).toHaveTextContent("后端原始错误 centre");
  expect(api.sentences.trash).toHaveBeenCalledExactlyOnceWith(item.id, {
    base_revision: item.revision
  });
});

it("异步读取的例句详情关闭后，焦点回到当前行的查看按钮", async () => {
  const item = fixture();
  vi.mocked(api.sentences.list).mockResolvedValue({ items: [item], total: 1 });
  let resolve!: (item: SharedSentence) => void;
  vi.mocked(api.sentences.get).mockReturnValueOnce(
    new Promise<SharedSentence>((done) => {
      resolve = done;
    })
  );
  show();
  const view = await screen.findByRole("button", { name: "查看" });
  view.focus();
  fireEvent.click(view);
  // 请求发出后、弹层挂载前，焦点可能已经移到其他控件。
  screen.getByRole("textbox", { name: "例句关键词" }).focus();
  await act(async () => resolve(item));
  const dialog = await screen.findByRole("dialog", { name: "查看例句" });
  const close = within(dialog).getAllByRole("button", { name: "关闭" }).at(-1)!;
  close.focus();
  fireEvent.click(close);
  await waitFor(() => expect(view).toHaveFocus());
});
