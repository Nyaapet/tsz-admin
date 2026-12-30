import { renderListStyles } from "@/list-layout.test-helper";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HttpError } from "@tsz/api-client";
import type { DictationBatch, DictationBatchState } from "@tsz/types";
import { api, dictationBulkApproval, useAuthStore } from "@/lib/auth";
import { DictationBatches } from "./DictationBatches";

const sha256 =
  "6ed8919ce20490a5e3ad8630a4fab69475297abd07db73918dd5f36fcfaeb11b";
const batchId = "c9353f6c-0629-40ce-ad8b-de181c4d18a6";
function batch(state: DictationBatchState): DictationBatch {
  return {
    id: batchId,
    state,
    created_at: "2026-01-01T00:00:00Z",
    expires_at: null,
    manifest_hash: "frozen",
    total: 1,
    entry_count: 1,
    sentence_count: 1,
    quoted_characters: 347500,
    max_characters: 0,
    spent_characters: 0,
    generated: 0,
    accepted: 0,
    published: 0,
    imported: 0,
    error: null,
    items: [
      {
        id: "item",
        candidate: {
          source_id: "0001",
          entry_id: batchId,
          publication_id: batchId,
          meaning_id: batchId,
          sentence_id: batchId,
          accent: "uk",
          min_level: "A1",
          sentence: "The sky is blue.",
          answer: "blue"
        },
        voice: "voice-A",
        characters: 347500,
        asset_id: "asset",
        sha256,
        accepted: null,
        publication_id: null,
        error: null
      }
    ]
  };
}
let client: QueryClient;
beforeEach(() => {
  vi.spyOn(dictationBulkApproval, "read").mockResolvedValue(null);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useAuthStore.getState().setProfile({
    id: "admin",
    role: "super_admin",
    phone: "test",
    display_name: "Test",
    permission_version: 1,
    catalog_version: "test",
    permissions: [],
    preferences: { dialect: "uk" }
  });
});
afterEach(() => {
  cleanup();
  client.clear();
  useAuthStore.getState().setProfile(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
function mount(detail = true) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[detail ? `/?batch=${batchId}` : "/"]}>
        <DictationBatches />
      </MemoryRouter>
    </QueryClientProvider>
  );
}
const button = (name: string) => screen.getByRole("button", { name });
it("听写批次列表跟随控制台宽度，不受配音工作区的宽度上限限制", async () => {
  vi.spyOn(api.dictationBatches, "list").mockResolvedValue([]);
  renderListStyles(
    "features/voices/voice-library.css",
    "features/voices/dictation-batches.css"
  );
  mount(false);
  await screen.findByText("暂无补音批次");
  const page = screen
    .getByRole("heading", { level: 1 })
    .closest(".ui-page-header")!.parentElement!;
  expect(getComputedStyle(page).maxWidth).not.toBe("1440px");
  expect(getComputedStyle(page).gap).toBe("var(--ui-space-6)");
});
it("旧后端无批次 API 时关闭导入，手动重试恢复", async () => {
  vi.spyOn(api.dictationBatches, "list")
    .mockRejectedValueOnce(new HttpError(404, "missing"))
    .mockResolvedValue([]);
  mount(false);
  expect(await screen.findByText(/当前后端/)).toBeInTheDocument();
  expect(button("导入候选 CSV")).toBeDisabled();
  expect(screen.getByLabelText("导入候选 CSV")).toBeDisabled();
  fireEvent.click(button("重试"));
  expect(await screen.findByText("暂无补音批次")).toBeInTheDocument();
  expect(button("导入候选 CSV")).toBeEnabled();
  expect(screen.getByLabelText("导入候选 CSV")).toBeEnabled();
});
it("详情找不到批次时提示检查访问权限，保留列表的旧版提示", async () => {
  vi.spyOn(api.dictationBatches, "get").mockRejectedValue(
    new HttpError(404, "missing")
  );
  mount();
  expect(await screen.findByText(/批次不存在或无权访问/)).toBeInTheDocument();
  expect(screen.queryByText(/当前后端/)).toBeNull();
});
it("预检后展示报价和默认余量，只在手动确认后发送清单摘要和字符上限", async () => {
  vi.spyOn(api.dictationBatches, "get").mockResolvedValue(batch("ready"));
  const approve = vi
    .spyOn(api.dictationBatches, "approve")
    .mockResolvedValue(batch("generating"));
  mount();
  expect(await screen.findByText(/US\$5\.21/)).toBeInTheDocument();
  fireEvent.click(button("审批批次"));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText(/US\$5\.73/)).toBeInTheDocument();
  expect(dialog.getByText(/24 小时/)).toBeInTheDocument();
  expect(approve).not.toHaveBeenCalled();
  const input = dialog.getByRole("spinbutton");
  expect(input).toHaveValue("382250");
  fireEvent.change(input, { target: { value: "347499" } });
  expect(dialog.getByRole("button", { name: "批准并开始合成" })).toBeDisabled();
  fireEvent.change(input, { target: { value: "100000001" } });
  expect(dialog.getByRole("button", { name: "批准并开始合成" })).toBeDisabled();
  fireEvent.change(input, { target: { value: "350000" } });
  fireEvent.click(dialog.getByRole("button", { name: "批准并开始合成" }));
  await waitFor(() =>
    expect(approve).toHaveBeenCalledWith(batchId, {
      manifest_hash: "frozen",
      max_characters: 350000
    })
  );
  expect(await screen.findByText("合成中")).toBeInTheDocument();
});
it("自动轮询到完成即停止", async () => {
  vi.useFakeTimers();
  const read = vi
    .spyOn(api.dictationBatches, "get")
    .mockResolvedValueOnce(batch("importing"))
    .mockResolvedValue(batch("completed"));
  mount();
  await act(() => vi.advanceTimersByTimeAsync(6000));
  expect(read).toHaveBeenCalledTimes(2);
  expect(screen.getByText("已完成")).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(30000));
  expect(read).toHaveBeenCalledTimes(2);
});
it("暂停后可恢复或确认撤销", async () => {
  vi.spyOn(api.dictationBatches, "get").mockResolvedValue(batch("generating"));
  vi.spyOn(api.dictationBatches, "pause").mockResolvedValue(batch("paused"));
  vi.spyOn(api.dictationBatches, "resume").mockResolvedValue(
    batch("generating")
  );
  const revoke = vi
    .spyOn(api.dictationBatches, "revoke")
    .mockResolvedValue(batch("revoked"));
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "暂停" }));
  fireEvent.click(await screen.findByRole("button", { name: "恢复" }));
  await screen.findByRole("button", { name: "暂停" });
  fireEvent.click(button("撤销批次"));
  expect(revoke).not.toHaveBeenCalled();
  expect(await screen.findByText(/未绑定的录音可能被回收/)).toBeInTheDocument();
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "撤销批次"
    })
  );
  expect(await screen.findByText("已撤销")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "恢复" })).toBeNull();
});

