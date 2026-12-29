import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FloatingPanel, ProgressChecklist } from "./index";
it("完成清单分项独立展开，收起时保留编辑内容", () => {
  render(
    <ProgressChecklist
      items={[
        { key: "a", label: "草稿", details: <input aria-label="标题" /> },
        { key: "b", label: "审核", completed: true, details: "已核对" }
      ]}
    />
  );
  fireEvent.click(screen.getByText("草稿"));
  fireEvent.change(screen.getByLabelText("标题"), {
    target: { value: "保留" }
  });
  fireEvent.click(screen.getByText("审核"));
  fireEvent.click(screen.getByText("草稿"));
  expect(screen.getByText("已核对")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByText("草稿"));
  expect(screen.getByLabelText("标题")).toHaveValue("保留");
});
it("浮窗可用键盘移动、折叠保留输入、Esc 关闭", () => {
  const close = vi.fn();
  render(
    <FloatingPanel title="检查" onClose={close}>
      <input aria-label="备注" />
    </FloatingPanel>
  );
  const dialog = screen.getByRole("dialog", { name: "检查" });
  const handle = screen.getByRole("button", { name: "拖动检查" });
  const initial = parseFloat(dialog.style.left);
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  expect(parseFloat(dialog.style.left)).toBe(initial + 8);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "保留" } });
  fireEvent.click(screen.getByRole("button", { name: "收起" }));
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "展开" }));
  expect(screen.getByRole("textbox")).toHaveValue("保留");
  fireEvent.keyDown(handle, { key: "Escape" });
  expect(close).toHaveBeenCalledOnce();
});

it("浮窗滚动后收起再展开保留位置，并标记滚动边界", () => {
  render(
    <FloatingPanel title="滚动" onClose={vi.fn()}>
      <div>长内容</div>
    </FloatingPanel>
  );
  const body = document.querySelector<HTMLElement>(".v3-content-window-body")!;
  Object.defineProperties(body, {
    clientHeight: { configurable: true, value: 300 },
    scrollHeight: { configurable: true, value: 900 },
    scrollTop: { configurable: true, writable: true, value: 120 }
  });
  fireEvent.scroll(body);
  expect(body.dataset.scrollState).toBe("middle");

  fireEvent.click(screen.getByRole("button", { name: "收起" }));
  fireEvent.click(screen.getByRole("button", { name: "展开" }));
  expect(body.scrollTop).toBe(120);

  body.scrollTop = 600;
  fireEvent.scroll(body);
  expect(body.dataset.scrollState).toBe("bottom");
});
it("清单无明细时不伪装为可展开按钮，数字零可作为明细", () => {
  render(
    <ProgressChecklist
      items={[
        { key: "constructor", label: "无明细" },
        { key: "zero", label: "统计", details: 0 }
      ]}
    />
  );
  expect(screen.queryByRole("button", { name: "无明细" })).toBeNull();
  expect(screen.queryByText("0")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "统计" }));
  expect(screen.getByText("0")).toBeVisible();
});
it("无底栏浮窗向上移动后仍可拖动标题栏", () => {
  const rect = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockReturnValue(new DOMRect(0, 0, 350, 300));
  try {
    render(
      <FloatingPanel title="笔记" onClose={vi.fn()}>
        内容
      </FloatingPanel>
    );
    const handle = screen.getByRole("button", { name: "拖动笔记" });
    for (let i = 0; i < 23; i++)
      fireEvent.keyDown(handle, { key: "ArrowUp", shiftKey: true });
    expect(
      parseFloat(screen.getByRole("dialog").style.top)
    ).toBeGreaterThanOrEqual(0);
  } finally {
    rect.mockRestore();
  }
});
