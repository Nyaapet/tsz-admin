import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import { App } from "@nyaapet/ui/admin/overlays";
import { beforeEach, expect, it, vi } from "vitest";
import { MultiSelectReviewsPage } from "./Reviews";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({
  reviewQuestions: request,
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ profile: { id: "reviewer" } })
}));

function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <InterfaceI18nProvider locale="zh-Hans">
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <App>
            <MultiSelectReviewsPage />
          </App>
        </MemoryRouter>
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
}
const option = (spelling: string, definition: string) => ({
  spelling,
  definition,
  source: { definition_id: definition, publication_id: spelling },
  level: "A1",
  dictionary_meaning: { source_key: spelling, index: 0 },
  glosses: [spelling],
  translations: [definition],
  dataset_version: "v1",
  source_locator: "fixture"
});
const correct = [option("ruler", "直尺"), option("ruler", "统治者")];
const distractors = [option("notebook", "记事本"), option("stapler", "订书机")];
const pairs = correct.flatMap((a) =>
  distractors.map((b) => ({
    target_definition_id: a.definition,
    distractor_definition_id: b.definition,
    reason: a.definition + "区别于" + b.definition
  }))
);
const item = {
  id: "item",
  state: "submitted",
  prompt: "a ruler",
  revision: 2,
  created_at: "2026-12-14T00:00:00Z"
};
const record = {
  ...item,
  material_hash: "version",
  material: { prompt: "a ruler", correct, distractors, start: 2, end: 7 },
  proposal: { coverage: "覆盖两义", topic: "文具", pairs }
};
beforeEach(() => {
  request.mockReset();
  sessionStorage.clear();
  sessionStorage.setItem("tsz:test-resource-run", "review-ui");
});
it("没有专用批次不请求材料", () => {
  sessionStorage.clear();
  show();
  expect(screen.getByText(/请从专用批次/)).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});
it("只展示分配给复核人的题，逐项确认后才能通过，失败重试沿用相同请求标识", async () => {
  const workspace = { owner: false, items: [item], reviewers: [] };
  request
    .mockResolvedValueOnce(workspace)
    .mockResolvedValueOnce(record)
    .mockRejectedValueOnce(new Error("网络中断"))
    .mockResolvedValueOnce({ ...record, state: "approved" })
    .mockResolvedValue({ ...workspace, items: [] });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "复核" }));
  const approve = await screen.findByRole("button", { name: "通过复核" });
  expect(
    screen.queryByRole("button", { name: "投放题目" })
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "新建题目" })
  ).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: /复核意见/ }), {
    target: { value: "已核对原文和四项依据" }
  });
  expect(approve).toBeDisabled();
  const checks = screen.getAllByRole("checkbox");
  expect(checks).toHaveLength(4);
  for (const box of checks) fireEvent.click(box);
  fireEvent.click(approve);
  fireEvent.click(await screen.findByRole("button", { name: "重试" }));
  await waitFor(() =>
    expect(request.mock.calls.length).toBeGreaterThanOrEqual(4)
  );
  const first = request.mock.calls[2]?.[0];
  expect(first).toMatchObject({
    action: "approve",
    id: "item",
    revision: 2,
    material_hash: "version",
    confirmed_pairs: pairs,
    comment: "已核对原文和四项依据"
  });
  expect(first.request_id).toBeTruthy();
  expect(request.mock.calls[3]?.[0]).toEqual(first);
  expect(await screen.findByText("暂无待复核题目")).toBeInTheDocument();
});

it("所有者确认投放和紧急撤题，撤题范围和原因随当前版本提交", async () => {
  const selection = {
    target_entry_id: "ruler",
    structure_id: "grammar",
    distractor_definition_ids: ["notebook", "stapler"]
  };
  let state = "approved",
    revision = 3;
  const details = () => ({
    ...record,
    material: { ...record.material, selection },
    state,
    revision
  });
  request.mockImplementation(async (command) => {
    if (command.action === "workspace")
      return {
        owner: true,
        reviewers: [],
        items: [
          {
            ...item,
            selection,
            state,
            revision,
            reviewer_name: "李老师",
            blocked: state === "withdrawn" ? "structure" : null
          }
        ]
      };
    if (command.action === "publish") {
      state = "published";
      revision++;
    }
    if (command.action === "withdraw") {
      state = "withdrawn";
      revision++;
    }
    return {
      ...details(),
      withdrawal_reason:
        state === "withdrawn" ? "复核发现结构存在歧义" : undefined
    };
  });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "查看" }));
  fireEvent.click(await screen.findByRole("button", { name: "投放题目" }));
  const confirm = await screen.findByRole("dialog");
  expect(request.mock.calls.some(([c]) => c.action === "publish")).toBe(false);
  fireEvent.click(within(confirm).getByRole("button", { name: "投放题目" }));
  const scope = await screen.findByRole("combobox", { name: "撤题范围" });
  const reason = screen.getByRole("textbox", { name: "撤题原因" });
  const withdraw = screen.getByRole("button", { name: "撤下题目" });
  expect(withdraw).toBeDisabled();
  fireEvent.change(reason, { target: { value: "复核发现结构存在歧义" } });
  fireEvent.keyDown(scope, { key: "ArrowDown", keyCode: 40 });
  fireEvent.click(await screen.findByText("紧急撤销整个结构，停止未答题"));
  fireEvent.click(withdraw);
  const dialog = await screen.findByRole("dialog", { name: "撤下题目" });
  fireEvent.click(within(dialog).getByRole("button", { name: "撤下题目" }));
  await screen.findByRole("button", { name: "修改并另存新版" });
  expect(screen.getByText("复核发现结构存在歧义")).toBeInTheDocument();
  expect(
    request.mock.calls.find(([c]) => c.action === "withdraw")?.[0]
  ).toMatchObject({
    id: "item",
    revision: 4,
    scope: "structure",
    reason: "复核发现结构存在歧义"
  });
});