it("先校验音频摘要，单条听完后手动通过并进入发布", async () => {
  vi.spyOn(api.dictationBatches, "get").mockResolvedValue(batch("review"));
  const review = vi
    .spyOn(api.dictationBatches, "review")
    .mockResolvedValue(batch("publishing"));
  vi.spyOn(api.audioAssets, "content")
    .mockResolvedValueOnce(new Blob(["other"]))
    .mockResolvedValue(new Blob(["audio"]));
  const player = document.createElement("audio");
  const play = vi.spyOn(player, "play").mockResolvedValue(undefined);
  vi.spyOn(player, "pause").mockImplementation(() => {});
  vi.stubGlobal("Audio", function () {
    return player;
  });
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = () => "blob:local";
      static revokeObjectURL = vi.fn();
    }
  );
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "试听" }));
  await screen.findByText(/摘要不匹配/);
  expect(play).not.toHaveBeenCalled();
  expect(button("通过")).toBeDisabled();
  fireEvent.click(button("试听"));
  await waitFor(() => expect(play).toHaveBeenCalledOnce());
  expect(button("通过")).toBeDisabled();
  fireEvent.ended(player);
  await waitFor(() => expect(button("通过")).toBeEnabled());
  expect(review).not.toHaveBeenCalled();
  fireEvent.click(button("通过"));
  await waitFor(() =>
    expect(review).toHaveBeenCalledWith(batchId, {
      items: [{ item_id: "item", sha256, accepted: true }]
    })
  );
  expect(await screen.findByText("发布中")).toBeInTheDocument();
});

