import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { AdminControls } from "@nyaapet/ui/admin/context";
import GatedButtonDemo from "./controls/GatedButton";
import Directory from "./examples/Directory";
import Filters from "./examples/Filters";
import Review from "./examples/Review";

function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}

it("收起后编辑会展开并聚焦，切换词义仍保留各自的临时修改", () => {
  render(<Directory />);
  const editor = () => screen.getByRole("textbox", { name: "英文释义" });
  click("收起英文释义");
  click("编辑释义");
  expect(editor()).toHaveFocus();
  fireEvent.change(editor(), { target: { value: "a new definition" } });
  click(/灯，光源/);
  click("编辑释义");
  fireEvent.change(editor(), { target: { value: "another definition" } });
  click(/光，光线/);
  expect(editor()).toHaveValue("a new definition");
  click("完成");
  expect(screen.getByText("a new definition")).toBeVisible();
  expect(screen.getByRole("button", { name: "编辑释义" })).toHaveFocus();
  click(/灯，光源/);
  expect(editor()).toHaveValue("another definition");
  click("取消");
  expect(screen.getByText("something that produces light")).toBeVisible();
  expect(screen.getByRole("button", { name: "编辑释义" })).toHaveFocus();
});

it("筛选外的选中项可回看，移除已生效条件不会清空选择或提交新输入", () => {
  render(<Filters />);
  const name = screen.getByRole("searchbox", { name: "词条" });
  const gloss = screen.getByRole("searchbox", { name: "释义" });
  fireEvent.change(name, { target: { value: "bright" } });
  click("搜索");
  expect(screen.getByText(/当前结果 0 项.*其他结果 1 项/)).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox", { name: "bright" }));
  click("查看已选");
  expect(screen.getByRole("checkbox", { name: "light" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "bright" })).toBeChecked();
  expect(screen.queryByRole("checkbox", { name: "sunlight" })).toBeNull();
  click("返回筛选结果");
  fireEvent.change(gloss, { target: { value: "日光" } });
  click("移除词条：bright");
  expect(gloss).toHaveValue("日光");
  expect(screen.getAllByRole("checkbox")).toHaveLength(3);
  click("清空条件");
  expect(gloss).toHaveValue("");
  expect(screen.getByText("已选 2 项")).toBeVisible();
  click("清空选择");
  expect(screen.queryByRole("checkbox", { checked: true })).toBeNull();
});

it("核对状态按词义记录，命中项与详情一致，空结果无法误确认", () => {
  render(<Review />);
  const query = screen.getByRole("searchbox");
  fireEvent.change(query, { target: { value: "体育中心" } });
  expect(screen.getByText("The sports centre is nearby.")).toBeVisible();
  click("标为已核对");
  expect(screen.getByText("已核对 1 / 8")).toBeVisible();
  fireEvent.change(query, { target: { value: "无此项" } });
  expect(screen.queryByText("The sports centre is nearby.")).toBeNull();
  expect(screen.queryByRole("button", { name: "标为已核对" })).toBeNull();
  expect(screen.queryByRole("button", { name: "撤销核对" })).toBeNull();
  click("清空筛选");
  click(/体育中心/);
  click("撤销核对");
  expect(screen.getByText("已核对 0 / 8")).toBeVisible();
});

it("只看待核对时确认当前条会显示下一条，切换口音不改变进度", () => {
  render(<Review />);
  click("仅看待核对");
  click("标为已核对");
  fireEvent.click(screen.getByRole("radio", { name: "美式" }));
  expect(screen.getByText("They live near the city center.")).toBeVisible();
  expect(screen.getByText("已核对 1 / 8")).toBeVisible();
});

it("禁用示例不会覆盖已核对状态，重新启用后可以继续操作", () => {
  const demo = (disabled: boolean) => (
    <AdminControls componentDisabled={disabled}>
      <GatedButtonDemo />
    </AdminControls>
  );
  const { rerender } = render(demo(false));
  const check = screen.getByRole("checkbox", { name: "已核对内容" });
  const finish = screen.getByRole("button", { name: "标记完成" });
  fireEvent.click(check);
  expect(finish).toBeEnabled();
  rerender(demo(true));
  expect(finish).toBeDisabled();
  fireEvent.click(finish);
  expect(check).toBeChecked();
  rerender(demo(false));
  fireEvent.click(finish);
  expect(check).not.toBeChecked();
});
