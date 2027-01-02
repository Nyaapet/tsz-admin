import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it } from "vitest";
import type { NextDraft } from "@tsz/types";
import { App } from "@nyaapet/ui/admin/overlays";
import { MeaningsStep } from "./MeaningsStep";

function setup({
  disabled = false,
  count = 3,
  groups = false,
  preferDefinitions = false
} = {}) {
  const meanings = Array.from({ length: count }, (_, i) => ({
    id: "m" + i,
    level: i === 0 ? "A1" : i === 1 ? "B1" : undefined,
    ...(groups && i === 0 ? { meaning_group_id: "g1" } : {}),
    part_of_speech: "verb",
    definitions: preferDefinitions
      ? [
          {
            id: "d" + i,
            locale: "zh-Hans",
            text: ["释义奔跑", "释义经营", "释义运转"][i] ?? "释义" + i,
            style: "definition" as const
          }
        ]
      : [],
    equivalents: [
      {
        id: "e" + i,
        locale: "zh-Hans",
        text: ["奔跑", "经营", "运转"][i] ?? "释义" + i
      }
    ]
  }));
  const draft: NextDraft = {
    schema_version: 1,
    headword: "run",
    forms: [],
    ...(groups
      ? { meaning_groups: [{ id: "g1", name_zh: "移动", name_en: "Motion" }] }
      : {}),
    meanings: [
      meanings[0]!,
      {
        id: "other",
        ...(groups ? { meaning_group_id: "g1" } : {}),
        part_of_speech: "noun",
        definitions: [],
        equivalents: []
      },
      ...meanings.slice(1)
    ]
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  function Editor() {
    const [value, setValue] = useState(draft);
    return (
      <>
        <MeaningsStep
          value={value}
          kind="word"
          formEditorAvailable={false}
          disabled={disabled}
          meaningGroupsAvailable={groups}
          meaningGroupSubtitlesAvailable={groups}
          target="en-GB"
          medium="zh-Hans"
          partOfSpeechCodes={["verb", "noun"]}
          onChange={setValue}
        />
        <button
          onClick={() =>
            setValue((d) => ({
              ...d,
              meanings: d.meanings.map((m) =>
                m.id === "m0" ? { ...m, frequency: "91" } : m
              )
            }))
          }
        >
          回写词频
        </button>
        <output data-testid="draft">{JSON.stringify(value)}</output>
      </>
    );
  }
  render(
    <QueryClientProvider client={client}>
      <App>
        <Editor />
      </App>
    </QueryClientProvider>
  );
  const state = () =>
    JSON.parse(screen.getByTestId("draft").textContent!) as NextDraft;
  return { state, ids: () => state().meanings.map((m) => m.id) };
}
const directory = () =>
  within(screen.getByRole("navigation", { name: "词义目录" }));
const grip = (index: number) =>
  directory().getByRole("button", { name: "拖动词义 " + index });
const press = (el: HTMLElement, key: string) => fireEvent.keyDown(el, { key });
it("词义目录和详情标题优先显示媒介语释义", () => {
  setup({ preferDefinitions: true });

  expect(directory().getByRole("button", { current: true })).toHaveTextContent(
    "释义奔跑"
  );
  expect(screen.getByRole("heading", { name: "释义奔跑" })).toBeVisible();
});
it("用拖动把手预览、取消、落位和撤销，保留选择、跨词性位置及最新草稿", () => {
  const { state, ids } = setup();
  const original = ids();
  expect(
    screen.getByRole("tab", { name: /动词/ }).closest(".ui-tabs")
  ).toHaveClass("ui-tabs-pill");
  const handle = grip(1);
  fireEvent.click(handle);
  expect(screen.queryByRole("dialog")).toBeNull();
  press(handle, "ArrowDown");
  expect(ids()).toEqual(original);
  press(handle, " ");
  press(handle, "End");
  expect(ids()).toEqual(original);
  press(handle, "Escape");
  expect(ids()).toEqual(original);
  press(grip(1), " ");
  press(grip(1), "ArrowDown");
  press(grip(1), " ");
  expect(ids()).toEqual(["m1", "other", "m0", "m2"]);
  expect(directory().getByRole("button", { current: true })).toHaveTextContent(
    "奔跑"
  );
  expect(screen.getByRole("region", { name: "词义 2" })).toBeVisible();
  fireEvent.click(screen.getByText("回写词频"));
  fireEvent.click(screen.getByRole("button", { name: "撤销排序" }));
  expect(ids()).toEqual(original);
  expect(state().meanings[0]?.frequency).toBe("91");
  fireEvent.click(screen.getByRole("button", { name: "重做排序" }));
  expect(state().meanings[2]).toMatchObject({ id: "m0", frequency: "91" });
  fireEvent.click(screen.getByRole("tab", { name: /名词/ }));
  expect(directory().queryByRole("button", { name: /拖动词义/ })).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: /动词/ }));
  expect(directory().getByRole("button", { current: true })).toHaveTextContent(
    "奔跑"
  );
});
it("长目录搜索保留原编号，清空搜索后才可拖动", () => {
  setup({ count: 10 });
  const input = screen.getByRole("searchbox", { name: "搜索词义" });
  fireEvent.change(input, { target: { value: "经营" } });
  expect(directory().queryByRole("button", { name: /拖动词义/ })).toBeNull();
  fireEvent.click(directory().getByRole("button", { name: /经营/ }));
  expect(screen.getByRole("region", { name: "词义 2" })).toBeVisible();
  fireEvent.change(input, { target: { value: "无匹配" } });
  expect(screen.getByRole("region", { name: "词义 2" })).toBeVisible();
  fireEvent.change(input, { target: { value: "" } });
  expect(grip(2)).toBeEnabled();
});
it("只读时允许切换，不能拖动或添加", () => {
  const { ids } = setup({ disabled: true });
  const original = ids();
  fireEvent.click(directory().getByRole("button", { name: /运转/ }));
  expect(screen.getByRole("region", { name: "词义 3" })).toBeVisible();
  expect(directory().queryByRole("button", { name: /拖动词义/ })).toBeNull();
  expect(ids()).toEqual(original);
});

