import { useAdminTranslation } from "@/i18n";
import { DictionaryFormTypeLabels } from "@/features/dictionary/part-of-speech/FormTypeLabels";
import { DictionaryPartOfSpeechLabels } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { NotebookTextIcon } from "lucide-react";
import { Link, Outlet, useLocation, useOutletContext } from "react-router-dom";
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
  const { pathname } = useLocation();

  return (
    <AdminRouteGuard>
      <div
        className="console-shell"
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
              <AdminHeader />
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
