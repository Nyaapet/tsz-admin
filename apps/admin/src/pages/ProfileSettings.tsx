import { useAdminTranslation } from "@/i18n";
import type { CSSProperties } from "react";
import { SettingRow } from "@tsz/ui/admin/controls";
import { PageHeader } from "@tsz/ui/admin/display";
import {
  Button as UIAction,
  Card as UICard,
  Tabs as UITabs,
  Theme
} from "@nyaapet/ui";
import "@nyaapet/ui/styles.css";
import { useOutletContext } from "react-router-dom";
import type { ConsoleOutletContext } from "@/layouts/ConsoleLayout";
import { ArrowUpRightIcon } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ChatGPTConnection } from "@/features/ai-ledger/ChatGPTConnection";
import { AiModels } from "@/features/ai-ledger/AiModels";
import { useAuthStore } from "@/lib/auth";
import "./profile-settings.css";
import { InterfaceLanguage } from "@/features/settings/InterfaceLanguage";

export function ProfileSettingsPage() {
  const { t } = useAdminTranslation();
  const { theme } = useOutletContext<ConsoleOutletContext | undefined>() ?? {};
  const profile = useAuthStore((state) => state.profile);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const isSuper = profile?.role === "super_admin";
  const requested = params.get("section");
  const section =
    isSuper && (requested === "accounts" || requested === "models")
      ? requested
      : "preferences";
  const preferences = (
    <div className="settings-stack">
      <UICard
        role="region"
        aria-labelledby="settings-preferences-title"
        title={
          <h2 id="settings-preferences-title">{t("settings_preferences")}</h2>
        }
      >
        <InterfaceLanguage />
      </UICard>
      <UICard
        role="region"
        aria-labelledby="settings-security-title"
        title={<h2 id="settings-security-title">{t("settings_security")}</h2>}
      >
        <SettingRow title={t("login_password")}>
          <UIAction
            variant="default"
            onClick={() => navigate("/change-password")}
          >
            {t("account_change_password")}{" "}
            <ArrowUpRightIcon aria-hidden="true" />
          </UIAction>
        </SettingRow>
      </UICard>
    </div>
  );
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
      <div className="profile-settings">
        <PageHeader title={t("account_settings")} />
        {isSuper && profile ? (
          <UITabs
            variant="pill"
            key={profile.id}
            className="profile-settings__tabs"
            tabPlacement="top"
            activeKey={section}
            destroyOnHidden={false}
            onChange={(key) =>
              setParams(
                (previous) => {
                  const next = new URLSearchParams(previous);
                  if (key === "preferences") next.delete("section");
                  else next.set("section", key);
                  return next;
                },
                { replace: true }
              )
            }
            items={[
              {
                key: "preferences",
                label: t("settings_preferences_tab"),
                children: preferences
              },
              {
                key: "accounts",
                label: t("settings_model_accounts"),
                children: (
                  <UICard
                    aria-label={t("settings_model_accounts")}
                    role="region"
                  >
                    <ChatGPTConnection adminId={profile.id} />
                  </UICard>
                )
              },
              {
                key: "models",
                label: t("settings_question_model"),
                children: (
                  <UICard
                    aria-label={t("settings_question_model")}
                    role="region"
                  >
                    <AiModels adminId={profile.id} />
                  </UICard>
                )
              }
            ]}
          />
        ) : (
          preferences
        )}
      </div>
    </Theme>
  );
}
