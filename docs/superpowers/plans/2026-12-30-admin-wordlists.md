# 智能词表管理 Implementation Plan

> 使用 superpowers:executing-plans 在任务工作区逐项实施。

**目标**　按[已确认的设计](../specs/2026-12-30-admin-wordlists-design.md)统一智能词表与智能词库。

**结构**　React、TanStack Query 和 @nyaapet/ui/admin。页面持有查询和权限，列表负责列设置与菜单，确认框读取删除影响，详情沿用现有数据流。

## Global Constraints

Node 24.19.0、pnpm 10.33.0。保留 wordlists 列键、include_stats、expected_revision 和审核快照。禁止在生产代码内嵌演示数据。

## Review Focus

- 隐藏、移动、固定列和长翻译时，字段不能重复或遮挡操作。
- 筛选草稿、单项移除和两种重置互不覆盖，保留 false 筛选。
- 快速跨行悬停、取消和键盘回焦不会误开其他行。
- 删除影响读取失败、旧响应与提交中状态不混淆。
- 切换页签、回读失败和语言切换不丢失语音与审核版本上下文。

## Task 1: 列表、查询与列偏好

**文件**　apps/admin/src/pages/WordLists.tsx、WordLists.test.tsx，features/wordlists 下的列表、筛选和样式，features/content/messages.ts。

**接口**　复用 AdminWordlist 和 WordlistManagementQuery，管理页保留查看、推荐、公开与删除回调。

- [x] 更新分组列断言，补充列拆分、未提交条件、移除标签、失败重试与刷新测试。执行 pnpm --filter @tsz/admin test WordLists，确认缺少相应行为。
- [x] 用 PageHeader、FilterForm、AdminTable 实现常显筛选和自适应表格。保留已有列顺序、日期范围、计数精度和重置逻辑。
- [x] 重跑 WordLists，确认通过，原生 hooks 提交。

## Task 2: 行操作与确认

**文件**　上述列表与测试、features/wordlists/WordlistConfirmation.tsx 和相关样式与文案。

**接口**　点击菜单项传入指定 AdminWordlist 及操作类型，写入始终使用确认时的 revision。

- [x] 覆盖悬停、键盘、权限、失败重试、锁定和取消。先执行 pnpm --filter @tsz/admin test WordLists，确认旧页面不支持。
- [x] 用共享 Dropdown 与 Modal 实现菜单、实际影响、胶囊按钮、提交与回焦。
- [x] 重跑 WordLists，确认通过，原生 hooks 提交。

## Task 3: 只读详情与验收

**文件**　上述页面与测试、features/wordlists/WordlistDetails.tsx、CustomAudio.tsx、wordlist-details.css、features/content/messages.ts 和 apps/admin/style.md。

**接口**　管理详情使用同一行的 AdminWordlist 统计；reviewMode 保留原始申请和决定。

- [x] 覆盖详情数值、独立分页、作者备注和审核记录。执行 pnpm --filter @tsz/admin test WordLists CustomAudio，确认旧页面缺少管理摘要。
- [x] 实现只读详情、词条行、状态与历史，保留语音、快照及审批权限，更新页面约定。
- [x] 重跑 WordLists CustomAudio、UI 检查、类型、lint、构建与全量测试。内置浏览器核对明暗、1440px、1024px、900px、菜单与弹层。原生 hooks 提交。
