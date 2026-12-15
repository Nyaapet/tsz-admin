import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { freshThread } from "./model";
import { useConversation } from "./useConversation";

it("停止后保留可见文本，丢弃迟到的终态，取消剩余批次", async () => {
  let release!: (value: string) => void;
  const chat = vi.fn((_input, onDelta) => {
    onDelta("已生成部分");
    return new Promise<string>((resolve) => {
      release = resolve;
    });
  });
  const append = vi.fn();
  const { result } = renderHook(() => useConversation(chat, append));
  let running!: Promise<void>;
  act(() => {
    running = result.current.send(freshThread(), ["bank", "river"], "preview");
  });
  expect(result.current.live?.answer).toBe("已生成部分");
  await act(async () => {
    result.current.stop();
    release("迟到结果");
    await running;
  });
  expect(append).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({ status: "stopped", answer: "已生成部分" })
  );
  expect(chat).toHaveBeenCalledTimes(1);
});
it("仅当完整成功才能采纳规则，失败不重发", async () => {
  const chat = vi.fn(async (_input, delta) => {
    delta("未完成");
    throw new Error();
  });
  const append = vi.fn();
  const thread = {
    ...freshThread(),
    rules: "A1",
    references: [{ name: "规范", text: "校内场景" }]
  };
  const { result } = renderHook(() => useConversation(chat, append));
  await act(() => result.current.send(thread, ["生成模板"], "template"));
  expect(chat).toHaveBeenCalledOnce();
  expect(chat.mock.calls[0]?.[0]).toMatchObject({
    mode: "template",
    references: thread.references,
    instructions: "A1"
  });
  expect(append).toHaveBeenCalledWith(
    thread.id,
    expect.objectContaining({ status: "failed" })
  );
});

it("截断不丢用户要求，失败片段不混入事实，早期要求在八轮外保留并可取消", async () => {
  const thread = freshThread();
  thread.turns = [
    {
      mode: "chat",
      status: "failed",
      answer: "模型不完整的内容",
      question: "英文释义写六档",
      sources: []
    },
    ...Array.from({ length: 9 }, (_, i) => ({
      mode: "chat" as const,
      status: "done" as const,
      answer: "答" + i,
      question: "问" + i,
      sources: []
    }))
  ];
  const chat = vi.fn(async (_req: unknown) => "完成");
  const { result } = renderHook(() => useConversation(chat, vi.fn()));
  await act(() => result.current.send(thread, ["整理规则"], "template"));
  expect(chat.mock.calls[0]?.[0]).toMatchObject({
    requirements: expect.arrayContaining(["英文释义写六档", "问0"])
  });
  expect(JSON.stringify(chat.mock.calls[0])).not.toContain("模型不完整的内容");
  thread.turns[0]!.remember = false;
  thread.turns[9]!.remember = false;
  await act(() => result.current.send(thread, ["整理规则"], "template"));
  expect(JSON.stringify(chat.mock.calls[1])).not.toMatch(/写六档|问8|答8/);
});
it("手动续写用独立请求号、保留前文与规则并替换原轮次，不改变后续对话", async () => {
  const thread = freshThread();
  thread.rules = "当前规则";
  thread.turns = [
    {
      mode: "chat",
      status: "failed",
      question: "第一问",
      answer: "未完",
      sources: [],
      rules: "原规则"
    },
    {
      mode: "chat",
      status: "done",
      question: "第二问",
      answer: "后文",
      sources: []
    }
  ];
  const chat = vi.fn(async (_req: unknown, delta: (s: string) => void) => {
    delta("待续");
    return "待续";
  });
  const append = vi.fn();
  const { result } = renderHook(() => useConversation(chat, append));
  await act(() => result.current.resume(thread, 0));
  expect(chat).toHaveBeenCalledOnce();
  expect(chat.mock.calls[0]?.[0]).toMatchObject({
    question: "第一问",
    instructions: "原规则",
    history: [],
    continuation: "未完",
    request_id: expect.any(String)
  });
  expect(append).toHaveBeenCalledWith(
    thread.id,
    expect.objectContaining({ status: "done", answer: "未完待续" }),
    0
  );
});
it.each([
  ["output_limit", "outputLimit"],
  ["generation_timeout", "generationTimeout"],
  ["model_incomplete", "incomplete"]
])("显示真实错误 %s，保留消息供手动继续", async (code, key) => {
  const chat = vi.fn(async (_req: unknown, delta: (s: string) => void) => {
    delta("可见草稿");
    throw Object.assign(new Error(), {
      name: "LexiconStudioStreamError",
      code
    });
  });
  const append = vi.fn();
  const { result } = renderHook(() => useConversation(chat, append));
  await act(() => result.current.send(freshThread(), ["解释"], "chat"));
  expect(append).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({
      answer: "可见草稿",
      status: "failed",
      error: key
    })
  );
  expect(chat).toHaveBeenCalledOnce();
});
it("分级模板在空会话启用结构化试生成，普通例句请求仍走原入口", async () => {
  const chat = vi.fn(async (_req: unknown) => "{}");
  const { result } = renderHook(() => useConversation(chat, vi.fn()));
  await act(() =>
    result.current.send(
      { ...freshThread(), rules: "A1、A2、B1、B2、C1、C2 六级英文释义" },
      ["试生成单词 tree"],
      "preview"
    )
  );
  expect(chat.mock.calls[0]?.[0]).toMatchObject({ graded: true });
  await act(() =>
    result.current.send(freshThread(), ["试生成两条例句"], "preview")
  );
  expect(chat.mock.calls[1]?.[0]).not.toHaveProperty("graded");
});

