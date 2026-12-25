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
import { recall, remember } from "./images";

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  vi.stubGlobal("indexedDB", new IDBFactory());
});
afterEach(() => {
  vi.unstubAllGlobals();
});
const api = vi.hoisted(() => ({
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
  lexiconWorkspace: { entryStates: async () => [] },
  useAuthStore: () => "actor-1",
  api: {
    lexiconNext: {
      list: async () => ({
        items: [
          {
            id: "private-id",
            headword: "bank",
            revision: 1,
            part_of_speech: ["n"],
            gloss: "银行"
          }
        ]
      })
    }
  }
}));

it("对话提炼规则，显式采纳、保存版本并在新对话试生成，刷新保留规则", async () => {
  const mount = () =>
    render(
      <RouterProvider
        router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
      />
    );
  const ui = mount();
  const click = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  const prompt = await screen.findByPlaceholderText("输入要求，或粘贴截图");
  chooseSkill("提炼规则");
  fireEvent.change(prompt, { target: { value: "提炼规范" } });
  click("提炼规则");
  await screen.findByText("分级规则");
  expect(api.chat.mock.calls[0]?.[0]).toMatchObject({
    mode: "template",
    instructions: ""
  });
  fireEvent.click(await screen.findByRole("button", { name: "采用并试生成" }));
  fireEvent.change(screen.getByLabelText("模板名称"), {
    target: { value: "中考" }
  });
  click("保存为新版本");
  await waitFor(() =>
    expect(
      api.save.mock.calls.some(
        ([x]) => decode(x.document).templates[0]?.text === "分级规则"
      )
    ).toBe(true)
  );
  const state = api.save.mock.calls.at(-1)![0];
  ui.unmount();
  api.get.mockResolvedValueOnce({ revision: 4, document: state.document });
  mount();
  fireEvent.click(await screen.findByRole("radio", { name: "模板" }));
  fireEvent.click(
    await screen.findByRole("button", { name: /中考.*整词.*V1/ })
  );
  const input = screen.getByPlaceholderText(/每行一个词/);
  fireEvent.change(input, { target: { value: "receive" } });
  click("试 1 个词");
  await waitFor(() =>
    expect(api.chat.mock.calls.at(-1)?.[0]).toMatchObject({
      mode: "preview",
      instructions: "分级规则",
      question: expect.stringContaining("receive")
    })
  );
});

it("资料库只收用户确认的摘录，词条检索结果不转发内部身份字段", async () => {
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
  fireEvent.click(await screen.findByRole("button", { name: "引用词条" }));
  fireEvent.change(screen.getByLabelText("搜索词头"), {
    target: { value: "bank" }
  });
  fireEvent.click(screen.getByRole("button", { name: "查找" }));
  fireEvent.click(await screen.findByText(/bank · 银行/));
  const box = await screen.findByRole("textbox", { name: "核对引用文字" });
  expect((box as HTMLTextAreaElement).value).toContain("银行");
  expect((box as HTMLTextAreaElement).value).not.toContain("private-id");
  fireEvent.click(screen.getByRole("button", { name: "确认" }));
  fireEvent.change(screen.getByPlaceholderText("输入要求，或粘贴截图"), {
    target: { value: "提取词义" }
  });
  fireEvent.click(screen.getByRole("button", { name: "发送" }));
  await waitFor(() =>
    expect(JSON.stringify(api.chat.mock.calls.at(-1)?.[0])).toContain("银行")
  );
  expect(JSON.stringify(api.chat.mock.calls.at(-1)?.[0])).not.toContain(
    "private-id"
  );
});

it("批量中断后保留词单，继续时不重复调用成功项或未知项", async () => {
  const { freshThread, encode } = await import("./model");
  api.get.mockResolvedValueOnce({
    revision: 1,
    document: encode({
      format: 1,
      threads: [{ ...freshThread(), rules: "A2" }],
      templates: [],
      library: []
    })
  });
  api.chat
    .mockResolvedValueOnce("第一条成功")
    .mockRejectedValueOnce(new Error("busy"));
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
  await screen.findByPlaceholderText("输入要求，或粘贴截图");
  chooseSkill("试生成");
  const input = screen.getByPlaceholderText(/每行一个词/);
  fireEvent.change(input, { target: { value: "receive\nbank\nrun" } });
  fireEvent.click(screen.getByRole("button", { name: "试 3 个词" }));
  await screen.findByText(/上次请求结果未知/);
  expect(input).toHaveValue("receive\nbank\nrun");
  fireEvent.click(
    await screen.findByRole("button", { name: "仅生成未开始的 1 个词" })
  );
  await screen.findByText("分级规则");
  expect(api.chat).toHaveBeenCalledTimes(3);
  expect(api.chat.mock.calls[2]?.[0]).toMatchObject({
    question: expect.stringContaining("run"),
    history: []
  });
});

it("切换会话可恢复未发送的问题，不上传输入框草稿", async () => {
  const { freshThread, encode } = await import("./model");
  api.get.mockResolvedValueOnce({
    revision: 3,
    document: encode({
      format: 1,
      threads: [{ ...freshThread(), title: "词义" }],
      templates: [],
      library: []
    })
  });
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
  await screen.findByRole("button", { name: "词义" });
  const text = () =>
    screen.getByPlaceholderText("输入要求，或粘贴截图") as HTMLTextAreaElement;
  fireEvent.click(screen.getByRole("button", { name: "新对话" }));
  fireEvent.change(text(), { target: { value: "仅本地保存" } });
  fireEvent.click(screen.getByRole("button", { name: "词义" }));
  expect(text().value).toBe("");
  const history = screen.getByRole("navigation", { name: "历史对话" });
  fireEvent.click(within(history).getByRole("button", { name: /^新对话/ }));
  expect(text().value).toBe("仅本地保存");
  await screen.findByText("草稿在本机");
  expect(api.save).not.toHaveBeenCalled();
});

