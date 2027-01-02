import { useStandaloneAppearance } from "@/layouts/useStandaloneAppearance";
import { useAdminTranslation } from "@/i18n";
import { Result } from "@nyaapet/ui/admin/display";
import { Link } from "react-router-dom";
import { FullscreenCenter } from "@/layouts/FullscreenCenter";

// 404 页：保留用户请求的错误 URL（不再静默重定向到首页），把坏链暴露出来而非掩盖。
export function NotFoundPage() {
  useStandaloneAppearance();
  const { t } = useAdminTranslation();
  return (
    <FullscreenCenter>
      <Result
        status="404"
        title={t("error_not_found")}
        subTitle={t("error_not_found_help")}
        extra={
          <Link className="ui-btn ui-btn-primary" to="/">
            {t("error_home")}
          </Link>
        }
      />
    </FullscreenCenter>
  );
}
