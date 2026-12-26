import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AdminControls } from "../context";
import {
  SortableTableRow,
  SortableTabs,
  SortableDirectory,
  useSortableRows
} from "./index";

const items = [
  { key: "a", label: "甲" },
  { key: "b", label: "乙" }
];

function dragData() {
  const store = new Map<string, string>();
  return {
    get types() {
      return [...store.keys()];
    },
    setData: (key: string, value: string) => store.set(key, value),
    getData: (key: string) => store.get(key) ?? ""
  };
}

it("简化排序标签继承父级禁用，恢复后可以继续键盘排序", () => {
  const onReorder = vi.fn();
  const content = (disabled: boolean) => (
    <AdminControls componentDisabled={disabled}>
      <SortableTabs items={items} onReorder={onReorder} />
    </AdminControls>
  );
  const view = render(content(true));
  const grip = () => screen.getByRole("button", { name: "拖动甲" });
  const dataTransfer = dragData();
  fireEvent.keyDown(grip(), { key: "ArrowDown" });
  fireEvent.dragStart(grip(), { dataTransfer });
  expect(onReorder).not.toHaveBeenCalled();
  expect(dataTransfer.types).toEqual([]);
  expect(grip()).toBeDisabled();
  expect(grip()).toHaveProperty("draggable", false);

  view.rerender(content(false));
  fireEvent.keyDown(grip(), { key: "ArrowDown" });
  expect(onReorder).toHaveBeenCalledExactlyOnceWith([items[1], items[0]]);
});

it.each(["标签", "表格"])(
  "%s 在拖动中禁用时拒绝落点，即使排序控制器在禁用区外创建",
  (kind) => {
    const onChange = vi.fn();
    function Example({ disabled }: { disabled: boolean }) {
      const sorting = useSortableRows({
        items,
        scopeId: "scope",
        dragType: "application/x-sort",
        onChange
      });
      return (
        <AdminControls componentDisabled={disabled}>
          {kind === "标签" ? (
            <SortableTabs items={items} sorting={sorting} />
          ) : (
            <table>
              <tbody>
                {items.map((item, index) => (
                  <SortableTableRow
                    key={item.key}
                    index={index}
                    sorting={sorting}
                    label={"拖动" + item.label}
                  >
                    <td>{item.label}</td>
                  </SortableTableRow>
                ))}
              </tbody>
            </table>
          )}
        </AdminControls>
      );
    }
    const view = render(<Example disabled={false} />);
    const dataTransfer = dragData();
    const grip = () => screen.getByRole("button", { name: "拖动甲" });
    fireEvent.dragStart(grip(), { dataTransfer });
    expect(dataTransfer.types).toContain("application/x-sort");
    view.rerender(<Example disabled />);
    const target = screen.getByText("乙");
    const ignored = fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    fireEvent.keyDown(grip(), { key: "ArrowDown" });
    expect(onChange).not.toHaveBeenCalled();
    expect(ignored).toBe(true);
    expect(grip()).toBeDisabled();
    expect(grip()).toHaveProperty("draggable", false);
  }
);

it("父级禁用时不显示可拖动目录手柄", () => {
  render(
    <AdminControls componentDisabled>
      <SortableDirectory
        items={[
          { id: "1", title: "一" },
          { id: "2", title: "二" }
        ]}
        describe={(row) => row}
        title="目录"
        onSelect={vi.fn()}
        onOrder={vi.fn()}
      />
    </AdminControls>
  );
  expect(screen.queryByRole("button", { name: "拖动第 1 项" })).toBeNull();
});

it("拖动途中外部调整了标签顺序时，旧落点不会移动另一标签", () => {
  const onReorder = vi.fn();
  const next = [...items, { key: "c", label: "丙" }];
  const view = render(<SortableTabs items={next} onReorder={onReorder} />);
  const dataTransfer = dragData();
  fireEvent.dragStart(screen.getByRole("button", { name: "拖动乙" }), {
    dataTransfer
  });
  expect(dataTransfer.types).toContain("application/x-tsz-tab");
  view.rerender(
    <SortableTabs
      items={[next[1]!, next[0]!, next[2]!]}
      onReorder={onReorder}
    />
  );
  fireEvent.drop(screen.getByText("丙"), { dataTransfer });
  expect(onReorder).not.toHaveBeenCalled();
});

it("外部排序控制器区分顺序变化和同一条目的内容更新", () => {
  const onChange = vi.fn();
  function Example({ rows }: { rows: typeof items }) {
    const sorting = useSortableRows({
      items: rows,
      getKey: (row) => row.key,
      onChange,
      scopeId: "entries",
      dragType: "application/x-sort"
    });
    return <SortableTabs items={rows} sorting={sorting} />;
  }
  const view = render(<Example rows={items} />);
  const drag = () => {
    const dataTransfer = dragData();
    fireEvent.dragStart(screen.getByRole("button", { name: "拖动甲" }), {
      dataTransfer
    });
    return dataTransfer;
  };
  const old = drag();
  view.rerender(<Example rows={[...items].reverse()} />);
  fireEvent.drop(screen.getByText("乙"), { dataTransfer: old });
  expect(onChange).not.toHaveBeenCalled();
  const current = drag();
  const updated = [{ key: "b", label: "乙已更新" }, items[0]!];
  view.rerender(<Example rows={updated} />);
  fireEvent.drop(screen.getByText("乙已更新"), { dataTransfer: current });
  expect(onChange).toHaveBeenCalledExactlyOnceWith([updated[1], updated[0]]);
});