it("连续试听指定原材料，听完才可一次提交，疑点留待复核", async () => {
  const detail = batch("review");
  const original = detail.items[0];
  if (!original) throw new Error("Missing review item in fixture");
  detail.items = [
    original,
    {
      ...original,
      id: "other-accent",
      asset_id: "second-asset",
      candidate: { ...original.candidate, source_id: "Unit 2", accent: "us" }
    },
    {
      ...original,
      id: "needs-review",
      asset_id: "third-asset",
      candidate: { ...original.candidate, source_id: "0003" }
    }
  ];
  detail.total = 3;
  vi.spyOn(api.dictationBatches, "get").mockResolvedValue(detail);
  const review = vi.spyOn(api.dictationBatches, "review").mockResolvedValue({
    ...detail,
    accepted: 2,
    items: detail.items.map((item) =>
      item.id === "needs-review" ? item : { ...item, accepted: true }
    )
  });
  const content = vi
    .spyOn(api.audioAssets, "content")
    .mockResolvedValue(new Blob(["audio"]));
  const player = document.createElement("audio");
  const play = vi.spyOn(player, "play").mockResolvedValue(undefined);
  vi.spyOn(player, "pause").mockImplementation(() => {});
  vi.stubGlobal("Audio", function () {
    return player;
  });
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = () => "blob:local";
      static revokeObjectURL = vi.fn();
    }
  );
  mount();
  const numbers = await screen.findByRole("textbox", { name: "材料编号" });
  fireEvent.change(numbers, { target: { value: "0001，9999" } });
  expect(button("连续试听")).toBeDisabled();
  expect(button("批量通过 1 条")).toBeDisabled();
  fireEvent.change(numbers, { target: { value: "0001，0001\nUnit 2" } });
  fireEvent.click(button("连续试听"));
  await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
  expect(button("批量通过 2 条")).toBeDisabled();
  fireEvent.ended(player);
  await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
  fireEvent.click(button("停止试听"));
  fireEvent.ended(player);
  expect(button("批量通过 2 条")).toBeDisabled();
  fireEvent.click(button("连续试听"));
  await waitFor(() => expect(play).toHaveBeenCalledTimes(3));
  expect(button("批量通过 2 条")).toBeDisabled();
  fireEvent.ended(player);
  await waitFor(() => expect(button("批量通过 2 条")).toBeEnabled());
  expect(review).not.toHaveBeenCalled();
  expect(content.mock.calls.map(([asset]) => asset)).toEqual([
    "asset",
    "second-asset",
    "second-asset"
  ]);
  fireEvent.click(button("批量通过 2 条"));
  await waitFor(() =>
    expect(review).toHaveBeenCalledExactlyOnceWith(batchId, {
      items: [
        { item_id: "item", sha256, accepted: true },
        { item_id: "other-accent", sha256, accepted: true }
      ]
    })
  );
  await waitFor(() => expect(numbers).toHaveValue(""));
});

