# 工作台页头待办提示 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 去掉全部待办为空时的独立卡片，把「暂无待办」移到工作台日期后。

**Architecture:** 在首页调用一次 `useWorkQueues`，页头和工作面板共用同一组结果。筛选只影响面板内容。

**Tech Stack:** React、TypeScript、TanStack Query、Vitest、共享 Admin UI。

**Spec:** [工作台页头待办提示](../specs/2026-12-30-dashboard-inline-queue-design.md)

## Global Constraints

沿用 `PageHeader`、`EmptyState` 和后台设计变量，保留三种语言、权限、请求、范围切换和重试。

## Review Focus

- 无处理权限时不误报全空。
- 仅当前筛选为空时保留范围控件。
- 概览加载中仍能独立确认待办结果。
- 队列加载中或失败时不显示成功提示。
- 窄桌面和深色下日期、状态、刷新及创建入口都清晰可见。

---

### Task 1: 合并页头状态

**Files:** `apps/admin/src/features/dashboard/{WorkPanel.tsx,i18n/index.ts}`、`apps/admin/src/pages/{Home.tsx,home.css,pages.test.tsx}`。

**Interfaces:** `useWorkQueues(profile: AdminProfile | null)` 提供队列数据、权限和全空判断，`HomePage` 将结果传给 `WorkPanel`。

- [x] 在 `pages.test.tsx` 断言页头的 `role="status"` 显示「暂无待办」，刷新有数据后撤下。覆盖前四种边界。
- [x] 运行 `pnpm test apps/admin/src/pages/pages.test.tsx`，确认旧版找不到页头提示。
- [x] 复用队列查询，去除独立卡和无内容的工作分区，保留横向入口。给日期后的提示加独立翻译，使用绿色单勾和次要文字。
- [x] 运行 `pnpm test apps/admin/src/pages/pages.test.tsx apps/admin/src/features/dashboard`、`pnpm check:admin-ui:tighten`、`pnpm check:admin-ui`，均通过。
- [x] 在内置浏览器检查 1440px 和窄桌面、明暗外观、刷新、筛选和键盘操作。
- [x] 通过原生 hooks 提交本次改动。

## 验收记录

内置浏览器使用本地模拟数据。1440px 和 960px 下均无页面横向溢出。核对了浅色、深色、跟随系统、三种语言，以及刷新、范围切换、单项重试、只读账号和无入口账号。

初次验收时，`LiaisonBowlControls.tsx` 的类型错误和连读弧输入框的 Esc 取消失败均在主线 `a2c428dd` 上复现。后续修复将取消事件绑定到共享 `Input` 直接返回的原生输入框。内置浏览器验证了从 20 改为 10 后按 Esc 恢复 20，移焦后仍为零次提交，重新输入 10 并按 Enter 仅提交一次。
