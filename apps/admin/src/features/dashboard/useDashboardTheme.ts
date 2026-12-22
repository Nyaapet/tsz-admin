import { useEffect, useState } from "react";

type Theme = "dark" | "light";
const storageKey = "tsz:admin:dashboard-theme";
const darkQuery = "(prefers-color-scheme: dark)";

function readPreference(): Theme | undefined {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // 禁用本地存储时仍允许本次会话切换外观。
  }
}

export function useDashboardTheme(active: boolean) {
  const [preference, setPreference] = useState(readPreference);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia(darkQuery).matches
  );
  useEffect(() => {
    if (!active || preference) return;
    const media = window.matchMedia(darkQuery);
    const sync = () => setSystemDark(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [active, preference]);

  const theme = preference ?? (systemDark ? "dark" : "light");
  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setPreference(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // 保留内存中的选择。
    }
  }
  return { theme: active ? theme : undefined, toggle };
}
