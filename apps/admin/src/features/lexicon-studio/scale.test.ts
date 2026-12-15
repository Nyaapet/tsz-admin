import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, it, vi, expect } from "vitest";
import { HttpError } from "@tsz/api-client";
import { freshThread, encode } from "./model";
import { useStudio } from "./useStudio";
import { loadCatalog, changesBetween } from "./scale";
import {
  requestInput,
  reportMetrics,
  usageStats,
  withSkillSuggestions
} from "./usage";

function setup() {
  const list = Array.from({ length: 40 }, (_, i) => ({
    ...freshThread(),
    title: "会话 " + i
  }));
  const doc = { format: 2 as const, threads: list, templates: [], library: [] };
  const store = {
    get: vi.fn(async () => ({ revision: 20, document: encode(doc) })),
    save: vi.fn(async (input: { revision: number; document: string }) => ({
      ...input,
      revision: 21
    })),
    scale: {
      catalog: vi.fn(async () => ({
        revision: 6,
        document: JSON.stringify({ format: 2, templates: [], library: [] })
      })),
      threads: vi.fn(async ({ page }: { page: number }) => ({
        page,
        page_size: 30,
        total: list.length,
        revision: 20,
        items: list.slice((page - 1) * 30, page * 30).map((r) => ({
          id: r.id,
          title: r.title,
          pinned: false,
          archived: false,
          turn_count: 0,
          revision: 9
        }))
      })),
      thread: vi.fn(async (id: string) => ({
        revision: 9,
        document: JSON.stringify(list.find((c) => c.id === id))
      })),
      changes: vi.fn(async (_input: unknown) => ({
        revision: 23,
        threads: [{ id: list[1]!.id, revision: 23 }],
        catalog_revision: 18
      }))
    }
  };
  return { store, doc, list };
}
describe("分会话工作台", () => {
  it("首屏只读目录、摘要和当前详情，切换命中已有详情，按资源版本仅提交改动", async () => {
    const { store, list } = setup();
    const { result } = renderHook(() => useStudio(store));
    await waitFor(() => expect(result.current.data?.threads).toHaveLength(1));
    expect(store.get).not.toHaveBeenCalled();
    expect(store.scale.thread).toHaveBeenCalledTimes(1);
    await act(async () => {
      await result.current.more();
    });
    expect(result.current.index?.items).toHaveLength(40);
    await act(async () => {
      await result.current.openThread(list[1]!.id);
    });
    await act(async () => {
      await result.current.openThread(list[0]!.id);
    });
    expect(store.scale.thread).toHaveBeenCalledTimes(2);
    act(() =>
      result.current.change((d) => ({
        ...d,
        threads: d.threads.map((c) =>
          c.id === list[1]!.id ? { ...c, title: "修改" } : c
        )
      }))
    );
    await waitFor(() => expect(store.scale.changes).toHaveBeenCalledTimes(1));
    expect(store.scale.changes.mock.calls[0]![0]).toEqual({
      upserts: [
        { revision: 9, document: JSON.stringify({ ...list[1], title: "修改" }) }
      ],
      deletes: []
    });
    expect(store.save).not.toHaveBeenCalled();
    await waitFor(() => expect(result.current.dirty).toBe(false));
    expect(result.current.index?.catalog).toBe(6);
  });
  it("只有明确缺少新目录接口才降级，鉴权失败不回退", async () => {
    const { store } = setup();
    store.scale.catalog.mockRejectedValueOnce(new HttpError(403, "denied"));
    await expect(loadCatalog(store)).rejects.toMatchObject({ status: 403 });
    expect(store.get).not.toHaveBeenCalled();
    store.scale.catalog.mockRejectedValueOnce(new HttpError(404, "missing"));
    await loadCatalog(store);
    expect(store.get).toHaveBeenCalledOnce();
  });
  it("独立目录消费者不加载历史，损坏的目录不按空列表处理", async () => {
    const { store } = setup();
    expect(JSON.parse((await loadCatalog(store)).document).threads).toEqual([]);
    expect(store.get).not.toHaveBeenCalled();
    store.scale.catalog.mockResolvedValueOnce({ revision: 2, document: "{}" });
    await expect(loadCatalog(store)).rejects.toThrow();
  });
  it("删除、创建及模板变化分别携带原修订号", () => {
    const { doc, list } = setup();
    const created = freshThread();
    const patch = changesBetween(
      doc,
      {
        ...doc,
        threads: [created, ...list.slice(1)],
        library: [{ name: "词条", text: "摘录" }]
      },
      new Map([[list[0]!.id, 4]]),
      6
    );
    expect(patch.deletes).toEqual([{ id: list[0]!.id, revision: 4 }]);
    expect(patch.upserts[0]?.revision).toBe(0);
    expect(patch.catalog?.revision).toBe(6);
    expect(JSON.parse(patch.catalog!.document)).not.toHaveProperty("threads");
  });
});
it("预估与发送共用组装逻辑，试词的固定要求和动态禁词保留且不带历史", () => {
  const c = freshThread();
  c.graded = true;
  c.turns = [
    {
      mode: "chat",
      question: "原提问",
      answer: "不相关",
      status: "done",
      scope: "fixed",
      instruction: "固定一条",
      sources: []
    }
  ];
  const body = requestInput(c, "lend", "preview", [], undefined, true);
  expect(body).toMatchObject({
    history: [],
    graded: true,
    requirements: [expect.stringContaining("lend"), "固定一条"]
  });
});
it("回执缺失与真实零命中分开统计，使用按 token 加权的比例", () => {
  expect(
    reportMetrics([{ cache_hit_tokens: null, cache_miss_tokens: null }]).rate
  ).toBeNull();
  expect(
    reportMetrics([{ cache_hit_tokens: 0, cache_miss_tokens: 10 }]).rate
  ).toBe(0);
  expect(
    reportMetrics([
      { cache_hit_tokens: 90, cache_miss_tokens: 0 },
      { cache_hit_tokens: 0, cache_miss_tokens: 10 }
    ]).rate
  ).toBe(0.9);
});

