# 智能词库 v2 拓展词控件重设计 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在保留拓展词现有数据和五列信息结构的前提下，统一关联度、搜索、匹配词义、标签和删除控件的尺寸、对齐、状态与响应式表现。

**Architecture:** 继续复用现有 `InputNumber`、`AutoComplete`、`Select`、`SortableDragHandle` 和删除按钮，仅在智能词库 v2 页面样式层统一它们的控件规格与 grid 轨道。以 `V3RelationsGrid` 的既有 DOM 结构为边界，不改 wire 类型、状态更新、搜索选择和排序逻辑。

**Tech Stack:** React, TypeScript, CSS custom properties, Vitest, Testing Library, Vite

**Spec:** `docs/superpowers/specs/2026-12-28-lexicon-next-relation-controls-design.md`

## Global Constraints

- 仅调整智能词库 v2 词义编辑区的拓展词控件与布局样式。
- 保留现有五列信息结构：排序/序号、关联度、拓展词、匹配词义、标签、删除。
- 拓展词编辑控件统一使用 `--ui-control-height`（32px）作为基础高度。
- 删除列固定为 32px，按钮不再使用绝对定位或负偏移。
- 不修改 `WordRelationWritableV3`、接口请求、保存格式、排序算法或搜索选择流程。
- 窄屏继续按现有规则换行；不通过缩小字号压缩布局，不引入新的横向滚动。

## Review Focus

- 长拓展词或长匹配词义：列内应单行省略，不撑破删除列；由 Task 1 的长文本 CSS 断言覆盖。
- 未绑定目标、空搜索值和校验错误：控件仍保持 32px 基线，错误提示可另起行；由 Task 1 的错误状态 DOM/CSS 断言覆盖。
- 启用标签列：标签列与匹配词义共用稳定轨道，删除列仍固定 32px；由 Task 1 的 `has-tags` 规则断言覆盖。
- 窄屏（容器宽度不超过 700px）：表头隐藏、搜索/匹配词义/标签换行，序号、关联度、删除仍在首行；由 Task 2 的响应式断言覆盖。
- 键盘 focus、hover、disabled：控件不改变尺寸或列宽，focus ring 可见，disabled 继续使用共享禁用态；由 Task 2 的状态规则断言覆盖。

---

### Task 1: Define relation-control visual contract

**Files:**

- Modify: `apps/admin/src/pages/lexicon-next.css:744-891`
- Test: `apps/admin/src/features/dictionary/word-creation-v3/V3MeaningsAndExamplesStep.test.tsx`

**Interfaces:**

- Consumes: Existing `V3RelationsGrid` DOM classes: `.word-relation-row`, `.word-relation-column-heads`, `.word-relation-index`, `.word-relation-autocomplete`, `.word-relation-meaning`, `.word-relation-tags`, `.word-relation-delete`, `.ui-input-number`.
- Produces: Page-scoped relation-control CSS contract used by the existing relation row without changing component props or event handlers.

- [ ] **Step 1: Write the failing style tests**

Add focused tests to the existing V3 meanings style-test section. Read `apps/admin/src/pages/lexicon-next.css` and assert:

- the base stacked relation row and column heads use the fixed columns `50px 112px minmax(0, 1fr) minmax(0, 2fr) var(--ui-control-height)`;
- `.word-relation-row` controls share `min-height: var(--ui-control-height)`, `border-radius: var(--ui-border-radius)`, and `background: var(--ui-color-bg-container)` without raw visual literals;
- `.word-relation-row .ui-input-number`, `.word-relation-autocomplete`, `.word-relation-meaning`, and `.word-relation-tags` set `min-width: 0` and `width: 100%`;
- the delete column uses `var(--ui-control-height)` and the delete action has no absolute positioning or negative offset;
- the `has-tags` grid ends with `var(--ui-control-height)` rather than a 24px operation column.

Name the test `拓展词控件共享高度边框和操作列` and keep assertions limited to the selectors and values pinned by the design spec.

- [ ] **Step 2: Run the focused test to verify it fails**

Run: `pnpm --filter admin exec vitest run src/features/dictionary/word-creation-v3/V3MeaningsAndExamplesStep.test.tsx -t '拓展词控件共享高度边框和操作列'`

Expected: FAIL because the current relation-control rules do not define one shared 32px control contract and still inherit mixed control styles.

- [ ] **Step 3: Implement the desktop relation-control contract in `apps/admin/src/pages/lexicon-next.css`**

Add page-scoped rules after the existing relation grid rules:

