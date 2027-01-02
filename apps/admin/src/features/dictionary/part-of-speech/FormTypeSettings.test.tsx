import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AdminWordKind, FormTypeConfig } from "@tsz/types";
import { beforeEach, expect, it, vi } from "vitest";
import { expectDisplayNamesNotDerived } from "./displayName.test.helper";
import { useAuthStore } from "@/lib/auth";
import { FormTypeSettings } from "./FormTypeSettings";

const mock = vi.hoisted(() => ({
  items: [] as FormTypeConfig[],
  list: vi.fn((_query: unknown) => ({}) as Record<string, never>),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn()
}));
vi.mock("../dataSource", () => ({
  partOfSpeechDataSource: {
    catalog: async () => ({
      catalog_version: 1,
      items: [
        {
          id: "pos-verb",
          kind: "word",
          code: "verb",
          name_zh: "动词",
          name_en: "VERB",
          abbreviation: "v.",
          short_name_zh: "动词",
          full_name_en: "verb",
          sort_order: 10,
          sub_parts_extensible: true,
          sub_pos_required: true,
          sub_parts: []
        },
        {
          id: "pos-phrase-verb",
          kind: "phrase",
          code: "phrase_verb",
          name_zh: "动词性成分",
          name_en: "Verbal constituent",
          abbreviation: "vp.",
          short_name_zh: "动词性成分",
          full_name_en: "verbal constituent",
          sort_order: 10,
          sub_parts_extensible: true,
          sub_pos_required: false,
          sub_parts: []
        },
        {
          id: "pos-phrase-verbal",
          kind: "phrase",
          code: "phrase_verbal",
          name_zh: "动词短语",
          name_en: "Verbal phrase",
          abbreviation: "vph.",
          short_name_zh: "动词短语",
          full_name_en: "verbal phrase",
          sort_order: 10,
          sub_parts_extensible: true,
          sub_pos_required: false,
          sub_parts: []
        }
      ],
      form_types: mock.items
    }),
    listFormTypes: async (query: unknown) => ({
      ...(mock.list(query) as Record<string, never>),
      items: mock.items,
      pagination: {
        page: 1,
        page_size: 10,
        total: mock.items.length,
        total_pages: 1
      }
    }),
    createFormType: (...args: unknown[]) => mock.create(...args),
    updateFormType: (...args: unknown[]) => mock.update(...args),
    removeFormType: (...args: unknown[]) => mock.remove(...args)
  }
}));
const base: FormTypeConfig = {
  id: "base-id",
  code: "base",
  is_default: true,
  name_zh: "原形",
  name_en: "Base form",
  short_name_zh: "原形",
  abbreviation: "base",
  full_name_en: "base form",
  sort_order: 0,
  usage_count: 0,
  revision: 1,
  created_by: { id: "system", display_name: "系统" },
  created_at: "2026-09-09T00:00:00Z",
  updated_at: "2026-09-09T00:00:00Z"
};
beforeEach(() => {
  useAuthStore.getState().setProfile({
    id: "admin-1",
    role: "super_admin",
    phone: "",
    display_name: "测试超管",
    permission_version: 1,
    catalog_version: "v1",
    permissions: [],
    preferences: { dialect: "uk" }
  });
  mock.items = [{ ...base }];
  vi.clearAllMocks();
});
function setup(kind: AdminWordKind = "word") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <QueryClientProvider client={client}>
      <FeedbackApp message={{ duration: 0.1 }}>
        <FormTypeSettings kind={kind} />
      </FeedbackApp>
    </QueryClientProvider>
  );
}
it("新增沿用五名称字段，派生编码与排序并刷新列表", async () => {
  mock.create.mockImplementation(async (input) => {
    const value = { ...base, ...input, id: "custom-id" };
    mock.items = [...mock.items, value];
    return value;
  });
  setup();
  await waitFor(() =>
    expect(
      screen.getByText("新增词形变化").closest("button")
    ).not.toBeDisabled()
  );
  fireEvent.click(screen.getByText("新增词形变化"));
  fireEvent.mouseDown(
    screen.getAllByLabelText("所属基本词性").at(-1) as HTMLElement
  );
  fireEvent.click(await screen.findByText("动词", { exact: true }));
  fireEvent.change(screen.getByLabelText("正式中文"), {
    target: { value: "自定义词形" }
  });
  fireEvent.change(screen.getByLabelText("正式英文"), {
    target: { value: "Custom variant" }
  });
  fireEvent.change(screen.getByLabelText("英文缩写"), {
    target: { value: "custom" }
  });
  // 新建时不从正式中文、正式英文带出简洁显示与英文全称，由管理员自己填。
  await expectDisplayNamesNotDerived();
  fireEvent.change(screen.getByLabelText("简洁显示"), {
    target: { value: "自定义词形" }
  });
  fireEvent.change(screen.getByLabelText("英文全称"), {
    target: { value: "custom variant" }
  });
  // 序号按目录里的全局最大值 + 10 预填，管理员可以改。
  expect(screen.getByLabelText("序号")).toHaveValue("10");
  fireEvent.change(screen.getByLabelText("序号"), { target: { value: "12" } });
  fireEvent.click(screen.getByText(/^新\s*建$/));
  await waitFor(() =>
    expect(mock.create).toHaveBeenCalledWith({
      part_of_speech_id: "pos-verb",
      // 编码带父词性前缀：不同词性下允许重名，编码仍要全局唯一。
      code: "verb_custom_variant",
      name_zh: "自定义词形",
      name_en: "Custom variant",
      short_name_zh: "自定义词形",
      abbreviation: "custom",
      full_name_en: "custom variant",
      sort_order: 12,
      is_default: true
    })
  );
  await waitFor(() =>
    expect(document.querySelector("tbody")).toHaveTextContent("自定义词形")
  );
  expect(screen.getAllByText("自定义词形").length).toBeGreaterThan(0);
});
it("短语词形使用短语分页参数，并仅允许选择短语词性", async () => {
  setup("phrase");
  const addButton = screen.getByRole("button", { name: "新增词形变化" });
  await waitFor(() => expect(addButton).toBeEnabled());
  expect(mock.list).toHaveBeenCalledWith({
    kind: "phrase",
    page: 1,
    page_size: 10
  });

  fireEvent.click(addButton);
  const dialog = await screen.findByRole("dialog");
  fireEvent.mouseDown(within(dialog).getByLabelText("所属基本词性"));
  expect(await screen.findByText("动词性成分", { exact: true })).toBeVisible();
  expect(screen.queryByText("动词", { exact: true })).toBeNull();
});