it("保存期间加载另一个会话并继续编辑，不把新内容当作已保存", async () => {
  const { store, list } = setup();
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  store.scale.changes.mockImplementationOnce(async () => {
    await gate;
    return {
      revision: 24,
      threads: [{ id: list[0]!.id, revision: 24 }],
      catalog_revision: 6
    };
  });
  const { result } = renderHook(() => useStudio(store));
  await waitFor(() => expect(result.current.data).toBeDefined());
  const rename = (idx: number, title: string) =>
    result.current.change((data) => ({
      ...data,
      threads: data.threads.map((c) =>
        c.id === list[idx]?.id ? { ...c, title } : c
      )
    }));
  act(() => rename(0, "一号修改"));
  await waitFor(() => expect(store.scale.changes).toHaveBeenCalledOnce());
  await act(async () => {
    await result.current.openThread(list[1]!.id);
  });
  act(() => rename(1, "二号修改"));
  await act(async () => {
    finish();
    await gate;
  });
  expect(result.current.dirty).toBe(true);
  await waitFor(() => expect(store.scale.changes).toHaveBeenCalledTimes(2));
  const second = store.scale.changes.mock.calls[1]![0] as {
    upserts: { revision: number; document: string }[];
  };
  expect(second.upserts).toHaveLength(1);
  expect(second.upserts[0]!.revision).toBe(9);
  expect(JSON.parse(second.upserts[0]!.document).title).toBe("二号修改");
  expect(store.save).not.toHaveBeenCalled();
});
it("迟到的选择不能覆盖刚打开的会话，热缓存有上限", async () => {
  const { store, list } = setup();
  const { result } = renderHook(() => useStudio(store));
  await waitFor(() => expect(result.current.data).toBeDefined());
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  store.scale.thread.mockImplementationOnce(async () => {
    await gate;
    return { revision: 9, document: JSON.stringify(list[1]) };
  });
  await act(async () => {
    const old = result.current.openThread(list[1]!.id);
    await result.current.openThread(list[2]!.id);
    finish();
    expect(await old).toBe(false);
  });
  expect(result.current.data!.threads.some((c) => c.id === list[1]!.id)).toBe(
    false
  );
  for (const row of list.slice(3, 15))
    await act(async () => {
      await result.current.openThread(row.id);
    });
  expect(result.current.data!.threads.length).toBeLessThanOrEqual(8);
  expect(result.current.dirty).toBe(false);
});
it("先建再删除的无变化会话不提交空变更", async () => {
  const { store } = setup();
  const { result } = renderHook(() => useStudio(store));
  await waitFor(() => expect(result.current.data).toBeDefined());
  const t = freshThread();
  act(() => {
    result.current.change((data) => ({
      ...data,
      threads: [t, ...data.threads]
    }));
    result.current.change((data) => ({
      ...data,
      threads: data.threads.filter((c) => c.id !== t.id)
    }));
  });
  await waitFor(() => expect(result.current.dirty).toBe(false));
  expect(store.scale.changes).not.toHaveBeenCalled();
});

