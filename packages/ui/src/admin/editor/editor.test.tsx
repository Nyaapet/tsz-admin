import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import {
  SortableDirectory,
  SearchFilters,
  EditorGroup,
  ReviewFilters,
  EditorLayout,
  EditorActions,
  EditorSteps,
  EditorSection,
  SortableTabs,
  useSortableRows,
  ComparisonReader,
  ReviewDirectory
} from "./index";

it("步骤栏只对可达的其他步骤发出切换", () => {
  const change = vi.fn();
  render(
    <EditorSteps
      label="流程"
      current="edit"
      completedLabel="完成"
      items={[
        { key: "start", title: "开始", completed: true },
        { key: "edit", title: "编辑" },
        { key: "finish", title: "发布", disabled: true }
      ]}
      onChange={change}
    />
  );
  fireEvent.click(screen.getByText("编辑"));
  fireEvent.click(screen.getByRole("button", { name: "发布" }));
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("开始"));
  expect(change).toHaveBeenCalledExactlyOnceWith("start");
});
it("折叠时保留未提交输入，键盘与按钮都可以切换", () => {
  function Example() {
    const [closed, set] = useState(false);
    return (
      <EditorSection
        label="内容"
        count={1}
        unit="项"
        collapsed={closed}
        onToggle={() => set(!closed)}
      >
        <input aria-label="标题" />
      </EditorSection>
    );
  }
  render(<Example />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "草稿" } });
  fireEvent.keyDown(screen.getByText("内容").closest('[role="button"]')!, {
    key: "Enter"
  });
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByText("展开"));
  expect(screen.getByRole("textbox")).toHaveValue("草稿");
});
it("排序手柄的方向键只改变顺序，不切换标签", () => {
  const change = vi.fn(),
    order = vi.fn();
  function Example() {
    const items = ["一", "二"].map((key) => ({
      key,
      label: key,
      children: key + "内容"
    }));
    const sorting = useSortableRows({
      items,
      scopeId: "test",
      dragType: "application/x-sort",
      onChange: (next) => order(next.map((t) => t.key))
    });
    return (
      <SortableTabs
        items={items}
        activeKey="一"
        sorting={sorting}
        onChange={change}
      />
    );
  }
  render(<Example />);
  fireEvent.keyDown(screen.getByRole("button", { name: "拖动一" }), {
    key: "ArrowDown"
  });
  expect(order).toHaveBeenCalledWith(["二", "一"]);
  expect(change).not.toHaveBeenCalled();
});
it("对照时保留选中项，返回后方向键仍循环切换", () => {
  render(
    <ComparisonReader
      title="记录"
      items={["甲", "乙"].map((id) => ({
        id,
        title: id,
        excerpt: id + "摘要",
        detail: id + "详情"
      }))}
      comparison="临时内容"
    />
  );
  fireEvent.keyDown(screen.getByRole("tab", { name: /甲/ }), {
    key: "ArrowUp"
  });
  expect(screen.getByRole("tabpanel")).toHaveTextContent("乙详情");
  fireEvent.click(screen.getByText("对照"));
  expect(screen.getByText("临时内容")).toBeVisible();
  fireEvent.click(screen.getByText("返回列表"));
  expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("乙");
});
it("核对目录空结果禁用翻页，恢复后按条目 id 选择", () => {
  const choose = vi.fn();
  const props = {
    title: "目录",
    total: 8,
    search: "",
    onSearch: vi.fn(),
    onSelect: choose,
    activeId: "a"
  };
  const view = render(<ReviewDirectory {...props} items={[]} />);
  expect(screen.getByText("下一项").closest("button")).toBeDisabled();
  view.rerender(
    <ReviewDirectory
      {...props}
      items={[
        { id: "a", index: 1, title: "甲" },
        { id: "b", index: 5, title: "乙" }
      ]}
    />
  );
  fireEvent.click(screen.getByText("下一项"));
  expect(choose).toHaveBeenCalledWith("b");
});

