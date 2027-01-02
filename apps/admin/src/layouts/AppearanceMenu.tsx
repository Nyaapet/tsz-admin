import { useRef } from "react";
import { CheckIcon, MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import type { AppearanceMode } from "@nyaapet/ui/admin/appearance";
import { Button } from "@nyaapet/ui/admin/display";
import { Dropdown } from "@nyaapet/ui/admin/overlays";
import { useAdminTranslation } from "@/i18n";

const modes = ["light", "dark", "system"] as const;
const icons = { light: SunIcon, dark: MoonIcon, system: MonitorIcon };

export function AppearanceMenu({
  mode,
  onChange
}: {
  mode: AppearanceMode;
  onChange: (mode: AppearanceMode) => void;
}) {
  const { t } = useAdminTranslation();
  const trigger = useRef<HTMLButtonElement>(null);
  const Icon = icons[mode];
  const title = t("dashboard_appearance", { mode: t(`dashboard_${mode}`) });
  return (
    <Dropdown
      placement="bottomRight"
      trigger="click"
      classNames={{ container: "dashboard-appearance-menu" }}
      menu={{
        "aria-label": title,
        selectedKeys: [mode],
        items: modes.map((value) => {
          const ModeIcon = icons[value];
          return {
            key: value,
            radioChecked: mode === value,
            icon: <ModeIcon size={16} />,
            label: (
              <>
                {t(`dashboard_${value}`)}
                <CheckIcon size={16} aria-hidden="true" />
              </>
            ),
            onClick: () => {
              onChange(value);
              trigger.current?.focus({ preventScroll: true });
            }
          };
        })
      }}
    >
      <Button
        ref={trigger}
        type="text"
        className="dashboard-theme-toggle"
        aria-label={title}
        title={title}
        icon={<Icon />}
      />
    </Dropdown>
  );
}