it("旧格式也先分页，首次写入才取完整备份，未打开的会话不会被覆盖", async () => {
  const { IDBFactory } = await import("fake-indexeddb");
  const { readBackup } = await import("./useStudio");
  vi.stubGlobal("indexedDB", new IDBFactory());
  const { store, doc, list } = setup();
  const legacy = encode({ ...doc, format: 1 });
  store.get.mockResolvedValue({ revision: 20, document: legacy });
  store.scale.catalog.mockResolvedValue({
    revision: 20,
    document: JSON.stringify({ format: 1, templates: [], library: [] })
  });
  const hook = renderHook(() => useStudio(store, "migration"));
  try {
    await waitFor(() =>
      expect(hook.result.current.data?.threads.length).toBe(1)
    );
    expect(store.get).not.toHaveBeenCalled();
    await act(async () => {
      await hook.result.current.openThread(list[1]!.id);
    });
    act(() =>
      hook.result.current.change((d) => ({
        ...d,
        threads: d.threads.map((c) =>
          c.id === list[1]!.id ? { ...c, pinned: true } : c
        )
      }))
    );
    await waitFor(() => expect(store.scale.changes).toHaveBeenCalledOnce());
    expect(store.scale.changes.mock.calls[0]![0]).toMatchObject({
      catalog: { revision: 20 }
    });
    expect(store.save).not.toHaveBeenCalled();
    expect(await readBackup("migration", 1)).toEqual({
      revision: 20,
      document: legacy
    });
  } finally {
    hook.unmount();
    vi.unstubAllGlobals();
  }
});

it("跨页打开第 60 个会话后删除首页一项，加载更多仍覆盖原第 31 项", async () => {
  const { store, list } = setup();
  while (list.length < 60)
    list.push({ ...freshThread(), title: "额外会话 " + list.length });
  const { result } = renderHook(() => useStudio(store));
  await waitFor(() => expect(result.current.data).toBeDefined());
  const last = list[59]!;
  await act(async () => {
    await result.current.openThread(last.id);
  });
  store.scale.changes.mockImplementationOnce(async () => {
    list.shift();
    return { revision: 21, catalog_revision: 6, threads: [] };
  });
  act(() =>
    result.current.change((d) => ({
      ...d,
      threads: d.threads.filter((c) => c.id === last.id)
    }))
  );
  await waitFor(() => expect(result.current.dirty).toBe(false));
  await act(async () => {
    await result.current.more();
  });
  expect(new Set(result.current.index?.items.map((c) => c.id))).toEqual(
    new Set(list.map((c) => c.id))
  );
  expect(result.current.data?.threads).toEqual([last]);
});

it("目录拒绝旧档时只修复截断的字符，按原修订保存且保留原始备份", async () => {
  const { IDBFactory } = await import("fake-indexeddb");
  const { readBackup } = await import("./useStudio");
  vi.stubGlobal("indexedDB", new IDBFactory());
  const { store, doc, list } = setup();
  const broken = "甲".repeat(47) + "😄".slice(0, 1);
  list[0]!.title = broken;
  list[1]!.title = "😄校园";
  const raw = JSON.stringify(doc, null, 1);
  store.get.mockResolvedValue({ revision: 20, document: raw });
  store.scale.catalog.mockRejectedValue(new HttpError(422, "invalid"));
  const hook = renderHook(() => useStudio(store, "repair"));
  try {
    await waitFor(() =>
      expect(hook.result.current.data?.threads[0]?.title).toBe(
        "甲".repeat(47) + "�"
      )
    );
    expect(store.save).not.toHaveBeenCalled();
    const directory = await loadCatalog(store);
    expect(JSON.parse(directory.document).threads).toEqual([]);
    act(() =>
      hook.result.current.change((d) => ({
        ...d,
        library: [{ name: "规则", text: "复核" }]
      }))
    );
    await waitFor(() => expect(store.save).toHaveBeenCalledOnce());
    const [saved] = store.save.mock.calls[0]!;
    expect(saved.revision).toBe(20);
    const result = JSON.parse(saved.document);
    expect(result.threads).toHaveLength(list.length);
    expect(result.threads[0].title).toBe("甲".repeat(47) + "�");
    expect(result.threads[1].title).toBe("😄校园");
    expect(await readBackup("repair", "repair")).toEqual({
      revision: 20,
      document: raw
    });
    expect(store.scale.changes).not.toHaveBeenCalled();
  } finally {
    hook.unmount();
    vi.unstubAllGlobals();
  }
});
it("目录 422 不掩盖其他无效文档或改动会话身份", async () => {
  const { store, doc, list } = setup();
  store.scale.catalog.mockRejectedValue(new HttpError(422, "invalid"));
  await expect(loadCatalog(store)).rejects.toThrow();
  list[0]!.id = "😄".slice(0, 1);
  store.get.mockResolvedValue({ revision: 20, document: JSON.stringify(doc) });
  await expect(loadCatalog(store)).rejects.toThrow();
});

