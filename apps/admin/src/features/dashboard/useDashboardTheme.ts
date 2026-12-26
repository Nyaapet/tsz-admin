import { useEffect, useLayoutEffect, useState } from "react";
import {
  dashboardThemeKey,
  darkQuery,
  readThemePreference
} from "@/layouts/initialTheme";

type Theme = "dark" | "light";

// 路由交接期间保留最近的画布色，避免回退到页面刚打开时的外观。
export function useAdminCanvas(theme?: Theme) {
  useLayoutEffect(() => {
    if (theme) document.documentElement.dataset.adminCanvas = theme;
  }, [theme]);
}

export function useDashboardTheme(active: boolean) {
  const [preference, setPreference] = useState(() =>
    readThemePreference(dashboardThemeKey)
  );
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.(darkQuery).matches ?? false
  );
  useEffect(() => {
    if (!active || preference || !window.matchMedia) return;
    const media = window.matchMedia(darkQuery);
    const sync = () => setSystemDark(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [active, preference]);

  const theme = preference ?? (systemDark ? "dark" : "light");
  useAdminCanvas(active ? theme : undefined);
  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setPreference(next);
    try {
      localStorage.setItem(dashboardThemeKey, next);
    } catch {
      // 保留内存中的选择。
    }
  }
  return { theme: active ? theme : undefined, toggle };
}
