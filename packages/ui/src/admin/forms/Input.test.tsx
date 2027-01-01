import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { RefObject } from "react";
import { readFileSync } from "node:fs";
import { AdminControls } from "../context";
import { Input, InputNumber } from "./Input";

it("后台输入框只用表单控件的圆角和高度，避免词库加载的胶囊样式覆盖", () => {
  render(
    <>
      <Input type="search" aria-label="词条" className="tsz-words" />
      <Input type="search" aria-label="词义" />
      <InputNumber aria-label="数量" />
    </>
  );

  expect(screen.getByLabelText("词条")).toHaveClass("tsz-words");
  for (const label of ["词条", "词义", "数量"]) {
    const field = screen.getByLabelText(label);
    expect(field).toHaveClass("ui-input");
    expect(field).not.toHaveClass("rounded-full");
    expect(field).not.toHaveClass("min-h-12");
  }
});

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

it("只读和继承禁用的输入不能通过清除按钮改值", () => {
  const fields = (disabled: boolean, readOnly: boolean) => (
    <AdminControls componentDisabled={disabled}>
      <Input allowClear defaultValue="词条" readOnly={readOnly} />
      <Input.TextArea allowClear defaultValue="说明" readOnly={readOnly} />
    </AdminControls>
  );
  const clearButtons = () => screen.queryAllByRole("button", { name: "清除" });
  const { rerender } = render(fields(false, false));
  expect(clearButtons()).toHaveLength(2);
  rerender(fields(true, false));
  expect(clearButtons()).toHaveLength(0);
  rerender(fields(false, true));
  expect(clearButtons()).toHaveLength(0);
});

it("只启用字数统计时不提供清除按钮", () => {
  render(<Input.TextArea showCount defaultValue="说明" />);
  expect(screen.queryByRole("button", { name: "清除" })).toBeNull();
});

it("搜索框只在启用自定义清除按钮时隐藏原生清除入口", () => {
  const onSearch = vi.fn();
  const { rerender } = render(<Input.Search defaultValue="词条" />);
  expect(screen.getByRole("searchbox")).not.toHaveAttribute(
    "data-ui-clearable"
  );
  rerender(<Input.Search defaultValue="词条" allowClear onSearch={onSearch} />);
  const input = screen.getByRole("searchbox");
  expect(input).toHaveAttribute("data-ui-clearable");
  fireEvent.click(screen.getByRole("button", { name: "清除" }));
  expect(input).toHaveValue("");
  expect(onSearch).toHaveBeenCalledExactlyOnceWith("");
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

it("密码输入框的自动填充样式绑定共享控件类名", () => {
  render(<Input.Password aria-label="密码" />);
  const input = screen.getByLabelText("密码");
  const formsCss = readFileSync(
    process.cwd().endsWith("/packages/ui")
      ? "src/admin/forms/forms.css"
      : "packages/ui/src/admin/forms/forms.css",
    "utf8"
  );
  const tokensCss = readFileSync(
    process.cwd().endsWith("/packages/ui")
      ? "src/admin/tokens.css"
      : "packages/ui/src/admin/tokens.css",
    "utf8"
  );

  expect(input).toHaveClass("ui-input");
  expect(input.closest(".ui-input-affix-wrapper")).not.toBeNull();
  expect(formsCss).toContain(".ui-input:-webkit-autofill");
  expect(formsCss).toContain(".ui-input:autofill");
  expect(formsCss).toContain("-webkit-box-shadow: var(--ui-shadow-autofill);");
  expect(formsCss).toContain("box-shadow: var(--ui-shadow-autofill);");
  expect(formsCss).toContain("box-shadow: var(--ui-shadow-autofill-focus);");
  expect(formsCss).toContain(
    ".ui-input-affix-wrapper > .ui-input:-webkit-autofill:focus"
  );
  expect(formsCss).toContain(
    "-webkit-text-fill-color: var(--ui-color-text-disabled);"
  );
  expect(formsCss).toContain("box-shadow: var(--ui-shadow-autofill-disabled);");
  expect(tokensCss).toMatch(
    /--ui-shadow-autofill-disabled:\s*0 0 0 1000px\s+var\(--ui-color-bg-disabled\)\s+inset;/
  );
  expect(tokensCss).toMatch(
    /--ui-shadow-autofill-focus:\s*var\(--ui-shadow-autofill\),\s*var\(--ui-shadow-focus\);/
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

it("搜索框切换前缀和附加内容后仍提交当前输入值", () => {
  const onSearch = vi.fn();
  const props = { "aria-label": "关键词", onSearch };
  const { rerender } = render(<Input.Search {...props} />);
  const input = () => screen.getByRole("searchbox", { name: "关键词" });
  fireEvent.change(input(), { target: { value: "旧词" } });

  rerender(<Input.Search {...props} prefix="词条" />);
  fireEvent.change(input(), { target: { value: "新词" } });
  fireEvent.keyDown(input(), { key: "Enter" });
  expect(onSearch).toHaveBeenLastCalledWith("新词");

  rerender(<Input.Search {...props} prefix="词条" addonAfter="英文" />);
  fireEvent.change(input(), { target: { value: "word" } });
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));
  expect(onSearch).toHaveBeenLastCalledWith("word");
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
