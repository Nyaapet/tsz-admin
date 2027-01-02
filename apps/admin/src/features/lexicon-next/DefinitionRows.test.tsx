import { readFileSync } from "node:fs";
import { useState } from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { NextDefinition } from "@tsz/types";
import { App } from "@nyaapet/ui/admin/overlays";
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
          associationContext={
            canAssociate
              ? { requests: api.lexiconNext, mediumLocale: "zh-Hans" }
              : undefined
          }
          locale={locale}
          scopeId="s"
          label="释义"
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
  if (label.endsWith("等级") || label.endsWith("方式")) {
    fireEvent.click(screen.getByRole("combobox", { name: label }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: text }));
    return;
  }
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
  choose("释义 1 方式", "整句释义");
  choose("释义 1 语法结构", "不绑定");
  expect(draft()[0]).toMatchObject({
    id: "gb1",
    level: "C2",
    style: "sentence",
    grammar_unbound: true
  });
  expect(draft()[0]).not.toHaveProperty("grammar_structure_id");
  choose("释义 1 方式", "分析释义");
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
  expect(screen.getByRole("textbox", { name: "释义 1" })).toHaveAttribute(
    "rows",
    "1"
  );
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
it("等级弹层选项间距与标签下拉一致", () => {
  const css = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "src/features/lexicon-next/definitions.css"
      : "apps/admin/src/features/lexicon-next/definitions.css",
    "utf8"
  );
  const itemRule = css.match(
    /\.word-definition-picker-popover \.ui-menu-item\s*\{([^}]*)\}/
  )?.[1];
  expect(itemRule).toContain("min-height: 30px;");
  expect(itemRule).toContain("padding: 5px 9px;");
});

it("等级弹层不叠加额外外层留白", () => {
  const css = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "src/features/lexicon-next/definitions.css"
      : "apps/admin/src/features/lexicon-next/definitions.css",
    "utf8"
  );
  expect(css).toMatch(
    /\.word-definition-picker-popover\s*\{\s*padding: 0;\s*\}/
  );
  expect(css).toMatch(
    /\.word-definition-picker-popover \.ui-popover-container\s*\{[^}]*padding: 0;/
  );
  expect(css).toMatch(
    /\.word-definition-picker-popover \.ui-popover-inner-content\s*\{\s*padding: 0;\s*\}/
  );
});

it("等级、释义方式和正文列保持紧凑横向间距", () => {
  const definitionsCss = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "src/features/lexicon-next/definitions.css"
      : "apps/admin/src/features/lexicon-next/definitions.css",
    "utf8"
  );
  const meaningsCss = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "src/features/lexicon-next/entry-meanings.css"
      : "apps/admin/src/features/lexicon-next/entry-meanings.css",
    "utf8"
  );
  expect(definitionsCss).not.toMatch(
    /\.lexicon-next-definition-row > td:is\(:nth-child\(2\), :nth-child\(3\)\)/
  );
  expect(definitionsCss).toMatch(
    /\.lexicon-next-definition-table :is\(th, td\):nth-child\(2\)\s*\{[^}]*width: 34px;[^}]*min-width: 34px;/
  );
  expect(definitionsCss).toMatch(
    /\.lexicon-next-definition-table\[data-pre-a1\] :is\(th, td\):nth-child\(2\)\s*\{[^}]*width: 64px;[^}]*min-width: 64px;/
  );
  expect(definitionsCss).toMatch(
    /\.word-definition-picker-trigger\[data-v3-field="style"\]\s*\{[^}]*padding-inline-start: 0;/
  );
  expect(meaningsCss).toMatch(
    /\.meaning-detail \.lexicon-next-definition-table th:nth-child\(3\)\s*\{\s*width: 68px;/
  );
  expect(meaningsCss).toMatch(
    /\.meaning-detail \.lexicon-next-definition-table:lang\(en\) th:nth-child\(3\)\s*\{\s*width: 112px;/
  );
});

it("释义表最后一行保留与普通行一致的底部间距", () => {
  const css = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "src/features/lexicon-next/entry-meanings.css"
      : "apps/admin/src/features/lexicon-next/entry-meanings.css",
    "utf8"
  );
  expect(css).toMatch(
    /\.meaning-detail \.lexicon-next-definition-table tbody tr:last-child > td\s*\{\s*padding-block-end: var\(--ui-space-2\);/
  );
});

it("释义表窄屏由行容器控制垂直内边距", () => {
  const css = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "src/features/lexicon-next/entry-meanings.css"
      : "apps/admin/src/features/lexicon-next/entry-meanings.css",
    "utf8"
  );
  expect(css).toMatch(
    /@container meaning-step \(max-width: 920px\)[\s\S]*?\.meaning-detail \.lexicon-next-definition-row > td\s*\{\s*padding-block: 0;/
  );
});

