# Admin Permission Management UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 将高保真 Apple 风格权限管理设计稿落地到 Admin /permissions，复用智能词库列表样式和现有权限接口。

**Architecture:** 保留 PermissionManagement.tsx 的查询、标签变更和批量入口，把页面骨架、筛选、表格列和抽屉内容改成与 lexicon-next/entry-list.css 同源的工作台布局。PermissionChangeDialog 继续承担服务端逐人预览和提交，列设置继续由 AdminTable 提供。样式集中在 permission-management.css，只引用 Admin 设计变量。

**Tech Stack:** React, TypeScript, TanStack Query, @nyaapet/ui/admin, @tsz/api-client, Vitest, existing Admin CSS tokens.

**Spec:** docs/features/permission-management-ui/design.md and the approved standalone high-fidelity artifact in /Users/darwish/.codex/visualizations/2026/12/26/01a2b212-5402-71f3-ae1b-0b290123203e/permission-ui.

## Global Constraints

- 保留 api.permissionSystem、api.admins.list、服务端 preview/commit、标签版本和冲突恢复。
- 保留列设置能力，其他页面视觉与交互按高保真设计。
- 复用 --ui-* 变量、PageHeader、Card、AdminTable、Drawer、Modal 和现有 Admin 组件。
- wire 数据和接口保持原样，不改 OpenAPI 或后端。
- 页面按 1440px 和较窄桌面验收，不做手机适配。
- 交付前运行受影响测试、pnpm check:admin-ui、pnpm typecheck 和 verification-before-completion 检查。

## Review Focus

- 搜索、筛选或重置后仍要保留选择，并明确显示筛选外项目。由 Task 2 的页面回归测试固定。
- 多板块权限 speech.upload_audio 必须只显示一行且在两个板块筛选中保留同一选择。由 Task 2 的跨板块测试固定。
- 依赖撤销必须按人员显示直接与连带变化，不能前端私自提交。由 Task 3 的预览测试固定。
- 版本冲突、预览失败和保存结果未知不能重复提交旧预览。由既有 PermissionChangeDialog.test.tsx 回归固定。
- 窄桌面长说明和长标签不能造成整页横向滚动。由 Task 4 的浏览器验收固定。

### Task 1: 页面结构与 Apple 工作台样式

**Files:** PermissionManagement.tsx, permission-management.css, PermissionManagement.test.tsx

- [ ] 写失败断言，覆盖页头统计、风险/类型筛选、默认结果工具栏和权限操作列。
- [ ] 运行 focused test，确认旧布局失败。
- [ ] 实现 PageHeader 统计、筛选卡、默认结果工具栏、风险/类型过滤和 Apple 工作台 CSS。保留 AdminTable 和列设置。
- [ ] 运行 focused test，确认现有选择、标签和搜索测试通过。
- [ ] 运行 pnpm check:admin-ui 并修复新 UI token 或 inline style 偏差。

### Task 2: 权限行、详情和选择状态

**Files:** PermissionManagement.tsx, permission-management.css, PermissionManagement.test.tsx

- [ ] 写失败测试，覆盖风险点、范围说明、权限详情、依赖列表、选择工具栏和筛选外选择数量。
- [ ] 运行 focused tests，确认缺失的用户可见行为失败。
- [ ] 实现详情 Drawer、紧凑权限摘要、类型/风险标签、选择工具栏和键盘焦点回返。列设置继续使用 AdminTable。
- [ ] 运行 focused test，确认行选择和标签测试仍通过。

### Task 3: 批量管理员、标签和审计展示

**Files:** PermissionManagement.tsx, PermissionChangeDialog.tsx, permission-management.css, PermissionManagement.test.tsx, PermissionChangeDialog.test.tsx

- [ ] 写失败测试，覆盖 Apple 风格管理员选择器、标签抽屉摘要、审计行详情和影响预览标签。
- [ ] 运行 focused tests，确认展示断言失败而现有契约断言仍有效。
- [ ] 只实现展示变化。保持 permissionCommitFromPreview、服务端依赖集合、catalog version 和 expected versions 不变。
- [ ] 运行两个 focused test 文件，确认批量授权/撤销、标签冲突和未知保存恢复通过。
- [ ] 运行 Admin UI checker，必要时只收紧改动文件基线。

### Task 4: 桌面浏览器验收

**Files:** permission-management.css if needed; browser-only manual verification

- [ ] 构建 Admin。
- [ ] 用 Codex 内置浏览器打开 /permissions。
- [ ] 在 1440px 和较窄桌面检查默认、搜索、风险/类型/板块/标签筛选、选择工具栏、详情 Drawer、标签 Drawer、管理员选择、撤销预览、审计 Drawer、错误/空/403 和深色模式。
- [ ] 只修复观察到的布局或焦点回归，并重跑 focused tests。
- [ ] 运行 pnpm check:admin-ui、focused tests、pnpm typecheck 和 pnpm format:check。

### Task 5: 最终验证

- [ ] pnpm check:admin-ui。
- [ ] pnpm exec vitest run apps/admin/src/features/permissions/PermissionManagement.test.tsx apps/admin/src/features/permissions/PermissionChangeDialog.test.tsx。
- [ ] pnpm typecheck。
- [ ] 检查 git diff，确认 API 和权限边界没有变化，报告未完成的真实后端验收。