it("目录排序可撤销，撤销保留后来修改的内容，筛选中不允许排序", () => {
  function Example() {
    const [items, setItems] = useState(
      Array.from("一二三四五六七八", (id, index) => ({
        id,
        title: id,
        index: index + 1
      }))
    );
    return (
      <>
        <SortableDirectory
          title="章节"
          items={items}
          describe={(row) => row}
          onSelect={() => {}}
          onOrder={setItems}
        />
        <button
          onClick={() =>
            setItems((old) =>
              old.map((row) =>
                row.id === "一" ? { ...row, title: "新标题" } : row
              )
            )
          }
        >
          改名
        </button>
      </>
    );
  }
  render(<Example />);
  const handle = screen.getByRole("button", { name: "拖动第 1 项" });
  for (const key of ["Enter", "ArrowDown", "Enter"])
    fireEvent.keyDown(handle, { key });
  expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("二");
  fireEvent.click(screen.getByText("改名"));
  fireEvent.click(screen.getByRole("button", { name: "撤销排序" }));
  expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("新标题");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "新" } });
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: /拖动第/ })).toBeNull();
});
it("常显筛选按原顺序保留字段，操作区仍由外层表单控制", () => {
  const submit = vi.fn();
  render(
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit(new FormData(event.currentTarget).get("keyword"));
      }}
    >
      <SearchFilters
        layout="wrap"
        actions={<button type="submit">查询</button>}
      >
        <input name="keyword" aria-label="关键词" />
        <select aria-label="范围">
          <option>全部</option>
        </select>
      </SearchFilters>
    </form>
  );
  expect(screen.getAllByRole("button")).toHaveLength(1);
  fireEvent.change(screen.getByRole("textbox", { name: "关键词" }), {
    target: { value: "draft" }
  });
  fireEvent.click(screen.getByRole("button", { name: "查询" }));
  expect(submit).toHaveBeenCalledExactlyOnceWith("draft");
});
it("高级筛选收起后保留输入，切换不触发表单提交", () => {
  const submit = vi.fn();
  function Example() {
    const [expanded, set] = useState(false);
    return (
      <form onSubmit={submit}>
        <SearchFilters
          expanded={expanded}
          onToggle={() => set(!expanded)}
          advanced={<input aria-label="高级" />}
        >
          条件
        </SearchFilters>
      </form>
    );
  }
  render(<Example />);
  fireEvent.click(screen.getByText("更多筛选"));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "待核对" }
  });
  fireEvent.click(screen.getByText("收起筛选"));
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByText("更多筛选"));
  expect(screen.getByRole("textbox")).toHaveValue("待核对");
  expect(submit).not.toHaveBeenCalled();
});

it("分组折叠时卸载明细，核对筛选仍可切换", () => {
  function Example() {
    const [closed, set] = useState(false);
    return (
      <>
        <EditorGroup
          title="分组"
          collapsed={closed}
          onToggle={() => set(!closed)}
        >
          {() => <input aria-label="分组明细" />}
        </EditorGroup>
        <ReviewFilters
          title="核对"
          collapsed={closed}
          onToggle={() => set(!closed)}
          filters={<button onClick={() => set(false)}>切换范围</button>}
        >
          示例
        </ReviewFilters>
      </>
    );
  }
  render(<Example />);
  fireEvent.click(screen.getByText("收起"));
  expect(screen.queryByLabelText("分组明细")).toBeNull();
  expect(screen.queryByText("示例")).toBeNull();
  fireEvent.click(screen.getByText("切换范围"));
  expect(screen.getByLabelText("分组明细")).toBeVisible();
  expect(screen.getByText("示例")).toBeVisible();
});
it("独立工作区在表单末尾为吸底栏预留实测高度", () => {
  const rect = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("word-step-actions")
        ? new DOMRect(0, 410, 740, 82)
        : new DOMRect(0, 0, 740, 492);
    });
  try {
    const { unmount } = render(
      <EditorLayout heading="编辑" steps={null}>
        <input aria-label="最后一项" />
        <EditorActions>保存</EditorActions>
      </EditorLayout>
    );
    const main = screen.getByRole("main");
    expect(main.lastElementChild).toHaveStyle({ height: "82px" });
    expect(main.contains(screen.getByText("保存"))).toBe(false);
    expect(main.closest(".word-creation-page")).toBeNull();
    unmount();
  } finally {
    rect.mockRestore();
  }
});

it("排序标签只传列表与 onReorder 即可使用，保留调用方的自定义字段", () => {
  const items = [
    { key: "enabled", label: "开启", code: 12 },
    { key: "paused", label: "暂停", code: 37 }
  ];
  const changed = vi.fn();
  render(
    <SortableTabs
      items={items}
      onReorder={(rows) => changed(rows.map((row) => row.code))}
    />
  );
  fireEvent.keyDown(screen.getByRole("button", { name: "拖动开启" }), {
    key: "ArrowDown"
  });
  expect(changed).toHaveBeenCalledExactlyOnceWith([37, 12]);
});

it("分区标题与操作区独立，操作其他按钮不触发折叠", () => {
  const toggle = vi.fn(),
    act = vi.fn();
  render(
    <EditorSection
      label="内容"
      count={1}
      unit="条"
      collapsed={false}
      onToggle={toggle}
      extra={<button onClick={act}>复制</button>}
    >
      正文
    </EditorSection>
  );
  const title = screen.getByRole("button", { name: "内容" });
  fireEvent.click(screen.getByRole("button", { name: "复制" }));
  expect(act).toHaveBeenCalledOnce();
  expect(toggle).not.toHaveBeenCalled();
  expect(title.querySelector("button")).toBeNull();
  fireEvent.keyDown(title, { key: "Enter" });
  expect(toggle).toHaveBeenCalledOnce();
});

it("通用编辑器吸底操作只覆盖正文，侧栏不需要业务类名", () => {
  const rect = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute("data-editor-content")
        ? new DOMRect(251, 0, 530, 500)
        : new DOMRect(20, 0, 761, 500);
    });
  try {
    render(
      <EditorLayout heading="编辑" steps={null} sidebar={<aside>目录</aside>}>
        <EditorActions>保存修改</EditorActions>
      </EditorLayout>
    );
    expect(
      screen.getByText("保存修改").closest(".v3-step-actions")
    ).toHaveStyle({ left: "251px", width: "530px" });
  } finally {
    rect.mockRestore();
  }
});