function upload(text: string) {
  const file = new File([text], "待认证候选.csv", { type: "text/csv" });
  fireEvent.change(screen.getByLabelText("导入候选 CSV"), {
    target: { files: [file] }
  });
}
const csv =
  "\uFEFF编号,词条ID,当前发布ID,词义ID,例句ID,口音,等级,朗读正文,答案\r\n" +
  `0001,${batchId},${batchId},${batchId},${batchId},uk,A1,The sky is blue.,blue`;
it("创建前按含请求编号的 UTF-8 JSON 检查 1 MiB 边界，超限不发送", async () => {
  vi.spyOn(api.dictationBatches, "list").mockResolvedValue([]);
  const create = vi
    .spyOn(api.dictationBatches, "create")
    .mockResolvedValue(batch("draft"));
  mount(false);
  await screen.findByText("暂无补音批次");
  const items = Array.from({ length: 1000 }, (_, index) => ({
    ...batch("draft").items[0]!.candidate,
    source_id: String(index),
    sentence_id: batchId.slice(0, -4) + String(index).padStart(4, "0")
  }));
  const bytes = new TextEncoder().encode(
    JSON.stringify({ request_id: batchId, items })
  ).length;
  let extra = Math.ceil((1024 * 1024 + 1 - bytes) / 3);
  const rows = items.map((i) => {
    const n = Math.min(extra, 500);
    extra -= n;
    return [
      i.source_id,
      i.entry_id,
      i.publication_id,
      i.meaning_id,
      i.sentence_id,
      i.accent,
      i.min_level,
      i.sentence + "蓝".repeat(n),
      i.answer
    ].join(",");
  });
  upload([csv.split("\r\n")[0], ...rows].join("\r\n"));
  expect(await screen.findByText(/1 MiB/)).toBeInTheDocument();
  expect(create).not.toHaveBeenCalled();
});
it("导入超时重试复用请求编号，草稿预检只发送该批次编号", async () => {
  vi.spyOn(api.dictationBatches, "list").mockResolvedValue([]);
  const create = vi
    .spyOn(api.dictationBatches, "create")
    .mockRejectedValueOnce(new Error("timeout"))
    .mockResolvedValue(batch("draft"));
  vi.spyOn(api.dictationBatches, "get").mockResolvedValue(batch("draft"));
  const preflight = vi
    .spyOn(api.dictationBatches, "preflight")
    .mockResolvedValue(batch("checking"));
  mount(false);
  await screen.findByText("暂无补音批次");
  upload(csv);
  fireEvent.click(await screen.findByRole("button", { name: "重试" }));
  fireEvent.click(await screen.findByRole("button", { name: "开始预检" }));
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[0]![0]).toEqual({
    request_id: expect.any(String),
    items: [batch("draft").items[0]!.candidate]
  });
  expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
  await screen.findByText("预检中");
  expect(preflight).toHaveBeenCalledWith(batchId);
});
it("续批请求失败保留自定义上限，回读确认批次未变化后才能重试", async () => {
  const expired = {
    ...batch("expired"),
    max_characters: 390000,
    spent_characters: 355000
  };
  vi.spyOn(api.dictationBatches, "get").mockResolvedValue(expired);
  const approve = vi
    .spyOn(api.dictationBatches, "approve")
    .mockRejectedValueOnce(new HttpError(503, "busy"))
    .mockResolvedValue(batch("review"));
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "重新审批" }));
  const modal = within(await screen.findByRole("dialog"));
  const input = modal.getByRole("spinbutton");
  fireEvent.change(input, { target: { value: "400000" } });
  fireEvent.click(modal.getByRole("button", { name: "批准并继续" }));
  await modal.findByText(/操作失败/);
  expect(input).toHaveValue("400000");
  await waitFor(() =>
    expect(modal.getByRole("button", { name: "批准并继续" })).toBeEnabled()
  );
  fireEvent.click(modal.getByRole("button", { name: "批准并继续" }));
  await waitFor(() => expect(approve).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("预检未通过时支持直接定位错误材料", async () => {
  const blocked = batch("blocked");
  blocked.total = 2;
  blocked.items.push({
    ...blocked.items[0]!,
    id: "other",
    candidate: {
      ...blocked.items[0]!.candidate,
      source_id: "0002",
      sentence: "Needs correction."
    },
    error: "unavailable"
  });
  vi.spyOn(api.dictationBatches, "get").mockResolvedValue(blocked);
  mount();
  fireEvent.click(await screen.findByRole("checkbox", { name: "仅看异常" }));
  expect(screen.queryByText(/The sky is blue/)).toBeNull();
  expect(screen.getByText(/Needs correction/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "审批批次" })).toBeNull();
});

