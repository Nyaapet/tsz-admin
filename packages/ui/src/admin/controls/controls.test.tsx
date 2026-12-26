import { PageHeader } from "../display";
import userEvent from "@testing-library/user-event";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useState } from "react";
import {
  FilterChip,
  RemovableTag,
  ItemPager,
  NavItem,
  StepNav,
  UndoRedo,
  DisclosureButton,
  DisclosurePanel,
  ResultGrid,
  SettingRow,
  SplitPane
} from "./index";
import { Segmented } from "../forms";
import { AdminControls } from "../context";

it("筛选开关与移除标签独立发出事件，不提交外围表单", () => {
  const toggle = vi.fn(),
    remove = vi.fn(),
    submit = vi.fn();
  render(
    <form onSubmit={submit}>
      <FilterChip pressed onPressedChange={toggle}>
        关注
      </FilterChip>
      <RemovableTag label="设计" onRemove={remove} />
      <AdminControls componentDisabled>
        <RemovableTag label="只读" onRemove={remove} />
      </AdminControls>
    </form>
  );
  fireEvent.click(screen.getByRole("button", { name: "关注", pressed: true }));
  expect(toggle).toHaveBeenCalledWith(false);
  fireEvent.click(screen.getByRole("button", { name: "移除设计" }));
  fireEvent.click(screen.getByRole("button", { name: "移除只读" }));
  expect(remove).toHaveBeenCalledTimes(1);
  expect(submit).not.toHaveBeenCalled();
});
it("单选分段切换保留原始值类型并跳过禁用项", () => {
  const change = vi.fn();
  render(
    <Segmented<number>
      variant="surface"
      options={[1, { label: "禁用", value: 2, disabled: true }, 3]}
      defaultValue={1}
      onChange={change}
    />
  );
  fireEvent.click(screen.getByRole("radio", { name: "禁用" }));
  fireEvent.click(screen.getByRole("radio", { name: "3" }));
  expect(change).toHaveBeenCalledExactlyOnceWith(3);
});
it("翻页支持循环、边界禁用和筛选后没有当前项", () => {
  const change = vi.fn();
  const view = render(<ItemPager current={1} total={4} onChange={change} />);
  expect(screen.getByRole("button", { name: "上一项" })).toBeDisabled();
  fireEvent.click(screen.getByText("下一项"));
  expect(change).toHaveBeenCalledWith(2);
  view.rerender(
    <ItemPager current={1} total={4} compact loop onChange={change} />
  );
  fireEvent.click(screen.getByRole("button", { name: "上一项" }));
  expect(change).toHaveBeenLastCalledWith(4);
  view.rerender(<ItemPager current={0} total={0} loop onChange={change} />);
  expect(screen.getByRole("button", { name: "下一项" })).toBeDisabled();
});
it("目录项可以单独选择，不依赖固定列表数据", () => {
  const pick = vi.fn();
  render(
    <SplitPane
      aside={
        <NavItem
          title="个人信息"
          description="账户设置"
          active
          onClick={pick}
        />
      }
    >
      内容
    </SplitPane>
  );
  fireEvent.click(
    screen.getByRole("button", { name: /个人信息/, current: "location" })
  );
  expect(pick).toHaveBeenCalledOnce();
});
it("折叠按钮和面板分开放置，隐藏不丢失内容", () => {
  function Example() {
    const [show, set] = useState(true);
    return (
      <>
        <DisclosureButton
          controls="more"
          expanded={show}
          onExpandedChange={set}
        />
        <DisclosurePanel id="more" open={show}>
          <input aria-label="备注" />
        </DisclosurePanel>
      </>
    );
  }
  render(<Example />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "样例" } });
  fireEvent.click(screen.getByText("收起"));
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByText("展开"));
  expect(screen.getByRole("textbox")).toHaveValue("样例");
});
it("表格按调用方提供的列与行标识渲染，可嵌入独立操作", () => {
  const click = vi.fn();
  render(
    <ResultGrid
      aria-label="成员"
      rows={[{ uid: 42, name: "陈晨" }]}
      rowKey={(item) => item.uid}
      columns={[
        { key: "name", title: "姓名", render: (item) => item.name },
        {
          key: "action",
          title: "操作",
          render: (item) => (
            <button onClick={() => click(item.uid)}>查看</button>
          )
        }
      ]}
    />
  );
  const table = screen.getByRole("table", { name: "成员" });
  expect(within(table).getAllByRole("columnheader")).toHaveLength(2);
  fireEvent.click(within(table).getByRole("button", { name: "查看" }));
  expect(click).toHaveBeenCalledWith(42);
});
it("步骤与撤销重做按钮分别受控", () => {
  const change = vi.fn(),
    undo = vi.fn();
  render(
    <>
      <StepNav
        items={[
          { key: "a", title: "准备" },
          { key: "b", title: "完成" }
        ]}
        label="流程"
        current="a"
        onChange={change}
      />
      <UndoRedo onUndo={undo} />
    </>
  );
  fireEvent.click(screen.getByText("完成"));
  fireEvent.click(screen.getByRole("button", { name: "撤销" }));
  expect(change).toHaveBeenCalledWith("b");
  expect(undo).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "重做" })).toBeDisabled();
});

it("设置行将可见标签与输入框关联，右侧操作不触发输入", async () => {
  const action = vi.fn();
  render(
    <SettingRow
      title="名称"
      description="用于显示"
      htmlFor="name"
      action={<button onClick={action}>检查</button>}
    >
      <input id="name" />
    </SettingRow>
  );
  await userEvent.setup().click(screen.getByText("名称"));
  expect(screen.getByRole("textbox", { name: "名称" })).toHaveFocus();
  fireEvent.click(screen.getByText("检查"));
  expect(action).toHaveBeenCalledTimes(1);
});

it("页面内嵌标题可使用二级标题，不增加第二个 h1", () => {
  render(<PageHeader headingLevel={2} title="文件" />);
  expect(screen.getByRole("heading", { name: "文件", level: 2 })).toBeVisible();
});

it("材料放到右侧时，键盘先进入主内容再进入材料", async () => {
  const user = userEvent.setup();
  render(
    <SplitPane side="end" aside={<button>查看材料</button>}>
      <button>编辑依据</button>
    </SplitPane>
  );
  await user.tab();
  expect(screen.getByRole("button", { name: "编辑依据" })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole("button", { name: "查看材料" })).toHaveFocus();
});
