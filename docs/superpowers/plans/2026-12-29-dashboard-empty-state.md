# 首页与共享空态优化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 扩展共享空态组件，并优化首页待处理与词库建设在无内容时的视觉层级与留白。

**Architecture:** 扩展共享 `EmptyState` 支持 `title / description / action`，保持旧调用兼容。首页业务只负责内容区布局：待处理空态保持筛选上下文，词库建设空态将说明与周选择器收拢；数据查询、筛选和跳转行为保持不变。

**Tech Stack:** React、TypeScript、共享 `@nyaapet/ui/admin` display/forms 组件、CSS design tokens、Vite。

**Spec:** `docs/superpowers/specs/2026-12-29-dashboard-empty-state-design.md`

## Global Constraints

- 不改待处理接口、统计逻辑、权限判断、筛选参数或路由行为。
- 继续使用 `Card`、`Segmented` 和共享 `EmptyState`。
- 颜色、字号、间距和圆角全部使用现有 `--ui-*` 变量。
- Admin 以桌面端为主，检查 1440px 和较窄桌面窗口。

## Review Focus

- 当前筛选为“分给我”或“团队”且数量为 0 时，分段控件仍可见且空态不塌陷。测试：浏览器切换两个范围并检查卡片内容区。
- 所有队列均为空时，成功提示仍保持原有分支和布局。测试：检查 `dashboard-clear` 分支未改动行为。
- 队列有数据时，表头、行布局和首项预览不受空态样式影响。测试：使用非空数据或现有页面状态检查普通队列。
- 较窄桌面窗口中，分段控件不溢出，空态文字不遮挡。测试：在约 1000px 宽窗口检查。
- 键盘访问筛选控件时焦点仍可见。测试：Tab 到分段控件并切换选项。

---

### Task 1: 优化筛选无结果空态

**Files:**

- Modify: `apps/admin/src/features/dashboard/WorkPanel.tsx:353-355`
- Modify: `apps/admin/src/pages/home.css:176-178`
- Test: 浏览器验收与 `pnpm check:admin-ui`

**Interfaces:**

- Consumes: 现有 `visible.length` 分支、`t("queue_empty")`、共享 `EmptyState`。
- Produces: 带业务类名的筛选无结果空态，供首页样式定位。

- [x] **Step 1: 给筛选无结果的 `EmptyState` 增加专用类名**

保持 `description={t("queue_empty")}` 和条件分支不变，仅增加可定位的 `className`，确保样式只影响筛选无结果场景。

- [x] **Step 2: 在 `home.css` 中增加空态内容区样式**

为待处理卡片的空态内容区提供稳定的最小垂直节奏、居中对齐和现有变量驱动的文字颜色与字号。不要添加插画、渐变、原始颜色或新的按钮样式。

- [x] **Step 3: 运行 UI 规范检查**

Run: `pnpm check:admin-ui`
Expected: PASS，且没有为本次改动新增设计变量偏差。

- [x] **Step 4: 启动首页并做视觉验收**

Run: `pnpm --dir apps/admin dev --host 127.0.0.1`
Expected: 首页在筛选无结果时保留分段控件，空态内容区不塌陷，1440px 与较窄桌面窗口无横向溢出。

- [x] **Step 5: 运行受影响测试**

Run: `pnpm --dir apps/admin test --run`
Expected: 受影响测试通过，若仓库测试需要后端数据则记录实际限制。
