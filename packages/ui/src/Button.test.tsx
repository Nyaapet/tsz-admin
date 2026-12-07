import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./Button";

describe("Button", () => {
  it("追加自定义 className", () => {
    render(<Button className="custom-x">x</Button>);
    expect(screen.getByRole("button").className).toContain("custom-x");
  });

  it("透传原生属性(type)", () => {
    render(<Button type="button">x</Button>);
    expect(screen.getByRole("button")).toHaveAttribute("type", "button");
  });

  it("点击触发 onClick", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>点我</Button>);
    await userEvent.click(screen.getByRole("button", { name: "点我" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("disabled 时不触发 onClick", async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        禁用
      </Button>
    );
    await userEvent.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole("button")).toBeDisabled();
  });
});
