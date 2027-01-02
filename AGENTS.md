# AGENTS.md

天生会背平台后台。主应用在 `apps/admin`，使用 Vite、React Router 和 TanStack Query。开发环境使用 Node 24.19.0、pnpm 10.33.0。 [环境、共享包和发布入口](README.md)

## 开发与交付

- 先 `git fetch origin`，从最新 `origin/main` 建任务分支和独立 worktree，默认 `codex/<slug>`。复用同一任务已有的 worktree 和 PR，保留用户改动。通过 PR 进入 `main`。
- 提交和推送使用 [原生 hooks](lefthook.yml)。提交前按文件运行格式化和 lint，提交信息用 commitlint，推送前运行 `pnpm typecheck`。禁止绕过 hooks。按授权范围提交、推送、合并和发布。
- 按改动风险运行受影响检查，CI 汇总为 `verify`。纯文档改动校验格式、引用和规则与实现的一致性。

## 界面与接口

- Admin 只面向桌面端，设计、开发和验收均无需适配或测试手机端。界面规范中的「窄屏」指较窄的桌面浏览器窗口，验收覆盖 1440px 桌面和较窄的桌面窗口。
- 修改页面、样式或后台共享控件前，读 [Admin 界面规范](apps/admin/style.md) 和最接近的样板。复用 `@nyaapet/ui/admin/*` 与 `@tsz/voice-editor/editor`，遵守组件、可访问性和界面文案规则。样式改动通过 `pnpm check:admin-ui`，修复后按规范收紧偏差基线，交付前执行第 8 节自查。
- Admin 统一使用 `@nyaapet/ui/admin/*` 与 `@tsz/voice-editor/editor`，不再引入 `@nyaapet/ui`。其他页面和共享组件沿用对应内部入口。
- 业务请求用 `@tsz/api-client`，鉴权和请求内核沿用 `@tsz/shared/auth` 与共享客户端，页面使用现有门禁。wire 类型保留 snake_case，按本任务选定的 `tsz-rust` OpenAPI 和实现核对。共用实现由 `tsz` 维护，通过锁定版本的共享包消费。

## 技能选择与任务阶段

- 工程任务先使用 `task-control` 输出任务卡和执行计划，按检查点汇报。范围、架构、数据迁移或交付终点发生变化时暂停确认。
- UI 研究才使用 `ui-research`。Admin 页面实现或视觉改版使用 `design-taste-frontend`，先完成核心流程和少量关键状态；UI 规范审查再使用 `web-design-guidelines`。
- 动画实现使用 `animate`。只有代码明确采用 GSAP 时才追加一个相关 GSAP 技能，不同时加载多个同类动画技能。
- 测试、PR 和部署分别使用项目级 `test`、`ship` 和 `deploy` 入口。小改动先跑定向检查，不自动扩展为全仓重型验证。
- 真实页面优先使用 Codex 内置浏览器。内置浏览器无法使用时，报告已完成的代码或 HTTP 验证，不自动切换到其他浏览器。

## tshb-test 临时测试数据

- 真实页面使用 Codex 内置浏览器，按 [真实后端验收](.agents/skills/test/references/real-backend-acceptance.md) 核实实际前后端版本、代理、mock 和保存后回读。联调与部署冒烟使用独占批次，创建前记录 fixture 的归属、精确 ID、依赖和清理方式。
- OSS 语音和图片使用 `tshb-test-assets/temporary-tests/<run-id>/`。按 [OSS 清理流程](.agents/skills/test/references/oss-test-resources.md) 先验证列举、版本读取和永久删除权限，确认目标端点支持隔离后再创建对象。
- 验收结束、失败或中断恢复时，自动清理本次批次的全部对象版本、删除标记和专属登记，并独立复查。仅按已核实的归属与引用、以精确 ID 和依赖顺序清理，保护共享账号、正常数据和发布记录。同一已授权范围直接清理，正常结果合并进验收报告。归属不明、有正常业务引用或实际清理失败时报告具体残留。
