import { useStandaloneAppearance } from "@/layouts/useStandaloneAppearance";
import { useAdminTranslation } from "@/i18n";
import type { CSSProperties } from "react";
import { useEffect } from "react";
import { getReloadProtection, isResourceError } from "@tsz/shared/recovery";
import { Space, Typography } from "@tsz/ui/admin/display";
import { Button as UIAction, Result as UIResult, Theme } from "@nyaapet/ui";
import "@nyaapet/ui/styles.css";
import { useRouteError } from "react-router-dom";
import { FullscreenCenter } from "@/layouts/FullscreenCenter";

// 路由级错误兜底：任一已匹配路由在渲染/loader 中抛出未捕获错误时，react-router
// 会渲染最近的 errorElement（挂在根路由，见 router.tsx）。不做静默白屏，给出可读
// 提示与「刷新重试」，避免整页 shell 消失后用户无路可走。
export function RouteErrorPage() {
  const theme = useStandaloneAppearance();
  const { t } = useAdminTranslation();
  const error = useRouteError();
  const resourceError = isResourceError(error);
  useEffect(() => {
    if (resourceError) window.dispatchEvent(new Event("tsz:resource-error"));
  }, [resourceError]);
  const message = resourceError
    ? t("error_resource_help")
    : t("error_page_help");
  // 便于截图/转述给运维定位；过长只截前 200 字符，避免撑破布局。
  const detail =
    error instanceof Error && error.message ? error.message.slice(0, 200) : "";
  const themeStyle = {
    "--ny-fill": "var(--ui-color-primary)",
    "--ny-ink": "var(--ui-color-primary-ink)",
    "--ny-text": "var(--ui-color-text)",
    "--ny-muted": "var(--ui-color-text-secondary)",
    "--ny-surface": "var(--ui-color-bg-container)",
    "--ny-border": "var(--ui-color-border)"
  } as CSSProperties;

  return (
    <FullscreenCenter>
      <Theme mode={theme ?? "system"} style={themeStyle}>
        <UIResult
          status="error"
          title={
            resourceError ? t("error_resource_title") : t("error_page_title")
          }
          subTitle={
            <>
              {message}
              {detail && (
                <Typography.Paragraph
                  type="secondary"
                  style={{
                    margin: "12px 0 0",
                    fontSize: 12,
                    wordBreak: "break-word"
                  }}
                >
                  {t("error_detail")}
                  {detail}
                </Typography.Paragraph>
              )}
            </>
          }
          extra={
            <Space wrap size={12}>
              <UIAction
                variant="primary"
                onClick={(event) =>
                  getReloadProtection(window).requestNavigation(
                    () => window.location.reload(),
                    "retry",
                    event.nativeEvent
                  )
                }
              >
                {t("error_reload")}
              </UIAction>
              {/* 整页跳转：出错后 router 状态可能已不可靠，走新的入口更稳。 */}
              <UIAction
                onClick={(event) =>
                  getReloadProtection(window).requestNavigation(
                    () => window.location.assign("/"),
                    "retry",
                    event.nativeEvent
                  )
                }
              >
                {t("error_home")}
              </UIAction>
            </Space>
          }
        />
      </Theme>
    </FullscreenCenter>
  );
}
