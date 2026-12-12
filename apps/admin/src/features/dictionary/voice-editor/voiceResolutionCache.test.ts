import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { createVoiceResolutionCache } from "./voiceResolutionCache";

it("合并相同音色解析，取消一方不会影响仍在等待的调用者", async () => {
  let finish!: (value: string) => void;
  const request = vi.fn(
    (_input: { text: string }, _signal?: AbortSignal) =>
      new Promise<string>((resolve) => {
        finish = resolve;
      })
  );
  const cache = createVoiceResolutionCache(
    new QueryClient(),
    () => "admin:1",
    request
  );
  const signal = new AbortController();
  const a = cache.resolve({ text: "muddy" }, signal.signal);
  const b = cache.resolve({ text: "muddy" });
  const abort = expect(a).rejects.toMatchObject({ name: "AbortError" });
  expect(request).toHaveBeenCalledOnce();
  signal.abort();
  await abort;
  expect(request.mock.calls[0]?.[1]?.aborted).toBe(false);
  finish("Sonia");
  await expect(b).resolves.toBe("Sonia");
  await expect(cache.resolve({ text: "muddy" })).resolves.toBe("Sonia");
  expect(request).toHaveBeenCalledOnce();
});

it("授权和目录变动重新解析，失败不会作为缓存复用", async () => {
  let owner = "admin:1";
  const request = vi.fn(async (input: { text: string }) => input.text);
  const cache = createVoiceResolutionCache(
    new QueryClient(),
    () => owner,
    request
  );
  const input = { text: "muddy" };
  await cache.resolve(input);
  await cache.resolve(input);
  expect(request).toHaveBeenCalledOnce();
  owner = "admin:2";
  await cache.resolve(input);
  cache.invalidate();
  request.mockRejectedValueOnce(new Error("offline"));
  await expect(cache.resolve(input)).rejects.toThrow("offline");
  await expect(cache.resolve(input)).resolves.toBe("muddy");
  expect(request).toHaveBeenCalledTimes(4);
});
