import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EmptyState } from "./empty-state";

describe("EmptyState", () => {
  it("renders a title, description, and action in order", () => {
    render(
      <EmptyState
        title="暂无待处理事项"
        description="当前筛选范围内没有需要处理的内容"
        action={<button type="button">查看全部</button>}
      />
    );

    const state = screen
      .getByText("暂无待处理事项")
      .closest(".tsz-empty-state");
    expect(state).not.toBeNull();
    expect(state?.querySelector(".tsz-empty-title")).toHaveTextContent(
      "暂无待处理事项"
    );
    expect(state?.querySelector(".tsz-empty-description")).toHaveTextContent(
      "当前筛选范围内没有需要处理的内容"
    );
    expect(state?.querySelector(".tsz-empty-actions")).toContainElement(
      screen.getByRole("button", { name: "查看全部" })
    );
    expect(state?.textContent).toBe(
      "暂无待处理事项当前筛选范围内没有需要处理的内容查看全部"
    );
  });

  it("keeps the legacy description-only shape", () => {
    render(<EmptyState description="暂无收藏" />);

    expect(screen.getByText("暂无收藏")).toHaveClass("tsz-empty-description");
    expect(screen.queryByText("暂无收藏")).not.toHaveClass("tsz-empty-title");
  });

  it("does not render empty content when empty is false", () => {
    render(
      <EmptyState
        empty={false}
        title="暂无内容"
        description="辅助说明"
        action={<button type="button">添加</button>}
      >
        保留的内容
      </EmptyState>
    );

    expect(screen.queryByText("暂无内容")).not.toBeInTheDocument();
    expect(screen.queryByText("辅助说明")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "添加" })
    ).not.toBeInTheDocument();
    expect(screen.getByText("保留的内容")).toBeInTheDocument();
  });
});
