# 多维例句选区工具栏修复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修复多维例句编辑器选中文字后选区工具栏的白色空按钮和越出编辑弹窗的问题。

**Architecture:** 例句编辑器复用 `@tsz/voice-editor` 的 `DialogTextPanel` 和选区 Popover，因此修复放在共享 voice-editor 层，所有调用方共用同一套边界和按钮主题。按钮样式覆盖选区浮层内所有管理端按钮，浮层把所属 `role="dialog"` 作为 Radix Popover 的碰撞边界，并按边界可用宽度收缩换行。

**Tech Stack:** React、TypeScript、Radix Popover、voice-editor CSS、Vitest、Testing Library。

**Spec:** 用户截图与反馈，目标页面是 Admin 的多维例句编辑器。

## Root Cause

- `e6ff6073` 将标注工具栏迁移到 Radix Popover 后，浮层内的通用 `.ui-btn`（连读起点/终点等）没有被深色浮层规则覆盖，Admin Apple skin 的白底与浅色文字叠加后形成截图中的白色空按钮。
- Popover 只把编辑弹窗作为 portal 容器，没有把它设为 `collisionBoundary`。`.tsz-ve-selection-popover` 仍按 `max-content` 和 viewport 宽度计算，选区靠左时会向弹窗外偏移。

## Global Constraints

- 仅修改选区浮层的样式和定位，不改变例句正文、标注、关联、保存和撤销逻辑。
- 继续使用现有 `@nyaapet/ui` / `@tsz/voice-editor` 组件，不引入新的 UI 组件或颜色变量。
- 颜色、间距、圆角使用现有 `--ui-*` 变量，保持浅色和深色主题可读性。
- Admin 只验收桌面端，至少检查 1440px 和较窄桌面窗口。
- 共享 voice-editor 的改动需补对应回归测试，并运行受影响测试、类型检查和 `pnpm check:admin-ui`。

## Review Focus

- 选中文字后“连读起点”“连读终点”等普通按钮不能再出现白底白字，禁用态仍有明确的禁用对比度。测试：选中多字符文本，读取浮层按钮样式并在真实页面检查。
- 选区位于编辑正文靠左或靠右时，工具栏必须留在编辑弹窗内，不能遮住弹窗外的页面。测试：分别在句首、句中和句末选词。
- 长工具栏在较窄桌面窗口中应在浮层内部换行，不能产生页面横向滚动。测试：缩窄桌面窗口并选中同样文本。
- 角色按钮、格式按钮和连读按钮仍保留原有可点击、选中和禁用状态。测试：点击“加粗”和“一次性添加”，确认状态与现有标注行为不变。
- 选区浮层关闭后焦点与选区编辑行为不回归。测试：按 Esc、点击编辑区外，再次选中文字并操作工具。

---

### Task 1: 修复选区浮层按钮的主题覆盖

**Files:**

- Modify: `packages/voice-editor/src/editor/next/dialogText.css:446-464`
- Test: `packages/voice-editor/src/editor/next/VoiceEditor.test.tsx`，在“VoiceEditor 标注带”相关测试组增加回归用例

**Interfaces:**

- Consumes: `DialogTextPanel` 输出的 `.tsz-ve-selection-popover .tsz-ve-ipa-selection`，以及连读面板中的普通 `.ui-btn`。
- Produces: 选区浮层内所有管理端按钮统一使用浮层前景色、半透明浅底和主色 hover/pressed 状态。

- [ ] **Step 1: 写失败回归测试**

  注入 `styles.css` 与 `dialogText.css`，以 `mode="association"` 渲染 `VoiceEditor`，选中至少两个字符，定位 `.tsz-ve-selection-popover .tsz-ve-selection-liaison` 下的连读按钮。断言按钮文字颜色不是白底白字，基础背景不是 Admin 默认的纯白底，选中/悬停规则仍能命中。保留已有点击测试，确保按钮的 aria 状态和标注回调未变。

- [ ] **Step 2: 运行该测试确认当前实现失败**

  Run: `pnpm --filter @tsz/voice-editor test --run src/editor/next/VoiceEditor.test.tsx`

  Expected: 新增样式断言失败，现有逻辑测试继续通过。失败应定位到连读按钮仍落入 `.ui-btn-default` 白底规则。

- [ ] **Step 3: 扩大 `dialogText.css` 的选择器覆盖范围**

  将选区浮层的基础样式和 hover/`aria-pressed` 样式从仅匹配 `.tsz-ve-tool-toggle` / `.tsz-ve-grammar-option` 扩大到浮层内所有 `.ui-btn`。保留现有按钮高度、前景色和主题变量，并确保 disabled 按钮不伪装为选中态。

