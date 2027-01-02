# 智能词库 v2 译文自由度五档实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让智能词库 v2 按 `metadata.freedom` 展示五档译文标签，同时保留旧版 V3 三档契约。

**Architecture:** 在 `sentenceModel.ts` 增加本地五档展示分类和旧三档兼容映射。详情模式使用五档分类，无详情模式继续使用旧 `style` 选择项。所有智能词库 v2 展示入口复用同一个分类函数，后端 wire enum 和旧版 V3 不变。

**Tech Stack:** React、TypeScript、Vitest、TanStack Query、现有 `@nyaapet/ui/admin` 控件。

**Spec:** `docs/superpowers/specs/2026-12-27-lexicon-next-freedom-bands-design.md`

## Global Constraints

- 仅修改智能词库 v2 的 `features/lexicon-next` 和对应文案测试。
- 保留旧版 V3 `band` 的三档值和行为。
- 颜色、字号、控件和布局沿用现有 Admin 共享组件。
- 自由度继续限制为 0–100、最多一位小数。
- 不修改后端 OpenAPI、Rust enum 或数据库格式。

## Review Focus

- 30、60、80、94 的端点和下一档第一位小数必须映射正确。由 `sentenceModel.test.ts` 覆盖。
- `metadata.freedom` 为 `null` 的历史数据必须保留当前兼容行为。由 `sentenceModel.test.ts` 覆盖。
- 无详情模式不能出现五档选择项。由 `NextSentenceEditor.test.tsx` 覆盖。
- Pro 和 Max 文案必须在预览及审核定位中一致。由 `SentenceReadingPreview.test.tsx` 和 `LexiconNext.test.tsx` 覆盖。
- 高等级切换缺少基础创译时不能错误提示缺少全部创译类。由 `sentenceModel.test.ts` 覆盖。

---

### Task 1: 建立五档领域映射

**Files:**

- Modify: `apps/admin/src/features/lexicon-next/sentenceModel.ts`
- Test: `apps/admin/src/features/lexicon-next/sentenceModel.test.ts`

- [ ] **Step 1: 写失败测试**

增加五档边界表、非法输入、`null` 兼容和高等级创译类回退测试。边界使用 `[0, 30, 30.1, 60, 60.1, 80, 80.1, 94, 94.1, 100]`。

- [ ] **Step 2: 运行测试确认失败**

运行 `pnpm exec vitest run apps/admin/src/features/lexicon-next/sentenceModel.test.ts`，确认旧三档映射无法满足断言。

- [ ] **Step 3: 实现最小映射**

在 `sentenceModel.ts` 中加入五档展示 map、`legacySentenceStyles` 和按 `<=30`、`<=60`、`<=80`、`<=94` 分段的分类函数。保持 `metadata.freedom === null` 的现有行为。让 `nextTranslation` 的高等级偏好把 `transcreation`、`transcreation_pro`、`transcreation_max` 视为同一创译类。

- [ ] **Step 4: 运行测试确认通过**

重复运行同一 Vitest 命令，确认领域测试通过。

### Task 2: 接入详情编辑和内联编辑

**Files:**

- Modify: `apps/admin/src/features/lexicon-next/NextSentenceEditor.tsx`
- Modify: `apps/admin/src/features/lexicon-next/InlineSentenceExamples.tsx`
- Test: `apps/admin/src/features/lexicon-next/NextSentenceEditor.test.tsx`

- [ ] **Step 1: 写失败测试**

补充详情模式在 30、60、80、94 附近显示五档标签的断言，并确认无详情模式的 Select 仍只提供旧三档。

- [ ] **Step 2: 运行测试确认失败**

运行 `pnpm exec vitest run apps/admin/src/features/lexicon-next/NextSentenceEditor.test.tsx`，确认新标签和兼容选择器断言失败。

- [ ] **Step 3: 实现最小接入**

详情模式使用五档展示 map。无详情模式的 Select 使用 `legacySentenceStyles`。保存对象继续写入原有 `metadata.freedom` 和旧三档 `style`，不改变请求结构。

- [ ] **Step 4: 运行测试确认通过**

重复运行 NextSentenceEditor 测试，并运行 `pnpm exec vitest run apps/admin/src/features/lexicon-next/InlineSentenceExamples.test.tsx`，若该文件存在则确认内联编辑覆盖通过。

### Task 3: 统一预览、审核和发布问题文案

**Files:**

- Modify: `apps/admin/src/features/dictionary/i18n/next-sentence-messages.ts`
- Modify: `apps/admin/src/features/lexicon-next/MeaningSentenceExamples.tsx`
- Modify: `apps/admin/src/features/lexicon-next/SentenceReadingPreview.tsx`
- Modify: `apps/admin/src/features/lexicon-next/publicationIssueFocus.ts`
- Test: `apps/admin/src/features/lexicon-next/SentenceReadingPreview.test.tsx`
- Test: `apps/admin/src/pages/LexiconNext.test.tsx`

- [ ] **Step 1: 写失败测试**

增加五档中文、繁体中文和英文资源断言，并覆盖 Pro、Max 在例句预览和审核定位中的显示。

- [ ] **Step 2: 运行测试确认失败**

运行 `pnpm exec vitest run apps/admin/src/features/lexicon-next/SentenceReadingPreview.test.tsx apps/admin/src/pages/LexiconNext.test.tsx`。

- [ ] **Step 3: 实现最小接入**

更新三档旧文案为 `Metaphrase`、`Paraphrase`、`Transcreation`，增加 Pro 和 Max 资源。所有智能词库 v2 展示入口继续通过 `translationStyle` 和展示 map 取文案。`Preview.tsx` 只显示自由度数字，不额外扩大改动范围。

- [ ] **Step 4: 运行测试确认通过**

重复运行两个测试文件，确认展示入口文案一致。

### Task 4: 全量验证

**Files:**

- Verify: `apps/admin/src/features/lexicon-next`
- Verify: `apps/admin/src/features/dictionary/word-creation-v3`
- Verify: `apps/admin/src/features/sentences`

- [ ] **Step 1: 运行受影响测试**

运行 `pnpm exec vitest run apps/admin/src/features/lexicon-next apps/admin/src/pages/LexiconNext.test.tsx`。

- [ ] **Step 2: 运行类型和 UI 检查**

运行 `pnpm typecheck` 和 `pnpm check:admin-ui`。

- [ ] **Step 3: 检查旧版 V3 未改动**

使用 `git diff --` 核对 V3 `band` 文件没有变化，并用 `git grep` 确认三档旧 key 仍然存在。

- [ ] **Step 4: 运行格式检查**

运行 `pnpm exec prettier --check` 覆盖本次修改的 TypeScript、JSON 和 Markdown 文件。
