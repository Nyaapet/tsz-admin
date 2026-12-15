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
