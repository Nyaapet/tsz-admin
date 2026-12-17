import { useState } from "react";
import {
  fireEvent,
  render,
  screen,
  within,
  waitFor
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { NextDefinition, NextDialectUsage } from "@tsz/types";
import { App } from "@tsz/ui/admin/overlays";
import { api } from "@/lib/auth";
import { DefinitionRows } from "./DefinitionRows";

vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  usePermission: () => false
}));
const initial: NextDefinition[] = [
  {
    id: "gb1",
    locale: "en-GB",
    text: "centre",
    style: "definition",
    level: "A1",
    content: { version: 2, text: "centre", annotations: [] },
    voice_profile: { voices: [] }
  },
  {
    id: "zh",
    locale: "zh-Hans",
    text: "中心",
    style: "definition",
    grammar_unbound: true
  },
  {
    id: "gb2",
    locale: "en-GB",
    text: "middle",
    style: "sentence",
    level: "A1",
    grammar_structure_id: "invalid"
  },
  { id: "us", locale: "en-US", text: "center", style: "definition" },
  { id: "hant", locale: "zh-Hant", text: "中央", style: "definition" }
];
function setup(
  disabled = false,
  rows = initial,
  remaining = 10,
  usage?: NextDialectUsage,
  canAssociate = false
) {
  function Harness() {
    const [value, setValue] = useState(rows);
    const [locale, setLocale] = useState("en-GB");
    return (
      <>
        <button onClick={() => setLocale("en-US")}>美式</button>
        <button onClick={() => setLocale("en-GB")}>英式</button>
        <button onClick={() => setLocale("zh-Hans")}>中文</button>
        <DefinitionRows
          rows={value}
          dialectUsage={usage}
          associationContext={
            canAssociate
              ? { requests: api.lexiconNext, mediumLocale: "zh-Hans" }
              : undefined
          }
          locale={locale}
          scopeId="s"
          label="释义"
          grammarLocale="en-GB"
          grammars={[]}
          grammarDisabled={false}
          remaining={remaining}
          disabled={disabled}
          onChange={(update) => setValue(update)}
        />
        <output aria-label="草稿">{JSON.stringify(value)}</output>
      </>
    );
  }
  render(
    <App>
      <Harness />
    </App>
  );
  return (): NextDefinition[] =>
    JSON.parse(screen.getByLabelText("草稿").textContent!);
}
function choose(label: string, text: string) {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: label }));
  fireEvent.click(
    screen.getByText(text, { selector: ".ui-select-item-option-content" })
  );
}
it("同级释义独立改级与方式，排序保留ID和隐藏语言，语法区分未选、不绑定和失效", () => {
  const draft = setup();
  expect(screen.getByRole("table")).toHaveTextContent("centre");
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  choose("释义 1 等级", "C2");
  expect(draft()[2]!.level).toBe("A1");
  choose("释义 1 方式", "整句");
  choose("释义 1 语法结构", "不绑定");
  expect(draft()[0]).toMatchObject({
    id: "gb1",
    level: "C2",
    style: "sentence",
    grammar_unbound: true
  });
  expect(draft()[0]).not.toHaveProperty("grammar_structure_id");
  choose("释义 1 方式", "分析");
  expect(draft()[0]).toMatchObject({ id: "gb1", style: "definition" });
  choose("释义 1 语法结构", "未选择");
  expect(draft()[0]).not.toHaveProperty("grammar_unbound");
  choose("释义 1 等级", "未评估");
  expect(draft()[0]).not.toHaveProperty("level");
  const before = draft();
  fireEvent.keyDown(screen.getByRole("button", { name: "拖动释义 1" }), {
    key: "ArrowDown"
  });
  expect(draft()).toEqual([
    before[2],
    before[1],
    before[0],
    before[3],
    before[4]
  ]);
  fireEvent.click(screen.getByRole("button", { name: "美式" }));
  expect(within(screen.getByRole("table")).getByText("center")).toBeVisible();
  const reordered = draft();
  fireEvent.click(screen.getByRole("button", { name: "中文" }));
  expect(screen.getByRole("textbox", { name: "释义 1" })).toHaveValue("中心");
  expect(
    screen.queryByRole("button", { name: /编辑.*配音/ })
  ).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "释义 1" }), {
    target: { value: "中央位置" }
  });
  expect(draft()).toEqual(
    reordered.map((row) =>
      row.id === "zh" ? { ...row, text: "中央位置" } : row
    )
  );
  fireEvent.click(screen.getByRole("button", { name: "添加释义" }));
  expect(draft().at(-1)).toMatchObject({
    locale: "zh-Hans",
    text: "",
    style: "definition"
  });
  expect(draft().at(-1)).not.toHaveProperty("level");
  fireEvent.click(screen.getByRole("button", { name: "删除释义 2" }));
  expect(draft()).toHaveLength(reordered.length);
});
it("从空区块添加首条释义并删除后可再次录入，不写入占位数据", () => {
  const draft = setup(false, []);
  expect(screen.queryByText("暂无释义")).toBeNull();
  const add = screen.getByRole("button", { name: "添加释义" });
  expect(draft()).toEqual([]);
  fireEvent.click(add);
  expect(draft()).toEqual([
    expect.objectContaining({ locale: "en-GB", text: "" })
  ]);
  expect(screen.getByRole("table", { name: "释义" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "删除释义 1" }));
  expect(draft()).toEqual([]);
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(add).toBeEnabled();
});
it("显式 en 仅在缺少当前口音时回退，不复制另一口音", () => {
  const common = { ...initial[0]!, id: "common", locale: "en" };
  const draft = setup(false, [common, initial[3]!]);
  expect(screen.getByRole("table")).toHaveTextContent("centre");
  fireEvent.click(screen.getByRole("button", { name: "美式" }));
  expect(screen.getByRole("table")).toHaveTextContent("center");
  expect(screen.getByRole("table")).not.toHaveTextContent("centre");
  expect(draft()).toEqual([common, initial[3]]);
});
it("只读不能改字段、增删或键盘排序", () => {
  const draft = setup(true);
  for (const field of screen.getAllByRole("combobox"))
    expect(field).toBeDisabled();
  expect(screen.getByRole("button", { name: "添加释义" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "删除释义 1" })).toBeDisabled();
  fireEvent.keyDown(screen.getByRole("button", { name: "拖动释义 1" }), {
    key: "ArrowDown"
  });
  expect(draft()).toEqual(initial);
});

