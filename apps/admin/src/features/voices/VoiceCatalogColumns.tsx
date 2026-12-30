import { Columns3Icon } from "lucide-react";
import { useState } from "react";
import { Button, Typography } from "@tsz/ui/admin/display";
import { Checkbox } from "@tsz/ui/admin/forms";
import { Modal } from "@tsz/ui/admin/overlays";
import { useColumnSettings } from "@/components/useColumnSettings";
import { useTableTranslation } from "@/components/table-i18n";
import { useVoiceTranslation } from "./i18n";

export function useVoiceCatalogColumns(disabled: boolean) {
  const { t } = useVoiceTranslation();
  const { t: table } = useTableTranslation();
  const labels = {
    accent: t("accent_classification"),
    locale: t("catalog_locale"),
    age: t("age_group"),
    description: t("catalog_description"),
    scenario: t("suggested_scenarios"),
    model: t("model"),
    gender: t("gender"),
    style: t("available_styles"),
    role: t("available_roles"),
    id: t("catalog_id")
  };
  const defaults = Object.entries(labels).map(([key, label]) => ({
    key,
    label,
    visible: !["gender", "style", "role", "id"].includes(key),
    fixed: false as const
  }));
  // 音色和操作始终可用，列偏好仅作用于中间的资料字段。
  const settings = useColumnSettings("voice-library", defaults);
  const visible = new Set(
    settings.columns.filter((c) => c.visible).map((c) => c.key)
  );
  const [pending, setPending] = useState<Set<string>>();
  const control = (
    <>
      <Button
        type="text"
        icon={<Columns3Icon />}
        disabled={disabled}
        onClick={() => setPending(visible)}
      >
        {table("settings")}
      </Button>
      <Modal
        open={!!pending}
        width={480}
        title={table("settings_panel")}
        onCancel={() => setPending(undefined)}
        footer={
          <div className="voice-catalog-column-footer">
            <Button
              type="text"
              onClick={() =>
                setPending(
                  new Set(defaults.filter((c) => c.visible).map((c) => c.key))
                )
              }
            >
              {table("reset")}
            </Button>
            <Button onClick={() => setPending(undefined)}>{t("cancel")}</Button>
            <Button
              type="primary"
              disabled={disabled || !pending?.size}
              onClick={() => {
                if (!pending?.size) return;
                if (defaults.every((c) => c.visible === pending.has(c.key)))
                  settings.reset();
                else
                  settings.update(
                    defaults.map((c) => ({ ...c, visible: pending.has(c.key) }))
                  );
                setPending(undefined);
              }}
            >
              {t("catalog_apply")}
            </Button>
          </div>
        }
      >
        <Typography.Text type="secondary">
          {t("catalog_fixed_hint")}
        </Typography.Text>
        <div className="voice-catalog-columns">
          {defaults.map(({ key, label }) => (
            <Checkbox
              key={key}
              checked={!!pending?.has(key)}
              onChange={(e) => {
                const next = new Set(pending);
                if (e.target.checked) next.add(key);
                else next.delete(key);
                setPending(next);
              }}
            >
              {label}
            </Checkbox>
          ))}
        </div>
      </Modal>
    </>
  );
  return { visible, control, labels };
}
