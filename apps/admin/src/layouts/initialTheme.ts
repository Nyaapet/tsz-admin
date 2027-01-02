import type { AppearanceMode } from "@nyaapet/ui/admin/appearance";

export const dashboardThemeKey = "tsz:admin:dashboard-theme";
export const catalogThemeKey = "tsz:admin:catalog-appearance";
export const darkQuery = "(prefers-color-scheme: dark)";

// 同一读取函数也会内联到入口 HTML，不能捕获模块依赖。
export function readThemePreference(
  key: string,
  catalog = false
): AppearanceMode {
  try {
    const value = localStorage.getItem(key);
    const mode = catalog && value ? JSON.parse(value)?.mode : value;
    if (mode === "light" || mode === "dark") return mode;
  } catch {
    // 隐私模式或损坏的偏好回退到系统外观。
  }
  return "system";
}

/** 在任何外部样式、应用模块和会话请求之前设置画布，不写回偏好。 */
export function initialThemeScript(catalog: boolean) {
  const key = catalog ? catalogThemeKey : dashboardThemeKey;
  return `(function(){var mode=(${readThemePreference.toString()})(${JSON.stringify(key)},${catalog});
document.documentElement.dataset.adminCanvas=mode==="system"?(window.matchMedia&&window.matchMedia(${JSON.stringify(darkQuery)}).matches?"dark":"light"):mode})();`;
}