it("下载结果保留原始候选编号、新发布 ID 和音频摘要", async () => {
  const result = batch("completed");
  result.items[0]!.publication_id = "new-publication";
  vi.spyOn(api.dictationBatches, "get").mockResolvedValue(result);
  let download: Blob | undefined;
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = (blob: Blob) => {
        download = blob;
        return "blob:local";
      };
      static revokeObjectURL = vi.fn();
    }
  );
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "下载结果" }));
  expect(click).toHaveBeenCalledOnce();
  expect(JSON.parse(await download!.text()).items[0]).toMatchObject({
    candidate: { source_id: "0001" },
    sha256,
    publication_id: "new-publication"
  });
});

it("预检进度同时计算已报价和有异常的材料", async () => {
  const checking = batch("checking");
  checking.total = 3;
  const item = checking.items[0]!;
  checking.items.push(
    { ...item, id: "other", characters: 0, error: "unavailable" },
    { ...item, id: "remaining", characters: 0 }
  );
  vi.spyOn(api.dictationBatches, "get").mockResolvedValue(checking);
  mount();
  expect(await screen.findByText(/已预检 2 \/ 3/)).toBeInTheDocument();
});
it("刷新发现失权时隐藏已有材料和下载入口", async () => {
  vi.spyOn(api.dictationBatches, "get")
    .mockResolvedValueOnce(batch("ready"))
    .mockRejectedValue(new HttpError(403, "forbidden"));
  mount();
  await screen.findByText(/The sky is blue/);
  fireEvent.click(button("刷新"));
  await screen.findByText("仅超级管理员可访问");
  expect(screen.queryByText(/The sky is blue/)).toBeNull();
  expect(screen.queryByRole("button", { name: "下载结果" })).toBeNull();
});

it("一次审批只发送服务端锁定的摘要和总字符上限", async () => {
  vi.spyOn(api.dictationBatches, "list").mockResolvedValue([batch("ready")]);
  const plan = {
    manifest_hash: "bundle-163",
    approved: false,
    total: 3001,
    quoted_characters: 328000,
    max_characters: 360807,
    batches: [
      {
        id: batchId,
        total: 1500,
        quoted_characters: 164000,
        max_characters: 180400
      },
      {
        id: "other",
        total: 1501,
        quoted_characters: 164000,
        max_characters: 180407
      }
    ]
  };
  vi.spyOn(dictationBulkApproval, "read").mockResolvedValue(plan);
  let respond!: (value: typeof plan) => void;
  const approve = vi.spyOn(dictationBulkApproval, "approve").mockImplementation(
    () =>
      new Promise((resolve) => {
        respond = resolve;
      })
  );
  mount(false);
  fireEvent.click(await screen.findByRole("button", { name: "批量审批" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText(/360,807/)).toBeInTheDocument();
  expect(approve).not.toHaveBeenCalled();
  const confirm = dialog.getByRole("button", { name: "批准并开始合成" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
  expect(approve).toHaveBeenCalledWith({
    manifest_hash: "bundle-163",
    max_characters: 360807
  });
  await act(async () => {
    respond({ ...plan, approved: true });
  });
  expect(await screen.findByText("批量审批已提交")).toBeInTheDocument();
});
