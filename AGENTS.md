# AGENTS.md

天生会背平台后台。使用 Node 24.19.0、pnpm 10.33.0、Vite、React Router 和 TanStack Query。

- 从最新 `origin/main` 开任务分支和 worktree，提交走原生 hooks，通过 PR 进入 main。
- 后台界面遵循 [Admin 界面规范](apps/admin/style.md)，样式修改须通过 `pnpm check:admin-ui`。
- 业务请求用 `@tsz/api-client`。wire 类型以 `Nyaapet/tsz-rust` 的 OpenAPI 和实际实现为准，保留 snake_case。
- 后台使用 `@tsz/ui/admin/*` 和 `@tsz/voice-editor/editor`。鉴权与共用请求逻辑沿用共享实现。
- 日常使用 `pnpm dev`、`pnpm lint`、`pnpm typecheck` 和 `pnpm test`。CI 生成本仓覆盖率报告和 Admin 发布包。
- 真实测试环境的临时对象、数据与资源按 [真实后端验收](.agents/skills/test/references/real-backend-acceptance.md) 隔离并清理，OSS 使用任务唯一批次前缀并保留清理凭证。
- 拆仓主记录在 [Web 仓方案](https://github.com/Nyaapet/tsz/blob/main/docs/features/split-frontend-repositories/plan.md)。鉴权、请求、wire 类型和语音只读由锁定版本的 `@nyaapet/tsz-frontend-core` 提供。沿用 `@tsz/*` 入口，更新时同步更新本仓锁文件。