it("两个短语词性可分别创建同名词形，生成的编码不同", async () => {
  mock.create.mockResolvedValue(base);
  setup("phrase");
  const addButton = screen.getByRole("button", { name: "新增词形变化" });
  await waitFor(() => expect(addButton).toBeEnabled());

  for (const parentName of ["动词性成分", "动词短语"]) {
    fireEvent.click(addButton);
    const dialog = await screen.findByRole("dialog");
    fireEvent.mouseDown(within(dialog).getByLabelText("所属基本词性"));
    fireEvent.click(await screen.findByText(parentName, { exact: true }));
    for (const [label, value] of Object.entries({
      正式中文: "过去式",
      简洁显示: "过去式",
      正式英文: "Past tense",
      英文全称: "past tense",
      英文缩写: "past"
    })) {
      fireEvent.change(within(dialog).getByLabelText(label), {
        target: { value }
      });
    }
    fireEvent.click(within(dialog).getByText(/^新\s*建$/));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }

  const inputs = mock.create.mock.calls.map(([input]) => input);
  expect(inputs.map((input) => input.part_of_speech_id)).toEqual([
    "pos-phrase-verb",
    "pos-phrase-verbal"
  ]);
  const codes = inputs.map((input) => input.code);
  expect(codes[0]).not.toBe(codes[1]);
  for (const code of codes) expect(code).toMatch(/^[a-z][a-z0-9_]{0,31}$/);
});

