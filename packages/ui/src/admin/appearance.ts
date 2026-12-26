import { useLayoutEffect, useSyncExternalStore } from "react";
import "./tokens.css";
import "./appearance.css";

export type AppearanceMode = "light" | "dark" | "system";
type Theme = Exclude<AppearanceMode, "system">;
export const defaultAccent = "#007aff";
export function isAccent(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

function luminance(channels: number[]) {
  const [r, g, b] = channels.map((c) =>
    c <= 10 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

// 主操作保留白色文字。链接、选中标记、焦点在浅色与深色表面分别取可读的同色系值。
export function accentColors(value: string, theme: Theme) {
  const hex = isAccent(value) ? value : defaultAccent;
  const rgb = [1, 3, 5].map((start) =>
    parseInt(hex.slice(start, start + 2), 16)
  );
  function fit(min: number, max: number) {
    const initial = luminance(rgb);
    if (initial >= min && initial <= max) return hex;
    const target = initial < min ? 255 : 0;
    let low = 0,
      high = 1;
    let result = rgb;
    for (let i = 0; i < 12; i++) {
      const t = (low + high) / 2;
      const next = rgb.map((channel) =>
        Math.round(channel + (target - channel) * t)
      );
      const light = luminance(next);
      if (light >= min && light <= max) {
        high = t;
        result = next;
      } else if (target === 255 ? light < min : light > max) low = t;
      else high = t;
    }
    return "#" + result.map((c) => c.toString(16).padStart(2, "0")).join("");
  }
  return theme === "dark"
    ? { fill: fit(0.16, 0.18), ink: fit(0.425, 1) }
    : { fill: fit(0, 0.177), ink: fit(0, 0.122) };
}

const darkQuery = "(prefers-color-scheme: dark)";
function subscribe(sync: () => void) {
  const media = window.matchMedia?.(darkQuery);
  media?.addEventListener("change", sync);
  return () => media?.removeEventListener("change", sync);
}
function skipSubscription() {
  return () => {};
}
function prefersDark() {
  return window.matchMedia?.(darkQuery).matches ?? false;
}

/** 手动模式切回跟随时，在本次渲染就读取最新系统配色。 */
export function useResolvedAppearance(
  mode: AppearanceMode,
  enabled = true
): Theme {
  const dark = useSyncExternalStore(
    enabled && mode === "system" ? subscribe : skipSubscription,
    prefersDark,
    () => false
  );
  return mode === "system" ? (dark ? "dark" : "light") : mode;
}

/** 在应用入口使用一次。默认覆盖 body 上的菜单、抽屉及其他 portal，卸载时恢复原值。 */
export function useAdminAppearance({
  mode = "system",
  accent = defaultAccent,
  enabled = true,
  host
}: {
  mode?: AppearanceMode;
  accent?: string;
  /** 路由离开时还原宿主，已挂载的工作区无需重建。 */
  enabled?: boolean;
  host?: HTMLElement;
} = {}): Theme {
  const theme = useResolvedAppearance(mode, enabled);
  useLayoutEffect(() => {
    if (!enabled) return;
    const element = host ?? document.body;
    const { fill, ink } = accentColors(accent, theme);
    const attrs = { "data-dashboard-theme": theme, "data-admin-skin": "apple" };
    const variables = {
      "--admin-accent-fill": fill,
      "--admin-accent-ink": ink
    };
    const restore: Array<() => void> = [];
    for (const [key, value] of Object.entries(attrs)) {
      const original = element.getAttribute(key);
      element.setAttribute(key, value);
      restore.push(() => {
        if (original === null) element.removeAttribute(key);
        else element.setAttribute(key, original);
      });
    }
    for (const [key, value] of Object.entries(variables)) {
      const original = element.style.getPropertyValue(key);
      const priority = element.style.getPropertyPriority(key);
      element.style.setProperty(key, value);
      restore.push(() => {
        if (original) element.style.setProperty(key, original, priority);
        else element.style.removeProperty(key);
      });
    }
    return () => restore.forEach((reset) => reset());
  }, [enabled, theme, accent, host]);
  return theme;
}
