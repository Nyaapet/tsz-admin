import "fake-indexeddb/auto";
import {
  within,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { HttpError } from "@tsz/api-client";
import { StudioPage } from "./StudioPage";
import { decode, encode, freshThread } from "./model";
import { recall, remember } from "./images";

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
  fireEvent.change(prompt, { target: { value: "提炼规范" } });
  click("生成模板");
  await screen.findByText("分级规则");
  expect(api.chat.mock.calls[0]?.[0]).toMatchObject({
    mode: "template",
    instructions: ""
  });
  click("用作生成规则");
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
  fireEvent.click(
    await screen.findByRole("button", { name: /中考.*整词.*V1/ })
  );
  const input = screen.getByPlaceholderText("输入要求，或粘贴截图");
  fireEvent.change(input, { target: { value: "receive" } });
  click("试生成");
  await waitFor(() =>
    expect(api.chat.mock.calls.at(-1)?.[0]).toMatchObject({
      mode: "preview",
      instructions: "分级规则",
      question: "receive"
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

it("批量中断后只保留未完成的词，重试不重复调用成功项", async () => {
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
  fireEvent.click(
    screen.getByRole("button", { name: "模板编辑", pressed: false })
  );
  const input = screen.getByPlaceholderText(/每行一个词/);
  fireEvent.change(input, { target: { value: "receive\nbank\nrun" } });
  fireEvent.click(screen.getByRole("button", { name: "批量试生成" }));
  await screen.findByText(/生成未完成/);
  expect((input as HTMLTextAreaElement).value).toBe("bank\nrun");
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
  fireEvent.click(within(history).getByRole("button", { name: "新对话" }));
  expect(text().value).toBe("仅本地保存");
  await waitFor(() => expect(screen.getByText("已保存")).toBeVisible());
  expect(api.save.mock.calls.at(-1)?.[0].document).not.toContain("仅本地保存");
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
    fireEvent.click(within(history).getByRole("button", { name: "删除" }));
    const confirmation = await screen.findByText("删除后无法恢复，继续删除？");
    fireEvent.click(
      within(confirmation.parentElement!).getByRole("button", { name: "删除" })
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
      expect(screen.getByRole("button", { name: "新对话" })).toBeEnabled()
    );
    return api.chat.mock.calls.at(-1)![0] as { images: unknown[] };
  };
  expect((await ask("比较两张图", "发送")).images).toEqual(expected);
  expect((await ask("试写一个词", "试生成")).images).toEqual(expected);
  click("移除引用 bank.png");
  expect((await ask("提炼规则", "生成模板")).images).toEqual(expected.slice(1));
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
  const doc = new File(["each sense takes one example"], "guide.txt", {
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
  ).toHaveValue("each sense takes one example");
  fireEvent.click(screen.getByRole("button", { name: "确认" }));
  fireEvent.click(screen.getByRole("button", { name: "生成模板" }));
  await waitFor(() =>
    expect(api.chat.mock.calls.at(-1)?.[0]).toMatchObject({
      mode: "template",
      images: [
        { name: "ref.png", data_url: "data:image/png;base64," + sample }
      ],
      references: [{ name: "guide.txt", text: "each sense takes one example" }]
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
  fireEvent.click(dialog.getAllByRole("checkbox")[0]!);
  fireEvent.click(dialog.getAllByRole("button", { name: "关闭" })[0]!);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.change(screen.getByPlaceholderText("输入要求，或粘贴截图"), {
    target: { value: "新问题" }
  });
  click("发送");
  await waitFor(() =>
    expect(api.chat.mock.calls.at(-1)?.[0]).toMatchObject({
      question: "新问题",
      requirements: ["后一轮"]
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