it.each([false, true])(
  "删除会话只在保存成功后清理本机原图（冲突：%s）",
  async (conflict) => {
    const thread = { ...freshThread(), title: "待删除的对话" };
    const image = {
      id: crypto.randomUUID(),
      name: "bank.png",
      data_url: "data:image/png;base64,iVBORw0KGgo=",
      size: 8
    };
    const document = encode({
      format: 1,
      threads: [thread],
      templates: [],
      library: []
    });
    api.get.mockResolvedValueOnce({ revision: 1, document });
    let confirmSave!: () => void;
    const saveConfirmation = new Promise<void>((resolve) => {
      confirmSave = resolve;
    });
    api.save.mockImplementationOnce(async (input) => {
      await saveConfirmation;
      if (conflict) throw new HttpError(409, "冲突", [], "revision_conflict");
      return { ...input, revision: input.revision + 1 };
    });
    if (conflict) {
      api.get.mockResolvedValueOnce({ revision: 2, document });
    }
    await remember("actor-1", thread.id, [image]);
    render(
      <RouterProvider
        router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
      />
    );
    await screen.findByRole("button", { name: thread.title });
    const history = screen.getByRole("navigation", { name: "历史对话" });
    fireEvent.click(
      within(history).getByRole("button", {
        name: "更多操作 · " + thread.title
      })
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "删除会话" }));
    const confirmation = await screen.findByRole("dialog", {
      name: "删除会话"
    });
    fireEvent.click(
      within(confirmation).getByRole("button", { name: "删除会话" })
    );
    expect(await recall("actor-1", thread.id)).toEqual([image]);
    confirmSave();
    if (conflict) {
      const reload = "放弃本页改动并重新加载";
      fireEvent.click(await screen.findByRole("button", { name: reload }));
      const reloadConfirmation = await screen.findByText(reload, {
        selector: ".ui-popover-title"
      });
      fireEvent.click(
        within(reloadConfirmation.parentElement!).getByRole("button", {
          name: /确认|确定/
        })
      );
      await screen.findByRole("button", { name: thread.title });
      expect(await recall("actor-1", thread.id)).toEqual([image]);
    } else {
      await waitFor(async () =>
        expect(await recall("actor-1", thread.id)).toEqual([])
      );
      expect(decode(api.save.mock.calls.at(-1)![0].document).threads).toEqual(
        []
      );
    }
  }
);

it("粘贴两张原图可直接预览，追问沿用图片，取消引用后模板不再携带该图", async () => {
  const sample =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRxoAAAAASUVORK5CYII=";
  const files = ["bank.png", "river.png"].map(
    (name) =>
      new File([Uint8Array.from(atob(sample), (c) => c.charCodeAt(0))], name, {
        type: "image/png"
      })
  );
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
  const prompt = await screen.findByPlaceholderText("输入要求，或粘贴截图");
  const click = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.paste(prompt, { clipboardData: { files } });
  await screen.findByRole("button", { name: "预览图片 bank.png" });
  expect(screen.queryByText("核对引用文字")).toBeNull();
  click("预览图片 bank.png");
  expect(await screen.findByRole("dialog", { name: "bank.png" })).toBeVisible();
  click("关闭");
  const expected = files.map((f) => ({
    name: f.name,
    data_url: "data:image/png;base64," + sample
  }));
  const ask = async (q: string, action: string) => {
    const n = api.chat.mock.calls.length;
    fireEvent.change(prompt, { target: { value: q } });
    click(action);
    await waitFor(() => expect(api.chat.mock.calls.length).toBe(n + 1));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "技能" })).toBeEnabled()
    );
    return api.chat.mock.calls.at(-1)![0] as { images: unknown[] };
  };
  fireEvent.click(
    screen.getByRole("checkbox", { name: "追问和提炼时继续带图" })
  );
  fireEvent.click(
    screen.getByRole("button", { name: /DeepSeek Flash · 关闭/ })
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "DeepSeek V4 Pro" })
  );
  fireEvent.click(
    screen.getByRole("button", { name: /DeepSeek V4 Pro · 关闭/ })
  );
  fireEvent.change(prompt, { target: { value: "比较两张图" } });
  expect(screen.getByRole("button", { name: "发送" })).toBeDisabled();
  expect(screen.getByText(/不支持图片/)).toBeVisible();
  fireEvent.keyDown(prompt, { key: "Enter" });
  expect(api.chat).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: /DeepSeek V4 Pro · 关闭/ })
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "DeepSeek Flash" })
  );
  fireEvent.click(
    screen.getByRole("button", { name: /DeepSeek Flash · 关闭/ })
  );
  expect((await ask("比较两张图", "发送")).images).toEqual(expected);
  chooseSkill("试生成");
  expect((await ask("bank", "试 1 个词")).images).toBeUndefined();
  await screen.findByText("分级规则");
  chooseSkill("提炼规则");
  click("移除引用 bank.png");
  expect((await ask("提炼规则", "提炼规则")).images).toEqual(expected.slice(1));
  await waitFor(() =>
    expect(api.save.mock.calls.at(-1)?.[0].document).toContain("提炼规则")
  );
  expect(api.save.mock.calls.at(-1)?.[0].document).not.toContain(sample);
  expect(api.save.mock.calls.at(-1)?.[0].document).toContain("bank.png");
});

