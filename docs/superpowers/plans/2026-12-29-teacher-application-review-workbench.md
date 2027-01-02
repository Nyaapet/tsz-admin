# Teacher Application Review Workbench Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 `/teacher-applications` 改造成保留队列上下文的双栏连续审核工作台，并补齐服务端姓名/联系方式搜索与安全的材料摘要。

**Architecture:** `tsz-rust` 扩展教师申请列表查询契约，服务端执行搜索并返回仅在权限允许时提供的材料类别摘要；`tsz` 更新共享 `@tsz/api-client` / `@tsz/types` 并发布新的 frontend-core 版本；`tsz-admin` 用 `SplitPane`、`AdminTable` 和现有详情/审核逻辑实现队列 + 详情工作区。审核成功后按当前筛选、排序和分页顺序选择下一条，不新增批量审核。

**Tech Stack:** Rust + Axum + SQLx + utoipa；TypeScript + React 19 + TanStack Query + Vitest + `@nyaapet/ui/admin/*`。

**Spec:** `docs/superpowers/specs/2026-12-29-teacher-application-review-workbench-design.md`

## Global Constraints

- 只面向桌面端；1440px 和窄桌面窗口均需验收，窄容器沿用 `SplitPane` 的单列降级。
- 继续使用 `AdminTable`、`Card`、`PageHeader`、`Segmented`、`SplitPane`、`RetryAlert` 和现有 `Modal`；不引入新的组件库。
- 现有教师认证审核行为、权限含义、审核结果、驳回原因和教师资格撤销规则不得改变。
- 搜索由服务端执行；前端不对当前页做伪搜索。搜索参数使用 `search`，同时匹配 `real_name` 和 `contact`，分页 `total` 反映搜索结果。
- 材料摘要只表示四类必需材料类别（`id_front`、`id_back`、`education`、`language`）的覆盖情况；只有同时拥有身份材料和资格证书材料读取权限时才返回数量，部分权限显示 `restricted` / “待核验”，不能泄露缺失状态。
- 普通表格保留原生表格语义和正常 Tab 顺序，不实现 ARIA `grid` 方向键导航。
- 不新增批量审核、跨页多选、保存视图、自动分配审核人或新的审核状态。
- 后端和共享包新任务必须从最新 `origin/main` 创建独立 worktree；不得修改当前脏的 `/Users/darwish/Dev/tsz-core/tsz-rust` checkout，也不得覆盖已有用户改动。
- 不包含提交、推送、合并、发布或部署；除非用户另行授权，保留本地改动供审阅。

## Review Focus

- **跨页续审**：审核当前页最后一条后，刷新结果中下一页的首条应被选中；若没有下一条，显示队列完成态。测试归入 Admin 页面任务。
- **权限受限材料摘要**：只有一类材料读取权限时，列表不能显示“缺少材料”或暴露数量。测试归入后端契约任务和 Admin 页面任务。
- **服务端搜索与分页**：搜索姓名/联系方式后，`items` 和 `total` 必须来自同一服务端筛选，不允许只搜当前页。测试归入后端契约任务和共享客户端任务。
- **审核后列表重排**：审核会让 pending 行离开结果集，选择应落在刷新后原位置的下一行而不是旧对象或重复请求详情。测试归入 Admin 页面任务。
- **旧消费者兼容**：不传 `search` 的现有 `list(page, pageSize, status)` 调用继续工作，仪表盘待办和已有页面测试不能改变行为。测试归入共享客户端任务。

---

### Task 1: Extend the teacher-application list contract in Rust

**Files:**

- Modify: `/Users/darwish/Dev/tsz-core/tsz-rust/src/teacher_certification/model.rs`
- Modify: `/Users/darwish/Dev/tsz-core/tsz-rust/src/teacher_certification/handler.rs`
- Test: `/Users/darwish/Dev/tsz-core/tsz-rust/tests/teacher_certification_handler.rs`
- Generate: `/Users/darwish/Dev/tsz-core/tsz-rust/docs/openapi.json`

**Interfaces:**

- Consumes: existing `GET /api/v1/admin/teacher-applications` query parameters `page`, `page_size`, `status` and the existing `teacherapply.*` permission model.
- Produces: `search?: string` query support and list items with flat application fields plus:
  - `material_status: "complete" | "incomplete" | "restricted"`
  - `material_uploaded_count: number | null`
  - `material_required_count: number | null`