it("拖动释义在目标行内跨列保留插入位置，离开行或放下后清除", () => {
  const draft = setup();
  const [from, to] = screen.getAllByRole("button", { name: /拖动释义/ });
  const row = to!.closest("tr")!;
  const data = new Map<string, string>();
  const dataTransfer = {
    get types() {
      return [...data.keys()];
    },
    setData: (key: string, value: string) => data.set(key, value),
    getData: (key: string) => data.get(key)
  };
  fireEvent.dragStart(from!, { dataTransfer });
  fireEvent.dragOver(from!, { dataTransfer });
  expect(from!.closest("tr")).not.toHaveClass("is-drag-over");
  fireEvent.dragOver(to!, { dataTransfer });
  expect(row).toHaveClass("is-drag-over-after");
  fireEvent(
    to!,
    new MouseEvent("dragleave", {
      bubbles: true,
      relatedTarget: within(row).getByText("middle")
    })
  );
  expect(row).toHaveClass("is-drag-over-after");
  fireEvent.dragLeave(row);
  expect(row).not.toHaveClass("is-drag-over-after");
  fireEvent.dragOver(row, { dataTransfer });
  fireEvent.drop(row, { dataTransfer });
  expect(row).not.toHaveClass("is-drag-over-after");
  expect(draft().map(({ id }) => id)).toEqual([
    "gb2",
    "zh",
    "gb1",
    "us",
    "hant"
  ]);
});

it("空释义达到上限时保留原因并禁用添加", () => {
  setup(false, [], 0);
  expect(screen.getByText(/词条内容已达上限/)).toBeVisible();
  expect(screen.getByRole("button", { name: "添加释义" })).toBeDisabled();
});

it("英美通用词义新增与追加使用同一组，切换后可调序、删除", () => {
  const draft = setup(false, [], 10, "general");
  fireEvent.click(screen.getByRole("button", { name: "美式" }));
  fireEvent.click(screen.getByRole("button", { name: "添加共用释义" }));
  fireEvent.click(screen.getByRole("button", { name: "添加共用释义" }));
  const added = draft();
  expect(added.map((row) => row.locale)).toEqual(["en", "en"]);
  fireEvent.click(screen.getByRole("button", { name: "英式" }));
  fireEvent.keyDown(screen.getByRole("button", { name: "拖动释义 1" }), {
    key: "ArrowDown"
  });
  expect(draft()).toEqual([added[1], added[0]]);
  fireEvent.click(screen.getByRole("button", { name: "删除释义 1" }));
  expect(draft()).toEqual([added[0]]);
  fireEvent.click(screen.getByRole("button", { name: "美式" }));
  expect(screen.getByRole("table").querySelectorAll("tbody tr")).toHaveLength(
    1
  );
});

it("从空侧确认共用整组，取消不写入，保留稳定 ID、配音、语法和中文", () => {
  const rows = initial.slice(0, 3);
  const draft = setup(false, rows, 0, "general");
  const share = () =>
    fireEvent.click(screen.getByRole("button", { name: "设为英美共用" }));
  share();
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "取消" })
  );
  fireEvent.click(screen.getByRole("button", { name: "美式" }));
  expect(draft()).toEqual(rows);
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.getByText("centre")).toBeVisible();
  expect(screen.getByText("middle")).toBeVisible();
  share();
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "确认共用" })
  );
  expect(draft()).toEqual([
    { ...rows[0], locale: "en" },
    rows[1],
    { ...rows[2], locale: "en" }
  ]);
  expect(screen.getByRole("table")).toHaveTextContent("middle");
});

