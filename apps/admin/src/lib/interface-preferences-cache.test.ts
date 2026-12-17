import { describe, expect, it } from "vitest";
import {
  createInterfacePreferences,
  interfaceLocaleStorageKey
} from "@tsz/shared/i18n/preferences";

describe("管理员界面语言缓存", () => {
  it.each([false, true])(
    "服务端明确清空语言后跟随浏览器，缓存删除失败为 %s",
    async (removeFails) => {
      const cache = new Map<string, string>();
      const key = interfaceLocaleStorageKey("admin", "admin-a");
      let preference: "en-US" | null = "en-US";
      const controller = createInterfacePreferences({
        surface: "admin",
        getSession: () => ({ accountId: "admin-a", generation: 1 }),
        capabilities: async () => ({
          schema_version: 1,
          preference_version: 1,
          default_locale: "zh-Hans",
          supported_locales: ["zh-Hans", "en-US"]
        }),
        read: async () => preference,
        write: async (value) => value,
        browserLanguages: () => ["zh-CN"],
        getStorage: () => ({
          getItem: (item) => cache.get(item) ?? null,
          setItem: (item, value) => cache.set(item, value),
          removeItem: (item) => {
            if (removeFails) throw new Error("storage blocked");
            cache.delete(item);
          }
        })
      });

      await controller.refresh();
      await controller.save("en-US");
      expect(cache.get(key)).toBe("en-US");
      preference = null;
      await controller.refresh();
      expect(controller.getSnapshot().preference).toBeNull();
      expect(controller.getSnapshot().locale).toBe("zh-Hans");
      if (!removeFails) expect(cache.has(key)).toBe(false);
    }
  );

  it("旧接口缺少语言字段时保留账号缓存", async () => {
    const key = interfaceLocaleStorageKey("admin", "admin-a");
    const cache = new Map([[key, "en-US"]]);
    const controller = createInterfacePreferences({
      surface: "admin",
      getSession: () => ({ accountId: "admin-a", generation: 1 }),
      capabilities: async () => ({
        schema_version: 1,
        preference_version: 1,
        default_locale: "zh-Hans",
        supported_locales: ["zh-Hans", "en-US"]
      }),
      read: async () => undefined,
      write: async (value) => value,
      browserLanguages: () => ["zh-CN"],
      getStorage: () => ({
        getItem: (item) => cache.get(item) ?? null,
        setItem: (item, value) => cache.set(item, value),
        removeItem: (item) => cache.delete(item)
      })
    });
    await controller.refresh();
    expect(controller.getSnapshot().locale).toBe("en-US");
    expect(cache.get(key)).toBe("en-US");
  });
});
