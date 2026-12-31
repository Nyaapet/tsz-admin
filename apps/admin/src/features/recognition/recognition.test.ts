import { describe, expect, it, vi } from "vitest";
import { createHttpClient, createRecognition } from "@tsz/api-client";
import {
  isReviewReady,
  gradeReviewed,
  canStage,
  stagedFor,
  canRunScope,
  previousPage,
  emptyChecks,
  substitute,
  hasValidTarget
} from "./review";

describe("单选练习审核", () => {
  it("跨级来源的中文错项必须逐项确认，其余维持原审核规则", () => {
    expect(gradeReviewed("A1", ["A1", "A2", "B2"], [0, 1])).toBe(false);
    expect(gradeReviewed("A1", ["A1", "A2", "B2"], [1, 2])).toBe(true);
    expect(gradeReviewed("B1", ["Pre-A1", "A1", "B1"], [0, 1])).toBe(true);
    expect(gradeReviewed("A2", ["A1", "bad", "A2"], [0, 1, 2])).toBe(false);
  });
  it("核对两地目标词形，不因干扰词冠词不同阻止审核", () => {
    const text = "I ate an apple.";
    expect(hasValidTarget(text, text, "apple", "apple")).toBe(true);
    expect(substitute(text, "apple", "pear")).toBe("I ate an pear.");
    expect(hasValidTarget(text, "I ate fruit.", "apple", "apple")).toBe(false);
    expect(
      hasValidTarget(text, "An apple and an apple.", "apple", "apple")
    ).toBe(false);
    expect(
      hasValidTarget(
        "I saw the theater.",
        "I saw the theatre.",
        "theater",
        "theatre"
      )
    ).toBe(true);
  });
  it("核对时需要两个不同的可信错项和三个独立结论", () => {
    const partial = {
      usage_confirmed: true,
      unique_confirmed: true,
      locale_confirmed: true,
      credible: [0, 0]
    };
    expect(isReviewReady(emptyChecks)).toBe(false);
    expect(isReviewReady(partial)).toBe(false);
    expect(isReviewReady({ ...partial, credible: [0, 2] })).toBe(true);
    expect(
      isReviewReady({
        ...partial,
        credible: [0, 1, 2],
        locale_confirmed: false
      })
    ).toBe(false);
  });
  it("只请求所选批次，将筛选与分页交给服务端", async () => {
    const http = createHttpClient({ baseUrl: "/api/v1/admin" });
    const get = vi
      .spyOn(http, "get")
      .mockResolvedValue({ items: [], total: 0 });
    await createRecognition(http).items({
      batch_id: "abc",
      page: 2,
      status: "review",
      q: "a & b"
    });
    const url = new URL(get.mock.calls[0]![0], "https://example.test");
    expect(url.pathname).toBe("/lexicon-next/recognition/items");
    expect(Object.fromEntries(url.searchParams.entries())).toEqual({
      batch_id: "abc",
      page: "2",
      status: "review",
      q: "a & b"
    });
  });
});

it("按完整词形替换，保留句首大小写并排除重复目标", () => {
  expect(substitute("The cat sat on a catalog.", "cat", "dog")).toBe(
    "The dog sat on a catalog."
  );
  expect(substitute("Cats live here.", "cats", "dogs")).toBe("Dogs live here.");
  expect(substitute("One cat saw a cat.", "cat", "dog")).toBeNull();
  expect(substitute("On a cat-like toy.", "cat", "dog")).toBeNull();
});

it("补齐时即使未组题数未变也要继续，等待其他执行者时不空转", async () => {
  const { didAdvance } = await import("./review");
  const a = {
    group_total: 0,
    group_ready: 0,
    group_failed: 0,
    queued: 10,
    running: 0,
    prepared: 0,
    pool_ready: false
  };
  expect(didAdvance(a, { ...a, prepared: 1 })).toBe(true);
  expect(didAdvance(a, { ...a, pool_ready: true })).toBe(true);
  expect(didAdvance(a, { ...a, queued: 9 })).toBe(true);
  expect(didAdvance(a, a)).toBe(false);
});
it("AI 批次多等级原样发送，拒绝越界进度", async () => {
  const http = createHttpClient({ baseUrl: "/api/v1/admin" });
  const response = {
    id: "batch",
    use_ai: true,
    paused: false,
    gap_only: true,
    group_total: 3,
    group_ready: 1,
    group_failed: 0,
    prepared: 11,
    pool_ready: false,
    total: 10,
    queued: 10,
    running: 0,
    approved: 0,
    review: 0,
    failed: 0,
    stale: 0
  };
  const post = vi.spyOn(http, "post").mockResolvedValue(response);
  const data = {
    request_id: "request",
    levels: ["A1", "A2"],
    use_ai: true,
    limit: 1200
  };
  await expect(createRecognition(http).create(data)).rejects.toThrow();
  expect(post.mock.calls[0]?.[1]).toEqual(data);
});

it("同组规划的进度变化须继续驱动组题", async () => {
  const { didAdvance } = await import("./review");
  const old = {
    prepared: 12,
    queued: 12,
    running: 0,
    pool_ready: true,
    group_total: 3,
    group_ready: 1,
    group_failed: 0
  };
  expect(didAdvance(old, { ...old, group_ready: 2 })).toBe(true);
  expect(didAdvance(old, { ...old, group_failed: 1 })).toBe(true);
  expect(didAdvance(old, old)).toBe(false);
});

it("按条目与版本恢复暂存，满 50 条时只允许更新已有项目", () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({
    item_id: String(i),
    revision: 1,
    credible: [1, 2]
  }));
  expect(canStage(rows, "50")).toBe(false);
  expect(canStage(rows, "0")).toBe(true);
  expect(stagedFor(rows, { id: "3", revision: 1 })).toEqual(rows[3]);
  expect(stagedFor(rows, { id: "3", revision: 2 })).toBeUndefined();
});
it("词条范围只可操作从本词条创建的批次", () => {
  expect(canRunScope("entry", "history", undefined)).toBe(false);
  expect(canRunScope("entry", "mine", { entry: "entry", id: "mine" })).toBe(
    true
  );
  expect(canRunScope("next", "mine", { entry: "entry", id: "mine" })).toBe(
    false
  );
  expect(canRunScope(undefined, "history", undefined)).toBe(true);
});
it("审核移除末页最后一条时回退到上一页", () => {
  expect(previousPage(3, 0)).toBe(2);
  expect(previousPage(1, 0)).toBe(1);
  expect(previousPage(3, 5)).toBe(3);
});
