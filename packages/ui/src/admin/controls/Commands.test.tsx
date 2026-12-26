import { fireEvent, render, screen } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { useCommandList } from "./Commands";
it("候选项循环移焦，遵守输入法组合和 Shift+Tab，Enter 选择、Esc 关闭", () => {
  const pick = vi.fn(),
    close = vi.fn();
  function Example() {
    const menu = useCommandList({
      label: "命令",
      open: true,
      items: [
        { value: "a", label: "复制" },
        { value: "b", label: "归档" }
      ],
      onSelect: pick,
      onClose: close
    });
    return (
      <>
        <input aria-label="输入" {...menu.controls} onKeyDown={menu.keyDown} />
        {menu.list}
      </>
    );
  }
  render(<Example />);
  const input = screen.getByLabelText("输入");
  expect(screen.getByRole("option", { name: "复制" })).toHaveAttribute(
    "tabindex",
    "-1"
  );
  fireEvent.keyDown(input, { key: "ArrowUp" });
  expect(screen.getByRole("option", { name: "归档" })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  fireEvent.keyDown(input, { key: "Tab", shiftKey: true });
  expect(pick).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(pick).toHaveBeenCalledWith("b");
  fireEvent.keyDown(input, { key: "Escape" });
  expect(close).toHaveBeenCalledOnce();
});