it("文档和图片混合拖入时只核对文档，刷新后按需重新引用本机原图", async () => {
  const sample =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRxoAAAAASUVORK5CYII=";
  const image = new File(
    [Uint8Array.from(atob(sample), (c) => c.charCodeAt(0))],
    "ref.png",
    { type: "image/png" }
  );
  const doc = new File(["each meaning takes one example"], "guide.txt", {
    type: "text/plain"
  });
  const mount = () =>
    render(
      <RouterProvider
        router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
      />
    );
  const page = mount();
  const prompt = await screen.findByPlaceholderText("输入要求，或粘贴截图");
  fireEvent.drop(prompt, { dataTransfer: { files: [image, doc] } });
  expect(
    await screen.findByRole("textbox", { name: "核对引用文字" })
  ).toHaveValue("each meaning takes one example");
  fireEvent.click(screen.getByRole("button", { name: "确认" }));
  fireEvent.click(screen.getByRole("button", { name: "提炼规则" }));
  await waitFor(() =>
    expect(api.chat.mock.calls.at(-1)?.[0]).toMatchObject({
      mode: "template",
      images: [
        { name: "ref.png", data_url: "data:image/png;base64," + sample }
      ],
      references: [
        { name: "guide.txt", text: "each meaning takes one example" }
      ]
    })
  );
  await waitFor(() =>
    expect(api.save.mock.calls.at(-1)?.[0].document).toContain("ref.png")
  );
  const docState = api.save.mock.calls.at(-1)![0];
  page.unmount();
  api.get.mockResolvedValueOnce({ revision: 5, document: docState.document });
  mount();
  const reuse = await screen.findByRole("button", {
    name: "引用到当前对话 ref.png"
  });
  expect(screen.queryByRole("button", { name: "移除引用 ref.png" })).toBeNull();
  fireEvent.click(reuse);
  expect(
    screen.getByRole("button", { name: "移除引用 ref.png" })
  ).toBeVisible();
});

