import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useStudio } from "./useStudio";
import { freshThread, decode } from "./model";
import { HttpError } from "@tsz/api-client";

const get = async () => ({ revision: 0, document: "" });
it("连续修改在同一版保存完成后按更新版本串行写，重读可恢复", async () => {
  let release!: () => void;
  const pause = new Promise<void>((r) => {
    release = r;
  });
  const save = vi.fn(async (next: { revision: number; document: string }) => {
    await pause;
    return { ...next, revision: next.revision + 1 };
  });
  const { result } = renderHook(() => useStudio({ get, save }));
  await waitFor(() => expect(result.current.data).toBeDefined());
  const t = freshThread();
  act(() => result.current.change((d) => ({ ...d, threads: [t] })));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  act(() =>
    result.current.change((d) => ({ ...d, threads: [{ ...t, title: "偏好" }] }))
  );
  await act(async () => release());
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls[1]![0].revision).toBe(1);
  expect(decode(save.mock.calls[1]![0].document).threads[0]?.title).toBe(
    "偏好"
  );
  await waitFor(() => expect(result.current.dirty).toBe(false));
});
it("冲突时保留工作区并停止覆盖写，不因输入变化静默重试", async () => {
  const save = vi.fn(async () => {
    throw new HttpError(409, "冲突", [], "revision_conflict");
  });
  const { result } = renderHook(() => useStudio({ get, save }));
  await waitFor(() => expect(result.current.data).toBeDefined());
  act(() => result.current.change((d) => ({ ...d, threads: [freshThread()] })));
  await waitFor(() => expect(result.current.error).toBe("conflict"));
  act(() =>
    result.current.change((d) => ({
      ...d,
      threads: [...d.threads, freshThread()]
    }))
  );
  expect(result.current.data?.threads).toHaveLength(2);
  expect(result.current.dirty).toBe(true);
  expect(save).toHaveBeenCalledTimes(1);
});

it("旧版首次改动前备份，转换回旧版时保留完整新版以便恢复", async () => {
  const { IDBFactory } = await import("fake-indexeddb");
  vi.stubGlobal("indexedDB", new IDBFactory());
  const { readBackup } = await import("./useStudio");
  const { encode } = await import("./model");
  const c = freshThread();
  const initial = {
    revision: 4,
    document: encode({ format: 1, threads: [c], library: [], templates: [] })
  };
  const get = async () => initial;
  const save = vi.fn(async (doc: typeof initial) => ({
    ...doc,
    revision: doc.revision + 1
  }));
  const hook = renderHook(() => useStudio({ get, save }, "studio-test"));
  try {
    await waitFor(() => expect(hook.result.current.data?.format).toBe(1));
    expect(save).not.toHaveBeenCalled();
    act(() =>
      hook.result.current.change((d) => ({
        ...d,
        threads: [{ ...c, pinned: true }]
      }))
    );
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(await readBackup("studio-test", 1)).toEqual(initial);
    expect(await readBackup("other", 1)).toBeUndefined();
    await waitFor(() => expect(hook.result.current.dirty).toBe(false));
    act(() => hook.result.current.downgrade());
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(decode(save.mock.calls[1]![0].document).format).toBe(1);
    const backup = await readBackup("studio-test", 2);
    expect(backup?.revision).toBe(5);
    expect(decode(backup!.document).threads[0]?.pinned).toBe(true);
  } finally {
    hook.unmount();
    vi.unstubAllGlobals();
  }
});
