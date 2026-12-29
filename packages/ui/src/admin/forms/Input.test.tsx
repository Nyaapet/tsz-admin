import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { RefObject } from "react";
import { Input, InputNumber } from "./Input";

it("用 shadcn 输入框保留清空行为并返回焦点", () => {
  const onChange = vi.fn();
  const onClear = vi.fn();
  render(
    <Input
      aria-label="名称"
      allowClear
      value="初始值"
      onChange={onChange}
      onClear={onClear}
    />
  );

  fireEvent.click(screen.getByRole("button", { name: "清除" }));

  expect(onChange).toHaveBeenCalledWith(
    expect.objectContaining({ target: expect.objectContaining({ value: "" }) })
  );
  expect(onClear).toHaveBeenCalledOnce();
  expect(screen.getByLabelText("名称")).toHaveFocus();
});

it("密码显隐保留可访问名称和输入类型", () => {
  render(<Input.Password aria-label="密码" defaultValue="secret" />);
  const input = screen.getByLabelText("密码");

  expect(input).toHaveAttribute("type", "password");
  fireEvent.click(screen.getByRole("button", { name: "显示密码" }));
  expect(input).toHaveAttribute("type", "text");
  expect(screen.getByRole("button", { name: "隐藏密码" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
});

it("搜索输入支持回车和搜索按钮", () => {
  const onSearch = vi.fn();
  render(
    <Input.Search aria-label="搜索" defaultValue="关键词" onSearch={onSearch} />
  );
  const input = screen.getByLabelText("搜索");

  fireEvent.keyDown(input, {
    key: "Enter",
    nativeEvent: { isComposing: false }
  });
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));

  expect(onSearch).toHaveBeenNthCalledWith(1, "关键词");
  expect(onSearch).toHaveBeenNthCalledWith(2, "关键词");
});

it("文本域 ref 保留 focus 和 resizableTextArea 兼容入口", () => {
  const ref = { current: null } as RefObject<
    import("./Input").TextAreaRef | null
  >;
  render(<Input.TextArea ref={ref} aria-label="说明" defaultValue="内容" />);

  expect(ref.current?.resizableTextArea.textArea).toBe(
    screen.getByLabelText("说明")
  );
  ref.current?.focus();
  expect(screen.getByLabelText("说明")).toHaveFocus();
});

it("数字输入支持范围、精度和键盘步进", () => {
  const onChange = vi.fn();
  render(
    <InputNumber
      aria-label="提醒间隔"
      min={5}
      max={60}
      step={5}
      precision={0}
      defaultValue={15}
      onChange={onChange}
    />
  );

  fireEvent.keyDown(screen.getByRole("spinbutton", { name: "提醒间隔" }), {
    key: "ArrowUp"
  });

  expect(onChange).toHaveBeenCalledWith(20);
});

it("文本域超过 autoSize 最大行数后允许内部滚动", () => {
  const { rerender } = render(
    <Input.TextArea autoSize={{ minRows: 2, maxRows: 2 }} value="一行" />
  );
  const textarea = screen.getByRole("textbox");
  Object.defineProperty(textarea, "scrollHeight", {
    configurable: true,
    value: 200
  });

  rerender(
    <Input.TextArea
      autoSize={{ minRows: 2, maxRows: 2 }}
      value={"第一行\n第二行\n第三行\n第四行"}
    />
  );

  expect(textarea).toHaveStyle({ overflowY: "auto" });
});

it("数字输入保留小数编辑中间态", () => {
  render(<InputNumber precision={2} defaultValue={1} aria-label="比例" />);
  const input = screen.getByRole("spinbutton", { name: "比例" });

  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "1." } });

  expect(input).toHaveValue("1.");
});
