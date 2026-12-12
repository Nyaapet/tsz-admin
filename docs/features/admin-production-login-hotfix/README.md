# Admin 生产登录热修

生产基线为 Admin `1.1.22`（`684c9e89`），API 为 `90dfdcca`。回移 [PR #51](https://github.com/Nyaapet/tsz-admin/pull/51) 的登录过渡和重试处理，沿用基线的共享包、权限和 API。验收从登录提交开始，记录同一表单持续显示「登录中」直至工作台，检查刷新恢复、回跳及已使用验证码的失败恢复。

## 构建与验收

1. 在已审核的生产基线热修提交上推送正式版本标签 `vX.Y.Z`。标签 CI 运行质量检查、全量分片测试和覆盖率检查。
2. `production-hotfix-image` 在 `verify` 成功后校验同一次 CI 的 Admin 生产包，检查镜像内制品和登录页，再输出 Linux/amd64 镜像及校验回执。如果只重跑失败任务导致当前 attempt 没有生产包，重跑全部任务生成同一次 attempt 的制品。
3. 消费完整成功的标签 push CI 制品。核对提交、Git tree、标签、CI run/attempt、配置、归档摘要和镜像 ID。确认现场 API 仍与热修及回退版本兼容。本次 API 的发布检查请求增加了可选布尔字段 `poll_only` 和可选的 `X-TSZ-Test-Run` 请求头。复核了这两处兼容性差异、原有请求和登录契约。
4. 按 [前端生产发布与回退](https://github.com/Nyaapet/tsz/blob/main/deploy/production-frontend.md) 保留旧镜像及发布证据。在两个生产节点分别验证候选与回退镜像，逐节点切换 Admin 并回读版本、登录页和同源 API。任一节点切换后冒烟失败时恢复已切换节点，确认对端服务状态。
5. 公网版本一致后，通过内置浏览器验收真实登录和刷新恢复。记录生产 Admin 版本、CI 和回退镜像。

主线生产镜像仍由手动工作流构建。标签 CI 只打包镜像，生产切换在独立的运维步骤完成。
