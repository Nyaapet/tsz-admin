/// <reference types="node" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, render, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  accentColors,
  useAdminAppearance,
  type AppearanceMode
} from "./appearance";
afterEach(() => vi.unstubAllGlobals());
function luminance(hex: string) {
  const rgb = [1, 3, 5]
    .map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
  return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
}
function contrast(a: string, b: string) {
  const first = luminance(a),
    second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}
it("极端色保留白字主按钮、链接和浅深色表面的可读性", () => {
  for (const hex of [
    "#ffffff",
    "#000000",
    "#faff00",
    "#7b2cbf",
    "#007aff",
    "#64dab1",
    "#aaaaff"
  ]) {
    for (const mode of ["dark", "light"] as const) {
      const { fill, ink } = accentColors(hex, mode);
      expect(contrast(fill, "#ffffff")).toBeGreaterThanOrEqual(4.5);
      for (const base of mode === "light"
        ? ["#ffffff", "#f5f5f7"]
        : ["#232326", "#151517"]) {
        expect(contrast(ink, base)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(fill, base)).toBeGreaterThanOrEqual(3);
      }
    }
  }
  expect(accentColors("invalid", "light")).toEqual(
    accentColors("#007aff", "light")
  );
});
it("系统模式响应偏好变化，强制浅色时保持手动颜色，退出恢复原宿主", () => {
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);
  const host = document.body;
  host.dataset.dashboardTheme = "dark";
  host.style.setProperty("--admin-accent-fill", "#abc");
  const { rerender, unmount } = renderHook(
    ({ mode, color }: { mode: AppearanceMode; color: string }) =>
      useAdminAppearance({ mode, accent: color }),
    { initialProps: { mode: "system" as AppearanceMode, color: "#007aff" } }
  );
  expect(host.dataset.dashboardTheme).toBe("light");
  act(() => {
    media.matches = true;
    media.dispatchEvent(new Event("change"));
  });
  expect(host.dataset.dashboardTheme).toBe("dark");
  rerender({ mode: "light", color: "#ee8833" });
  act(() => {
    media.dispatchEvent(new Event("change"));
  });
  expect(host.dataset.dashboardTheme).toBe("light");
  expect(host.style.getPropertyValue("--admin-accent-fill")).toBe(
    accentColors("#ee8833", "light").fill
  );
  unmount();
  expect(host.dataset.dashboardTheme).toBe("dark");
  expect(host.style.getPropertyValue("--admin-accent-fill")).toBe("#abc");
  expect(host.dataset.adminSkin).toBeUndefined();
  delete host.dataset.dashboardTheme;
  host.style.removeProperty("--admin-accent-fill");
});

it("工作台和新版词库的深色加载样式与组件库一致", () => {
  const style = document.createElement("style");
  style.textContent = readFileSync(
    resolve(import.meta.dirname, "tokens.css"),
    "utf8"
  );
  document.head.append(style);
  try {
    // jsdom 能解析 @layer，但不会将层内声明应用到元素。只展开层级，保留实际选择器。
    style.textContent = Array.from(style.sheet!.cssRules, (rule) =>
      rule instanceof CSSLayerBlockRule
        ? Array.from(rule.cssRules, (child) => child.cssText).join("\n")
        : rule.cssText
    ).join("\n");
    const { container } = render(
      <>
        <section data-dashboard-theme="light" />
        <section data-dashboard-theme="dark" />
        <section data-dashboard-theme="dark" data-admin-skin="apple" />
      </>
    );
    for (const token of [
      "--ui-color-skeleton",
      "--ui-color-busy-mask",
      "--ui-color-bg-disabled",
      "--ui-color-info-bg",
      "--ui-color-success-bg",
      "--ui-color-muted-option"
    ]) {
      const [light, dark, apple] = Array.from(container.children, (node) =>
        getComputedStyle(node).getPropertyValue(token).trim()
      );
      expect(dark, token).toBeTruthy();
      expect(dark, token).not.toBe(light);
      expect(dark, token).toBe(apple);
    }
    expect(
      getComputedStyle(container.children[0]!).getPropertyValue(
        "--ui-color-table-fill"
      )
    ).toBe("var(--ui-color-fill-alter)");
  } finally {
    style.remove();
  }
});