it("已选资料为空时，从资料整理的快捷入口先打开附件选择，不发空请求", async () => {
  const pick = vi.spyOn(HTMLInputElement.prototype, "click");
  const calls = api.chat.mock.calls.length;
  try {
    render(
      <RouterProvider
        router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
      />
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "按资料整理释义规则" })
    );
    expect(
      pick.mock.instances.some(
        (node) => node instanceof HTMLInputElement && node.type === "file"
      )
    ).toBe(true);
    expect(api.chat.mock.calls).toHaveLength(calls);
  } finally {
    pick.mockRestore();
  }
});
it("较窄窗口使用侧边抽屉，打开和关闭规则时保留未发送的文字", async () => {
  const width = window.innerWidth;
  Object.defineProperty(window, "innerWidth", {
    value: 820,
    configurable: true
  });
  try {
    render(
      <RouterProvider
        router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
      />
    );
    const prompt = await screen.findByPlaceholderText("输入要求，或粘贴截图");
    fireEvent.change(prompt, { target: { value: "保留这段话" } });
    fireEvent.click(screen.getByRole("button", { name: "模板编辑" }));
    const dialog = await screen.findByRole("dialog", { name: "模板编辑" });
    fireEvent.click(within(dialog).getByRole("button", { name: "关闭" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
    expect(prompt).toHaveValue("保留这段话");
  } finally {
    Object.defineProperty(window, "innerWidth", {
      value: width,
      configurable: true
    });
  }
});
it("手动编辑旧问题可以取消，保留当前输入草稿", async () => {
  const { freshThread, encode } = await import("./model");
  api.get.mockResolvedValueOnce({
    revision: 1,
    document: encode({
      format: 1,
      threads: [
        {
          ...freshThread(),
          turns: [
            {
              question: "之前的问题",
              answer: "例句",
              sources: [],
              mode: "chat",
              status: "done"
            }
          ]
        }
      ],
      templates: [],
      library: []
    })
  });
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
  const prompt = await screen.findByPlaceholderText("输入要求，或粘贴截图");
  fireEvent.change(prompt, { target: { value: "下一条草稿" } });
  fireEvent.click(screen.getByRole("button", { name: "编辑并再次发送" }));
  expect(screen.getByDisplayValue("之前的问题")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  expect(prompt).toHaveValue("下一条草稿");
});

it("已保存模板可切换排版预览和原文编辑，不会误发或新增版本", async () => {
  const { freshThread, encode, addVersion } = await import("./model");
  const rules = "### 用词难度\n\n- **A2** 例句";
  const templates = addVersion([], "初中词汇", "examples", rules);
  api.get.mockResolvedValueOnce({
    revision: 7,
    document: encode({
      format: 1,
      threads: [
        { ...freshThread(), rules, name: "初中词汇", section: "examples" }
      ],
      templates,
      library: []
    })
  });
  const calls = api.chat.mock.calls.length;
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
  await screen.findByPlaceholderText("输入要求，或粘贴截图");
  fireEvent.click(screen.getByRole("button", { name: "模板编辑" }));
  const panel = within(screen.getByRole("region", { name: "模板编辑" }));
  expect(panel.getByRole("heading", { name: "用词难度" })).toBeVisible();
  fireEvent.click(panel.getByRole("button", { name: "编辑规则" }));
  expect(
    panel.getByRole("textbox", { name: "当前对话的生成规则" })
  ).toHaveValue(rules);
  fireEvent.click(panel.getByRole("button", { name: "预览规则" }));
  expect(panel.getByText("A2")).toBeVisible();
  expect(api.chat.mock.calls).toHaveLength(calls);
});

it("窄屏搜索时仅高度变化不会关掉侧栏，已保存模板可直接返回聊天", async () => {
  const width = window.innerWidth;
  Object.defineProperty(window, "innerWidth", {
    value: 820,
    configurable: true
  });
  try {
    const { freshThread, encode, addVersion } = await import("./model");
    api.get.mockResolvedValueOnce({
      revision: 2,
      document: encode({
        format: 1,
        threads: [{ ...freshThread(), rules: "按词义分组", name: "多义词" }],
        templates: addVersion([], "多义词", "all", "按词义分组"),
        library: []
      })
    });
    render(
      <RouterProvider
        router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
      />
    );
    await screen.findByPlaceholderText("输入要求，或粘贴截图");
    fireEvent.click(screen.getByRole("button", { name: "切换侧栏" }));
    const search = await screen.findByRole("searchbox");
    fireEvent.change(search, { target: { value: "多义" } });
    fireEvent(window, new Event("resize"));
    expect(screen.getByRole("searchbox")).toHaveValue("多义");
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "关闭" })
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "模板编辑" }));
    fireEvent.click(await screen.findByRole("button", { name: "返回对话" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("button", { name: "多义词 V1" })).toBeVisible();
  } finally {
    Object.defineProperty(window, "innerWidth", {
      value: width,
      configurable: true
    });
  }
});

it("达到上限保留残稿，点击继续后原位更新，其他轮不丢，允许在本轮要求移除旧问题", async () => {
  const { freshThread, encode } = await import("./model");
  const thread = freshThread();
  thread.turns = [
    {
      question: "请分级",
      mode: "chat",
      answer: "已有文字",
      status: "failed",
      error: "outputLimit",
      sources: []
    },
    {
      question: "后一轮",
      mode: "chat",
      answer: "后续文字",
      status: "done",
      sources: []
    }
  ];
  api.get.mockResolvedValueOnce({
    revision: 2,
    document: encode({
      format: 1,
      threads: [thread],
      templates: [],
      library: []
    })
  });
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
  await screen.findByText(/回答达到输出上限/);
  const click = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  const old = api.chat.mock.calls.length;
  click("继续生成");
  await screen.findByText("已有文字分级规则");
  expect(screen.getByText("后续文字")).toBeVisible();
  expect(api.chat.mock.calls).toHaveLength(old + 1);
  expect(api.chat.mock.calls.at(-1)?.[0]).toMatchObject({
    continuation: "已有文字",
    question: "请分级"
  });
  click("查看本轮要求");
  const dialog = within(
    await screen.findByRole("dialog", { name: "查看本轮要求" })
  );
  fireEvent.click(dialog.getAllByRole("radio", { name: "排除" })[0]!);
  fireEvent.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.change(screen.getByPlaceholderText("输入要求，或粘贴截图"), {
    target: { value: "新问题" }
  });
  click("发送");
  await waitFor(() =>
    expect(api.chat.mock.calls.at(-1)?.[0]).toMatchObject({
      question: "新问题",
      history: [
        { role: "user", content: "后一轮" },
        { role: "assistant", content: "后续文字" }
      ]
    })
  );
  expect(JSON.stringify(api.chat.mock.calls.at(-1)?.[0])).not.toContain(
    "请分级"
  );
});

it("超长模板原文完整保留，整理到四千字内才可主动采用", async () => {
  const { freshThread, encode } = await import("./model");
  const answer = "六档".repeat(2300) + "末尾";
  api.get.mockResolvedValueOnce({
    revision: 1,
    document: encode({
      format: 1,
      threads: [
        {
          ...freshThread(),
          turns: [
            {
              mode: "template",
              answer,
              question: "模板",
              status: "done",
              sources: []
            }
          ]
        }
      ],
      templates: [],
      library: []
    })
  });
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
  fireEvent.click(await screen.findByRole("button", { name: "整理模板" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "整理模板" })
  );
  const text = dialog.getByRole("textbox");
  expect(text).toHaveValue(answer);
  const adopt = dialog.getByRole("button", { name: "用作生成规则" });
  expect(adopt).toBeDisabled();
  fireEvent.change(text, { target: { value: "已校订的模板" } });
  fireEvent.click(adopt);
  await waitFor(() =>
    expect(api.save.mock.calls.at(-1)?.[0].document).toContain("已校订的模板")
  );
  expect(api.save.mock.calls.at(-1)?.[0].document).toContain(answer);
});

it("长聊天按需查看早期消息，压缩前后计数和原文在重新打开后可见", async () => {
  const { freshThread, encode } = await import("./model");
  const thread = freshThread();
  thread.turns = Array.from({ length: 27 }, (_, idx) => ({
    mode: "chat",
    question: "提问 " + idx,
    answer: "答复 " + idx,
    sources: [],
    status: "done"
  }));
  thread.turns[26]!.context = {
    type: "context",
    input_tokens: 960000,
    sent_tokens: 744000,
    compressed: true
  };
  api.get.mockResolvedValueOnce({
    revision: 2,
    document: encode({
      format: 1,
      threads: [thread],
      templates: [],
      library: []
    })
  });
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
  await screen.findByText("提问 26");
  expect(screen.queryByText("提问 0")).toBeNull();
  expect(screen.getByText(/早期对话已压缩/)).toHaveTextContent(
    /960,000.*744,000/
  );
  fireEvent.click(screen.getByRole("button", { name: "显示更早的消息" }));
  expect(screen.getByText("提问 0")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "查看本轮要求" }));
  expect(await screen.findByText(/达到 90%/)).toBeVisible();
});