it("合并同一结构，采纳建议后单项替换仅清除受影响的理由", async () => {
  const target = { target_entry_id: "ruler", structure_id: "neutral" };
  const source = (a: typeof distractors) => ({
    material: {
      ...record.material,
      distractors: a,
      selection: {
        ...target,
        distractor_definition_ids: a.map((o) => o.definition)
      }
    },
    material_hash: a[1]?.spelling,
    coverage: "量具和统治者对应独立读法。",
    topic: "课堂文具",
    signals: ["画线", "记录笔记"]
  });
  request.mockImplementation(async (op) => {
    if (op.action === "workspace")
      return {
        owner: true,
        recommendations_enabled: true,
        items: [],
        reviewers: []
      };
    if (op.action === "scan")
      return {
        entry_count: 20,
        unit_count: 21,
        eligible_count: 0,
        automatic_count: 0,
        reviewed_count: 0,
        tasks: [{ target, prompt: "a ruler", definitions: ["直尺", "统治者"] }],
        deferred: [],
        gaps: { insufficient_correct_options: 17, missing_structure: 2 }
      };
    if (op.action === "recommend")
      return { suggestions: [source(distractors)], rejections: {} };
    if (op.action === "replace")
      return {
        suggestions: [source([distractors[0]!, option("crayon", "蜡笔")])],
        rejections: {}
      };
    throw Error("Unexpected " + op.action);
  });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "推荐制题" }));
  const toggle = await screen.findByRole("button", { name: "查看推荐" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(toggle);
  const choose = await screen.findByRole("button", { name: "采用这组" });
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  const panelId = toggle.getAttribute("aria-controls");
  expect(document.getElementById(panelId ?? "")).toContainElement(choose);
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(choose).not.toBeInTheDocument();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-controls", panelId);
  fireEvent.click(await screen.findByRole("button", { name: "采用这组" }));
  const inputs = await screen.findAllByRole("textbox", { name: /排斥理由/ });
  expect(inputs).toHaveLength(4);
  inputs.forEach((input, i) =>
    fireEvent.change(input, { target: { value: "依据" + i } })
  );
  fireEvent.click(screen.getByRole("button", { name: "替换 stapler" }));
  await waitFor(() =>
    expect(screen.getByRole("textbox", { name: "排斥理由 2" })).toHaveValue("")
  );
  expect(screen.getByRole("textbox", { name: "排斥理由 1" })).toHaveValue(
    "依据0"
  );
  expect(screen.getByRole("textbox", { name: "排斥理由 3" })).toHaveValue(
    "依据2"
  );
  expect(screen.getByRole("textbox", { name: "排斥理由 4" })).toHaveValue("");
  expect(screen.getByRole("button", { name: "保存草稿" })).toBeDisabled();
  expect(
    request.mock.calls.find(([x]) => x.action === "replace")?.[0]
  ).toMatchObject({ keep_definition_id: "记事本", material_hash: "stapler" });
});