- keep the existing five-column order and fixed 32px operation column;
- set `width: 100%`, `min-width: 0`, and `min-height: var(--ui-control-height)` on the four relation control hosts;
- normalize their background, border, radius, font size inheritance, and focus behavior through existing `--ui-*` variables;
- set the association input text alignment and suffix spacing without changing the `InputNumber` value or suffix;
- make the search icon a compact prefix that does not change the control height;
- keep the delete action in the final grid column with `position: static`, `inset: auto`, and the shared 32px icon-action contract.

Do not alter `V3RelationsGrid.tsx` behavior or add a new control component for this one layout.

- [ ] **Step 4: Run the focused test to verify it passes**

Run: `pnpm --filter admin exec vitest run src/features/dictionary/word-creation-v3/V3MeaningsAndExamplesStep.test.tsx -t '拓展词控件共享高度边框和操作列'`

Expected: PASS.

---

### Task 2: Normalize responsive and interaction states

**Files:**

- Modify: `apps/admin/src/pages/lexicon-next.css:850-891`
- Test: `apps/admin/src/features/dictionary/word-creation-v3/V3MeaningsAndExamplesStep.test.tsx`

**Interfaces:**

- Consumes: Task 1 desktop selectors and the existing `@container word-creation-content` responsive breakpoints.
- Produces: A responsive relation-row contract that keeps the first-line controls aligned and preserves existing keyboard/disabled behavior.

- [ ] **Step 1: Write the failing responsive/state tests**

Add focused assertions named `拓展词控件窄屏换行和状态不改变尺寸` that verify the CSS contains:

- at `max-width: 700px`, the relation row uses the existing first-line columns with the operation column set to `var(--ui-control-height)`;
- search, matched-meaning, tags, and input-error blocks span the intended full-width rows;
- the relation controls keep `min-height: var(--ui-control-height)` in the responsive block;
- focus styles use the shared focus ring and disabled styles do not add opacity or sizing overrides beyond shared controls.

Also add/extend the existing relation interaction assertion so a focused search control and a disabled delete action remain present and retain their accessible names.

- [ ] **Step 2: Run the focused test to verify it fails**

Run: `pnpm --filter admin exec vitest run src/features/dictionary/word-creation-v3/V3MeaningsAndExamplesStep.test.tsx -t '拓展词控件窄屏换行和状态不改变尺寸'`

Expected: FAIL until the responsive relation-control rules explicitly pin the shared height and operation-column behavior.

- [ ] **Step 3: Implement the responsive and state rules**

Update the existing `max-width: 700px` and `420px <= width <= 700px` relation rules so:

- the delete column remains exactly 32px;
- the relation index and association control stay on the first row;
- search, matched meaning, tags, and validation help continue to occupy full-width rows;
- all relation controls keep the same 32px minimum height and do not change width on focus, hover, or disabled state.

Remove or override only the old relation-specific absolute-position, 24px operation-column, and control-height rules that conflict with this contract.

- [ ] **Step 4: Run the focused test to verify it passes**

Run: `pnpm --filter admin exec vitest run src/features/dictionary/word-creation-v3/V3MeaningsAndExamplesStep.test.tsx -t '拓展词控件窄屏换行和状态不改变尺寸'`

Expected: PASS.

---

### Task 3: Run the complete verification suite

**Files:**

- Test: existing relation, lexicon-next, and repository test suites

- [ ] **Step 1: Run relation and lexicon-next regression tests**

Run: `pnpm --filter admin exec vitest run src/features/dictionary/word-creation-v3/V3MeaningsAndExamplesStep.test.tsx src/features/lexicon-next/DefinitionRows.test.tsx src/features/lexicon-next/EquivalentRows.test.tsx src/features/lexicon-next/MeaningsStep.test.tsx`

Expected: all selected files pass with no new failures.

- [ ] **Step 2: Run Admin UI style and formatting checks**

Run: `pnpm check:admin-ui`

Expected: all Admin UI style/component checks pass.

Run: `pnpm exec prettier --check apps/admin/src/pages/lexicon-next.css apps/admin/src/features/dictionary/word-creation-v3/V3MeaningsAndExamplesStep.test.tsx`

Expected: all files use Prettier code style.

- [ ] **Step 3: Run the full repository test suite**

Run: `pnpm test`

Expected: all test files and tests pass.

- [ ] **Step 4: Perform browser acceptance**

Use the existing test-API local preview to inspect the拓展词 section at desktop and narrow container widths. Confirm:

- all four editor controls have the same height and border/radius language;
- table headers align with the controls below;
- delete remains in a stable 32px column with no hover displacement;
- focused search, selected meaning, selected tags, and validation error states do not change row geometry;
- narrow layout wraps as specified without page-level horizontal scrolling.
