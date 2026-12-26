import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import Basic from "./controls/Table";
import Managed from "./examples/AdminTable";

it("基础表格勾选随行标识跨页保留，并按整份数据排序", () => {
  render(<Basic />);
  const grid = within(screen.getByRole("table", { name: "项目进度" }));
  fireEvent.click(grid.getByRole("checkbox", { name: "选择设计系统" }));
  fireEvent.click(screen.getByText("2"));
  expect(grid.queryByText("设计系统")).toBeNull();
  fireEvent.click(screen.getByText("1"));
  expect(grid.getByRole("checkbox", { name: "选择设计系统" })).toBeChecked();
  fireEvent.click(grid.getByRole("button", { name: "完成度" }));
  expect(grid.getAllByRole("row")[1]).toHaveTextContent("素材归档");
});
it("管理表格支持筛选与清空、行详情及列设置", () => {
  render(<Managed />);
  const field = screen.getByRole("searchbox", { name: "搜索词条" });
  fireEvent.change(field, { target: { value: "bright" } });
  expect(screen.queryByText("light")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "查看 bright" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("明亮的");
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  fireEvent.change(field, { target: { value: "" } });
  expect(screen.getByText("light")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /列设置/ }));
  expect(screen.getByRole("region", { name: "表格列设置" })).toBeVisible();
});
