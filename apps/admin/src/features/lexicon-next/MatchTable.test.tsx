import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MatchTable } from "./MatchTable";
it("匹配表保留标题关联和逐行操作", () => {
  const open = vi.fn();
  render(
    <>
      <h2 id="found">查重</h2>
      <MatchTable
        labelledBy="found"
        headers={["状态", "名称", "摘要", "分类", "操作"]}
        rows={[
          {
            id: "1",
            name: "目录",
            actions: <button onClick={open}>打开</button>
          }
        ]}
      />
    </>
  );
  expect(screen.getByRole("table", { name: "查重" })).toHaveTextContent("目录");
  fireEvent.click(screen.getByText("打开"));
  expect(open).toHaveBeenCalledOnce();
});
