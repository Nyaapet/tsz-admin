# 词表审核 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 /reviews 落地已确认的桌面审核稿。

**Architecture:** 用现有后台列表与词表组件组合队列，抽取共享的词条展示与语音查询。由审核抽屉管理申请、分页和决定。

**Tech Stack:** React、TanStack Query、@nyaapet/ui/admin、Vitest。

**Spec:** [词表审核设计](../specs/2026-12-30-wordlist-reviews-design.md)

## Global Constraints

Node 24.19.0，pnpm 10.33.0。保留 API 客户端、权限、版本、列键、主题和语言。以下文件以 apps/admin/src 为根。

## Review Focus

- 工作台打开待审首页，必须重新获取上次缓存的空队列。
- 移除已提交关键词不应丢失下一次搜索的草稿。
- 记录重排不能将决定或原因交给其他申请。
- 结果不明时只能回读；撤销或撤权后不得重提。
- 处理末页最后一项时，页码与焦点落在可用结果上。

### Task 1: 审核队列

**Files:** pages/Reviews.tsx、pages/reviews.css、features/dashboard/WorkPanel.tsx、features/wordlists/WordlistTable.tsx、features/wordlists/ReviewTable.tsx、features/content/messages.ts。测试 pages/WordLists.test.tsx、pages/pages.test.tsx。

**Interfaces:** 输入 WordlistManagementQuery，管理请求带 include_stats。输出选中的 AdminWordlist 给详情，保留 tableId wordlist-reviews。

- [x] 先测手动搜索、输入草稿、统计、只读入口、首次加载及失败、工作台缓存。运行 pnpm vitest run apps/admin/src/pages/{WordLists,pages}.test.tsx，确认旧版失败。
- [x] 复用筛选表单、分段控件、列偏好、表头偏移和词表摘要，完成状态及多语言，重跑上述测试至全部通过。
- [x] 提交队列和回归用例。

### Task 2: 审核材料和决定

**Files:** features/wordlists/WordlistDetails.tsx、WordlistItems.tsx、ReviewDrawer.tsx、ReviewDecision.tsx 及相邻样式、features/content/messages.ts、pages/Reviews.tsx、pages/WordLists.test.tsx。

**Interfaces:** 抽屉接收队列的 row 和 adminId。决定只提交原始申请 ID 和 submitted_revision，成功通知队列更新焦点与提示。

- [x] 先测版本、分页、无材料、只读、权限变化、校验、重复提交、回读和末页。运行 pnpm vitest run apps/admin/src/pages/WordLists.test.tsx，确认旧版失败。
- [x] 共用词条和分口音语音呈现，接入 NavItem、Tabs、Drawer、Modal 与离开保护。重新运行上述测试至通过。
- [x] 提交详情和决定。运行 pnpm check:admin-ui、pnpm typecheck、pnpm lint、pnpm test 和 pnpm build。用内置浏览器核对真实路由与隔离数据，验收重点路径与桌面布局。
