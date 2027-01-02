import { useAdminAppearance } from "@nyaapet/ui/admin/appearance";
import { useDashboardTheme } from "@/features/dashboard/useDashboardTheme";

/** 登录、改密和错误页不挂载 ConsoleLayout，沿用同一份外观偏好。 */
export function useStandaloneAppearance() {
  const { theme } = useDashboardTheme(true);
  useAdminAppearance({ mode: theme });
  return theme;
}
