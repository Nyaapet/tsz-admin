import { useAdminTranslation } from "@/i18n";
import { AdminBootFallback, useAdminLocaleReady } from "@/i18n/boot";
import { UnplugIcon } from "lucide-react";
import { RecoverySession } from "@/features/recovery/RecoverySession";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { Alert, Button } from "@nyaapet/ui/admin/display";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import { useAuthStore } from "@/lib/auth";
import {
  adminAccountIdentity,
  bindAdminAuthorizationCache
} from "@/lib/adminAuthorization";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { Outlet, useLocation, useMatch } from "react-router-dom";
import { useAdminSessionRestore } from "@/features/auth/hooks/useAdminSessionRestore";
import { useAdminSessionActivity } from "@/features/auth/hooks/useAdminSessionActivity";
import { rememberAdminSessionReturn } from "@/features/auth/sessionReturn";
import { AdminConnectionStatus } from "@/features/auth/AdminConnectionStatus";
import { AdminBootConnection } from "@/features/auth/AdminBootConnection";
import { AdminReauthentication } from "@/features/auth/AdminReauthentication";

export type RootOutletContext = {
  connectionNotice: ReactNode;
  connectionStatus: ReactNode;
  localeReady: boolean;
};

// 单例 QueryClient：全局唯一，避免每次渲染重建缓存。默认项（staleTime 等）取自
// @tsz/shared 的 browserQueryDefaults，与 web 共用同一份，避免两处漂移。
bindAdminAuthorizationCache(useAuthStore, queryClient);

// 根路由提供查询缓存，并在挂载时尝试恢复管理员会话。
// FeedbackApp 提供消息、弹窗和通知，账号身份变化时重新挂载。
export function RootProviders({ children }: { children?: ReactNode }) {
  const { t } = useAdminTranslation();
  const isLoginPage = useMatch("/login") !== null;
  const isChangePasswordPage = useMatch("/change-password") !== null;
  const { pathname, search, hash } = useLocation();
  const permissionModelIncompatible = useAuthStore(
    (s) => s.permissionModelIncompatible
  );
  useEffect(() => {
    const recovered = () => {
      if (useAuthStore.getState().profile)
        void queryClient.refetchQueries({
          type: "active",
          predicate: (query) => query.state.status === "error"
        });
    };
    window.addEventListener("tsz:session-recovered", recovered);
    return () => {
      window.removeEventListener("tsz:session-recovered", recovered);
    };
  }, []);
  const identity = useAuthStore((s) => adminAccountIdentity(s.profile));
  const { retry, retrying } = useAdminSessionRestore();
  const refreshUnconfirmed = useAuthStore((s) => s.refreshUnconfirmed);
  const connectionError = useAuthStore((s) => s.connectionError);
  const hydrated = useAuthStore((s) => s.hydrated);
  const accountId = useAuthStore((s) => s.profile?.id);
  const expiredProfile = useAuthStore((s) =>
    s.reauthenticationRequired ? s.profile : null
  );
  const hasProfile = !!accountId;
  const isConsoleRoute = !isLoginPage && !isChangePasswordPage;
  useAdminSessionActivity(
    isConsoleRoute && !expiredProfile ? accountId : undefined
  );
  useLayoutEffect(() => {
    if (isConsoleRoute && (!hydrated || accountId)) {
      rememberAdminSessionReturn(`${pathname}${search}${hash}`, accountId);
    }
  }, [isConsoleRoute, hydrated, accountId, pathname, search, hash]);
  const localeReady = useAdminLocaleReady();
  // 登录期间令牌和账号会分别更新。保留已显示的表单，进入后台时再按账号重建。
  const viewKey = isLoginPage ? "login" : identity;
  const lastReadyView = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (localeReady) lastReadyView.current = viewKey;
  }, [localeReady, viewKey]);
  const bootConnection =
    !isLoginPage && !permissionModelIncompatible && !hydrated && !hasProfile;
  const connectionNotice = !permissionModelIncompatible &&
    !bootConnection &&
    (connectionError || refreshUnconfirmed) && (
      <Alert
        className={isLoginPage ? "admin-login__connection" : undefined}
        role={isLoginPage ? "status" : "alert"}
        type={isLoginPage ? "info" : "warning"}
        icon={isLoginPage ? <UnplugIcon /> : undefined}
        showIcon
        title={
          isLoginPage
            ? refreshUnconfirmed
              ? t("recovery_login_pending")
              : retrying
                ? t("recovery_retrying")
                : t("recovery_unavailable")
            : refreshUnconfirmed
              ? t("recovery_uncertain")
              : hydrated
                ? t("recovery_disconnected")
                : t("recovery_connecting")
        }
        action={
          <Button
            type={isLoginPage ? "text" : "default"}
            danger={isLoginPage && !refreshUnconfirmed}
            loading={retrying}
            onClick={() =>
              refreshUnconfirmed
                ? window.location.assign("/login")
                : void retry()
            }
          >
            {refreshUnconfirmed
              ? t("recovery_sign_in")
              : isLoginPage
                ? t("recovery_retry")
                : t("recovery_retry_connection")}
          </Button>
        }
      />
    );
  const keepVisible =
    (isLoginPage || (isConsoleRoute && hasProfile)) &&
    lastReadyView.current === viewKey;
  if (!localeReady && !keepVisible) return <AdminBootFallback />;
  return (
    <QueryClientProvider client={queryClient}>
      <>
        <RecoverySession />
        <FeedbackApp key={viewKey}>
          {bootConnection ? (
            <AdminBootConnection
              connectionError={connectionError}
              refreshUnconfirmed={refreshUnconfirmed}
              retrying={retrying}
              onRetry={() => void retry()}
            />
          ) : (
            <>
              {permissionModelIncompatible && !isLoginPage && (
                <Alert type="error" showIcon title={t("auth_upgrade")} />
              )}
              {!isLoginPage &&
                (isChangePasswordPage ||
                  !hydrated ||
                  !hasProfile ||
                  children) &&
                connectionNotice}
              {children ?? (
                <Outlet
                  context={
                    {
                      connectionNotice,
                      localeReady,
                      connectionStatus: !permissionModelIncompatible && (
                        <AdminConnectionStatus
                          connectionError={connectionError}
                          refreshUnconfirmed={refreshUnconfirmed}
                          retrying={retrying}
                          onRetry={() => void retry()}
                        />
                      )
                    } satisfies RootOutletContext
                  }
                />
              )}
            </>
          )}
          {isConsoleRoute && expiredProfile && (
            <AdminReauthentication profile={expiredProfile} />
          )}
        </FeedbackApp>
      </>
    </QueryClientProvider>
  );
}