it("序号列显示真实排序值，而不是行内位置", async () => {
  setup();
  await waitFor(() =>
    expect(document.querySelector("tbody tr.ui-table-row")).not.toBeNull()
  );
  // 原形的 sort_order 是 0，第 1 行——位置序号会显示 1。
  const row = document.querySelector("tbody tr.ui-table-row")!;
  expect(row.querySelectorAll("td")[0]!.textContent).toBe("0");
});

it("编辑原形时不给归属选择，也不把归属发给后端", async () => {
  mock.update.mockImplementation(async (id, input) => ({
    ...base,
    ...input,
    id,
    revision: 2
  }));
  setup();
  await waitFor(() =>
    expect(document.querySelector("tbody tr.ui-table-row")).not.toBeNull()
  );
  const row = document.querySelector("tbody tr.ui-table-row")!;
  fireEvent.click(row.querySelector("button")!);

  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByText("原形对所有基本词性通用，不归属某一个词性。");
  // 筛选栏也叫「所属基本词性」，这里只看弹窗里有没有。
  expect(within(dialog).queryByLabelText("所属基本词性")).toBeNull();
  expect(
    within(dialog).getByRole("switch", { name: "默认模版" })
  ).toBeChecked();
  expect(
    within(dialog).getByRole("switch", { name: "默认模版" })
  ).toBeDisabled();
  fireEvent.change(screen.getByLabelText("正式中文"), {
    target: { value: "原形改名" }
  });
  fireEvent.click(screen.getByText(/^保\s*存$/));
  await waitFor(() => expect(mock.update).toHaveBeenCalledTimes(1));
  expect(mock.update.mock.calls[0]![1]).not.toHaveProperty("part_of_speech_id");
});

it("按所属基本词性筛选时把参数带进列表请求", async () => {
  setup();
  // 目录加载完筛选器才可用，否则 mouseDown 打不开下拉。
  await waitFor(() =>
    expect(screen.getByLabelText("所属基本词性")).not.toBeDisabled()
  );
  mock.list.mockClear();

  fireEvent.mouseDown(screen.getByLabelText("所属基本词性"));
  fireEvent.click(await screen.findByText("动词", { exact: true }));

  await waitFor(() =>
    expect(mock.list).toHaveBeenCalledWith(
      expect.objectContaining({ part_of_speech_id: "pos-verb", page: 1 })
    )
  );
});

it("原形及已引用类型禁止删除，修改使用当前revision", async () => {
  mock.items.push({
    ...base,
    id: "used-id",
    part_of_speech_id: "pos-verb",
    code: "custom_variant",
    name_zh: "已引用词形",
    short_name_zh: "已引用",
    usage_count: 2,
    revision: 4
  });
  mock.update.mockImplementation(async (id, input) => {
    mock.items = mock.items.map((item) =>
      item.id === id ? { ...item, ...input, revision: 5 } : item
    );
    return mock.items.find((item) => item.id === id);
  });
  setup();
  await screen.findByText("已引用词形");
  const row = screen.getByText("已引用词形").closest("tr")!;
  expect(
    [...row.querySelectorAll("button")].find(
      (b) => b.textContent?.replaceAll(" ", "") === "删除"
    )
  ).toBeDisabled();
  fireEvent.click(row.querySelector("button")!);
  fireEvent.change(screen.getByLabelText("正式中文"), {
    target: { value: "修改后的词形" }
  });
  fireEvent.click(screen.getByText(/^保\s*存$/));
  await waitFor(() =>
    expect(mock.update).toHaveBeenCalledWith(
      "used-id",
      expect.objectContaining({
        base_revision: 4,
        part_of_speech_id: "pos-verb",
        name_zh: "修改后的词形"
      })
    )
  );
  expect(mock.remove).not.toHaveBeenCalled();
});

