import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import { NotFoundPage } from "./NotFound";

it("独立兜底页沿用后台偏好，返回首页只有一个可聚焦入口", ({
  onTestFinished
}) => {
  const key = "tsz:admin:dashboard-theme";
  const prior = localStorage.getItem(key);
  onTestFinished(() => {
    if (prior === null) localStorage.removeItem(key);
    else localStorage.setItem(key, prior);
  });
  localStorage.setItem(key, "dark");
  const { unmount } = render(
    <MemoryRouter initialEntries={["/not-found"]}>
      <NotFoundPage />
    </MemoryRouter>
  );
  expect(document.body).toHaveAttribute("data-dashboard-theme", "dark");
  const home = screen.getByRole("link");
  expect(home).toHaveAttribute("href", "/");
  expect(home.querySelector("button")).toBeNull();
  unmount();
  expect(document.body).not.toHaveAttribute("data-dashboard-theme");
});
