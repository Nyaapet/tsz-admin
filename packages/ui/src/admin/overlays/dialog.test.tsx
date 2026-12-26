import { StrictMode, useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Drawer, Modal, pendingModalProps } from "./dialog";

it("抽屉在标题旁展示作用范围，完成与关闭共用一次退出回调", () => {
  const close = vi.fn();
  render(
    <Drawer
      open
      title="语法结构"
      titleNote="名词 · 英式英语"
      closeText="完成"
      onClose={close}
    >
      内容
    </Drawer>
  );
  expect(
    screen.getByRole("dialog", { name: "语法结构 名词 · 英式英语" })
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "关闭" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "完成" }));
  expect(close).toHaveBeenCalledOnce();
});

it("自定义操作可接管抽屉退出，取消不会触发完成或底部保存", () => {
  const close = vi.fn();
  const cancel = vi.fn();
  const save = vi.fn();
  render(
    <Drawer
      open
      title="编辑"
      closable={false}
      mask={{ closable: false }}
      onClose={close}
      extra={<button onClick={cancel}>取消</button>}
      footer={<button onClick={save}>保存</button>}
    >
      <input aria-label="名称" />
    </Drawer>
  );
  expect(screen.queryByRole("button", { name: "关闭" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  expect(cancel).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

it.each(["modal", "drawer"] as const)(
  "%s 默认使用中文关闭名称并触发回调",
  (kind) => {
    const close = vi.fn();
    render(
      kind === "modal" ? (
        <Modal open title="详情" onCancel={close}>
          内容
        </Modal>
      ) : (
        <Drawer open title="详情" onClose={close}>
          内容
        </Drawer>
      )
    );
    const button = screen.getByRole("button", { name: "关闭" });
    fireEvent.click(button);
    expect(close).toHaveBeenCalledOnce();
  }
);
it("弹窗保留调用方提供的关闭名称及隐藏关闭按钮设置", () => {
  const view = render(
    <Modal open title="详情" closable={{ "aria-label": "关闭词条详情" }}>
      内容
    </Modal>
  );
  expect(
    screen.getByRole("button", { name: "关闭词条详情" })
  ).toBeInTheDocument();
  view.rerender(
    <Modal open title="详情" closable={false}>
      内容
    </Modal>
  );
  expect(
    screen.queryByRole("button", { name: /关闭/ })
  ).not.toBeInTheDocument();
});

it("提交中同时锁定弹窗的退出方式，恢复后仍由页面决定能否确认", () => {
  const cancel = vi.fn();
  const renderModal = (busy: boolean) => (
    <Modal
      open
      title="修改名称"
      cancelText="返回"
      okText="保存"
      onCancel={cancel}
      okButtonProps={{ disabled: true }}
      {...pendingModalProps(busy)}
    >
      内容
    </Modal>
  );
  const view = render(renderModal(true));
  const back = () => screen.getByRole("button", { name: "返回" });
  expect(back()).toBeDisabled();
  fireEvent.click(back());
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape", keyCode: 27 });
  expect(cancel).not.toHaveBeenCalled();
  view.rerender(renderModal(false));
  expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();
  fireEvent.click(back());
  expect(cancel).toHaveBeenCalledOnce();
});

it("直接卸载嵌套弹层时逐级回焦，不影响原列表的滚动位置", async () => {
  function Example() {
    const [drawer, show] = useState(false);
    const [modal, edit] = useState(false);
    return (
      <>
        <button onClick={() => show(true)}>查看</button>
        {drawer && (
          <Drawer open title="详情">
            <button onClick={() => edit(true)}>修改</button>
            {modal && (
              <Modal open title="确认">
                <button onClick={() => edit(false)}>暂不修改</button>
              </Modal>
            )}
            <button onClick={() => show(false)}>返回列表</button>
          </Drawer>
        )}
      </>
    );
  }
  render(
    <StrictMode>
      <Example />
    </StrictMode>
  );
  const click = (b: HTMLElement) => {
    b.focus();
    fireEvent.click(b);
  };
  const view = screen.getByRole("button", { name: "查看" });
  click(view);
  const change = await screen.findByRole("button", { name: "修改" });
  click(change);
  click(await screen.findByRole("button", { name: "暂不修改" }));
  await waitFor(() => expect(change).toHaveFocus());
  const restore = vi.spyOn(view, "focus");
  click(screen.getByRole("button", { name: "返回列表" }));
  await waitFor(() => expect(view).toHaveFocus());
  expect(restore).toHaveBeenCalledWith({ preventScroll: true });
});

it.each(["指定焦点", "关闭回焦", "无蒙层", "触发器卸载"] as const)(
  "直接卸载时尊重%s",
  async (mode) => {
    const example = (open: boolean, disabled = false) => (
      <>
        {!disabled && <button>入口</button>}
        <button>目标</button>
        {open && (
          <Modal
            open
            mask={mode !== "无蒙层"}
            focusTriggerAfterClose={mode !== "关闭回焦"}
            title="详情"
          >
            <button>面板内</button>
          </Modal>
        )}
      </>
    );
    const v = render(example(false));
    const opener = screen.getByText("入口");
    opener.focus();
    const restore = vi.spyOn(opener, "focus");
    v.rerender(example(true));
    screen.getByText("面板内").focus();
    v.rerender(example(false, mode === "触发器卸载"));
    if (mode === "指定焦点") screen.getByText("目标").focus();
    await Promise.resolve();
    expect(restore).not.toHaveBeenCalled();
  }
);
