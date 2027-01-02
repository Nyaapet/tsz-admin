import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AppearanceTools } from "./AppearanceTools";
import { defaultAccent, accentColors } from "@nyaapet/ui/admin/appearance";

const key = "tsz:admin:catalog-appearance";
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(key);
});
it("外观和主题色分别记忆，重设主题色保留外观且不写工作台偏好", () => {
  const old = localStorage.getItem("tsz:admin:dashboard-theme");
  const { unmount } = render(<AppearanceTools />);
  fireEvent.click(screen.getByRole("radio", { name: "深色" }));
  fireEvent.click(screen.getByRole("radio", { name: "青绿" }));
  const accent = document.body.style.getPropertyValue("--admin-accent-fill");
  expect(accent).not.toBe(accentColors(defaultAccent, "dark").fill);
  unmount();
  render(<AppearanceTools />);
  expect(document.body.dataset.dashboardTheme).toBe("dark");
  expect(document.body.style.getPropertyValue("--admin-accent-fill")).toBe(
    accent
  );
  fireEvent.click(screen.getByRole("button", { name: "恢复默认主题色" }));
  expect(document.body.dataset.dashboardTheme).toBe("dark");
  expect(document.body.style.getPropertyValue("--admin-accent-fill")).toBe(
    accentColors(defaultAccent, "dark").fill
  );
  expect(localStorage.getItem("tsz:admin:dashboard-theme")).toBe(old);
});
it("无效偏好或存储被阻止时仍能在本页切换", () => {
  localStorage.setItem(key, JSON.stringify({ mode: "unknown", accent: "bad" }));
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("unavailable");
  });
  render(<AppearanceTools />);
  expect(screen.getByRole("radio", { name: "跟随系统" })).toBeChecked();
  fireEvent.click(screen.getByRole("radio", { name: "深色" }));
  expect(document.body.dataset.dashboardTheme).toBe("dark");
});

it("同时打开的预览跟随外观偏好，不因其他存储项改变而重置", () => {
  render(<AppearanceTools />);
  const pref = JSON.stringify({ accent: "#008c7c", mode: "dark" });
  localStorage.setItem(key, pref);
  fireEvent(window, new StorageEvent("storage", { key, newValue: pref }));
  expect(screen.getByRole("radio", { name: "青绿" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "深色" })).toBeChecked();
  fireEvent(
    window,
    new StorageEvent("storage", { key: "other", newValue: null })
  );
  expect(screen.getByRole("radio", { name: "深色" })).toBeChecked();
});
