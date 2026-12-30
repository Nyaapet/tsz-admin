import { useLayoutEffect } from "react";
import { useAdminTranslation } from "@/i18n";
import { DictionaryFormTypeLabels } from "@/features/dictionary/part-of-speech/FormTypeLabels";
import { DictionaryPartOfSpeechLabels } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { NotebookTextIcon } from "lucide-react";
import { useAdminAppearance } from "@tsz/ui/admin/appearance";
import { AppearanceMenu } from "./AppearanceMenu";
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
// 首页和列表共用宽度。编辑器、工作台及个人设置保留各自的工作区。
const workspaceRoutes = new Set<string>([
  ADMIN_PAGE_ROUTES.profileSettings.path,
  ADMIN_PAGE_ROUTES.voices.path,
  ADMIN_PAGE_ROUTES.lexiconStudio.path,
  ADMIN_PAGE_ROUTES.lexiconNextNew.path,
  ADMIN_PAGE_ROUTES.wordsNew.path,
  ADMIN_PAGE_ROUTES.wordsNewV3.path,
  ADMIN_PAGE_ROUTES.wordWizard.path
]);

function usesListWidth(
  route: string,
  entryId: string | undefined,
  search: string
) {
  // 词条和听写批次的详情与列表共用路由，外框需要跟随当前视图。
  if (route === ADMIN_PAGE_ROUTES.lexiconNext.path)
    return !entryId || entryId === "trash";
  if (route === ADMIN_PAGE_ROUTES.dictationBatches.path)
    return !new URLSearchParams(search).get("batch");
  return !workspaceRoutes.has(route);
}

export type ConsoleOutletContext = Pick<
  ReturnType<typeof useDashboardTheme>,
  "theme"
>;

export function ConsoleLayout() {
  const { t } = useAdminTranslation();
  const rootContext = useOutletContext<RootOutletContext | undefined>();
  const identity = useAuthStore((s) => adminAccountIdentity(s.profile));
  const { pathname, search } = useLocation();
  const match = matchRoutes(consoleRoutes, pathname)?.[0];
  const route = match?.route.path;
  const wideContent =
    pathname === "/" ||
    (!!route && usesListWidth(route, match?.params.entryId, search));
  const reference =
    pathname === "/" ||
    route === ADMIN_PAGE_ROUTES.lexiconNext.path ||
    route === ADMIN_PAGE_ROUTES.lexiconNextNew.path;
  const apple = !!route && !reference;
  const { theme, mode, selectMode } = useDashboardTheme(reference || apple);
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

  return (
    <AdminRouteGuard>
      <div
        className="console-shell"
        data-dashboard-theme={theme}
        data-admin-skin={apple ? "apple" : undefined}
        data-studio={
          route === ADMIN_PAGE_ROUTES.lexiconStudio.path || undefined
        }
        data-wide-content={wideContent ? "management" : undefined}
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
              {theme && <AppearanceMenu mode={mode} onChange={selectMode} />}
              <AdminHeader showRole={!!theme} />
            </div>
          </header>
          <main className="console-content">
            <BusinessPermissionGuard key={identity}>
              {pathname.startsWith("/words") ? (
                <DictionaryFormTypeLabels>
                  <DictionaryPartOfSpeechLabels>
                    <Outlet
                      context={{ theme } satisfies ConsoleOutletContext}
                    />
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