it("Esc 关闭区间列表后回到入口按钮", async () => {
  setup({ groups: true });
  const trigger = screen.getByRole("button", { name: "语义区间" });
  trigger.focus();
  fireEvent.click(trigger);
  const done = await screen.findByRole("button", { name: "完成" });
  done.focus();
  fireEvent.keyDown(done, { key: "Escape", keyCode: 27 });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(trigger).toHaveFocus();
});

it("新增语义区间后直接聚焦新行，让键盘可以连续录入", async () => {
  setup({ groups: true });
  fireEvent.click(screen.getByRole("button", { name: "语义区间" }));
  fireEvent.click(await screen.findByRole("button", { name: "添加语义区间" }));
  expect(
    screen.getByRole("textbox", { name: "语义区间 2 中文" })
  ).toHaveFocus();
});

it("只读区间进入详情时将焦点留在可操作的取消按钮，关闭后回到原行", async () => {
  setup({ groups: true, disabled: true });
  fireEvent.click(screen.getByRole("button", { name: "语义区间" }));
  const detail = { name: /编辑语义区间.*移动/ };
  const trigger = await screen.findByRole("button", detail);
  trigger.focus();
  fireEvent.click(trigger);
  const drawer = within(screen.getByRole("dialog"));
  expect(drawer.getByDisplayValue("移动")).toBeDisabled();
  expect(drawer.getByRole("button", { name: "应用到草稿" })).toBeDisabled();
  const cancel = drawer.getByRole("button", { name: "取消" });
  expect(cancel).toHaveFocus();
  fireEvent.click(cancel);
  expect(screen.getByRole("button", detail)).toHaveFocus();
});

it("在同一个抽屉查看关联词义，取消返回原行，确认只改当前区间", async () => {
  const { state } = setup({ groups: true });
  fireEvent.click(screen.getByRole("button", { name: "语义区间" }));
  const edit = await screen.findByRole("button", {
    name: /编辑语义区间.*移动/
  });
  const drawer = screen.getByRole("dialog");
  fireEvent.click(edit);
  expect(screen.getAllByRole("dialog")).toEqual([drawer]);
  expect(within(drawer).queryByRole("button", { name: "完成" })).toBeNull();
  const form = within(
    (await screen.findByText("编辑语义区间")).closest<HTMLElement>(
      '[role="dialog"]'
    )!
  );
  expect(form.getByText(/动词.*1/)).toBeInTheDocument();
  expect(form.getByText(/名词.*1/)).toBeInTheDocument();
  fireEvent.change(form.getByDisplayValue("移动"), {
    target: { value: "行动" }
  });
  fireEvent.click(form.getByRole("button", { name: "取消" }));
  expect(state().meaning_groups?.[0]?.name_zh).toBe("移动");
  const back = screen.getByRole("button", { name: /编辑语义区间.*移动/ });
  expect(back).toHaveFocus();
  fireEvent.click(back);
  const next = within(
    (await screen.findByText("编辑语义区间")).closest<HTMLElement>(
      '[role="dialog"]'
    )!
  );
  fireEvent.change(next.getByDisplayValue("移动"), {
    target: { value: "运动" }
  });
  fireEvent.click(next.getByRole("button", { name: /应用到草稿/ }));
  expect(state().meaning_groups?.[0]).toMatchObject({
    name_zh: "运动",
    name_en: "Motion",
    id: "g1"
  });
  expect(
    state().meanings.filter((m) => m.meaning_group_id === "g1")
  ).toHaveLength(2);
});

