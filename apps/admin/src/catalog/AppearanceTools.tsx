import { useEffect, useState, type CSSProperties } from "react";
import { Moon, Sun, Monitor, RotateCcw } from "lucide-react";
import { Button } from "@nyaapet/ui/admin/display";
import { ColorPicker, Segmented } from "@nyaapet/ui/admin/forms";
import { RadioGroup, RadioGroupItem } from "@nyaapet/ui/components";
import {
  defaultAccent,
  isAccent,
  useAdminAppearance,
  type AppearanceMode
} from "@nyaapet/ui/admin/appearance";
import { catalogThemeKey as key } from "@/layouts/initialTheme";
import { useAdminCanvas } from "@/features/dashboard/useDashboardTheme";

const colors = [
  ["蓝色", defaultAccent],
  ["紫色", "#9252d8"],
  ["玫红", "#df3c78"],
  ["橙色", "#f07817"],
  ["青绿", "#008c7c"],
  ["石墨", "#697581"]
] as const;
type Preferences = { mode: AppearanceMode; accent: string };
function read(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    return {
      mode:
        value?.mode === "dark" || value?.mode === "light"
          ? value.mode
          : "system",
      accent: isAccent(value?.accent) ? value.accent : defaultAccent
    };
  } catch {
    return { mode: "system", accent: defaultAccent };
  }
}

export function AppearanceTools() {
  const [prefs, setPrefs] = useState(read);
  const theme = useAdminAppearance(prefs);
  useAdminCanvas(theme);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) setPrefs(read());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function update(partial: Partial<Preferences>) {
    const next = { ...prefs, ...partial };
    setPrefs(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* 本地文件或隐私模式仍支持当前会话。 */
    }
  }
  return (
    <div className="catalog-appearance">
      <div className="accent-tools">
        <span className="accent-title">主题色</span>
        <RadioGroup
          aria-label="主题色"
          className="accent-options"
          value={prefs.accent}
          onValueChange={(accent) => update({ accent })}
        >
          {colors.map(([label, value]) => (
            <RadioGroupItem
              key={value}
              aria-label={label}
              title={label}
              value={value}
              style={{ "--swatch": value } as CSSProperties}
            />
          ))}
        </RadioGroup>
        <ColorPicker
          aria-label="自定义主题色"
          value={prefs.accent}
          onChange={(color) => update({ accent: color.toHexString() })}
          showText={(color) => <code>{color.toHexString().toUpperCase()}</code>}
        />
        <Button
          className="accent-reset"
          icon={<RotateCcw />}
          type="text"
          title="恢复默认主题色"
          aria-label="恢复默认主题色"
          onClick={() => update({ accent: defaultAccent })}
        />
      </div>
      <Segmented<AppearanceMode>
        className="catalog-themes"
        aria-label="外观"
        value={prefs.mode}
        onChange={(mode) => update({ mode })}
        options={[
          {
            value: "light",
            label: (
              <>
                <Sun />
                <span className="sr-only">浅色</span>
              </>
            ),
            title: "浅色"
          },
          {
            value: "dark",
            label: (
              <>
                <Moon />
                <span className="sr-only">深色</span>
              </>
            ),
            title: "深色"
          },
          {
            value: "system",
            label: (
              <>
                <Monitor />
                <span className="sr-only">跟随系统</span>
              </>
            ),
            title: "跟随系统"
          }
        ]}
      />
    </div>
  );
}