- [ ] **Step 1: Write failing handler tests**

  Add tests to `teacher_certification_handler.rs` that create applications with distinct names/contacts and assert:
  - `?search=...` matches either `real_name` or `contact`, trims surrounding whitespace, preserves the existing `status` filter, and returns a `total` for the filtered result.
  - A full-material-permission admin receives `material_status` and category counts (`material_required_count === 4`); deleting one required category makes the status `incomplete` and lowers the uploaded category count.
  - An admin with only `teacherapply.read_identity` or only `teacherapply.read_certificates` receives `material_status === "restricted"` with both counts `null`.
  - Existing access/review permission behavior and invalid status behavior remain unchanged.

- [ ] **Step 2: Run the focused Rust test and verify it fails**

  Run from the selected clean Rust worktree:

  ```bash
  cargo test --locked --test teacher_certification_handler
  ```

  Expected: the new search and material-summary assertions fail because the query parameter and response fields do not exist yet; existing tests should remain the baseline.

- [ ] **Step 3: Implement the contract**

  In `model.rs`, add `ListQuery.search`, a serializable material-status enum, a list-item DTO that flattens the existing `TeacherApplication` fields, and the three material-summary fields. Keep `TeacherApplicationDetail` unchanged so detail and applicant responses do not gain list-only fields.

  In `handler.rs`, normalize an absent/blank search to no filter, reject an overlong search with the existing invalid-request error style, and bind the search to `ILIKE` predicates for `real_name` and `contact`. Keep the stable `submitted_at DESC, id DESC` ordering. Build the material summary in the same list query or one bounded aggregate query, counting distinct required material categories only when the caller has both material-read permissions; otherwise return the restricted/null form. Keep `total` under the exact same status and search predicates.

- [ ] **Step 4: Export the updated OpenAPI document**

  Run:

  ```bash
  SQLX_OFFLINE=true cargo run --locked --all-features --bin export_openapi
  ```

  Expected: `docs/openapi.json` includes `search` on the admin list operation and the list-item/material-summary schemas, with no unrelated endpoint drift.

- [ ] **Step 5: Run the focused Rust tests and formatting check**

  Run:

  ```bash
  cargo test --locked --test teacher_certification_handler
  cargo fmt --all -- --check
  ```

  Expected: all teacher certification handler tests pass and formatting is clean.

### Task 2: Sync shared types and the admin API client

**Files:**

- Modify: `/Users/darwish/Dev/tsz-core/tsz/packages/types/src/teacher-certification.ts`
- Modify: `/Users/darwish/Dev/tsz-core/tsz/packages/api-client/src/teacher-certification.ts`
- Test: `/Users/darwish/Dev/tsz-core/tsz/packages/api-client/src/teacher-certification.test.ts`
- Generate/verify: `/Users/darwish/Dev/tsz-core/tsz/packages/api-client/src/openapi.snapshot.json`
- Generate/verify: `/Users/darwish/Dev/tsz-core/tsz/packages/api-client/scripts/admin.contract.json`
- Generate/verify: `/Users/darwish/Dev/tsz-core/tsz/packages/api-client/scripts/consumer-operations.json`
- Update as required by the released shared package: `/Users/darwish/Dev/tsz-core/tsz-admin/package.json`, `/Users/darwish/Dev/tsz-core/tsz-admin/apps/admin/package.json`, `/Users/darwish/Dev/tsz-core/tsz-admin/packages/*/package.json`, `/Users/darwish/Dev/tsz-core/tsz-admin/pnpm-lock.yaml`

**Interfaces:**

- Consumes: the Rust `docs/openapi.json` from Task 1.
- Produces: `TeacherApplicationMaterialStatus`, `TeacherApplicationMaterialSummary`, `TeacherApplicationListItem`, and a backward-compatible admin endpoint signature:

  ```ts
  list(
    page?: number,
    pageSize?: number,
    status?: TeacherApplicationStatus,
    search?: string
  ): Promise<{ items: TeacherApplicationListItem[]; total: number }>
  ```

- [ ] **Step 1: Write failing shared-client tests**

  Extend `teacher-certification.test.ts` to call the admin list endpoint with a search term and assert the exact URL encodes `page`, `page_size`, `status`, and `search`. Add a response fixture containing the three material-summary fields and assert the returned list preserves them without camel-casing or dropping wire fields. Add a no-search call assertion to pin compatibility with the existing three-argument calls.

- [ ] **Step 2: Run the focused shared-client test and verify it fails**

  Run from the selected `tsz` worktree:

  ```bash
  pnpm --filter @tsz/api-client exec vitest run packages/api-client/src/teacher-certification.test.ts
  ```

  Expected: the new URL/response assertions fail before the endpoint and type changes.

- [ ] **Step 3: Implement the shared wire types and endpoint**

  Add the list-only summary/status types to `packages/types/src/teacher-certification.ts`. Update the admin endpoint in `packages/api-client/src/teacher-certification.ts` to append `search` only when nonblank, using URL encoding, while preserving all existing callers that pass only three arguments. Keep wire names in `snake_case`; do not add a conversion layer.