it.each(["lexicon_settings.edit_forms", "lexicon_settings.delete"])(
  "%s 只开放词形的对应操作",
  async (key) => {
    useAuthStore.getState().setProfile({
      ...useAuthStore.getState().profile!,
      role: "admin",
      permissions: ["lexicon_settings.access", key]
    });
    mock.items = [
      { ...base, code: "custom", name_zh: "测试词形", usage_count: 0 }
    ];
    setup();
    const row = (await screen.findByText("测试词形")).closest("tr")!;
    const edit = within(row).getByText("修改").closest("button");
    const remove = within(row).getByText("删除").closest("button");
    if (key === "lexicon_settings.delete") {
      expect(edit).toBeDisabled();
      expect(remove).toBeEnabled();
      expect(screen.getByText("新增词形变化").closest("button")).toBeDisabled();
    } else {
      expect(edit).toBeEnabled();
      expect(remove).toBeDisabled();
    }
  }
);

function setupRareFormType() {
  mock.items.push({
    ...base,
    id: "rare-id",
    code: "rare",
    part_of_speech_id: "pos-verb",
    name_zh: "罕见词形",
    default_question_eligible: true,
    revision: 4
  });
  mock.update.mockImplementation(async (id, input) => {
    mock.items = mock.items.map((item) =>
      item.id === id ? { ...item, ...input, revision: 5 } : item
    );
    return mock.items.find((item) => item.id === id);
  });
  setup();
}

// 避免整页角色查询在 jsdom 中反复计算继承样式，仍等待弹窗实际可见。
async function openFormType(name: string) {
  const [cell] = await screen.findAllByText(name, { selector: "td" });
  const row = cell!.closest("tr")!;
  fireEvent.click(
    within(row)
      .getByText(/^修\s*改$/)
      .closest("button")!
  );
  const title = await screen.findByText("修改词形变化", { exact: true });
  const dialog = title.closest<HTMLElement>('[role="dialog"]')!;
  await waitFor(() => expect(dialog).toBeVisible());
  return dialog;
}

it("词形类型可保留默认模板并独立关闭出题，重开后仍关闭", async () => {
  setupRareFormType();
  const dialog = await openFormType("罕见词形");
  fireEvent.click(within(dialog).getByRole("switch", { name: "默认参与出题" }));
  fireEvent.click(
    within(dialog)
      .getByText(/^保\s*存$/)
      .closest("button")!
  );
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(mock.update).toHaveBeenCalledWith(
    "rare-id",
    expect.objectContaining({
      is_default: true,
      default_question_eligible: false
    })
  );
  expect(
    within(await openFormType("罕见词形")).getByRole("switch", {
      name: "默认参与出题"
    })
  ).not.toBeChecked();
}, 10000);

it("关闭默认模版后保存，并在重新打开时回显", async () => {
  setupRareFormType();
  const dialog = await openFormType("罕见词形");
  fireEvent.click(within(dialog).getByLabelText("默认模版"));
  fireEvent.click(
    within(dialog)
      .getByText(/^保\s*存$/)
      .closest("button")!
  );
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(mock.update).toHaveBeenCalledWith(
    "rare-id",
    expect.objectContaining({
      base_revision: 4,
      is_default: false
    })
  );
  const reopened = await openFormType("罕见词形");
  expect(within(reopened).getByLabelText("默认模版")).not.toBeChecked();
}, 10000);

