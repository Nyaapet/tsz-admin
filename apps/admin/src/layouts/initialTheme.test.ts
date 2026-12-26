import { JSDOM } from "jsdom";
import { expect, it } from "vitest";
import { initialThemeScript } from "./initialTheme";

it.each([
  ["dark", false, "dark"],
  ["light", true, "light"],
  [null, true, "dark"],
  ["system", false, "light"],
  ["system", true, "dark"],
  ["broken", false, "light"]
] as const)(
  "首屏在加载应用前确定主题，保存值 %s 优先于系统",
  (stored, dark, expected) => {
    const dom = new JSDOM("<!doctype html><html></html>", {
      url: "https://example.test/",
      runScripts: "outside-only"
    });
    const w = dom.window;
    try {
      w.matchMedia = () => ({ matches: dark }) as MediaQueryList;
      if (stored) w.localStorage.setItem("tsz:admin:dashboard-theme", stored);
      w.eval(initialThemeScript(false));
      expect(w.document.documentElement.dataset.adminCanvas).toBe(expected);
      expect(w.localStorage.getItem("tsz:admin:dashboard-theme")).toBe(stored);
    } finally {
      w.close();
    }
  }
);
it("组件预览与业务界面分别读取自己的偏好", () => {
  const dom = new JSDOM("<!doctype html>", {
    url: "https://example.test/",
    runScripts: "outside-only"
  });
  const w = dom.window;
  try {
    w.localStorage.setItem("tsz:admin:dashboard-theme", "dark");
    w.localStorage.setItem(
      "tsz:admin:catalog-appearance",
      JSON.stringify({ mode: "light" })
    );
    w.eval(initialThemeScript(true));
    expect(w.document.documentElement.dataset.adminCanvas).toBe("light");
    w.eval(initialThemeScript(false));
    expect(w.document.documentElement.dataset.adminCanvas).toBe("dark");
  } finally {
    w.close();
  }
});
it("存储受限时跟随系统，无媒体查询时仍能启动", () => {
  const dom = new JSDOM("<!doctype html>", { runScripts: "outside-only" });
  const w = dom.window;
  try {
    w.eval(initialThemeScript(false));
    expect(w.document.documentElement.dataset.adminCanvas).toBe("light");
    w.matchMedia = () => ({ matches: true }) as MediaQueryList;
    w.eval(initialThemeScript(false));
    expect(w.document.documentElement.dataset.adminCanvas).toBe("dark");
  } finally {
    w.close();
  }
});
