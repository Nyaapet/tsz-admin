import { describe, it, expect } from "vitest";
import { freshThread, decode, encode, type Studio, type Turn } from "./model";
import {
  branch,
  outstandingTurns,
  saveVersion,
  removeVersion,
  templateGroups,
  conflictCopies,
  compareLines,
  applyDiff,
  searchThreads
} from "./workspace";
import { legacyCopy, studioContext } from "./model";

const turn: Turn = {
  mode: "chat",
  question: "只保留校园场景，其他的先不做",
  answer: "原回答",
  status: "done",
  sources: []
};
function fixture(): Studio {
  return {
    format: 1,
    threads: [
      {
        ...freshThread(),
        title: "校园",
        name: "例句",
        rules: "A2",
        turns: [turn]
      }
    ],
    templates: [],
    library: []
  };
}
describe("工作台多会话", () => {
  it("旧文档按原格式读取，新文档可保留元数据并转换成旧版", () => {
    const base = fixture();
    expect(decode(encode(base))).toEqual(base);
    const data: Studio = {
      ...base,
      format: 2,
      threads: [
        {
          ...base.threads[0]!,
          pinned: true,
          archived: true,
          turns: [{ ...turn, scope: "fixed", instruction: "仅校园" }]
        }
      ]
    };
    expect(decode(encode(data))).toEqual(data);
    const back = decode(encode(legacyCopy(data)));
    expect(back.format).toBe(1);
    expect(back.threads[0]).not.toHaveProperty("archived");
    expect(back.threads[0]!.turns[0]).toMatchObject({
      question: turn.question,
      remember: false
    });
  });
  it("固定摘录仅发送一次，排除旧回答，失败片段和旧预览不进入试词", () => {
    const thread = {
      ...freshThread(),
      turns: [
        turn,
        { ...turn, scope: "fixed" as const, instruction: "仅校园" },
        { ...turn, scope: "exclude" as const },
        { ...turn, mode: "preview" as const },
        { ...turn, status: "failed" as const }
      ]
    };
    const scope = studioContext(thread, false);
    expect(scope.requirements).toEqual(["仅校园"]);
    expect(scope.history.map((i) => i.content)).toEqual([
      turn.question,
      turn.answer
    ]);
    expect(studioContext(thread, true)).toEqual({
      history: [],
      requirements: ["仅校园"]
    });
  });
  it("分支只复制截止轮次，默认不带固定要求、摘录或原图", () => {
    const thread = fixture().threads[0]!;
    thread.references = [{ name: "校规", text: "第一段" }];
    thread.turns = [{ ...turn, scope: "fixed", instruction: "校园" }, turn];
    const fork = branch(thread, 1, false, false, "分支");
    expect(fork.id).not.toBe(thread.id);
    expect(fork.references).toEqual([]);
    expect(fork.turns).toHaveLength(1);
    expect(studioContext(fork, true).requirements).toEqual([]);
    expect(thread.turns[0]!.instruction).toBe("校园");
    expect(branch(thread, 0, false, false, "新会话").turns).toEqual([]);
  });
  it("系列不因删除最新版本而重复编号，已保存版本与结果保持关联", () => {
    const d = fixture(),
      c = d.threads[0]!;
    c.draftId = "draft1";
    c.turns = [{ ...turn, mode: "preview", rules: c.rules, draftId: "draft1" }];
    const a = saveVersion(d, c.id);
    expect(a.threads[0]!.turns[0]!.versionRef?.id).toBe(a.templates[0]!.id);
    const second = saveVersion(
      { ...a, threads: [{ ...a.threads[0]!, rules: "A1", draftId: "draft2" }] },
      c.id
    );
    const removed = removeVersion(second, second.templates[0]!.id);
    const third = saveVersion(
      { ...removed, threads: [{ ...removed.threads[0]!, rules: "B1" }] },
      c.id
    );
    expect(templateGroups(third.templates)[0]?.map((t) => t.version)).toEqual([
      3, 1
    ]);
    expect(third.threads[0]!.turns[0]!.versionRef?.version).toBe(1);
  });
  it("逐行取舍保留原有顺序，可跳过删除或只接受新增", () => {
    const rows = compareLines("a\nb\nc", "a\nx\nc\ny");
    expect(applyDiff(rows, new Set())).toBe("a\nb\nc");
    expect(applyDiff(rows, new Set(rows.map((_, i) => i)))).toBe("a\nx\nc\ny");
    expect(applyDiff(rows, new Set([rows.length - 1]))).toBe("a\nb\nc\ny");
  });
  it("冲突副本仅保留本地改过的对象，不重放删除，不覆盖远端", () => {
    const base = fixture();
    base.threads.push(freshThread());
    const remote = structuredClone(base);
    remote.threads[0]!.rules = "新云端";
    const local = structuredClone(base);
    local.threads[0]!.rules = "本机修订";
    local.threads.pop();
    const result = conflictCopies(base, local, remote, "副本");
    expect(result.data.threads.map((t) => t.rules)).toEqual([
      "本机修订",
      "新云端",
      ""
    ]);
    expect(result.data.threads[0]?.id).not.toBe(base.threads[0]!.id);
    expect(remote.threads).toHaveLength(2);
  });
  it("归档中的正文仍可跨会话检索并精确定位到原轮", () => {
    const c = {
      ...freshThread(),
      archived: true,
      turns: [turn, { ...turn, answer: "LeNd" }]
    };
    expect(searchThreads([c], {}, "lend")[0]).toMatchObject({
      thread: c,
      index: 1
    });
  });
});
it("两页同时保存同一系列时副本递增版本并改指向，保留原件和两份规则", () => {
  const initial: Studio = {
    format: 2,
    threads: [
      { ...freshThread(), name: "多义词", rules: "基础", draftId: "one" }
    ],
    templates: [],
    library: []
  };
  const id = initial.threads[0]!.id;
  const base = saveVersion(initial, id);
  const local = saveVersion(
    {
      ...base,
      threads: [
        {
          ...base.threads[0]!,
          rules: "本机",
          draftId: "two",
          turns: [{ ...turn, mode: "preview", draftId: "two", rules: "本机" }]
        }
      ]
    },
    id
  );
  const remote = saveVersion(
    {
      ...base,
      threads: [{ ...base.threads[0]!, rules: "远程", draftId: "three" }]
    },
    id
  );
  const { data } = conflictCopies(base, local, remote, "副本");
  expect(data.templates.map((t) => t.version)).toEqual([3, 2, 1]);
  expect(data.threads[0]!.origin?.id).toBe(data.templates[0]!.id);
  expect(data.threads[0]!.turns[0]?.versionRef?.version).toBe(3);
  expect(data.threads[1]!.origin?.version).toBe(2);
});

it("确认回读使用本轮标识，版本标注变化不遗留重复备份，同文不同轮仍保留", () => {
  const a = { ...turn, runId: "r1" };
  const b = { ...turn, runId: "r2" };
  const thread = {
    ...freshThread(),
    turns: [{ ...a, scope: "fixed" as const, instruction: "只发这一段" }]
  };
  expect(outstandingTurns([a, b], thread)).toEqual([b]);
  expect(
    outstandingTurns([{ ...a, answer: "尚未保存的新结果" }], thread)
  ).toHaveLength(1);
});