it("压缩报告只写本轮元数据，未修改原聊天内容", async () => {
  const thread = freshThread();
  const report = {
    type: "context" as const,
    input_tokens: 980000,
    sent_tokens: 720000,
    compressed: true
  };
  const chat = vi.fn(
    async (
      _req: unknown,
      _delta: unknown,
      _signal: unknown,
      onContext?: (event: typeof report) => void
    ) => {
      onContext?.(report);
      return "完成";
    }
  );
  const append = vi.fn();
  const { result } = renderHook(() => useConversation(chat, append));
  await act(() => result.current.send(thread, ["测试"], "chat"));
  expect(chat.mock.calls[0]?.[0]).toMatchObject({ context_report: true });
  expect(append).toHaveBeenCalledWith(
    thread.id,
    expect.objectContaining({ context: report, answer: "完成" })
  );
  expect(thread.turns).toEqual([]);
});

it("独立试词即使只剩一个词也不携带其他问答，只带显式固定的要求", async () => {
  const thread = freshThread();
  thread.turns = [
    {
      mode: "chat",
      question: "临时讨论",
      answer: "不相关",
      sources: [],
      status: "done"
    },
    {
      mode: "preview",
      question: "bank",
      answer: "银行",
      sources: [],
      status: "done"
    },
    {
      mode: "chat",
      question: "用校园例句",
      answer: "好的",
      remember: true,
      sources: [],
      status: "done"
    }
  ];
  const chat = vi.fn(async (_input: unknown) => "例句");
  const { result } = renderHook(() => useConversation(chat, vi.fn()));
  await act(() => result.current.send(thread, ["lend"], "preview"));
  expect(chat.mock.calls[0]?.[0]).toMatchObject({
    history: [],
    requirements: ["用校园例句"]
  });
});

it("批量与续写都采用显式选择，Pro 带图不派发", async () => {
  const chat = vi.fn(async (_input, delta) => {
    delta("文字");
    return "文字";
  });
  const thread = freshThread();
  const { result } = renderHook(() => useConversation(chat, vi.fn()));
  const selection = {
    model: "deepseek-v4-pro",
    reasoningEffort: "max"
  } as const;
  await act(() =>
    result.current.send(thread, ["one", "two"], "preview", { selection })
  );
  thread.turns.push({
    mode: "chat",
    question: "继续",
    answer: "上文",
    status: "stopped",
    sources: []
  });
  await act(() => result.current.resume(thread, 0, [], selection));
  expect(chat).toHaveBeenCalledTimes(3);
  for (const [body] of chat.mock.calls)
    expect(body).toMatchObject({
      model: "deepseek-v4-pro",
      reasoning_effort: "max"
    });
  expect(chat.mock.calls[2]![0]).toMatchObject({ continuation: "上文" });
  await act(() =>
    result.current.send(thread, ["图"], "chat", {
      selection,
      images: [
        {
          id: "img",
          size: 8,
          name: "a.png",
          data_url: "data:image/png;base64,iVBORw0KGgo="
        }
      ]
    })
  );
  expect(chat).toHaveBeenCalledTimes(3);
  expect(result.current.blocked).toBe("flashRequired");
});
