import { useLayoutEffect } from "react";
import { useAdminTranslation } from "@/i18n";
import { DictionaryFormTypeLabels } from "@/features/dictionary/part-of-speech/FormTypeLabels";
import { DictionaryPartOfSpeechLabels } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { MoonIcon, NotebookTextIcon, SunIcon } from "lucide-react";
import { Button } from "@tsz/ui/admin/display";
import { useDashboardTheme } from "@/features/dashboard/useDashboardTheme";
import { ADMIN_PAGE_ROUTES } from "@/lib/adminPageRoutes";
import {
  Link,
  matchPath,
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

export function ConsoleLayout() {
  const { t } = useAdminTranslation();
  const rootContext = useOutletContext<RootOutletContext | undefined>();
  const identity = useAuthStore((s) => adminAccountIdentity(s.profile));
  const { pathname, search } = useLocation();
  const path = pathname.replace(/\/$/, "");
  const entry = matchPath(ADMIN_PAGE_ROUTES.lexiconNext.path, path);
  const params = new URLSearchParams(search);
  const themedEntry =
    entry?.params.entryId &&
    ![
      "/lexicon-next/trash",
      "/" + ADMIN_PAGE_ROUTES.lexiconStudio.path,
      "/" + ADMIN_PAGE_ROUTES.lookupIssues.path,
      "/" + ADMIN_PAGE_ROUTES.multiSelectReviews.path
    ].includes(path) &&
    !params.get("published_meaning") &&
    !params.get("meaning") &&
    !params.get("sense") &&
    !params.get("published_sense") &&
    !["meanings", "preview"].includes(params.get("step") ?? "");
  const themedLexicon =
    path === "/lexicon-next" ||
    path === "/" + ADMIN_PAGE_ROUTES.lexiconNextNew.path ||
    !!themedEntry;
  const { theme, toggle } = useDashboardTheme(
    pathname === "/" || themedLexicon
  );
  // 词库列表和前两步共用主题，包括挂在 body 上的菜单和弹窗。
  useLayoutEffect(() => {
    if (!themedLexicon || !theme) return;
    document.body.dataset.dashboardTheme = theme;
    return () => {
      delete document.body.dataset.dashboardTheme;
    };
  }, [themedLexicon, theme]);
  const themeAction = t(
    theme === "dark" ? "dashboard_light" : "dashboard_dark"
  );

  return (
    <AdminRouteGuard>
      <div
        className="console-shell"
        data-dashboard-theme={theme}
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
                <Outlet />
              )}
            </BusinessPermissionGuard>
          </main>
        </div>
      </div>
    </AdminRouteGuard>
  );
}
