# Use Internal Admin UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop Admin from using `@nyaapet/ui` and use the repository's `@nyaapet/ui/admin/*` components for the same existing flows.

**Architecture:** Replace the external component imports in the ten Admin source files with the existing Admin display, form, and overlay exports. Remove the external theme wrapper and stylesheet imports because Admin already mounts its theme through `useAdminAppearance`. Keep page behavior and existing test coverage intact.

**Tech Stack:** React, TypeScript, Vite, Vitest, pnpm workspace, `@nyaapet/ui/admin/*`.

**Spec:** User request in conversation on 2026-12-29.

## Global Constraints

- Admin components must use `@nyaapet/ui/admin/*`.
- Preserve existing login, error-page, settings, review-filter, dashboard, and connection-recovery behavior.
- Remove the unused `@nyaapet/ui` dependency and stylesheet imports.
- Run Admin type checking and the affected tests before completion.

## Review Focus

- Theme wrappers must not be required for internal Admin components to render with the existing appearance state.
- Native form submission must remain wired through `Form` and `htmlType` where the internal Button API requires it.
- Buttons using external `variant` props must map to the internal Button's `type` or supported props.
- Profile settings tabs must preserve controlled `activeKey`, query-string updates, and hidden-panel behavior.
- Connection popovers must retain focus restoration and retry actions after the wrapper removal.

---

### Task 1: Replace external Admin UI usage

**Files:**

- Modify: `apps/admin/package.json`
- Modify: `pnpm-lock.yaml`
- Modify: `apps/admin/src/pages/RouteError.tsx`
- Modify: `apps/admin/src/pages/NotFound.tsx`
- Modify: `apps/admin/src/pages/ProfileSettings.tsx`
- Modify: `apps/admin/src/components/TableEmptyState.tsx`
- Modify: `apps/admin/src/pages/Reviews.tsx`
- Modify: `apps/admin/src/features/dashboard/ContentTrend.tsx`
- Modify: `apps/admin/src/features/auth/AdminLoginForm.tsx`
- Modify: `apps/admin/src/features/auth/AdminConnectionStatus.tsx`
- Modify: `apps/admin/src/features/auth/AdminBootConnection.tsx`
- Modify: `apps/admin/style.md`
- Modify: `AGENTS.md`
- Modify: `packages/ui/src/admin/forms/Select.tsx`

**Interfaces:**

- Consumes: `@nyaapet/ui/admin/display`, `@nyaapet/ui/admin/forms`, and `@nyaapet/ui/admin/overlays` exports already used elsewhere in Admin.
- Produces: Admin source with no `@nyaapet/ui` import and no `@nyaapet/ui/styles.css` import.

- [ ] **Step 1: Add a source-level regression test for dependency removal**

Add assertions to the existing Admin UI check so the Admin source and package manifest do not contain `@nyaapet/ui` references.

- [ ] **Step 2: Run the focused check and verify it fails before migration**

Run: `pnpm check:admin-ui`
Expected: FAIL because the current source and package manifest still reference `@nyaapet/ui`.

- [ ] **Step 3: Replace the ten external import sites**

Use the existing internal components. Remove external `Theme`, `LocaleProvider`, and stylesheet wrappers. Use `useAdminAppearance` already mounted by Admin for theme state. Map native submit buttons to `htmlType="submit"`, and map external primary/default variants to the internal Button's `type` prop.

- [ ] **Step 4: Remove the external dependency and refresh the lockfile**

Delete `@nyaapet/ui` from `apps/admin/package.json` and update `pnpm-lock.yaml` with the repository's package manager.

- [ ] **Step 5: Run focused checks and affected tests**

Run: `pnpm check:admin-ui && pnpm --filter @tsz/admin typecheck && pnpm --filter @tsz/admin test --run src/pages/NotFound.test.tsx src/pages/ProfileSettings.test.tsx src/features/auth/AdminLoginForm.test.tsx src/features/dashboard/ContentTrend.test.tsx`
Expected: PASS with no remaining `@nyaapet/ui` import or dependency.
