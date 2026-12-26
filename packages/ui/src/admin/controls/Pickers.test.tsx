import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { AdminControls } from "../context";
import { CheckList, CheckListPicker, ChoiceBar } from "./Pickers";

const options = [
  { value: 1, label: "设计" },
  { value: 2, label: "研发" }
];

it("复选弹层按受控值显示标签、半选和全选，清空后显示占位内容", async () => {
  function Example() {
    const [value, setValue] = useState([2]);
    return (
      <CheckListPicker
        label="团队"
        options={options}
        value={value}
        onChange={setValue}
      />
    );
  }
  render(<Example />);
  const trigger = screen.getByRole("button", { name: "团队" });
  expect(trigger).toHaveAccessibleDescription("研发");
  fireEvent.click(trigger);
  const all = await screen.findByRole("checkbox", { name: "团队 全选" });
  expect(all).toBePartiallyChecked();
  fireEvent.click(all);
  expect(all).toBeChecked();
  expect(trigger).toHaveAccessibleDescription("设计, 研发");
  fireEvent.click(screen.getByRole("checkbox", { name: "设计" }));
  expect(all).toBePartiallyChecked();
  expect(trigger).toHaveAccessibleDescription("研发");
  fireEvent.click(screen.getByRole("checkbox", { name: "研发" }));
  expect(all).not.toBeChecked();
  expect(trigger).toHaveTextContent("未选择");
  fireEvent.click(screen.getByRole("button", { name: "完成" }));
  expect(trigger).toHaveAttribute("aria-expanded", "false");
});

it("选项缺失时保留原有值并锁定选择，避免覆盖不可用项", () => {
  const onChange = vi.fn();
  render(
    <CheckListPicker
      label="范围"
      options={options}
      value={[1, 3]}
      onChange={onChange}
      unavailableText="已下线"
    />
  );
  const trigger = screen.getByRole("button", { name: "范围" });
  expect(trigger).toHaveAccessibleDescription("设计, 已下线");
  expect(trigger).toBeDisabled();
  fireEvent.click(trigger);
  expect(onChange).not.toHaveBeenCalled();
});

it("计数按钮保留零值和原始选项类型，禁用项不会触发回调", () => {
  const onChange = vi.fn();
  render(
    <ChoiceBar
      label="分类"
      value={0}
      onChange={onChange}
      options={[
        { value: 0, label: "全部" },
        { value: 1, label: "待办", count: 2 },
        { value: 2, label: "归档", count: 0, disabled: true }
      ]}
    />
  );
  expect(
    screen.getByRole("button", { name: "全部", pressed: true })
  ).toBeEnabled();
  fireEvent.click(
    screen.getByRole("button", { name: "归档 · 0", pressed: false })
  );
  fireEvent.click(
    screen.getByRole("button", { name: "待办 · 2", pressed: false })
  );
  expect(onChange).toHaveBeenCalledExactlyOnceWith(1);
});

it("复选弹层和计数按钮都遵守父级禁用态", () => {
  render(
    <AdminControls componentDisabled>
      <ChoiceBar label="类型" options={options} value={1} onChange={vi.fn()} />
      <CheckListPicker
        label="团队"
        options={options}
        value={[]}
        onChange={vi.fn()}
      />
    </AdminControls>
  );
  expect(screen.getByRole("button", { name: "设计" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "团队" })).toBeDisabled();
});
it("全选只更新当前选项，不丢失其他来源或已下线的选中值", () => {
  const update = vi.fn();
  const example = (value: string[]) => (
    <CheckList
      label="语域"
      options={[{ value: "a", label: "常用" }]}
      value={value}
      onChange={update}
    />
  );
  const { rerender } = render(example(["other"]));
  const toggle = screen.getByRole("checkbox", { name: "全选" });
  expect(toggle).not.toBePartiallyChecked();
  fireEvent.click(toggle);
  expect(update).toHaveBeenLastCalledWith(["other", "a"]);
  rerender(example(["other", "a"]));
  fireEvent.click(toggle);
  expect(update).toHaveBeenLastCalledWith(["other"]);
});

it("复选面板在目录短暂不可用后保持关闭，保留原有选择", async () => {
  const onChange = vi.fn();
  const content = (available: boolean) => (
    <CheckListPicker
      label="范围"
      options={available ? options : []}
      value={[1]}
      onChange={onChange}
    />
  );
  const view = render(content(true));
  const trigger = screen.getByRole("button", { name: "范围" });
  fireEvent.click(trigger);
  expect(await screen.findByRole("checkbox", { name: "设计" })).toBeChecked();
  view.rerender(content(false));
  expect(trigger).toBeDisabled();
  view.rerender(content(true));
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(trigger).toHaveAccessibleDescription("设计");
  expect(onChange).not.toHaveBeenCalled();
});