- [ ] **Step 4: 运行回归测试确认通过**

  Run: `pnpm --filter @tsz/voice-editor test --run src/editor/next/VoiceEditor.test.tsx`

  Expected: 新增白底回归测试和原有 VoiceEditor 测试全部通过。

---

### Task 2: 将选区浮层限制在编辑弹窗内

**Files:**

- Modify: `packages/voice-editor/src/editor/next/DialogTextPanel.tsx`，`PopoverContent` 配置处
- Modify: `packages/voice-editor/src/editor/next/dialogText.css`，`.tsz-ve-selection-popover` 规则
- Test: `packages/voice-editor/src/editor/next/VoiceEditor.test.tsx`，增加弹窗边界与换行回归覆盖

**Interfaces:**

- Consumes: `DialogTextPanel` 已有的 `container` ref、`container.current?.closest('[role="dialog"]')` portal 容器和 Radix Popover 的 collision props。
- Produces: Popover 使用所属编辑弹窗作为 `collisionBoundary`，并以 Radix 提供的可用宽度变量限制最大宽度，内容继续在 `.tsz-ve-ipa-selection` 内换行。

- [ ] **Step 1: 写失败回归测试**

  在带 `role="dialog"` 的测试宿主中渲染 VoiceEditor，选中正文，断言选区浮层挂在该弹窗内，并注入样式后断言浮层的最大宽度规则使用 Radix 可用宽度而不是仅使用 viewport 宽度。为长选区保留现有工具按钮可查询，作为换行后内容未被隐藏的断言。

- [ ] **Step 2: 运行该测试确认当前实现失败**

  Run: `pnpm --filter @tsz/voice-editor test --run src/editor/next/VoiceEditor.test.tsx`

  Expected: 新增边界/宽度断言失败，现实现仍使用 `width: max-content` 与 viewport 最大宽度，且没有传入弹窗 collision boundary。

- [ ] **Step 3: 传入弹窗 collision boundary**

  在 `PopoverContent` 上把最近的 `role="dialog"` 元素作为 `collisionBoundary`，保持 portal 仍挂在该弹窗内，保留原有 side、sideOffset、焦点和外部交互处理。不要改变选区打开关闭条件。

- [ ] **Step 4: 收紧浮层最大宽度**

  保留 `width: max-content` 以适应短工具栏，把 `max-width` 改为优先使用 `--radix-popover-content-available-width`，并保留 viewport 兜底。让已有 `.tsz-ve-ipa-selection` 的 `max-width: 100%` 和 `flex-wrap: wrap` 在边界宽度不足时负责换行。

- [ ] **Step 5: 运行回归测试确认通过**

  Run: `pnpm --filter @tsz/voice-editor test --run src/editor/next/VoiceEditor.test.tsx`

  Expected: 边界/宽度回归测试和所有既有 VoiceEditor 测试通过。

---

### Task 3: Admin 真实页面验收与全量受影响检查

**Files:**

- Verify: `apps/admin/src/features/sentences/SentenceEditor.tsx` 的 `VoiceEditorModal` / `V3VoiceTextField` 集成无需业务逻辑改动
- Verify: `apps/admin/style.md` 对弹层、主题和桌面窄窗口的要求

**Interfaces:**

- Consumes: Task 1 的按钮主题修复和 Task 2 的 Popover 边界修复。
- Produces: 多维例句真实编辑流程的视觉与交互验收结果。

- [ ] **Step 1: 运行共享包检查**

  Run: `pnpm --filter @tsz/voice-editor typecheck`

  Expected: TypeScript 检查通过。

- [ ] **Step 2: 运行 Admin UI 规范检查**

  Run: `pnpm check:admin-ui`

  Expected: 通过，且没有新增未登记的颜色、圆角或间距偏差。

- [ ] **Step 3: 使用 Codex 内置浏览器验收多维例句编辑器**

  在 1440px 桌面窗口和较窄桌面窗口进入词条的多维例句，打开例句编辑，选中句中多字符。确认连读按钮有可读文字和正确状态，工具栏完全位于编辑弹窗内，长工具栏会在弹窗内换行，正文和中文译文区域没有横向溢出。再在句首、句末重复一次，并检查 Esc 与点击外部后的关闭/重选行为。

- [ ] **Step 4: 运行受影响测试与最终类型检查**

  Run: `pnpm --filter @tsz/voice-editor test --run src/editor/next/VoiceEditor.test.tsx && pnpm --filter @tsz/voice-editor typecheck && pnpm typecheck`

  Expected: 命令全部通过。若真实后端或登录阻塞浏览器验收，记录阻塞点，不以未完成的页面验收冒充通过。
