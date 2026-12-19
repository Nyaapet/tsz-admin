import { render } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { lexiconStudio } from "@/lib/auth";
import { YoudaoBridge } from "./YoudaoBridge";
// @ts-expect-error Standalone MV3 module outside the Admin build.
import { request } from "../../../../../../extensions/youdao/tasks.js";
it("侧栏提问带上对话上下文，取消后不接收迟到结果", async () => {
  const { container } = render(<YoudaoBridge />);
  const tab = { id: 3, url: location.href };
  vi.stubGlobal("chrome", {
    scripting: {
      executeScript: async ({
        func,
        args
      }: {
        func: (...args: unknown[]) => unknown;
        args: unknown[];
      }) => [{ result: await func(...args) }]
    }
  });
  const chat = vi.spyOn(lexiconStudio, "chat").mockResolvedValue("水獭");
  const task = {
    mode: "ask",
    instruction: "它是什么意思？",
    history: [{ question: "词头？", answer: "otter" }],
    page: {
      headword: "otter",
      url: "https://dict.youdao.com/result?word=otter&lang=en",
      blocks: ["otter", "水獭"]
    }
  };
  try {
    const result = await request(tab, task, new AbortController().signal);
    expect(result.answer).toBe("水獭");
    expect(chat.mock.calls[0]?.[0].history).toEqual([
      { role: "user", content: "词头？" },
      { role: "assistant", content: "otter" }
    ]);
    const controller = new AbortController();
    let resolve!: (value: string) => void;
    chat.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    const pending = request(tab, task, controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow();
    expect(chat.mock.calls[1]?.[2]?.aborted).toBe(true);
    resolve("迟到");
    await Promise.resolve();
    expect(container.querySelector("textarea")?.value).toBe("");
  } finally {
    vi.unstubAllGlobals();
    chat.mockRestore();
  }
});