it("修复遇到本地备份失败会暂停写入，重试冲突后仍能下载原文", async () => {
  const { IDBFactory } = await import("fake-indexeddb");
  const { readBackup } = await import("./useStudio");
  const { store, doc, list } = setup();
  list[0]!.title = "旧标题" + "😄".slice(0, 1);
  const document = JSON.stringify({ ...doc, format: 1 });
  store.get.mockResolvedValue({ revision: 20, document });
  store.scale.catalog.mockRejectedValue(new HttpError(422, "invalid"));
  store.save.mockRejectedValue(new HttpError(409, "conflict"));
  vi.stubGlobal("indexedDB", undefined);
  const hook = renderHook(() => useStudio(store, "conflict"));
  try {
    await waitFor(() => expect(hook.result.current.data?.format).toBe(1));
    act(() =>
      hook.result.current.change((d) => ({
        ...d,
        library: [{ name: "说明", text: "已修改" }]
      }))
    );
    await waitFor(() => expect(hook.result.current.error).toBe("backupFailed"));
    expect(store.save).not.toHaveBeenCalled();
    vi.stubGlobal("indexedDB", new IDBFactory());
    act(() => hook.result.current.retry());
    await waitFor(() => expect(hook.result.current.error).toBe("conflict"));
    expect(await readBackup("conflict", "repair")).toEqual({
      revision: 20,
      document
    });
    expect(await readBackup("other", "repair")).toBeUndefined();
    expect(hook.result.current.dirty).toBe(true);
    expect(hook.result.current.data?.library[0]?.text).toBe("已修改");
    expect(store.save).toHaveBeenCalledOnce();
  } finally {
    hook.unmount();
    vi.unstubAllGlobals();
  }
});

it("总量和均速独立处理缺失、真实零和零耗时", () => {
  expect(
    usageStats({ input_tokens: 3, output_tokens: 7, duration_ms: 500 })
  ).toEqual({ total: 10, speed: 14 });
  expect(
    usageStats({ input_tokens: null, output_tokens: 0, duration_ms: 80 })
  ).toEqual({ total: null, speed: 0 });
  expect(
    usageStats({ input_tokens: 0, output_tokens: 0, duration_ms: 0 })
  ).toEqual({ total: 0, speed: null });
  expect(
    usageStats({ input_tokens: 5, output_tokens: null, duration_ms: 100 })
  ).toEqual({ total: null, speed: null });
});
it("只为工作台新普通对话请求建议，不改写专用问答、预览、续写或已满的固定要求", () => {
  const request =
    "本轮是工作台普通对话，可在回答后提出一个需编辑确认的技能建议。";
  const thread = freshThread();
  const body = requestInput(thread, "apple", "chat", []);
  expect(withSkillSuggestions(body).requirements).toEqual([request]);
  expect(body.requirements).toBeUndefined();
  for (const v of [
    { ...body, continuation: "已写一半" },
    { ...body, mode: "preview" as const },
    { ...body, mode: "template" as const },
    { ...body, requirements: Array(4096).fill("要求") as string[] }
  ]) {
    expect(withSkillSuggestions(v)).toEqual(v);
  }
});
