import { useStandaloneAppearance } from "@/layouts/useStandaloneAppearance";
import { useAdminTranslation } from "@/i18n";
import type { CSSProperties } from "react";
import { Result as UIResult, Theme } from "@nyaapet/ui";
import "@nyaapet/ui/styles.css";
import { Link } from "react-router-dom";
import { FullscreenCenter } from "@/layouts/FullscreenCenter";

// 404 页：保留用户请求的错误 URL（不再静默重定向到首页），把坏链暴露出来而非掩盖。
export function NotFoundPage() {
  const theme = useStandaloneAppearance();
  const { t } = useAdminTranslation();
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
          status="404"
          title={t("error_not_found")}
          subTitle={t("error_not_found_help")}
          extra={
            <Link className="ui-btn ui-btn-primary" to="/">
              {t("error_home")}
            </Link>
          }
        />
      </Theme>
    </FullscreenCenter>
  );
}
