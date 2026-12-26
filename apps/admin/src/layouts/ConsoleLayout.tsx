import { useLayoutEffect } from "react";
import { useAdminTranslation } from "@/i18n";
import { DictionaryFormTypeLabels } from "@/features/dictionary/part-of-speech/FormTypeLabels";
import { DictionaryPartOfSpeechLabels } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { MoonIcon, NotebookTextIcon, SunIcon } from "lucide-react";
import { useAdminAppearance } from "@tsz/ui/admin/appearance";
import { Button } from "@tsz/ui/admin/display";
import { useDashboardTheme } from "@/features/dashboard/useDashboardTheme";
import { ADMIN_PAGE_ROUTES } from "@/lib/adminPageRoutes";
import {
  Link,
  matchRoutes,
  Outlet,
  useLocation,
  useOutletContext
} from "react-router-dom";
import type { RootOutletContext } from "@/providers";
import { AdminHeader } from "@/features/auth/AdminHeader";
import { BusinessPermissionGuard } from "@/features/auth/BusinessPermissionGuard";
import { adminAccountIdentity } from "@/lib/adminAuthorization";
import { useAuthStore } from "@/lib/auth";
import { AdminRouteGuard } from "@/features/auth/AdminRouteGuard";
import { ConsoleSidebar } from "@/features/console/ConsoleSidebar";

import "./console-shell.css";

// 顶栏始终位于业务表格的固定列之上。
export const CONSOLE_HEADER_Z_INDEX = 100;

// 按路由优先级识别词库下的独立页面，避免 :entryId 吞掉工作台或审核页。
const consoleRoutes = Object.values(ADMIN_PAGE_ROUTES);

export type ConsoleOutletContext = Pick<
  ReturnType<typeof useDashboardTheme>,
  "theme"
>;

export function ConsoleLayout() {
  const { t } = useAdminTranslation();
  const rootContext = useOutletContext<RootOutletContext | undefined>();
  const identity = useAuthStore((s) => adminAccountIdentity(s.profile));
  const { pathname } = useLocation();
  const route = matchRoutes(consoleRoutes, pathname)?.[0]?.route.path;
  const reference =
    pathname === "/" ||
    route === ADMIN_PAGE_ROUTES.lexiconNext.path ||
    route === ADMIN_PAGE_ROUTES.lexiconNextNew.path;
  const apple = !!route && !reference;
  const { theme, toggle } = useDashboardTheme(reference || apple);
  // 页面和弹层使用同一份后台偏好。工作台与新版词库沿用原有主题变量。
  useAdminAppearance({ enabled: apple, mode: theme });
  useLayoutEffect(() => {
    if (!reference || !theme) return;
    const previous = document.body.dataset.dashboardTheme;
    document.body.dataset.dashboardTheme = theme;
    return () => {
      if (previous === undefined) delete document.body.dataset.dashboardTheme;
      else document.body.dataset.dashboardTheme = previous;
    };
  }, [reference, theme]);
  const themeAction = t(
    theme === "dark" ? "dashboard_light" : "dashboard_dark"
  );

  return (
    <AdminRouteGuard>
      <div
        className="console-shell"
        data-dashboard-theme={theme}
        data-admin-skin={apple ? "apple" : undefined}
        data-studio={
          pathname.replace(/\/$/, "") === "/lexicon-next/studio" || undefined
        }
      >
        <div className="console-workspace">
          <header
            className="console-topbar"
            style={{ zIndex: CONSOLE_HEADER_Z_INDEX }}
          >
            <div className="console-header-left">
              <Link
                to="/"
                className="console-brand"
                aria-label={t("nav_brand_home")}
              >
                <span className="console-brand-mark">
                  <NotebookTextIcon size={22} aria-hidden="true" />
                </span>
                <span>天生会背</span>
              </Link>
              <ConsoleSidebar presentation="panel" />
            </div>
            <div className="console-header-account">
              {rootContext?.connectionStatus}
              <div id="console-header-tools" />
              {theme && (
                <Button
                  type="text"
                  className="dashboard-theme-toggle"
                  aria-label={themeAction}
                  title={themeAction}
                  icon={theme === "dark" ? <SunIcon /> : <MoonIcon />}
                  onClick={toggle}
                />
              )}
              <AdminHeader showRole={!!theme} />
            </div>
          </header>
          <main className="console-content">
            <BusinessPermissionGuard key={identity}>
              {pathname.startsWith("/words") ? (
                <DictionaryFormTypeLabels>
                  <DictionaryPartOfSpeechLabels>
                    <Outlet />
                  </DictionaryPartOfSpeechLabels>
                </DictionaryFormTypeLabels>
              ) : (
                <Outlet context={{ theme } satisfies ConsoleOutletContext} />
              )}
            </BusinessPermissionGuard>
          </main>
        </div>
      </div>
    </AdminRouteGuard>
  );
}
