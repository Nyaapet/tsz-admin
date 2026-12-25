import "fake-indexeddb/auto";
import { studioStorage } from "./studioStorage";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { useDesk } from "./useDesk";
import { trialContext } from "./trials";
import { freshThread, type Turn } from "./model";

it("同名会话按账号隔离并恢复本标签页草稿，确认删除后不再出现", async () => {
  const { result, unmount } = renderHook(() => useDesk("alice"));
  await waitFor(() => expect(result.current.ready).toBe(true));
  await act(async () => {
    await result.current.write("thread", {
      chat: "个人要求",
      imageIds: ["alice-only"]
    });
  });
  unmount();
  const b = renderHook(() => useDesk("bob"));
  await waitFor(() => expect(b.result.current.ready).toBe(true));
  expect(b.result.current.drafts).toEqual({});
  b.unmount();
  const a = renderHook(() => useDesk("alice"));
  await waitFor(() => expect(a.result.current.ready).toBe(true));
  expect(a.result.current.drafts.thread?.chat).toBe("个人要求");
  await act(async () => {
    await a.result.current.write("thread", null);
  });
  a.unmount();
  const again = renderHook(() => useDesk("alice"));
  await waitFor(() => expect(again.result.current.ready).toBe(true));
  expect(again.result.current.drafts).toEqual({});
});
it("试词默认不带摘录，聚焦某个词仅带对应结果和后续讨论", () => {
  const thread = freshThread();
  thread.references = [{ name: "资料", text: "摘录" }];
  const turn: Turn = {
    question: "lend",
    answer: "尺子",
    status: "done",
    mode: "preview",
    sources: []
  };
  thread.turns = [
    { ...turn, question: "borrow" },
    turn,
    { ...turn, mode: "chat", question: "简短一点" }
  ];
  expect(trialContext(thread, {}, "preview").references).toEqual([]);
  expect(
    trialContext(thread, { trialReferences: true }, "preview").references
  ).toEqual(thread.references);
  expect(trialContext(thread, { lean: true }, "chat")).toMatchObject({
    turns: [],
    references: []
  });
  const focused = trialContext(
    thread,
    {
      focus: "lend",
      focusFrom: 2,
      trials: [{ word: "lend", status: "done", selected: false, result: turn }]
    },
    "chat"
  );
  expect(focused.turns.map((row) => row.question)).toEqual([
    "lend",
    "简短一点"
  ]);
});

it("多次写入草稿后原型属性名仍是独立会话", async () => {
  const { result } = renderHook(() => useDesk("prototype-keys"));
  await waitFor(() => expect(result.current.ready).toBe(true));
  await act(async () => {
    await result.current.write("other", { chat: "普通内容" });
  });
  expect(result.current.drafts["constructor"]).toBeUndefined();
  await act(async () => {
    await result.current.write("__proto__", { chat: "本机文字" });
    await result.current.write("constructor", { chat: "另一条" });
  });
  expect(Object.keys(result.current.drafts)).toContain("__proto__");
  expect(result.current.drafts["__proto__"]?.chat).toBe("本机文字");
});

it("按原格式保存并恢复词义模板和未同步消息的版本引用", async () => {
  const account = "old-sections";
  const draft = {
    ruleDraft: { name: "senses", section: "senses", rules: "sense" },
    unsynced: [
      {
        question: "senses",
        answer: "a sense of purpose",
        versionRef: { section: "senses", name: "senses" }
      }
    ]
  };
  await studioStorage(indexedDB, "drafts", "readwrite", (store) => {
    store.put({ tab: "old", id: "a", time: 1, draft }, [account, "a", "old"]);
    return () => undefined;
  });
  const { result, unmount } = renderHook(() => useDesk(account));
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(result.current.drafts.a).toMatchObject({
    ruleDraft: { section: "meanings", name: "senses" },
    unsynced: [
      { answer: "a sense of purpose", versionRef: { section: "meanings" } }
    ]
  });
  await act(async () => {
    await result.current.write("a", { chat: "senses" });
  });
  const latest = await studioStorage(
    indexedDB,
    "drafts",
    "readonly",
    (store) => {
      const read = store.getAll(IDBKeyRange.bound([account], [account, []]));
      return () => read.result.find((r) => r.draft.chat);
    }
  );
  expect(latest.draft).toMatchObject(draft);
  unmount();
});
