import { afterEach, describe, expect, it, vi } from "vitest";

// env.ts 在模块加载时即读取,故每个用例先 resetModules 再动态 import。
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("env", () => {
  it("未配置时回退到 API 默认路径，词库与试听默认连接真实后端", async () => {
    vi.stubEnv("VITE_API_BASE_URL", undefined);
    vi.stubEnv("VITE_VOICE_EDITOR", undefined);
    vi.stubEnv("VITE_SENTENCE_FORMATTING", undefined);
    vi.stubEnv("VITE_AZURE_PRONUNCIATION_INPUTS", undefined);
    vi.stubEnv("VITE_FORM_SPELLING_REGULARITY", undefined);
    vi.stubEnv("VITE_VOICE_PREVIEW", undefined);
    vi.stubEnv("VITE_ADMIN_TTS_MOCK", undefined);
    vi.stubEnv("VITE_ADMIN_PERMISSION_MOCK", undefined);
    vi.stubEnv("VITE_RELATED_SEARCH_V2", undefined);
    vi.stubEnv("VITE_WORD_CONTENT_COMPLETION", undefined);
    vi.stubEnv("VITE_VOICE_AUDIO_UPLOAD", undefined);
    vi.resetModules();
    const { env } = await import("./env");
    expect(env.API_BASE_URL).toBe("/api/v1");
    expect(env.VOICE_AUDIO_UPLOAD).toBe(!import.meta.env.PROD);
    expect(env.VOICE_EDITOR).toBe(true);
    expect(env.SENTENCE_FORMATTING).toBe(true);
    expect(env.AZURE_PRONUNCIATION_INPUTS).toBe(true);
    expect(env.FORM_SPELLING_REGULARITY).toBe(true);
    expect(env.VOICE_PREVIEW).toBe(true);
    expect(env.ADMIN_TTS_MOCK).toBe(false);
    expect(env.ADMIN_PERMISSION_MOCK).toBe(false);
    expect(env.RELATED_SEARCH_V2).toBe(false);
    expect(env.WORD_CONTENT_COMPLETION).toBe(false);
  });

  it("采用配置的 API 基址", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.com/api/v1");
    vi.resetModules();
    const { env } = await import("./env");
    expect(env.API_BASE_URL).toBe("https://api.example.com/api/v1");
  });

  it("生产环境未配置时默认关闭 mock 与语音实验能力", async () => {
    vi.stubEnv("PROD", true);
    vi.stubEnv("VITE_VOICE_EDITOR", undefined);
    vi.stubEnv("VITE_SENTENCE_FORMATTING", undefined);
    vi.stubEnv("VITE_AZURE_PRONUNCIATION_INPUTS", undefined);
    vi.stubEnv("VITE_FORM_SPELLING_REGULARITY", undefined);
    vi.stubEnv("VITE_VOICE_PREVIEW", undefined);
    vi.stubEnv("VITE_ADMIN_TTS_MOCK", undefined);
    vi.stubEnv("VITE_ADMIN_PERMISSION_MOCK", undefined);
    vi.resetModules();
    const { env } = await import("./env");
    expect(env.VOICE_EDITOR).toBe(false);
    expect(env.SENTENCE_FORMATTING).toBe(false);
    expect(env.AZURE_PRONUNCIATION_INPUTS).toBe(false);
    expect(env.FORM_SPELLING_REGULARITY).toBe(false);
    expect(env.VOICE_PREVIEW).toBe(false);
    expect(env.ADMIN_TTS_MOCK).toBe(false);
    expect(env.ADMIN_PERMISSION_MOCK).toBe(false);
  });

  it.each([
    ["VITE_FORM_SPELLING_REGULARITY", "true", true],
    ["VITE_FORM_SPELLING_REGULARITY", "false", false],
    ["VITE_AZURE_PRONUNCIATION_INPUTS", "true", true],
    ["VITE_AZURE_PRONUNCIATION_INPUTS", "false", false],
    ["VITE_VOICE_EDITOR", "true", true],
    ["VITE_VOICE_EDITOR", "false", false],
    ["VITE_SENTENCE_FORMATTING", "true", true],
    ["VITE_SENTENCE_FORMATTING", "false", false],
    ["VITE_VOICE_PREVIEW", "true", true],
    ["VITE_VOICE_PREVIEW", "false", false],
    ["VITE_ADMIN_TTS_MOCK", "true", true],
    ["VITE_ADMIN_TTS_MOCK", "false", false],
    ["VITE_ADMIN_PERMISSION_MOCK", "true", true],
    ["VITE_ADMIN_PERMISSION_MOCK", "false", false],
    ["VITE_RELATED_SEARCH_V2", "true", true],
    ["VITE_RELATED_SEARCH_V2", "false", false],
    ["VITE_WORD_CONTENT_COMPLETION", "true", true],
    ["VITE_WORD_CONTENT_COMPLETION", "false", false],
    ["VITE_VOICE_AUDIO_UPLOAD", "true", true],
    ["VITE_VOICE_AUDIO_UPLOAD", "false", false]
  ] as const)("严格解析 %s=%s", async (name, value, expected) => {
    vi.stubEnv(name, value);
    vi.resetModules();
    const { env } = await import("./env");
    const key = name.replace("VITE_", "") as
      | "FORM_SPELLING_REGULARITY"
      | "AZURE_PRONUNCIATION_INPUTS"
      | "VOICE_EDITOR"
      | "SENTENCE_FORMATTING"
      | "VOICE_PREVIEW"
      | "ADMIN_TTS_MOCK"
      | "ADMIN_PERMISSION_MOCK"
      | "RELATED_SEARCH_V2"
      | "WORD_CONTENT_COMPLETION"
      | "VOICE_AUDIO_UPLOAD";
    expect(env[key]).toBe(expected);
  });

  it.each(["1", "yes", "TRUE", " false "])(
    "TTS mock 拒绝模糊布尔值 %s",
    async (value) => {
      vi.stubEnv("VITE_ADMIN_TTS_MOCK", value);
      vi.resetModules();
      await expect(import("./env")).rejects.toThrow(
        "VITE_ADMIN_TTS_MOCK 只能是"
      );
    }
  );

  it.each(["1", "yes", "TRUE", " false "])(
    "权限页 mock 拒绝模糊布尔值 %s",
    async (value) => {
      vi.stubEnv("VITE_ADMIN_PERMISSION_MOCK", value);
      vi.resetModules();
      await expect(import("./env")).rejects.toThrow(
        "VITE_ADMIN_PERMISSION_MOCK 只能是"
      );
    }
  );
});