function studio() {
  return render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
}
function chooseSkill(name: string) {
  action("技能");
  fireEvent.click(screen.getByRole("option", { name }));
}
function action(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}
function pasteImage(input: HTMLElement) {
  fireEvent.paste(input, {
    clipboardData: {
      files: [
        new File(
          [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])],
          "source.png",
          { type: "image/png" }
        )
      ]
    }
  });
}
it("贴图提炼，采用后试三词，只复测人工标记项，五次请求仅首轮带图", async () => {
  studio();
  const input = await screen.findByPlaceholderText("输入要求，或粘贴截图");
  pasteImage(input);
  await screen.findByRole("button", { name: "移除引用 source.png" });
  expect(screen.getByRole("textbox", { name: "对话" })).toBeVisible();
  expect(screen.getByRole("button", { name: "提炼规则" })).toBeEnabled();
  expect(api.chat).not.toHaveBeenCalled();
  api.chat
    .mockResolvedValueOnce("使用校园场景")
    .mockResolvedValueOnce("铅笔")
    .mockResolvedValueOnce("出租车")
    .mockResolvedValueOnce("图书馆")
    .mockResolvedValueOnce("尺子");
  action("提炼规则");
  fireEvent.click(await screen.findByRole("button", { name: "采用并试生成" }));
  const terms = screen.getByPlaceholderText(/每行一个词/);
  fireEvent.change(terms, { target: { value: "borrow\nlend\nreturn\nlend" } });
  action("试 3 个词");
  await screen.findByText("图书馆");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "标记 lend 需要改进" })
    ).toBeEnabled()
  );
  action("标记 lend 需要改进");
  action("编辑规则");
  fireEvent.change(screen.getByLabelText("当前对话的生成规则"), {
    target: { value: "必须出现文具" }
  });
  action("复测所选 1 个词");
  await screen.findByText("尺子");
  expect(screen.getByText("出租车")).toBeInTheDocument();
  expect(screen.getAllByText("旧稿结果")).toHaveLength(2);
  expect(api.chat).toHaveBeenCalledTimes(5);
  const calls = api.chat.mock.calls.map((c) => c[0] as { images?: unknown[] });
  expect(calls.filter((c) => c.images?.length)).toHaveLength(1);
  expect(calls[4]).toMatchObject({
    history: [],
    instructions: "必须出现文具",
    question: expect.stringContaining("lend")
  });
  expect(terms).toHaveValue("borrow\nlend\nreturn\nlend");
});
it("刷新恢复未发原图和分模式输入，没有创建空云端会话", async () => {
  const page = studio();
  const input = await screen.findByPlaceholderText("输入要求，或粘贴截图");
  fireEvent.change(input, { target: { value: "待发追问" } });
  chooseSkill("提炼规则");
  pasteImage(input);
  await screen.findByRole("button", { name: "移除引用 source.png" });
  fireEvent.change(screen.getByRole("textbox", { name: "提炼规则" }), {
    target: { value: "按图整理" }
  });
  await screen.findByText("草稿在本机");
  page.unmount();
  studio();
  expect(await screen.findByRole("textbox", { name: "提炼规则" })).toHaveValue(
    "按图整理"
  );
  await screen.findByRole("button", { name: "移除引用 source.png" });
  action("返回对话");
  expect(screen.getByPlaceholderText("输入要求，或粘贴截图")).toHaveValue(
    "待发追问"
  );
  expect(api.save).not.toHaveBeenCalled();
  expect(api.chat).not.toHaveBeenCalled();
});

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