it.each([
  ["en-GB", "uk", "us"],
  ["en-US", "us", "uk"]
] as const)(
  "单侧 %s 转为共用时保留原配音，仅让新增的空音色池继承推荐",
  (locale, source, other) => {
    const voice = {
      voice_id: "single",
      locale,
      enabled: true,
      rate_percent: 10,
      audio_asset_id: "saved"
    };
    const row: NextDefinition = {
      ...initial[0]!,
      locale,
      voice_profile: {
        voices: [voice],
        dubbing: {
          area: "meaning",
          uk: { mode: "local" },
          us: { mode: "local" }
        }
      }
    };
    const draft = setup(false, [row], 3, "general");
    fireEvent.click(screen.getByRole("button", { name: "设为英美共用" }));
    fireEvent.click(screen.getByRole("button", { name: "确认共用" }));
    expect(draft()).toEqual([
      {
        ...row,
        locale: "en",
        voice_profile: {
          voices: [voice],
          dubbing: {
            area: "meaning",
            [source]: { mode: "local" },
            [other]: { mode: "inherit" }
          }
        }
      }
    ]);
  }
);

it("两侧都有专属内容时仍可修正或删除保留的共用行", () => {
  const blank: NextDefinition = {
    id: "blank",
    text: "",
    style: "definition",
    locale: "en"
  };
  const draft = setup(false, [...initial, blank], 2, "general");
  fireEvent.click(screen.getByText(/保留的通用释义/));
  choose("通用英语释义 1 等级", "A2");
  expect(draft().at(-1)).toEqual({ ...blank, level: "A2" });
  fireEvent.click(screen.getByRole("button", { name: "删除通用英语释义 1" }));
  expect(draft()).toEqual(initial);
});

it.each([
  [true, initial.slice(0, 1), "general"],
  [false, initial, "general"],
  [false, initial.slice(0, 1), "en-GB"]
] as const)(
  "只读、双侧或地区专用数据不提供整组转换 %#",
  (disabled, rows, usage) => {
    setup(disabled, rows, 10, usage);
    expect(screen.queryByRole("button", { name: "设为英美共用" })).toBeNull();
    expect(screen.queryByRole("button", { name: "添加共用释义" })).toBeNull();
  }
);

it("专属释义确认有效正文后才覆盖通用组，取消或删除最后一条恢复通用内容", async () => {
  const common = { ...initial[0]!, id: "common", locale: "en" };
  const draft = setup(false, [common], 10, "general");
  const add = screen.getByRole("button", { name: "添加英式专属释义" });
  fireEvent.click(add);
  expect(draft()).toEqual([common]);
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(await dialog.findByRole("button", { name: "取消" }));
  expect(draft()).toEqual([common]);
  fireEvent.click(add);
  const form = within(await screen.findByRole("dialog"));
  const editor = await form.findByRole("textbox", { name: "英式专属释义" });
  fireEvent.change(editor, { target: { value: "   " } });
  const apply = form.getByRole("button", { name: "应用正文" });
  expect(apply).toBeDisabled();
  fireEvent.change(editor, { target: { value: "a centre" } });
  await waitFor(() => expect(apply).toBeEnabled());
  fireEvent.click(apply);
  await waitFor(() =>
    expect(draft()[1]).toMatchObject({ locale: "en-GB", text: "a centre" })
  );
  const summary = screen.getByText(/保留的通用释义/);
  fireEvent.click(summary);
  expect(screen.getByText("centre")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "删除释义 1" }));
  expect(screen.getByRole("table")).toHaveTextContent("centre");
  expect(draft()).toEqual([common]);
});

it.each([true, false])(
  "单侧改为共用须有权限并同步关联来源，授权=%s",
  (canAssociate) => {
    const link = {
      id: "link",
      source_dialect: "uk",
      source_segments: [{ start: 0, end: 6, surface: "centre" }],
      target: { state: "pending" as const, kind: "word", headword: "centre" }
    };
    const row = { ...initial[0]!, associations: [link] };
    const draft = setup(false, [row], 10, "general", canAssociate);
    const share = screen.getByRole("button", { name: "设为英美共用" });
    if (!canAssociate) {
      expect(share).toBeDisabled();
      expect(screen.getByRole("button", { name: "删除释义 1" })).toBeDisabled();
      expect(draft()).toEqual([row]);
      return;
    }
    fireEvent.click(share);
    fireEvent.click(screen.getByRole("button", { name: "确认共用" }));
    expect(draft()).toEqual([
      {
        ...row,
        locale: "en",
        associations: [{ ...link, source_dialect: "common" }]
      }
    ]);
  }
);