describe("admin TTS mock production policy", () => {
  it("生产环境开启 TTS mock 时 fail closed", async () => {
    const { assertAdminTtsMockAllowed } = await import("./env-flags");
    expect(() => assertAdminTtsMockAllowed(true, true)).toThrow(
      "仅开发环境或 test mode 构建允许启用 VITE_ADMIN_TTS_MOCK"
    );
  });

  it("生产环境开启权限页 mock 时 fail closed，包括 test mode 构建", async () => {
    const { assertAdminPermissionMockAllowed } = await import("./env-flags");
    expect(() => assertAdminPermissionMockAllowed(true, true)).toThrow(
      "仅开发环境允许启用 VITE_ADMIN_PERMISSION_MOCK"
    );
    expect(() => assertAdminPermissionMockAllowed(true, true, "test")).toThrow(
      "仅开发环境允许启用 VITE_ADMIN_PERMISSION_MOCK"
    );
  });

  it("非生产、test mode 或关闭时允许启动", async () => {
    const { assertAdminTtsMockAllowed } = await import("./env-flags");
    const { assertAdminPermissionMockAllowed } = await import("./env-flags");
    expect(() => assertAdminTtsMockAllowed(true, false)).not.toThrow();
    expect(() => assertAdminTtsMockAllowed(true, true, "test")).not.toThrow();
    expect(() => assertAdminTtsMockAllowed(false, true)).not.toThrow();
    expect(() => assertAdminPermissionMockAllowed(true, false)).not.toThrow();
    expect(() => assertAdminPermissionMockAllowed(false, true)).not.toThrow();
  });
});
