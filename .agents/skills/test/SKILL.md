---
name: test
description: tsz-admin 项目的测试与真实后端验收流程。用于补测、复现、代码改动验证和测试服页面验收。
metadata:
  version: "1.0.0"
---

# tsz-admin 测试流程

先读取仓库根目录 `AGENTS.md`、`README.md` 和与改动最近的测试样板。根据风险选择最低成本的有效验证层，不因小样式改动自动执行全仓重型流程。

## 验证顺序

1. 运行改动直接覆盖的定向测试或复现步骤。
2. 运行受影响包的 typecheck、lint 和格式检查。
3. 页面或共享样式改动运行 `pnpm check:admin-ui`。
4. 跨模块、API 或共享包改动补充受影响的全量测试和 `pnpm typecheck`。
5. 需要真实页面或真实 API 证据时，读取 `references/real-backend-acceptance.md`，使用 Codex 内置浏览器核对实际版本、代理、mock、请求链和保存后回读。
6. 涉及 OSS 语音或图片时，读取 `references/oss-test-resources.md`，使用独占 `temporary-tests/<run-id>/` 批次，并在成功、失败或中断恢复后清理全部版本、删除标记和专属登记。

## 停止条件

- 任务只要求分析或测试设计时，不修改代码、不创建真实数据。
- 同一测试失败连续出现两次时，停止重复运行，分类为代码、测试夹具、环境、CI 或工具问题后再处理。
- 本地 Vite 或测试服无法连接时，记录已完成的代码级和 HTTP 级验证，明确未完成的浏览器链路，不反复切换浏览器。
- 真实后端验收前必须核对前端 checkout、后端版本、API 基址、mock 开关和数据隔离。缺少这些证据时，报告阻塞并继续完成不依赖它们的验证。
- 失败、中断或超时后先核对原进程、远端动作和测试资源状态，再决定是否重试。

## 交付报告

分别报告定向测试、包级检查、全量检查、真实页面验收、临时资源清理和未验证项。测试通过不代表真实后端链路已经验证，局部页面通过不代表整个用户流程已经完成。

真实后端和 OSS 的详细流程见：

- `references/real-backend-acceptance.md`
- `references/oss-test-resources.md`
