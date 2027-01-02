# 管理员管理企业级 UI 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 在 `tsz-admin` 中将管理员管理页落地为与智能词库列表同步的 Apple 风格工作台页面，保持现有 API、权限和一次性密码安全约束。

**Architecture:** 页面继续使用现有 `AdminTable`、`PageHeader`、`Card`、`Modal`、`Drawer`、`Dropdown` 与 `GatedButton`。页面新增局部 CSS 负责顶层节奏、筛选区、行操作和移动端布局，公共列设置组件保持原样。管理员业务动作仍由现有 hooks 驱动，权限抽屉继续复用现有版本化预览流程。

**Tech Stack:** React, TypeScript, React Router, TanStack Query, `@nyaapet/ui/admin`, Lucide, Vitest, Testing Library。

**Spec:** `/Users/darwish/.codex/visualizations/2026/12/26/01a2b211-aeb6-72d2-b836-9db38b5b545e/design/index.html`

## Global Constraints

- 不改 `AdminTable`、`ColumnSettings` 及列设置持久化样式。
- 保持现有 API、snake_case wire 类型、权限判定、分页 1 基和一次性密码串行保护。
- 只引用后台设计变量，不新增颜色、字体、圆角或阴影字面量。
- 管理员页继续使用唯一 `PageHeader` 和 `Card` 骨架。
- 加载、空、错误状态分别表达，错误保留重试入口。
- 列表行操作最多三个可见入口，编辑、启禁用、重置放入更多菜单。

## Review Focus

- 同名管理员：操作菜单和确认框必须带手机号与当前状态。测试归属 `AdminManagement.test.tsx`。
- 权限依赖：取消基础权限后，预览必须按服务端返回的实际差异显示。测试归属 `AdminPermissionEditor.test.tsx` / 现有 `PermissionChangeDialog` 测试。
- 超级管理员：所有不可治理动作保持禁用并说明原因。测试归属 `AdminManagement.test.tsx`。
- 一次性密码：复制失败仍能手选，关闭前必须确认保存。测试归属 `ResetPasswordResult.test.tsx`。
- 窄窗口：表格内部横向滚动，页面不横向溢出，列设置公共组件不变。浏览器验收与管理员页面测试共同覆盖。

### Task 1: 管理员列表结构与样式

**Files:**

- Modify: `apps/admin/src/features/admins/AdminManagement.tsx`
- Create: `apps/admin/src/features/admins/admin-management.css`
- Test: `apps/admin/src/features/admins/AdminManagement.test.tsx`

将身份合并为姓名/手机号列，保留状态、等级、权限摘要、创建人、创建时间。页头右侧放唯一主按钮，筛选区使用行内 Form，等级使用共享 `Segmented` 或等价共享控件。保留 `AdminTable` 的列设置，不修改其样式。行内仅显示权限入口与 `Dropdown` 更多菜单，菜单动作回调现有编辑、状态和重置流程。补充同名、超管保护、组合筛选和菜单键盘行为断言。

### Task 2: 表单和风险弹层视觉对齐

**Files:**

- Modify: `apps/admin/src/features/admins/CreateAdminModal.tsx`
- Modify: `apps/admin/src/features/admins/ResetPasswordResult.tsx`
- Modify: `apps/admin/src/features/admins/AdminManagement.tsx`
- Modify: `apps/admin/src/features/admins/admin-management.css`
- Test: `apps/admin/src/features/admins/CreateAdminModal.test.tsx`
- Test: `apps/admin/src/features/admins/ResetPasswordResult.test.tsx`

让编辑、新建、禁用、启用、重置和一次性密码弹层使用完整身份块、明确动作文案和统一退出保护。同步后端手机号校验提示，不改变现有请求字段。补充错误保留输入、复制失败和关闭确认回归。

### Task 3: 权限抽屉与变更预览

**Files:**

- Modify: `apps/admin/src/features/permissions/AdminPermissionEditor.tsx`
- Modify: `apps/admin/src/features/permissions/PermissionChangeDialog.tsx`
- Modify: `apps/admin/src/features/permissions/permission-management.css`
- Test: `apps/admin/src/features/permissions/AdminPermissionEditor.test.tsx`
- Test: `apps/admin/src/features/permissions/PermissionChangeDialog.test.tsx`

沿用现有 800px Drawer、权限标签、模块计数和服务端版本预览，只做 Apple 风格层级、搜索与高风险/依赖说明的页面样式整理。预览继续区分手动与自动变更，冲突和保存结果未知继续回读，不新增接口。

### Task 4: 定向与完整验收

- Run: `pnpm --filter @tsz/admin test -- apps/admin/src/features/admins/AdminManagement.test.tsx apps/admin/src/features/admins/CreateAdminModal.test.tsx apps/admin/src/features/admins/ResetPasswordResult.test.tsx apps/admin/src/features/permissions/AdminPermissionEditor.test.tsx apps/admin/src/features/permissions/PermissionChangeDialog.test.tsx`
- Run: `pnpm check:admin-ui`
- Run: `pnpm --filter @tsz/admin typecheck`
- Run: `pnpm --filter @tsz/admin build`
- Browser: 用 Codex 内置浏览器验证默认、同名、超管、空、错误、权限抽屉、依赖预览、新建、重置、深色和窄窗口。
