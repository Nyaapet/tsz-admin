# Admin 生产热修发布与回退

生产主线版本继续使用 [手动镜像工作流](../.github/workflows/production-image.yml)。只需从当前生产版本回移修复时，使用正式版本标签的 [CI 工作流](../.github/workflows/ci.yml)。

## 构建热修镜像

1. 从生产 `/version.json`、活动镜像和发布回执核实当前 Admin 的源码提交。基于该提交开独立热修分支，只回移已授权的修复。如果生产基线尚无标签打包流程，也从 `main` 移植流程及其检查。审查完整差异，核对共享依赖、候选及回退版本与生产 API 的兼容性。
2. 推送指向审查通过的提交的正式版本标签 `vX.Y.Z`。标签 CI 运行质量检查、全量测试与覆盖率检查。只有同仓正式标签的 push CI 通过 `verify` 后，`production-hotfix-image` 才会读取同一次运行、同一次 attempt 的 Admin 生产包并封装 Linux/amd64 镜像。预发布标签按原有路径校验静态包。
3. 使用整个 CI 成功后生成的 `production-admin-<sha>-attempt-<attempt>`。如果只重跑失败任务导致当前 attempt 缺少生产包，需要重跑整个 CI。若代码发生变化，使用新标签。
4. 核对 `image.json`、`release.json` 和 `candidate.json` 的仓库、组件、标签、提交与 Git tree、CI run/attempt 和生产配置。校验镜像归档、静态包归档和制品摘要。Docker 载入后核对镜像 ID 和镜像内的 `version.json`。标签 CI 完成镜像打包后，生产切换仍按运维步骤执行。

## 切换与回退

按 [前端生产发布与回退](https://github.com/Nyaapet/tsz/blob/main/deploy/production-frontend.md) 执行单服务切换。在每个服务节点记录当前 Admin 和 Web 镜像 ID、Nginx 和 API 容器身份、活动版本及配置，保存原镜像归档并校验摘要。先用隔离容器验证候选镜像和回退镜像。

逐节点切换 Admin。每次切换后回读版本、HTTPS 登录页及入口资源、匿名 API 响应，并确认 Web 和 API 仍是发布前的版本。所有节点切换后，在内置浏览器验证真实登录、回跳及刷新恢复。

任一节点冒烟失败时，先停止继续切换。用备份中已核对的原 Admin 镜像 ID 恢复本次已切换的节点。若镜像需要重新载入，先核对归档 SHA-256。沿用单服务切换命令，并校验和重载 Nginx。逐节点及从公网复查旧版本、登录页和匿名 API，同时核对 Web 和 API。保留新旧制品和失败或回退记录。