- [ ] **Step 4: Synchronize generated contract artifacts from the selected Rust spec**

  Run in the selected `tsz` checkout with the absolute Rust spec path:

  ```bash
  env -u SYNC_OPENAPI_RUNTIME_ONLY OPENAPI_SOURCE="/Users/darwish/Dev/tsz-core/tsz-rust/docs/openapi.json" pnpm --filter @tsz/api-client sync:openapi
  pnpm --filter @tsz/api-client sync:consumer-contract admin "/Users/darwish/Dev/tsz-core/tsz-rust/docs/openapi.json"
  ```

  Expected: only the teacher-application query/response contract changes. Inspect the source SHA metadata and generated diffs; do not hand-edit generated fields. If the new frontend-core artifact is consumed by Admin, update the locked version and lockfile only after the shared package artifact is available, preserving all unrelated package pins.

- [ ] **Step 5: Run shared-client tests and type checks**

  Run:

  ```bash
  pnpm --filter @tsz/api-client exec vitest run packages/api-client/src/teacher-certification.test.ts
  pnpm --filter @tsz/api-client typecheck
  ```

  Expected: focused tests and type checking pass, and the generated contract files contain the new query/response fields.

### Task 3: Build the Admin split-pane review workspace

**Files:**

- Modify: `/Users/darwish/Dev/tsz-core/tsz-admin/.claude/worktrees/fervent-mcnulty-78a56c/apps/admin/src/features/teacher-certification/TeacherApplications.tsx`
- Modify: `/Users/darwish/Dev/tsz-core/tsz-admin/.claude/worktrees/fervent-mcnulty-78a56c/apps/admin/src/features/teacher-certification/teacher-certification.css`
- Modify: `/Users/darwish/Dev/tsz-core/tsz-admin/.claude/worktrees/fervent-mcnulty-78a56c/apps/admin/src/features/teacher-certification/i18n.tsx`
- Test: `/Users/darwish/Dev/tsz-core/tsz-admin/.claude/worktrees/fervent-mcnulty-78a56c/apps/admin/src/features/teacher-certification/TeacherApplications.test.tsx`
- Test/compatibility update if the changed API call shape requires it: `/Users/darwish/Dev/tsz-core/tsz-admin/.claude/worktrees/fervent-mcnulty-78a56c/apps/admin/src/pages/pages.test.tsx`

**Interfaces:**

- Consumes: Task 2 `api.teacherCertification.list(page, pageSize, status, search)`, `TeacherApplicationListItem`, and existing detail/review/file/revoke methods.
- Produces: the `/teacher-applications` two-pane desktop workspace with server search, selected-row detail, cross-page navigation, and preserved review behavior.

- [ ] **Step 1: Write failing Admin tests**

  Extend `TeacherApplications.test.tsx` with fixtures containing list material summaries and tests that assert:
  - The page renders a left queue and an unselected right detail card; selecting a row loads detail in the right card without opening a `Drawer`.
  - Search submission calls `list` with the fourth `search` argument, resets to page 1, and server-empty results show “没有匹配的申请” with a clear-search action.
  - The selected row renders the applicant name with masked contact below it, a relative Beijing submission time, the material summary (`x/4` for full permission or “待核验” for restricted permission), status, and the correct “审核/查看” action.
  - The review success path refetches the current page and selects the next row at the same queue position; when the current page has no next row, it fetches the next page under the same search/status ordering; when no next row exists, it shows the queue-complete state.
  - Previous/next navigation crosses page boundaries, status/search changes clear or preserve selection as specified, and review failure keeps the current detail and error/form state.
  - Existing permission gating, material file permission filtering, rejection-reason validation, locale switching, column settings, revision-conflict handling, and Blob URL cleanup still pass.

- [ ] **Step 2: Run the focused Admin tests and verify the new tests fail**

  Run from the Admin worktree:

  ```bash
  pnpm --filter @tsz/admin exec vitest run src/features/teacher-certification/TeacherApplications.test.tsx
  ```

  Expected: the new split-pane/search/navigation/material-summary assertions fail while the existing behavior tests remain the baseline.

- [ ] **Step 3: Implement the queue state and server-backed filters**

  In `TeacherApplications.tsx`, keep the existing permission and mutation logic, then add applied `search`, search form state, a query key including `search`, and status-view state that maps “全部状态” to an absent status. Submit search through the form, trim it, reset to page 1, and call the four-argument API method. Keep refresh non-destructive by retaining current data while refetching. Show only totals returned by requested status queries; unrequested status totals must remain absent rather than `0`.

