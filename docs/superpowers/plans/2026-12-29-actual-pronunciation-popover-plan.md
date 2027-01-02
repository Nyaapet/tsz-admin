# Actual Pronunciation Popover Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans (required for native execution) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将实际发音弹窗中的连读弧参数面板改为锚定工具按钮的 Popover，并完成弹窗内 Apple 风格的局部交互与视觉打磨。

**Architecture:** 在 `DialogTextPanel` 中把现有「调整连读弧」操作按钮作为 Popover 锚点，把 `LiaisonBowlControls` 作为浮层内容。复用 `SelectionPanel` 的既有 Popover、外部点击、Esc 和焦点返回行为，业务层继续管理 `openTool` 和连读弧提交状态。弹窗样式只在 `forms-voice.css` 和 voice-editor 的现有作用域内收紧，不改变公共控件接口。

**Tech Stack:** React 19、TypeScript、@rc-component/trigger、`@nyaapet/ui/admin/overlays`、Vitest、Testing Library、CSS design tokens。

**Spec:** `docs/superpowers/specs/2026-12-29-actual-pronunciation-popover-design.md`

## Global Constraints

- Admin 只验收桌面端，覆盖 1440px 与较窄桌面窗口。
- 复用现有 `SelectionPanel` 与后台 `Popover`，不新建第二套浮层和焦点管理逻辑。
- 使用现有 `--ui-*` 设计变量，不新增固定颜色、字号、圆角、阴影或行内视觉样式。
- 保留连读弧拖动预览、松手提交、输入校验、撤销重做、取消、应用、快捷键和未保存保护。
- 固定高度的 `forms-ipa-modal` 保持不变，Popover 内容超出可用空间时只在浮层内部滚动。
- 不引入新的依赖，不修改连读弧数值模型、接口或持久化格式。

## Review Focus

- 调整按钮从关闭到打开时，Popover 出现且按钮保持可访问的展开状态。测试归入 Task 1 的打开行为测试。
- 点击 Popover 外部或按 Esc 时，面板关闭且焦点回到调整按钮，不关闭外层编辑弹窗。测试归入 Task 1 的关闭与焦点测试。
- Popover 内输入、滑杆和步进按钮仍然只沿用现有预览与提交规则。测试归入 Task 1 的已有连读弧交互回归测试。
- 连读弧数据不存在、被禁用或只有旧格式弧时，按钮和 Popover 状态仍由现有条件控制。测试归入 Task 1 的禁用与旧数据回归测试。
- 较窄桌面窗口与主题切换下，浮层不能遮挡底部操作，且内容只在浮层内部滚动。Task 3 通过样式约束，Task 4 通过浏览器验收。

---

### Task 1: Pin the Popover interaction with regression tests

**Files:**

- Modify: `packages/voice-editor/src/editor/next/VoiceEditor.test.tsx` near the existing actual-pronunciation liaison tests
- Reference: `packages/voice-editor/src/editor/next/SelectionPanel.test.tsx`

**Interfaces:**

- Consumes: `VoiceEditor` actual-pronunciation mode, existing `button("微调连读弧")` helper and liaison fixture used by the current tests.
- Produces: Regression assertions for the controlled Popover boundary and focus return. No new production API.

- [ ] **Step 1: Write the failing tests**

  Add tests beside the existing actual-pronunciation tests that assert the current adjustment panel is no longer rendered in the document-flow toolbar when opened.

  - Click `微调连读弧`, assert the trigger has `aria-expanded="true"`, the `.tsz-ve-precision` controls are rendered inside the Popover surface, and the outer editor remains present.
  - Press `Escape` while the Popover is active, wait for `.tsz-ve-precision` to disappear, assert focus returns to `微调连读弧`, and assert the editor remains mounted.
  - Click the trigger, then click the existing `完成` action, assert the Popover disappears and the trigger regains focus. Keep the existing assertion that committed bowl values and undo behavior remain unchanged.