it("搜索时新增词义应当清空过滤，目录和编辑器同时定位到新内容", () => {
  setup({ count: 10 });
  const input = screen.getByRole("searchbox", { name: "搜索词义" });
  fireEvent.change(input, { target: { value: "经营" } });
  fireEvent.click(screen.getByRole("button", { name: "添加词义" }));
  expect(input).toHaveValue("");
  expect(
    directory().getByRole("button", { current: true })
  ).toHaveAccessibleName(/^11\. /);
  expect(grip(11)).toHaveTextContent(/^11$/);
  expect(screen.getByRole("region", { name: "词义 11" })).toBeVisible();
});
it("目录内撤销重做只操作排序，普通按键不移动词义", () => {
  const { ids } = setup();
  const before = ids();
  press(grip(1), " ");
  press(grip(1), "End");
  press(grip(1), " ");
  const after = ids();
  expect(after).not.toEqual(before);
  fireEvent.keyDown(grip(3), { key: "z", metaKey: true });
  expect(ids()).toEqual(before);
  fireEvent.keyDown(grip(1), { key: "z", ctrlKey: true, shiftKey: true });
  expect(ids()).toEqual(after);
});

it("序号与把手共用拖动按钮，预排时序号跟着词义移动，取消后恢复", () => {
  const { ids } = setup();
  const before = ids();
  const first = grip(1);
  expect(first).toHaveTextContent(/^1$/);
  expect(first).toHaveAccessibleName("拖动词义 1");
  expect(
    directory().getByRole("button", { current: true })
  ).toHaveAccessibleName(/1\. 奔跑/);
  press(first, " ");
  press(first, "ArrowDown");
  expect(first).toHaveTextContent(/^2$/);
  expect(ids()).toEqual(before);
  press(first, "Escape");
  expect(first).toHaveTextContent(/^1$/);
});
it("缺英文释义时仍显示等级，搜索和只读模式保留原序号", () => {
  setup({ disabled: true, count: 10 });
  const current = directory().getByRole("button", { current: true });
  expect(current).toHaveTextContent("缺英文释义");
  expect(current).toHaveTextContent("A1");
  fireEvent.change(screen.getByRole("searchbox", { name: "搜索词义" }), {
    target: { value: "经营" }
  });
  const result = directory().getByRole("button", { name: /2\. 经营/ });
  expect(result).toHaveTextContent("B1");
  expect(directory().queryByRole("button", { name: /拖动词义/ })).toBeNull();
});

it("连续拖动不同词义，旧把手失焦不会取消下一次抓取", () => {
  const { ids } = setup();
  const list = directory().getByRole("list");
  list.getBoundingClientRect = () => new DOMRect(0, 0, 240, 180);
  function move(
    handle: HTMLElement,
    from: number,
    to: number,
    pointerId: number
  ) {
    Array.from(list.children).forEach((el, i) => {
      el.getBoundingClientRect = () => new DOMRect(0, i * 60, 240, 60);
    });
    const props = {
      button: 0,
      isPrimary: true,
      pointerId,
      clientX: 18,
      clientY: from * 60 + 30
    };
    fireEvent.pointerDown(handle, props);
    fireEvent.mouseDown(handle);
    handle.focus();
    fireEvent.pointerMove(handle, { ...props, clientY: to * 60 + 30 });
    fireEvent.pointerUp(handle, { ...props, clientY: to * 60 + 30 });
  }
  move(grip(1), 0, 2, 1);
  expect(ids()).toEqual(["m1", "other", "m2", "m0"]);
  move(grip(1), 0, 1, 2);
  expect(ids()).toEqual(["m2", "other", "m1", "m0"]);
});