it("缺主题时由教研判断，换项无解时保留已编辑的原稿", async () => {
  const target = { target_entry_id: "entry", structure_id: "frame" };
  const candidate = {
    material: {
      ...record.material,
      selection: { ...target, distractor_definition_ids: ["记事本", "订书机"] }
    },
    material_hash: "v1",
    coverage: "两条词典读法",
    topic: null,
    signals: []
  };
  request.mockImplementation(async (op) => {
    if (op.action === "workspace")
      return {
        owner: true,
        recommendations_enabled: true,
        items: [],
        reviewers: []
      };
    if (op.action === "scan")
      return {
        entry_count: 3,
        unit_count: 4,
        eligible_count: 0,
        automatic_count: 0,
        reviewed_count: 0,
        existing_count: 0,
        tasks: [{ target, prompt: "a ruler", definitions: ["直尺", "统治者"] }],
        deferred: [],
        gaps: {},
        work_seconds: 0
      };
    if (op.action === "recommend")
      return { suggestions: [candidate], rejections: {} };
    if (op.action === "replace")
      return { suggestions: [], rejections: { feedback: 1 } };
    throw new Error("Unexpected action");
  });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "推荐制题" }));
  fireEvent.click(await screen.findByRole("button", { name: "查看推荐" }));
  await screen.findByText(/主题待核/);
  fireEvent.click(screen.getByRole("button", { name: "采用这组" }));
  const reason = await screen.findByRole("textbox", { name: "排斥理由 1" });
  expect(reason).toHaveValue("");
  expect(
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
  ).toBe(true);
  expect(
    screen.getByRole("textbox", { name: "干扰项与题干的主题联系" })
  ).toHaveValue("");
  fireEvent.click(screen.getAllByRole("button", { name: "用途不同" })[0]!);
  expect(reason).toHaveValue("“直尺”与“记事本”用途不同。");
  expect(
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
  ).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "替换 stapler" }));
  await screen.findByText(/没有可用的替换项/);
  expect(reason).toHaveValue("“直尺”与“记事本”用途不同。");
  expect(screen.getByRole("button", { name: "保存草稿" })).toBeDisabled();
});

it("制题人标记争议后重新加载投放状态，返回推荐页即显示停发提示", async () => {
  const target = { target_entry_id: "entry", structure_id: "frame" };
  const selection = {
    ...target,
    distractor_definition_ids: ["记事本", "订书机"]
  };
  let disputed = false;
  request.mockImplementation(async (op) => {
    if (op.action === "workspace")
      return {
        owner: true,
        recommendations_enabled: true,
        items: [{ ...item, selection, state: "published", disputed }],
        reviewers: []
      };
    if (op.action === "scan")
      return {
        entry_count: 3,
        unit_count: 4,
        eligible_count: 0,
        automatic_count: 0,
        reviewed_count: 0,
        existing_count: 0,
        tasks: [{ target, prompt: "a ruler", definitions: ["直尺", "统治者"] }],
        deferred: [],
        gaps: {},
        work_seconds: 0
      };
    if (op.action === "recommend")
      return {
        suggestions: [
          {
            material: { ...record.material, selection },
            material_hash: "v1",
            coverage: "两种读法",
            topic: null,
            signals: []
          }
        ],
        rejections: {}
      };
    if (op.action === "feedback") {
      disputed = true;
      return { recorded: true };
    }
    throw new Error("Unexpected action");
  });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "推荐制题" }));
  fireEvent.click(await screen.findByRole("button", { name: "查看推荐" }));
  fireEvent.click(await screen.findByRole("button", { name: "采用这组" }));
  fireEvent.click(
    (await screen.findAllByRole("button", { name: "可能也是正确答案" }))[0]!
  );
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "可能也是正确答案"
    })
  );
  await screen.findByText(/已标记/);
  await waitFor(() =>
    expect(
      request.mock.calls.filter(([c]) => c.action === "workspace")
    ).toHaveLength(2)
  );
  fireEvent.click(screen.getByRole("button", { name: "返回列表" }));
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: "放弃修改" })).getByRole(
      "button",
      { name: "放弃修改" }
    )
  );
  await screen.findByText(/相关组合已暂停新发题/);
});

it("纠错投放前确认全部匹配的临时封禁", async () => {
  const selection = {
    target_entry_id: "ruler",
    structure_id: "grammar",
    distractor_definition_ids: ["notebook", "stapler"]
  };
  const ready = { ...item, state: "approved", revision: 3, selection };
  const withdrawn = { ...item, state: "withdrawn", selection };
  request.mockImplementation(async (command) => {
    if (command.action === "workspace") {
      return {
        owner: true,
        reviewers: [],
        items: [
          ready,
          { ...withdrawn, id: "combination", blocked: "combination" },
          { ...withdrawn, id: "structure", blocked: "structure" }
        ]
      };
    }
    return {
      ...record,
      ...ready,
      material: { ...record.material, selection }
    };
  });
  show();
  const open = await screen.findAllByRole("button", { name: "查看" });
  fireEvent.click(open[0]!);
  const publish = await screen.findByRole("button", { name: "投放题目" });
  const checks = screen.getAllByRole("checkbox", { name: /解除/ });
  expect(checks).toHaveLength(2);
  fireEvent.click(checks[0]!);
  expect(publish).toBeDisabled();
  fireEvent.click(checks[1]!);
  expect(publish).toBeEnabled();
  fireEvent.click(publish);
  const confirm = await screen.findByRole("dialog");
  fireEvent.click(within(confirm).getByRole("button", { name: "投放题目" }));
  await waitFor(() =>
    expect(
      request.mock.calls.find(([command]) => command.action === "publish")?.[0]
    ).toMatchObject({
      id: "item",
      revision: 3,
      clear_blocks: ["combination", "structure"]
    })
  );
});