- [ ] **Step 4: Replace the Drawer with the SplitPane workspace**

  Use `SplitPane side="start" sideWidth={480}` with a queue `Card` on the left and a detail `Card` on the right. Keep `AdminTable` for the queue and make the identity cell contain the real name plus masked contact. Use the server material summary for the material column, protect name/submitted/status/action columns from column settings, retain the existing table ID, and distinguish pending-empty, filtered-empty, loading, error, and no-selection states.

  Move the existing detail descriptions, private-material preview, review/revoke controls, and `RetryAlert` into the right card. Keep review confirmation in the existing `Modal`; do not reimplement permissions or file fetching in a new abstraction.

- [ ] **Step 5: Implement stable queue navigation and review continuation**

  Add helpers owned by the page for selecting the previous/next row in the current server ordering. At page boundaries, fetch the adjacent page with the same status/search/page size before changing selection. After a successful review, await the refreshed current query, select the row now occupying the reviewed row’s position, and fall back to the next page only when necessary; preserve the current filter/search and show the queue-complete state only when no next row exists. Return focus to the triggering action after the review modal closes and keep the existing reload protection states.

- [ ] **Step 6: Add the exact localized copy and styles**

  Add localized strings in the existing three interface locales for search placeholder/action/clear, no-selection, queue-complete, previous/next, material summary states, and the new status-view label. Add only layout/row/detail styles using existing `--ui-*` variables; do not add new colors, gradients, decorative illustrations, or inline visual constants.

- [ ] **Step 7: Run the focused Admin tests and type/UI checks**

  Run:

  ```bash
  pnpm --filter @tsz/admin exec vitest run src/features/teacher-certification/TeacherApplications.test.tsx src/pages/pages.test.tsx
  pnpm --filter @tsz/admin typecheck
  pnpm check:admin-ui
  ```

  Expected: focused tests pass, TypeScript passes, and the admin UI rule checker reports no new violations.

### Task 4: Integrate and verify the real user flow

**Files:**

- Verify the Task 1 Rust worktree, Task 2 shared-package worktree/release, and current Admin worktree together.
- No new production files unless a verification failure identifies a concrete missing contract or consumer update.

**Interfaces:**

- Consumes: the selected Rust OpenAPI SHA, the updated shared API/types artifact, and the Admin worktree changes.
- Produces: evidence for code tests, contract compatibility, real backend acceptance, and desktop visual behavior; no commit or deployment.

- [ ] **Step 1: Verify the cross-repo contract matrix**

  Record the actual Rust spec source SHA/hash, shared package version, Admin lockfile version, and each checkout’s dirty diff. Confirm the following combinations are understood: old Admin with old backend, old Admin with new backend, new Admin with old backend, and new Admin with new backend. The new UI may require the new response fields, so do not claim old-backend compatibility unless the client has an intentional fallback.

- [ ] **Step 2: Run all affected local checks**

  Run only the affected checks from their owning repositories:

  ```bash
  # tsz-rust
  cargo test --locked --test teacher_certification_handler
  cargo fmt --all -- --check

  # tsz
  pnpm --filter @tsz/api-client exec vitest run packages/api-client/src/teacher-certification.test.ts
  pnpm --filter @tsz/api-client typecheck

  # tsz-admin
  pnpm --filter @tsz/admin exec vitest run src/features/teacher-certification/TeacherApplications.test.tsx src/pages/pages.test.tsx
  pnpm --filter @tsz/admin typecheck
  pnpm check:admin-ui
  git diff --check
  ```

- [ ] **Step 3: Run the real desktop acceptance path**

  Follow the Admin repository’s `.agents/skills/test/references/real-backend-acceptance.md`: confirm the running backend version and proxy, disable only the target route’s mock, use an isolated test fixture, open the real `/teacher-applications` route, and verify search, status changes, row selection, material permission states, approval/rejection, cross-page continuation, refresh, and error recovery. Re-request or reopen the page to prove persisted review state. Clean up all temporary test data and report any missing environment or credentials as unverified rather than passing.

- [ ] **Step 4: Verify desktop layout and keyboard behavior**

  Check 1440px and a narrow desktop viewport. Confirm the split pane, table horizontal scroll, selected-row highlight, detail-card loading/error/empty states, visible focus, modal focus return, reduced-motion behavior, and no accidental mobile-specific layout assumptions.

- [ ] **Step 5: Report status by layer**

  Report separately: Rust tests, shared-client tests, Admin tests/UI checks, real backend acceptance, PR/CI, and deployment. Do not claim release or deployment unless separately authorized and completed.