it("刷新打断第二个词，恢复三种状态，只派发未开始项且未知项须再确认", async () => {
  const thread = givenThread();
  api.chat
    .mockResolvedValueOnce("借入完成")
    .mockImplementationOnce(async (_request, delta) => {
      delta("借出片段");
      return new Promise<string>(() => {});
    });
  const page = studio();
  await screen.findByRole("button", { name: thread.title });
  chooseSkill("试生成");
  fireEvent.change(screen.getByPlaceholderText(/每行一个词/), {
    target: { value: "borrow,lend,return" }
  });
  action("试 3 个词");
  await screen.findByText("借出片段");
  await screen.findByText("草稿在本机");
  page.unmount();
  api.get.mockResolvedValueOnce({
    revision: 2,
    document: encode({
      format: 1,
      threads: [thread],
      templates: [],
      library: []
    })
  });
  studio();
  await screen.findByText("结果未知");
  expect(screen.getByText("未开始")).toBeVisible();
  expect(screen.getByText("已完成")).toBeVisible();
  expect(api.chat).toHaveBeenCalledTimes(2);
  fireEvent.click(
    await screen.findByRole("button", { name: "仅生成未开始的 1 个词" })
  );
  await screen.findByText("分级规则");
  expect(api.chat.mock.calls.at(-1)?.[0]).toMatchObject({
    history: [],
    question: expect.stringContaining("return")
  });
  await waitFor(() =>
    expect(
      screen.getByRole("checkbox", { name: "选择复测 lend" })
    ).toBeEnabled()
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "选择复测 lend" }));
  action("复测所选 1 个词");
  expect(
    await screen.findByRole("dialog", { name: /可能已计费/ })
  ).toBeVisible();
  expect(api.chat).toHaveBeenCalledTimes(3);
});
it("生成期间切换到另一条会话，保留新输入，结果仅追加至原会话", async () => {
  const first = givenThread();
  let finish!: (s: string) => void;
  api.chat.mockImplementationOnce(async (_, delta) => {
    delta("第一轮生成中");
    return new Promise<string>((resolve) => {
      finish = resolve;
    });
  });
  studio();
  fireEvent.change(await screen.findByPlaceholderText("输入要求，或粘贴截图"), {
    target: { value: "第一问" }
  });
  action("发送");
  await screen.findByText("第一轮生成中");
  action("新对话");
  const input = screen.getByPlaceholderText("输入要求，或粘贴截图");
  fireEvent.change(input, { target: { value: "第二问，尚未发送" } });
  expect(screen.getByRole("button", { name: "发送" })).toBeDisabled();
  expect(screen.queryByText("第一轮生成中")).toBeNull();
  finish("第一轮完成");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "发送" })).toBeEnabled()
  );
  expect(input).toHaveValue("第二问，尚未发送");
  expect(screen.queryByText("第一轮完成")).toBeNull();
  await waitFor(() =>
    expect(api.save.mock.calls.at(-1)?.[0].document).toContain("第一轮完成")
  );
  const doc = decode(api.save.mock.calls.at(-1)![0].document);
  expect(doc.threads).toHaveLength(1);
  expect(doc.threads[0]?.id).toBe(first.id);
  expect(JSON.stringify(doc)).not.toContain("第二问");
});
it("禁用本机存储时明确提示，仅在当前页保留输入", async () => {
  vi.stubGlobal("indexedDB", undefined);
  studio();
  const input = await screen.findByPlaceholderText("输入要求，或粘贴截图");
  fireEvent.change(input, { target: { value: "未落盘" } });
  expect(await screen.findByText(/仅本页有效/)).toBeVisible();
  expect(screen.queryByText("草稿在本机")).toBeNull();
  expect(input).toHaveValue("未落盘");
  expect(api.save).not.toHaveBeenCalled();
});
it("云端冲突重读时保留本机未发送文字和可恢复的规则草稿", async () => {
  const thread = givenThread();
  api.save.mockRejectedValueOnce(
    new HttpError(409, "冲突", [], "revision_conflict")
  );
  api.get.mockResolvedValueOnce({
    revision: 3,
    document: encode({
      format: 1,
      threads: [{ ...thread, rules: "另一页规则" }],
      templates: [],
      library: []
    })
  });
  studio();
  fireEvent.change(await screen.findByPlaceholderText("输入要求，或粘贴截图"), {
    target: { value: "没有发送" }
  });
  action("模板编辑");
  action("编辑规则");
  fireEvent.change(screen.getByLabelText("当前对话的生成规则"), {
    target: { value: "本机修订" }
  });
  const reload = "放弃本页改动并重新加载";
  fireEvent.click(await screen.findByRole("button", { name: reload }));
  const msg = await screen.findByText(reload, {
    selector: ".ui-popover-title"
  });
  fireEvent.click(
    within(msg.parentElement!).getByRole("button", { name: /确认|确定/ })
  );
  await screen.findByText("另一页规则");
  expect(screen.getByPlaceholderText("输入要求，或粘贴截图")).toHaveValue(
    "没有发送"
  );
  action("恢复本机规则");
  await waitFor(() =>
    expect(api.save.mock.calls.at(-1)?.[0].document).toContain("本机修订")
  );
  expect(api.save.mock.calls.at(-1)?.[0].document).not.toContain("没有发送");
});

it("移除未发送的截图只清理那一张，历史原图仍可恢复", async () => {
  const thread = givenThread();
  const original = {
    id: crypto.randomUUID(),
    name: "old.png",
    size: 8,
    data_url: "data:image/png;base64,iVBORw0KGgo="
  };
  await remember("actor-1", thread.id, [original]);
  studio();
  const input = await screen.findByPlaceholderText("输入要求，或粘贴截图");
  pasteImage(input);
  await screen.findByText("草稿在本机");
  expect(await recall("actor-1", thread.id)).toHaveLength(2);
  action("移除引用 source.png");
  await waitFor(async () =>
    expect(await recall("actor-1", thread.id)).toEqual([original])
  );
  expect(api.chat).not.toHaveBeenCalled();
});
it("批量带图需主动选择，复测不会自动沿用上批图片", async () => {
  givenThread();
  studio();
  await screen.findByPlaceholderText("输入要求，或粘贴截图");
  chooseSkill("试生成");
  const input = screen.getByRole("textbox", { name: "试生成" });
  fireEvent.change(input, { target: { value: "borrow,lend" } });
  pasteImage(input);
  const include = await screen.findByRole("checkbox", {
    name: "每个词附上 1 张原图"
  });
  expect(include).not.toBeChecked();
  fireEvent.click(include);
  expect(screen.getByText(/共发送 2 张原图/)).toBeVisible();
  action("试 2 个词");
  const pick = await screen.findByRole("checkbox", { name: "选择复测 borrow" });
  await waitFor(() => expect(pick).toBeEnabled());
  expect(api.chat.mock.calls).toHaveLength(2);
  for (const [v] of api.chat.mock.calls)
    expect(v).toMatchObject({ history: [], images: [{ name: "source.png" }] });
  fireEvent.click(pick);
  action("复测所选 1 个词");
  await waitFor(() => expect(api.chat.mock.calls).toHaveLength(3));
  expect(api.chat.mock.calls[2]?.[0]).not.toHaveProperty("images");
});

