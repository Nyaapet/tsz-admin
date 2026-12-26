# Admin 用户管理 UI 实现计划

## 目标

在 apps/admin 将已确认的用户管理设计落地，复用智能词库的工作台视觉与公共 Admin 组件，保持现有 API、权限、查询时机、分页和列偏好行为。

## 任务 1：用户列表结构与列渲染

**文件**

- apps/admin/src/features/users/UserManagement.tsx
- apps/admin/src/features/users/messages.ts
- apps/admin/src/features/users/UserManagement.test.tsx

**改动**

- 默认视图将用户识别信息组合为头像、昵称、短 ID，并保留完整 ID 复制。
- 联系方式组合为电话与邮箱两行，完整值仍可复制，权限不足时隐藏敏感字段和复制入口。
- 行内常显“查看详情”和“更多”，编辑、启用/禁用收进菜单，保留权限门禁和目标用户 ID。
- 角色多值保留并列语义，账号状态与在线状态分开。
- 保留 tableId="users" 和既有列键。现有列偏好继续可解析，不能重新暴露已隐藏的敏感列。
- 不修改公共 AdminTable、ColumnSettings 或列设置浮层样式。列设置保持公共组件现状。
- 维持提交式搜索、角色切换、分页、全站在线人数、错误重试、空态和刷新旧数据行为。

**验证**

- 更新并新增测试覆盖默认列、同名用户、联系方式权限、状态菜单和旧列偏好。

## 任务 2：词库风格样式

**文件**

- apps/admin/src/features/users/user-management.css
- apps/admin/src/features/users/UserManagement.tsx

**改动**

- 复用 PageHeader、Card、AdminTable、FilterForm、Segmented、Tag、Badge 和现有 tokens。
- 参考 apps/admin/src/features/lexicon-next/entry-list.css，使用 29px 页面标题、19px 卡片圆角、39px 表头、54px 数据行、24px 卡片内边距。
- 样式只引用 --ui-* 变量，检查浅色、深色、窄桌面和固定列背景。
- 优化日期、ID、手机号等数字的 tabular 显示，长昵称和邮箱省略但可通过 tooltip / 详情查看。
- 保证无整页横向滚动。默认七列在 1440px 与 1000px 可读，额外列按 AdminTable 既有横滚机制工作。
- 不覆盖列设置按钮、浮层、分组、拖拽或恢复默认的公共样式。

**验证**

- pnpm check:admin-ui
- 内置浏览器实测 1440px、1000px 浅色/深色。

## 任务 3：详情、编辑和确认状态

**文件**

- apps/admin/src/features/users/UserDetailDrawer.tsx
- apps/admin/src/features/users/EditUserModal.tsx
- apps/admin/src/features/users/UserResources.tsx
- apps/admin/src/features/users/UserDetailDrawer.test.tsx
- apps/admin/src/features/users/EditUserModal.test.tsx

**改动**

- 详情抽屉保留 480px 宽度，按“账号资料 / 身份与学习 / 账户与证件”分组。
- 打开详情时保留来源行高亮，关闭后焦点回到原控件。
- 资源保持独立授权、按需读取和失败重试。
- 编辑昵称和启禁用确认展示完整身份信息，敏感字段仅在权限允许时出现。
- 保持提交中禁用退出、失败保留输入、Esc 和取消焦点回退行为。

**验证**

- 更新抽屉、编辑和权限测试，覆盖焦点返回、错误重试和迟到数据隔离。

## 任务 4：完整验证和浏览器验收

**命令**

- pnpm check:admin-ui
- pnpm --filter @tsz/admin test -- UserManagement UserDetailDrawer EditUserModal
- pnpm typecheck
- pnpm --filter @tsz/admin build

**浏览器**

- 使用 Codex 内置浏览器打开构建后的 Admin。
- 验收默认、同名、长文本、无结果、首次加载、首次错误、刷新失败、无联系方式权限、仅编辑权限、详情、更多菜单、禁用确认、编辑失败、浅色和深色状态。
- 记录未验证项，不用 mock 结果替代真实页面验收。

## 风险与取舍

- 设计图合并了电话和邮箱，但现有列设置存的是独立字段键。实现保留原字段键，默认视觉组合展示，避免破坏既有列偏好。
- 现有删除占位没有后端接口，保持禁用占位，不扩大接口范围。
