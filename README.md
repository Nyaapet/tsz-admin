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

共用鉴权、API 客户端、wire 类型与语音只读逻辑来自 `tsz` 发布的 `@nyaapet/tsz-frontend-core`。升级时选择明确版本的 GitHub Release tarball，并提交 `pnpm-lock.yaml`。Admin 的 CI 和现场发布仅校验该版本随包发行的 Admin 契约，涵盖后台端点及其依赖的 API 结构。

推送到 `main` 的 CI 全部通过后，[Deploy Admin to tshb-test](.github/workflows/deploy-tshb-test.yml) 会校验该提交的发布包与测试机当前 API，然后发布 Admin。发布只消费对应的 CI 包。凭据由 GitHub 的 `tshb-test` 环境提供，PR、标签和手动打包不会执行发布任务。