async function manage(title: string, command: string) {
  const more = await screen.findByRole("button", {
    name: "更多操作 · " + title
  });
  fireEvent.click(more);
  fireEvent.click(await screen.findByRole("menuitem", { name: command }));
}
function withHistory() {
  const thread = { ...freshThread(), title: "校园场景", rules: "使用 A2 例句" };
  thread.turns = Array.from({ length: 27 }, (_, i) => ({
    mode: "chat",
    status: "done",
    question: "提问" + i,
    answer: i === 1 ? "needle in old answer" : "答" + i,
    sources: []
  }));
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
it("会话可以置顶、归档与恢复，跨归档检索能定位到前 24 轮以外", async () => {
  const c = withHistory();
  studio();
  await manage(c.title, "置顶会话");
  await waitFor(() =>
    expect(
      decode(api.save.mock.calls.at(-1)![0].document).threads[0]?.pinned
    ).toBe(true)
  );
  await manage(c.title, "归档会话");
  expect(screen.queryByRole("button", { name: c.title })).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "NEEDLE" }
  });
  const match = await screen.findByRole("button", { name: /第 2 轮.*needle/ });
  fireEvent.click(match);
  expect(await screen.findByText("needle in old answer")).toBeInTheDocument();
  expect(
    screen.getByText("needle in old answer").closest("article")
  ).toHaveAttribute("data-match", "true");
  action("恢复会话");
  expect(await screen.findByRole("button", { name: c.title })).toBeVisible();
  expect(api.chat).not.toHaveBeenCalled();
});
it("从一条消息创建分支保留到该轮，原会话仍然可以回看", async () => {
  const c = withHistory();
  studio();
  fireEvent.click(
    await screen.findByRole("button", { name: "从此处继续 · 第 5 轮" })
  );
  const modal = await screen.findByRole("dialog", { name: "创建分支" });
  fireEvent.click(within(modal).getByRole("button", { name: "创建分支" }));
  await waitFor(() => expect(api.save.mock.calls.length).toBe(1));
  const doc = decode(api.save.mock.calls[0]![0].document);
  expect(doc.threads[0]?.parent).toEqual({ id: c.id, count: 5 });
  expect(doc.threads[0]?.turns).toHaveLength(5);
  expect(doc.threads[1]?.turns).toHaveLength(27);
  expect(api.chat).not.toHaveBeenCalled();
});
it("固定一段可编辑文字用于独立试词，不重复原问题与回答", async () => {
  withHistory();
  studio();
  fireEvent.click(await screen.findByRole("button", { name: "查看本轮要求" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "查看本轮要求" })
  );
  fireEvent.click(dialog.getAllByRole("radio", { name: "固定" })[0]!);
  fireEvent.change(dialog.getByRole("textbox", { name: "第 1 轮固定内容" }), {
    target: { value: "只写一句" }
  });
  fireEvent.click(dialog.getByRole("button", { name: "确认" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  chooseSkill("试生成");
  fireEvent.change(screen.getByRole("textbox", { name: "试生成" }), {
    target: { value: "lend" }
  });
  action("试 1 个词");
  await waitFor(() =>
    expect(api.chat.mock.calls[0]?.[0]).toMatchObject({
      history: [],
      requirements: ["只写一句"]
    })
  );
});
it("冲突时保留云端原件，只额外保存本页改动的副本", async () => {
  const thread = givenThread();
  api.save.mockRejectedValueOnce(
    new HttpError(409, "冲突", [], "revision_conflict")
  );
  api.get.mockResolvedValueOnce({
    revision: 7,
    document: encode({
      format: 1,
      threads: [{ ...thread, rules: "新版云端" }],
      templates: [],
      library: []
    })
  });
  studio();
  await screen.findByRole("button", { name: thread.title });
  action("模板编辑");
  action("编辑规则");
  fireEvent.change(screen.getByLabelText("当前对话的生成规则"), {
    target: { value: "本机特色" }
  });
  fireEvent.click(await screen.findByRole("button", { name: "查看两份修改" }));
  const modal = within(await screen.findByRole("dialog"));
  expect(modal.getByText("查看两份修改")).toBeVisible();
  await modal.findByText("新版云端");
  fireEvent.click(modal.getByRole("button", { name: "保留本页为副本" }));
  await waitFor(() => expect(api.save.mock.calls.length).toBe(2));
  const payload = api.save.mock.calls[1]![0];
  expect(payload.revision).toBe(7);
  const doc = decode(payload.document);
  expect(doc.threads.map((t) => t.rules)).toEqual(["本机特色", "新版云端"]);
  expect(doc.threads[1]!.id).toBe(thread.id);
});
it("模板版本按系列折叠，对比后只把勾选的改动写入草稿并支持撤销", async () => {
  const c = {
    ...freshThread(),
    title: "版本比较",
    name: "例句",
    rules: "第一行\n保留\n第三行"
  };
  api.get.mockResolvedValueOnce({
    revision: 2,
    document: encode({
      format: 1,
      threads: [c],
      templates: [
        { id: "2", name: "例句", section: "all", text: c.rules, version: 2 },
        {
          id: "1",
          name: "例句",
          section: "all",
          text: "修改前\n保留\n新末行",
          version: 1
        }
      ],
      library: []
    })
  });
  studio();
  await screen.findByRole("button", { name: c.title });
  fireEvent.click(screen.getByRole("radio", { name: "模板" }));
  expect(screen.getByText(/版本记录/)).toBeVisible();
  action("模板编辑");
  action("对比规则 · 2");
  const modal = within(await screen.findByRole("dialog"));
  fireEvent.click(modal.getByRole("button", { name: "全部撤销" }));
  fireEvent.click(modal.getAllByRole("checkbox")[0]!);
  fireEvent.click(modal.getByRole("button", { name: "应用到草稿" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  action("编辑规则");
  expect(screen.getByLabelText("当前对话的生成规则")).toHaveValue(
    "修改前\n保留\n第三行"
  );
  action("撤销本次替换");
  expect(screen.getByLabelText("当前对话的生成规则")).toHaveValue(c.rules);
  expect(api.chat).not.toHaveBeenCalled();
});

it("词条编辑器刷新模板后可从新版文档选择版本，不静默替换原选择", async () => {
  const { TemplatePicker } = await import("./TemplatePicker");
  const first = {
    id: "v1",
    name: "例句规范",
    section: "examples" as const,
    version: 1,
    text: "第一版"
  };
  const data = { threads: [], templates: [first], library: [] };
  const load = vi
    .fn()
    .mockResolvedValueOnce({
      revision: 1,
      document: encode({ ...data, format: 1 })
    })
    .mockResolvedValueOnce({
      revision: 2,
      document: encode({
        ...data,
        format: 2,
        templates: [
          { ...first, id: "v2", seriesId: "v1", version: 2, text: "第二版" },
          { ...first, seriesId: "v1" }
        ]
      })
    });
  const change = vi.fn();
  render(
    <TemplatePicker
      load={load}
      section="examples"
      change={change}
      disabled={false}
    />
  );
  fireEvent.click(screen.getByText("选择模板"));
  fireEvent.click(
    await screen.findByRole("checkbox", { name: /例句规范.*V1/ })
  );
  action("刷新模板");
  const next = await screen.findByRole("checkbox", { name: /例句规范.*V2/ });
  expect(screen.getByRole("checkbox", { name: /例句规范.*V1/ })).toBeChecked();
  expect(change).toHaveBeenCalledTimes(1);
  fireEvent.click(next);
  expect(change).toHaveBeenLastCalledWith("[examples] 第二版");
});
it("按源会话和账号复制分支原图，原图不随云端文档同步", async () => {
  const { cloneImages } = await import("./BranchDialog");
  const { branch } = await import("./workspace");
  const c = freshThread();
  const img = {
    id: crypto.randomUUID(),
    name: "board.png",
    size: 8,
    data_url: "data:image/png;base64,iVBORw0KGgo="
  };
  c.turns = [
    {
      mode: "chat",
      status: "done",
      question: "第一问",
      answer: "第一答",
      sources: [],
      images: [{ id: img.id, name: img.name }]
    }
  ];
  await remember("actor-1", c.id, [img]);
  const copy = branch(c, 1, false, false, "分支");
  await expect(cloneImages("actor-2", c, copy)).rejects.toThrow();
  await cloneImages("actor-1", c, copy);
  expect(await recall("actor-1", copy.id)).toEqual([img]);
  expect(await recall("actor-2", copy.id)).toEqual([]);
  expect(
    encode({ format: 2, threads: [c, copy], templates: [], library: [] })
  ).not.toContain(img.data_url);
});

it("按标题长度截断时保留完整字符，不影响发送的原提问", async () => {
  studio();
  const text = "甲".repeat(47) + "😄校园";
  fireEvent.change(await screen.findByPlaceholderText("输入要求，或粘贴截图"), {
    target: { value: text }
  });
  action("发送");
  await waitFor(() => expect(api.save).toHaveBeenCalled());
  const thread = decode(api.save.mock.calls.at(-1)![0].document).threads[0]!;
  expect(thread.title).toBe("甲".repeat(47));
  expect(thread.turns[0]!.question).toBe(text);
});

it("历史问题改写被 Pro 图片限制拦截时保留编辑，切回 Flash 后可发送", async () => {
  const thread = freshThread();
  thread.turns.push({
    question: "原始提问",
    answer: "上次回答",
    sources: [],
    mode: "chat",
    status: "done"
  });
  api.get.mockResolvedValueOnce({
    revision: 1,
    document: encode({
      format: 1,
      threads: [thread],
      templates: [],
      library: []
    })
  });
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", Component: StudioPage }])}
    />
  );
  const prompt = await screen.findByPlaceholderText("输入要求，或粘贴截图");
  const file = new File(
    [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])],
    "bank.png",
    { type: "image/png" }
  );
  fireEvent.paste(prompt, { clipboardData: { files: [file] } });
  await screen.findByRole("button", { name: "预览图片 bank.png" });
  const click = async (name: string | RegExp) =>
    fireEvent.click(await screen.findByRole("button", { name }));
  const picker = /^当前模型 · /;
  await click(picker);
  await click("DeepSeek V4 Pro");
  await click(picker);
  await click("编辑并再次发送");
  fireEvent.change(screen.getByRole("textbox", { name: "编辑并再次发送" }), {
    target: { value: "查看附件的例句" }
  });
  await click("发送修改");
  expect(api.chat).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue("查看附件的例句")).toBeVisible();
  await click(picker);
  await click("DeepSeek Flash");
  await click(picker);
  await click("发送修改");
  await waitFor(() => expect(api.chat).toHaveBeenCalledOnce());
  expect(api.chat.mock.calls[0]![0]).toMatchObject({
    question: "查看附件的例句",
    images: [{ name: "bank.png" }]
  });
  expect(screen.queryByRole("textbox", { name: "编辑并再次发送" })).toBeNull();
});