it("词义编辑区的排序前缀和删除按钮使用统一视觉类", () => {
  const css = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "src/pages/lexicon-next.css"
      : "apps/admin/src/pages/lexicon-next.css",
    "utf8"
  );
  const meaningCss = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "src/features/lexicon-next/entry-meanings.css"
      : "apps/admin/src/features/lexicon-next/entry-meanings.css",
    "utf8"
  );
  const sortableRow = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "node_modules/@nyaapet/ui/dist/admin/editor/SortableTableRow.js"
      : "apps/admin/node_modules/@nyaapet/ui/dist/admin/editor/SortableTableRow.js",
    "utf8"
  );
  const relationGrid = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "src/features/dictionary/word-creation-v3/components/V3RelationsGrid.tsx"
      : "apps/admin/src/features/dictionary/word-creation-v3/components/V3RelationsGrid.tsx",
    "utf8"
  );
  const relationButton = readFileSync(
    process.cwd().endsWith("/apps/admin")
      ? "src/features/dictionary/word-creation-v3/components/V3RelationSorting.tsx"
      : "apps/admin/src/features/dictionary/word-creation-v3/components/V3RelationSorting.tsx",
    "utf8"
  );
  expect(css).toMatch(
    /\.lexicon-next-meanings\s+:is\([\s\S]*?lexicon-next-sort-leading[\s\S]*?\)\s*\{[\s\S]*?gap: var\(--ui-space-1\)(?:\s*!important)?;/
  );
  expect(css).toMatch(
    /\.lexicon-next-meaning-delete\.ui-btn\s*\{[\s\S]*?border-radius: var\(--ui-border-radius-full\);/
  );
  expect(css).toMatch(
    /\.lexicon-next-meaning-delete\.ui-btn:hover:not\(:disabled\)\s*\{[\s\S]*?background: transparent;[\s\S]*?color: var\(--ui-color-error-hover\);/
  );
  expect(meaningCss).toMatch(
    /lexicon-next-sort-leading[\s\S]*?word-grammar-index\s*\{[\s\S]*?background: var\(--ui-color-fill-alter\);/
  );
  expect(css).toMatch(
    /\.word-relations-grid-stacked[\s\S]*?grid-template-columns:[\s\S]*?var\(--ui-control-height\);/
  );
  expect(sortableRow).toContain("word-sort-leading lexicon-next-sort-leading");
  expect(relationGrid).toContain(
    'className="word-relation-index lexicon-next-sort-leading"'
  );
  expect(relationButton).toContain(
    'className="word-relation-delete lexicon-next-meaning-delete"'
  );
});

it("释义等级 Popover 关闭后将焦点还给触发器", async () => {
  setup();
  const trigger = screen.getByRole("combobox", { name: "释义 1 等级" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("menuitemradio", { name: "C2" }));
  await waitFor(() => expect(trigger).toHaveFocus());

  fireEvent.click(trigger);
  const option = screen.getByRole("menuitemradio", { name: "B1" });
  fireEvent.keyDown(option, { key: "Escape" });
  await waitFor(() => expect(trigger).toHaveFocus());
});

it("从空区块添加首条释义并删除后可再次录入，不写入占位数据", () => {
  const draft = setup(false, []);
  expect(screen.queryByText("暂无释义")).toBeNull();
  const add = screen.getByRole("button", { name: "添加释义" });
  expect(draft()).toEqual([]);
  fireEvent.click(add);
  expect(draft()).toEqual([
    expect.objectContaining({ locale: "en", text: "" })
  ]);
  expect(screen.getByRole("table", { name: "释义" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "删除释义 1" }));
  expect(draft()).toEqual([]);
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(add).toBeEnabled();
});
it("共用和历史地区行在两侧都可见，切换不改草稿", () => {
  const common = { ...initial[0]!, id: "common", locale: "en" };
  const draft = setup(false, [common, initial[3]!]);
  expect(screen.getByRole("table")).toHaveTextContent("centre");
  fireEvent.click(screen.getByRole("button", { name: "美式" }));
  expect(screen.getByRole("table")).toHaveTextContent("center");
  expect(screen.getByRole("table")).toHaveTextContent("centre");
  expect(draft()).toEqual([common, initial[3]]);
});
it("只读不能改字段、增删或键盘排序", () => {
  const draft = setup(true);
  for (const field of screen.getAllByRole("combobox"))
    expect(field).toBeDisabled();
  for (const field of screen.getAllByRole("combobox", { name: /等级$|方式$/ }))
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
  const draft = setup(false, [], 10);
  fireEvent.click(screen.getByRole("button", { name: "美式" }));
  fireEvent.click(screen.getByRole("button", { name: "添加释义" }));
  fireEvent.click(screen.getByRole("button", { name: "添加释义" }));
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

it("切换直接显示旧稿，编辑后原位共用并保留语法、配音和中文", () => {
  const rows = initial.slice(0, 3);
  const draft = setup(false, rows, 0);
  fireEvent.click(screen.getByRole("button", { name: "美式" }));
  expect(draft()).toEqual(rows);
  expect(screen.getByRole("table")).toHaveTextContent("middle");
  expect(
    screen.queryByRole("button", { name: /专属释义|设为英美共用/ })
  ).toBeNull();
  choose("释义 1 等级", "C2");
  expect(draft()).toEqual([
    { ...rows[0], locale: "en", level: "C2" },
    rows[1],
    { ...rows[2], locale: "en" }
  ]);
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
    const draft = setup(false, [row], 3);
    choose("释义 1 等级", "C2");
    expect(draft()).toEqual([
      {
        ...row,
        level: "C2",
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

it.each([false, true])(
  "旧稿转为共用遵守关联权限（可关联 %s）",
  (canAssociate) => {
    const row: NextDefinition = {
      ...initial[0]!,
      associations: [
        {
          id: "link",
          source_dialect: "uk",
          source_segments: [{ start: 0, end: 6, surface: "centre" }],
          target: { state: "pending", kind: "word", headword: "centre" }
        }
      ]
    };
    const second = initial[2]!;
    const draft = setup(false, [row, second], 10, canAssociate);
    fireEvent.click(screen.getByRole("button", { name: "美式" }));
    expect(draft()).toEqual([row, second]);
    const add = screen.getByRole("button", { name: "添加释义" });
    if (canAssociate) expect(add).toBeEnabled();
    else expect(add).toBeDisabled();
    const remove = screen.getByRole("button", { name: "删除释义 1" });
    if (canAssociate) expect(remove).toBeEnabled();
    else expect(remove).toBeDisabled();
    choose("释义 1 等级", "C2");
    expect(draft()).toEqual([
      {
        ...row,
        level: "C2",
        locale: canAssociate ? "en" : "en-GB",
        associations: [
          {
            ...row.associations![0],
            source_dialect: canAssociate ? "common" : "uk"
          }
        ]
      },
      { ...second, locale: canAssociate ? "en" : "en-GB" }
    ]);
  }
);

it("删除已填英文释义前预览正文，取消不改动，确认只删除选中行", async () => {
  const draft = setup();
  const remove = screen.getByRole("button", { name: "删除释义 1" });
  fireEvent.click(remove);
  expect(draft()).toEqual(initial);
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("centre");
  expect(dialog).not.toHaveTextContent("middle");
  fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
  expect(draft()).toEqual(initial);
  fireEvent.click(remove);
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "删除释义"
    })
  );
  expect(draft().map((r) => r.id)).toEqual(["zh", "gb2", "us", "hant"]);
});
it("只有语法设置的释义也要确认，纯空白行直接删除", async () => {
  const draft = setup(false, [
    { id: "empty", locale: "zh-Hans", text: "  ", style: "definition" },
    {
      id: "configured",
      locale: "zh-Hans",
      text: "",
      style: "definition",
      grammar_unbound: true
    }
  ]);
  fireEvent.click(screen.getByRole("button", { name: "中文" }));
  fireEvent.click(screen.getByRole("button", { name: "删除释义 1" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "删除释义 1" }));
  expect(draft().map((row) => row.id)).toEqual(["configured"]);
  const modal = await screen.findByRole("dialog");
  expect(modal).toHaveTextContent("设置");
  fireEvent.click(within(modal).getByRole("button", { name: "删除释义" }));
  expect(draft()).toEqual([]);
});
it("旧版富文本的标注也需要确认", async () => {
  const row: NextDefinition = {
    id: "old-annotated",
    locale: "zh-Hans",
    text: "",
    style: "definition",
    content: { version: 1, text: "", spans: [], liaisons: [1] }
  };
  const draft = setup(false, [row]);
  fireEvent.click(screen.getByRole("button", { name: "中文" }));
  fireEvent.click(screen.getByRole("button", { name: "删除释义 1" }));
  expect(draft()).toEqual([row]);
  expect(await screen.findByRole("dialog")).toHaveTextContent("设置");
});