- [ ] **Step 2: Run the focused tests to verify the new assertions fail**

  Run `pnpm --filter @tsz/voice-editor exec vitest run src/editor/next/VoiceEditor.test.tsx -t "Popover|连读弧"`.

  Expected result: the new Popover placement or focus assertion fails against the current inline `adjustment` rendering, while unrelated existing tests continue to run normally.

### Task 2: Move liaison adjustment into the existing SelectionPanel Popover

**Files:**

- Modify: `packages/voice-editor/src/editor/next/DialogTextPanel.tsx:82-347`
- Test: `packages/voice-editor/src/editor/next/VoiceEditor.test.tsx`

**Interfaces:**

- Consumes: `adjustment`, `onOpenToolChange`, `count`, `resetLiaison`, and `onRemoveLiaison` from the existing `DialogTextPanel` props.
- Produces: The same action semantics, with `SelectionPanel` exposing the adjustment surface from the `微调连读弧` trigger.

- [ ] **Step 1: Implement the controlled adjustment trigger in `DialogTextPanel`**

  Replace the inline `{adjustment}` render inside the stage toolbar with a small helper that renders the existing `Button` label `t("adjust_liaison_arc")` when the adjustment is closed. When `adjustment` is present, wrap the same trigger with `SelectionPanel` using `open`, `content={adjustment}`, `onDismiss={() => onOpenToolChange(undefined)}`, and `placement="top-start"`.

  Keep the existing reset, delete, done, count, and `finish()` actions in the action row. The trigger must remain in that row while the Popover is open so the surface has a stable anchor and exposes `aria-expanded`. Do not move `LiaisonBowlControls` or alter its callbacks.

- [ ] **Step 2: Preserve focus and close semantics**

  Reuse `SelectionPanel`'s existing cleanup behavior for focus return. Ensure `Escape` closes only the Popover, and the outer `VoiceEditor` keyboard handler or modal remains mounted. Keep outside-click dismissal enabled through `SelectionPanel` and avoid allowing clicks inside the modal to toggle the Popover unexpectedly.

- [ ] **Step 3: Run the focused tests to verify they pass**

  Run `pnpm --filter @tsz/voice-editor exec vitest run src/editor/next/VoiceEditor.test.tsx -t "Popover|连读弧"`.

  Expected result: the new opening, dismissal, focus-return, and existing bowl-edit assertions pass.

### Task 3: Apply the modal-scoped Apple visual treatment

**Files:**

- Modify: `packages/voice-editor/src/editor/next/dialogText.css:107-316,363-475`
- Modify: `apps/admin/src/features/lexicon-next/forms-voice.css:33-125`

**Interfaces:**

- Consumes: the existing `tsz-ve-pop-overlay`, `tsz-ve-precision`, `tsz-ve-ipa-stage`, `forms-ipa-modal`, `mark-accents`, and modal footer classes.
- Produces: A themed Popover surface and a quieter actual-pronunciation modal layout without changing component behavior.

- [ ] **Step 1: Style the Popover surface using existing tokens**

  Scope the changes to `.tsz-ve-pop-overlay` containing `.tsz-ve-precision`. Give the surface the existing container background, border, overlay shadow, `lg` radius, and text variables. Keep the six-column desktop grid and the existing container-query reductions for narrower desktop widths. Set a token-based max height so the Popover content scrolls internally when the available height is smaller.

- [ ] **Step 2: Refine the actual-pronunciation modal hierarchy**

  Scope changes to `.forms-ipa-modal` and its existing children. Keep the fixed modal height, but tune the body and editor spacing, the accent selector surface, the IPA stage border/focus treatment, and the action row so the editor canvas remains the visual focus and the footer remains visually separate. Use only existing variables and preserve the current button labels and modal exit behavior.