it("关闭默认模版后失败保留设置，并可重试保存", async () => {
  mock.update.mockRejectedValueOnce(new Error("保存失败"));
  setupRareFormType();
  const dialog = await openFormType("罕见词形");
  const toggle = within(dialog).getByLabelText("默认模版");
  expect(toggle).toBeChecked();
  fireEvent.click(toggle);
  fireEvent.click(
    within(dialog)
      .getByText(/^保\s*存$/)
      .closest("button")!
  );
  await screen.findByText("保存失败");
  expect(toggle).not.toBeChecked();
  // AntD message 的 thenable 结束前，现有 mutation 会保持 pending。
  await waitFor(
    () => expect(within(dialog).getByLabelText("默认模版")).not.toBeDisabled(),
    { timeout: 5000 }
  );
  const retry = within(dialog)
    .getByText(/^保\s*存$/)
    .closest("button")!;
  await waitFor(() => expect(retry).not.toHaveClass("ui-btn-loading"));
  fireEvent.click(retry);
  await waitFor(() => expect(mock.update).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(mock.update).toHaveBeenLastCalledWith(
    "rare-id",
    expect.objectContaining({
      base_revision: 4,
      is_default: false
    })
  );
}, 10000);

it("旧服务没有开关字段时禁用设置，保存不发送不受支持的字段", async () => {
  delete mock.items[0]!.is_default;
  mock.update.mockResolvedValue(base);
  setup();
  const dialog = await openFormType("原形");
  expect(within(dialog).getByLabelText("默认模版")).toBeDisabled();
  fireEvent.click(
    within(dialog)
      .getByText(/^保\s*存$/)
      .closest("button")!
  );
  await waitFor(() => expect(mock.update).toHaveBeenCalledTimes(1));
  expect(mock.update.mock.calls[0]![1]).not.toHaveProperty("is_default");
});

it("四语切换保留词形草稿、默认模板、归属与 revision，在途保存不重发", async () => {
  const { InterfaceI18nProvider } = await import("@tsz/shared/i18n/react");
  mock.items.push({
    ...base,
    id: "rare-id",
    code: "raw_rare",
    part_of_speech_id: "pos-verb",
    name_zh: "原文词形",
    revision: 4
  });
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity },
      mutations: { retry: false }
    }
  });
  let finish!: () => void;
  mock.update.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ ...mock.items[1], revision: 5 });
      })
  );
  const content = (locale: import("@tsz/shared/i18n").InterfaceLocale) => (
    <QueryClientProvider client={client}>
      <InterfaceI18nProvider locale={locale}>
        <FeedbackApp>
          <FormTypeSettings kind="word" />
        </FeedbackApp>
      </InterfaceI18nProvider>
    </QueryClientProvider>
  );
  const view = render(content("zh-Hans"));
  const dialog = await openFormType("原文词形");
  const input = within(dialog).getByLabelText("正式中文");
  fireEvent.change(input, { target: { value: "原文修改" } });
  fireEvent.click(within(dialog).getByLabelText("默认模版"));
  input.focus();
  const reads = mock.list.mock.calls.length;
  for (const locale of ["en-GB", "zh-Hant", "en-US"] as const) {
    view.rerender(content(locale));
    expect(
      within(dialog).getByLabelText(
        locale.startsWith("en") ? "Chinese name" : "正式中文"
      )
    ).toBe(input);
    expect(input).toHaveFocus();
    expect(input).toHaveValue("原文修改");
    expect(
      within(dialog).getByLabelText(
        locale.startsWith("en") ? "Default template" : "預設範本"
      )
    ).not.toBeChecked();
    expect(mock.list).toHaveBeenCalledTimes(reads);
    expect(mock.update).not.toHaveBeenCalled();
  }
  fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(mock.update).toHaveBeenCalledWith(
      "rare-id",
      expect.objectContaining({
        base_revision: 4,
        part_of_speech_id: "pos-verb",
        name_zh: "原文修改",
        is_default: false
      })
    )
  );
  view.rerender(content("zh-Hant"));
  expect(within(dialog).getByLabelText("正式中文")).toBe(input);
  expect(within(dialog).getByLabelText("預設範本")).toBeDisabled();
  expect(mock.update).toHaveBeenCalledTimes(1);
  finish();
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
});
