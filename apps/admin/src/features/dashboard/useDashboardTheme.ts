import {
  useResolvedAppearance,
  type AppearanceMode
} from "@nyaapet/ui/admin/appearance";
import { useEffect, useLayoutEffect, useState } from "react";
import { dashboardThemeKey, readThemePreference } from "@/layouts/initialTheme";

type Theme = "dark" | "light";

// 路由交接期间保留最近的画布色，避免回退到页面刚打开时的外观。
export function useAdminCanvas(theme?: Theme) {
  useLayoutEffect(() => {
    if (theme) document.documentElement.dataset.adminCanvas = theme;
  }, [theme]);
}

function readMode() {
  return readThemePreference(dashboardThemeKey);
}

export function useDashboardTheme(active: boolean) {
  const [mode, setMode] = useState(readMode);
  const theme = useResolvedAppearance(mode, active);
  useAdminCanvas(active ? theme : undefined);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === dashboardThemeKey || event.key === null) {
        setMode(readMode());
      }
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function selectMode(next: AppearanceMode) {
    setMode(next);
    try {
      localStorage.setItem(dashboardThemeKey, next);
    } catch {
      // 存储受限时仍允许切换当前页面。
    }
  }
  return { theme: active ? theme : undefined, mode, selectMode };
}