- [ ] **Step 3: Run the Admin UI rule check**

  Run `pnpm check:admin-ui`.

  Expected result: the check passes, with no new raw color, font, radius, shadow, or inline visual style violations.

### Revision Task: Group the adjustment controls and avoid covering the selected text

**Files:**

- Modify: `packages/voice-editor/src/editor/next/LiaisonBowlControls.tsx`
- Modify: `packages/voice-editor/src/editor/next/DialogTextPanel.tsx`
- Modify: `packages/voice-editor/src/editor/next/dialogText.css`
- Test: `packages/voice-editor/src/editor/next/LiaisonBowlControls.test.tsx`
- Test: `packages/voice-editor/src/editor/next/VoiceEditor.test.tsx`

**Interfaces:**

- Consumes: the existing `BowlTarget`, `LiaisonBowlControls` callbacks, and Popover trigger state.
- Produces: two compact tabs. 「上下调整」 renders `left_tip_pct`, `curve_pct`, and `right_tip_pct`. 「左右调整」 renders `left_tip_x_pct`, `apex_pct`, and `right_tip_x_pct`. Existing preview and commit callbacks remain unchanged.

- [ ] **Step 1: Add failing tests**

  Assert that compact controls expose two tab buttons, render only the active group's three sliders, and preserve existing input and commit behavior. Assert the adjustment Popover uses a downward placement and remains visible when the editor text is selected.

- [ ] **Step 2: Implement grouped controls**

  Keep `BowlRange` unchanged. Add a compact-only controlled group state in `LiaisonBowlControls`, defaulting to the vertical group, and derive the three visible targets from that group. Render the group tabs with the existing segmented control and stable `aria-selected` state.

- [ ] **Step 3: Reposition and resize the Popover**

  Change the adjustment Popover to prefer `side="bottom"`, retain collision fallback, and remove the six-column-only assumptions from the compact surface. Keep the Popover within the dialog container and preserve outside-click exceptions for canvas arcs and handles.

- [ ] **Step 4: Verify**

  Run the focused voice-editor tests, the full `@tsz/voice-editor` suite, typecheck, Admin UI checks, and the Admin production build. Re-run the real remote desktop acceptance for the updated placement and tab interaction when the test session is available.

**Files:**

- Verify: `packages/voice-editor/src/editor/next/DialogTextPanel.tsx`
- Verify: `packages/voice-editor/src/editor/next/dialogText.css`
- Verify: `apps/admin/src/features/lexicon-next/forms-voice.css`
- Verify: `packages/voice-editor/src/editor/next/VoiceEditor.test.tsx`

**Interfaces:**

- Consumes: the completed Popover implementation and modal-scoped styles from Tasks 2 and 3.
- Produces: Verified test, type, style, keyboard, and desktop visual behavior.

- [ ] **Step 1: Run the affected package tests**

  Run `pnpm --filter @tsz/voice-editor test`.

  Expected result: all voice-editor tests pass, including the actual-pronunciation and liaison adjustment suites.

- [ ] **Step 2: Run typecheck and Admin UI checks**

  Run `pnpm --filter @tsz/voice-editor typecheck` and `pnpm check:admin-ui`.

  Expected result: both commands exit successfully.

- [ ] **Step 3: Launch the Admin app for browser verification**

  Use the project launch configuration or the existing Admin dev command through the browser preview. Inspect the actual pronunciation editor at 1440px and a narrower desktop viewport. Verify the initial modal, click-to-open Popover, parameter input, slider, outside click, Esc, `完成`, modal `取消`, modal primary apply, and focus return. Repeat the visual check in light and dark themes.

  Expected result: the parameter panel floats from the adjustment action, never gets cut off by the modal footer, the modal stays mounted after Popover dismissal, keyboard focus remains visible, and no whole-page horizontal scroll appears.

- [ ] **Step 4: Report the final working-tree state**

  Run `git status --short` and summarize modified files and verification results. Do not commit, push, merge, or deploy because those actions were not requested.
