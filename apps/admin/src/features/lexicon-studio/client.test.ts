import { afterEach, it, vi, expect } from "vitest";
import { createHttpClient } from "@tsz/api-client/http";
import { createLexiconStudioEndpoints } from "@tsz/api-client";
const input = {
  request_id: "00000000-0000-4000-8000-000000000001",
  mode: "chat" as const,
  question: "test",
  references: [],
  history: [],
  instructions: ""
};
const onRefresh = vi.fn(async () => "renewed");
const client = createLexiconStudioEndpoints(
  createHttpClient({
    baseUrl: "https://test.invalid/api/v1/admin",
    getToken: () => "session",
    onRefresh
  })
);
const headers = { "Content-Type": "application/x-ndjson" };
afterEach(() => vi.unstubAllGlobals());
it("工作台中途停止后主动取消流读取", async () => {
  const controller = new AbortController();
  const cancel = vi.fn();
  const response = new Response(
    new ReadableStream({
      start(c) {
        c.enqueue(
          new TextEncoder().encode('{"type":"delta","text":"已收到"}\n')
        );
      },
      cancel
    }),
    { headers }
  );
  vi.stubGlobal("fetch", async () => response);
  await expect(
    client.chat(input, () => controller.abort(), controller.signal)
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(cancel).toHaveBeenCalledOnce();
});
it("聊天 401 不自动重发", async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 401 }));
  vi.stubGlobal("fetch", fetcher);
  await expect(client.chat(input, vi.fn())).rejects.toMatchObject({
    status: 401
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("携带异常终态的流禁止采纳", async () => {
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(
        '{"type":"delta","text":"a"}\n{"type":"done","extra":true}\n',
        { headers }
      )
  );
  await expect(client.chat(input, vi.fn())).rejects.toThrow();
});
it("长回复和模板草稿不再受入库的 4000 字限制", async () => {
  const answer = "长".repeat(9000);
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(
        JSON.stringify({ type: "delta", text: answer }) + '\n{"type":"done"}\n',
        { headers }
      )
  );
  await expect(client.chat(input, vi.fn())).resolves.toBe(answer);
  await expect(
    client.chat(
      { ...input, mode: "template", continuation: "前缀".repeat(2100) },
      vi.fn()
    )
  ).resolves.toBe(answer);
});

it("透传上下文用量，拒绝重复、乱序及矛盾的压缩事件", async () => {
  const context = {
    type: "context",
    input_tokens: 943719,
    sent_tokens: 710123,
    compressed: true
  };
  const delta = { type: "delta", text: "回答" },
    done = { type: "done" };
  const reply = (...events: object[]) =>
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(events.map((e) => JSON.stringify(e) + "\n").join(""), {
          headers
        })
    );
  const report = vi.fn(),
    append = vi.fn();
  const request = { ...input, context_report: true };
  reply(context, delta, done);
  await expect(client.chat(request, append, undefined, report)).resolves.toBe(
    "回答"
  );
  expect(append).toHaveBeenCalledWith("回答");
  expect(report).toHaveBeenCalledWith(context);
  for (const events of [
    [context, context, delta, done],
    [delta, context, done],
    [{ ...context, compressed: false }, delta, done],
    [{ ...context, sent_tokens: 1100000 }, delta, done]
  ]) {
    reply(...events);
    await expect(client.chat(request, vi.fn())).rejects.toThrow();
  }
});
