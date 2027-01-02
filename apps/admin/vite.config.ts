import { resourceRecoveryScript } from "@nyaapet/tsz-frontend-core/resource-recovery";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
// 从 vitest/config 导入 defineConfig：既是合法的 Vite 配置，又能给 `test` 字段类型，
// 从而把测试配置并入本文件——@ 别名与 plugins 只此一处，避免三处（vite/vitest/tsconfig）漂移。
import { defineConfig } from "vitest/config";
import {
  assertAdminPermissionMockAllowed,
  assertAdminTtsMockAllowed,
  parseBooleanEnvFlag
} from "./src/lib/env-flags.ts";
import { initialThemeScript } from "./src/layouts/initialTheme.ts";
import { buildAdminDevProxy } from "./src/lib/dev-proxy.ts";

const { version: adminVersion } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8")
) as { version: string };

// dev 代理配置：把 /api/v1/* 转发到后端，保证 refresh 的 HttpOnly cookie 与请求同源。
// 复用 web 相同的 BACKEND_API_URL（默认已含 /api/v1 前缀），行为与旧 next.config
// rewrites 一致：/api/v1/<rest> → <BACKEND_API_URL>/<rest>。指向测试线时把它写进
// 本地地址写进 apps/admin/.env.local；线上测试地址写进 .env.test，并通过
// `pnpm dev:test`（Vite 的 test mode）加载。
// 生产由 nginx 在子域层做同样的分流（见 deploy/nginx）。
function buildDevProxy(mode: string) {
  // 读 .env / .env.local（含非 VITE_ 前缀的 BACKEND_API_URL——Vite 不会把它自动注入
  // process.env，须用 loadEnv 显式读，与 web 的 .env.local 约定保持一致）。
  const env = loadEnv(mode, process.cwd(), "");
  return buildAdminDevProxy(env.BACKEND_API_URL);
}

// 入口依赖和按路由加载的第三方库分别按包名分块，业务变更可复用浏览器缓存。
function nodeModulePath(moduleId: string): string[] | null {
  const index = moduleId.lastIndexOf("node_modules");
  if (index < 0) return null;
  return moduleId.slice(index + "node_modules".length + 1).split(/[\\/]/);
}

function packageName(moduleId: string): string | null {
  const [first, second = ""] = nodeModulePath(moduleId) ?? [];
  if (!first) return null;
  // Keep the published TSZ modules split by their consumers, as in the workspace.
  if (first === "@nyaapet" && second === "tsz-frontend-core") return null;
  const pkg = first.startsWith("@") ? `${first.slice(1)}-${second}` : first;
  return pkg.replace(/[^\w-]/g, "-");
}

function initialPackageChunk(moduleId: string): string | null {
  const pkg = packageName(moduleId);
  return pkg ? `vendor-initial-${pkg}` : null;
}

function packageChunk(moduleId: string): string | null {
  const pkg = packageName(moduleId);
  return pkg ? `vendor-${pkg}` : null;
}

export default defineConfig(({ mode, command }) => {
  const buildEnv = loadEnv(mode, process.cwd(), "");
  const production = command === "build" || mode === "production";
  const adminTtsMock = parseBooleanEnvFlag(
    buildEnv.VITE_ADMIN_TTS_MOCK,
    "VITE_ADMIN_TTS_MOCK",
    false
  );
  const adminPermissionMock = parseBooleanEnvFlag(
    buildEnv.VITE_ADMIN_PERMISSION_MOCK,
    "VITE_ADMIN_PERMISSION_MOCK",
    false
  );

  // production mode 禁止携带 mock；仅 tshb-test 的显式 test mode 构建可用于验收。
  assertAdminTtsMockAllowed(adminTtsMock, production, mode);
  assertAdminPermissionMockAllowed(adminPermissionMock, production, mode);

  // dev 代理只在启动开发服务器（command === "serve"）时需要；`vite build` 产出的是纯
  // 静态包，不经这个代理，故其相关校验也不应耦合进构建成败——只在 serve 时构建代理。
  const server =
    command === "serve"
      ? { port: 3001, proxy: buildDevProxy(mode) }
      : undefined;

  const releaseId = process.env.TSZ_RELEASE_ID ?? `local-${randomUUID()}`;
  const appVersion = process.env.TSZ_APP_VERSION ?? adminVersion;
  const initialCss = readFileSync(
    new URL("./src/layouts/initial-theme.css", import.meta.url),
    "utf8"
  );
  return {
    define: {
      __TSZ_RELEASE_ID__: JSON.stringify(releaseId),
      __TSZ_APP_VERSION__: JSON.stringify(appVersion)
    },
    plugins: [
      react(),
      {
        name: "admin-initial-theme",
        transformIndexHtml: {
          order: "post",
          handler(html, context) {
            const script = initialThemeScript(
              context.filename.endsWith("catalog.html")
            );
            return html.replace(
              '<meta charset="UTF-8" />',
              (charset) =>
                `${charset}<script>${script}</script><style>${initialCss}</style>`
            );
          }
        }
      },
      {
        name: "release-identity",
        apply: "build",
        transformIndexHtml(html) {
          return html.replace(
            '<meta charset="UTF-8" />',
            `<meta charset="UTF-8" /><script>${resourceRecoveryScript(releaseId, ["/assets/"], { protection: "registered" })}</script>`
          );
        },
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "version.json",
            source: JSON.stringify({
              release_id: releaseId,
              app_version: appVersion
            })
          });
        }
      }
    ],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url))
      }
    },
    server,
    build: {
      target: ["chrome111", "edge111", "firefox114", "safari15.2", "ios15.2"],
      rolldownOptions: {
        output: {
          codeSplitting: {
            // priority 高的先认领模块（连同其未被认领的依赖）。
            groups: [
              {
                name: initialPackageChunk,
                debugName: "initial-packages",
                tags: ["$initial"],
                priority: 30
              },
              { name: packageChunk, debugName: "packages", priority: 10 }
            ]
          }
        }
      }
    },
    // 平台后台应用层测试：jsdom + React。别名复用上面的 resolve.alias。
    test: {
      name: "admin",
      environment: "jsdom",
      setupFiles: ["./vitest.setup.ts"],
      include: ["src/**/*.test.{ts,tsx}"],
      server: { deps: { inline: ["@nyaapet/ui"] } }
    }
  };
});
