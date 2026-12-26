import { CircleAlertIcon, LoaderCircleIcon } from "lucide-react";
import { useAdminTranslation } from "@/i18n";
import { useStandaloneAppearance } from "@/layouts/useStandaloneAppearance";
import { FullscreenCenter } from "@/layouts/FullscreenCenter";
import { Button as UIAction, Card as UICard, Theme } from "@nyaapet/ui";
import "@nyaapet/ui/styles.css";
import type { CSSProperties } from "react";
import "./admin-boot-connection.css";

export function AdminBootConnection({
  connectionError,
  refreshUnconfirmed,
  retrying,
  onRetry
}: {
  connectionError: boolean;
  refreshUnconfirmed: boolean;
  retrying: boolean;
  onRetry: () => void;
}) {
  const theme = useStandaloneAppearance();
  const { t } = useAdminTranslation();
  const state = refreshUnconfirmed
    ? "sign_in"
    : retrying || !connectionError
      ? "connecting"
      : "unavailable";
  const Icon = state === "connecting" ? LoaderCircleIcon : CircleAlertIcon;
  const title =
    state === "sign_in"
      ? t("connection_sign_in_title")
      : state === "unavailable"
        ? t("connection_unavailable_title")
        : t("connection_connecting_title");
  const description =
    state === "sign_in"
      ? t("connection_sign_in_help")
      : state === "unavailable"
        ? t("boot_connection_unavailable_help")
        : t("boot_connection_connecting_help");
  const themeStyle = {
    "--ny-fill": "var(--ui-color-primary)",
    "--ny-ink": "var(--ui-color-primary-ink)",
    "--ny-text": "var(--ui-color-text)",
    "--ny-muted": "var(--ui-color-text-secondary)",
    "--ny-surface": "var(--ui-color-bg-container)",
    "--ny-border": "var(--ui-color-border)"
  } as CSSProperties;

  return (
    <Theme mode={theme ?? "system"} style={themeStyle}>
      <FullscreenCenter vertical>
        <section
          className={`admin-boot-connection admin-boot-connection--${state}`}
          role={state === "connecting" ? "status" : "alert"}
          aria-live="polite"
          aria-labelledby="admin-boot-connection-title"
        >
          <UICard
            title={
              <div className="admin-boot-connection__heading">
                <Icon
                  aria-hidden="true"
                  className={
                    state === "connecting"
                      ? "admin-boot-connection__spinner"
                      : undefined
                  }
                />
                <h1 id="admin-boot-connection-title">{title}</h1>
              </div>
            }
          >
            <p className="admin-boot-connection__description">{description}</p>
            <UIAction
              variant={state === "connecting" ? "default" : "primary"}
              loading={retrying}
              className="w-full"
              onClick={() => {
                if (refreshUnconfirmed) window.location.assign("/login");
                else onRetry();
              }}
            >
              {refreshUnconfirmed
                ? t("recovery_sign_in")
                : t("recovery_retry_connection")}
            </UIAction>
          </UICard>
        </section>
      </FullscreenCenter>
    </Theme>
  );
}
