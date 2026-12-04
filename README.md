# 天生会背平台后台

`apps/admin` 是独立的 Vite 应用。使用 Node 24.19.0 和 pnpm 10.33.0。

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm build
```

本地开发代理默认指向 `http://localhost:8383/api/v1`。可在 `apps/admin/.env.local` 通过 `BACKEND_API_URL` 指定实际环境。

本仓 CI 校验 Admin 及其依赖。可信主线和版本标签构建 Admin 发布包。前端拆分、依赖升级和发布来源切换统一记录在 [拆仓方案](https://github.com/Nyaapet/tsz/blob/main/docs/features/split-frontend-repositories/plan.md)。
