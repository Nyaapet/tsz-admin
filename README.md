# 天生会背平台后台

`apps/admin` 是独立的 Vite 应用。使用 Node 24.19.0 和 pnpm 10.33.0。日常开发和交付规则见 [AGENTS.md](AGENTS.md)。

## 本地开发

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Vite 默认使用端口 3001，将同源 `/api/v1` 代理到 `http://localhost:8383/api/v1`。在 `apps/admin/.env.local` 通过 `BACKEND_API_URL` 指定含 API 基址的完整 URL，修改后重启 Vite。`pnpm dev:test` 使用 Vite 的 `test` mode，可把测试环境地址放在 `apps/admin/.env.test.local`。连接真实后端前核实环境版本和数据隔离。 [环境变量示例](apps/admin/.env.example) · [真实后端验收](.agents/skills/test/references/real-backend-acceptance.md)

日常按改动运行 `pnpm lint`、`pnpm typecheck` 和 `pnpm test`。用 `pnpm build` 构建静态站点，再用 `pnpm --filter @tsz/admin preview` 检查本地产物。发布环境的站点入口负责 API 路由。 [Vite 配置](apps/admin/vite.config.ts) · [Admin 容器 Nginx](apps/admin/deploy/nginx.conf)

构建目标覆盖 iPadOS 15.2.1 的 Safari，包括 11 英寸 iPad Pro 第一代。修改浏览器目标、前置脚本或 PostCSS 插件后，检查生产构建的登录页与后台入口。

## 共享包与 API 契约

`tsz` 维护鉴权、API 客户端、wire 类型和共用语音逻辑，发行 `@nyaapet/tsz-frontend-core`。此仓的 `@tsz/*` 业务入口继续复用这些实现，后台组件和语音编辑界面在本仓维护。升级时用明确版本的 GitHub Release tarball 更新 [共享包一致性测试](scripts/shared-package.test.mjs) 列出的各清单及 `pnpm-lock.yaml`，复核已有补丁，再运行 `pnpm test:shared-package`。 [拆仓与发包记录](https://github.com/Nyaapet/tsz/blob/main/docs/features/split-frontend-repositories/plan.md)

API 以选定的 Rust OpenAPI 和实现为准。`pnpm ci:api-preflight` 从固定目标读取 OpenAPI，校验当前共享包随附的 Admin 契约。测试环境发布时另用同一消费契约校验现场 API。更新固定目标、共享包或发布顺序时核实配套版本。 [CI 的 API 目标](deploy/api-target.json) · [后端对接指南](https://github.com/Nyaapet/tsz-rust/blob/main/docs/frontend-integration.md) · [配套发布清单](https://github.com/Nyaapet/tsz-rust/blob/main/.agents/skills/contract-sync/references/paired-release.md)

## CI 与发布

- CI 校验格式、lint、类型、依赖版本、API 契约和测试分片，汇总检查为 `verify`。可信仓库的 `main` 和 `v*` 标签构建带提交与 CI attempt 的 Admin 发布包。 [CI 工作流](.github/workflows/ci.yml)
- `tshb-test` 自动发布由本仓 `main` 的成功 push CI 触发。工作流核对同一提交和 CI run/attempt 的发布包，以及测试环境当前 API，再部署或复用已验收的 Admin 制品。部署端直接消费对应 CI 包，凭据来自 GitHub 的 `tshb-test` 环境。 [测试环境工作流](.github/workflows/deploy-tshb-test.yml) · [Admin 发布脚本](deploy/deploy-admin.sh)
- 生产镜像由手动工作流核实选定提交的成功主线 CI 后构建和验收。生产切换与回退按前端生产发布流程执行。 [生产镜像工作流](.github/workflows/production-image.yml) · [生产发布与回退](https://github.com/Nyaapet/tsz/blob/main/deploy/production-frontend.md)
- 从当前生产版本回移修复时，可以用正式版本标签的 CI 构建和验收热修镜像。 [Admin 热修发布与回退](deploy/production-hotfix.md)

## 其他文档

- [Admin 界面规范](apps/admin/style.md)
- [词形与发音发布配音的实施及验收记录](docs/features/forms-publication-audio/README.md)
- [词条发布复查和修复的验收记录](docs/features/lexicon-publication-followup/plan.md)
