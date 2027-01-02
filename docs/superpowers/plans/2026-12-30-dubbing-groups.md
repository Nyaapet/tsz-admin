# 分组配音全展开 Implementation Plan

> 使用 superpowers:executing-plans 逐项实施，先验证回归用例，再执行页面验收。

**目标**　按[已确认设计](../specs/2026-12-30-dubbing-groups-design.md)展示所有分组，保留现有写入、试听与权限边界。

**结构**　React Router、TanStack Query、@nyaapet/ui/admin 和共享语音编辑器。沿用 VoiceLibrary 持有试听，DubbingGroups 持有组草稿、排序、保存和预览。复用现有分组接口及 query key。

## Global Constraints

Node 24.19.0、pnpm 10.33.0。普通组上限 5，单侧 20，分组名 30 字符，推荐名 40 字符，试听 1–500 字符。界面沿用共享主题和简中、繁中、英文。1320px 工作区，1000px 桌面仍并排，960px 及以下按英美顺序排列。无新依赖，无真实音频生成或共享数据写入。

## Review Focus

- 两侧数量不同和空侧不可改变另一侧顺序。
- 多组草稿要分别计数，定位不写入，不丢失焦点。
- 目录加载失败不能把所有音色标作下架。
- 使用同一音色时，试听高亮只跟随点击的推荐。
- 保存冲突、权限撤回和过期响应不能清空草稿。

## Task 1: 分组浏览与编辑

**文件**　apps/admin/src/features/voices 下的 DubbingGroups.tsx、dubbing-groups.css、messages.ts、VoiceLibrary.tsx、DubbingGroups.test.tsx 和 VoiceLibrary.test.tsx。

**接口**　沿用 DubbingGroups 的 onAudition、onInvalidatePreview，补充定位入口和试听中的推荐标识。组内列表共享 moveRecommendation(groupId, side, id, targetId, after)，使用当前侧 ID。

- [x] 增加默认全展开、选用数、定位不创建草稿、菜单单侧排序、恢复试听及仅当前行高亮用例。更新列序与移除入口断言。
- [x] 执行 pnpm --filter @tsz/admin test DubbingGroups VoiceLibrary，确认旧页面缺少上述入口。
- [x] 实现行内统计、共用试听、定位、分组卡片、两侧独立的响应式推荐表和操作菜单，复用现有编辑与保存回调。验证侧别计数、选择、键盘与删除确认。
- [x] 重跑上述用例，确认通过后以原生 hooks 提交。

## Task 2: 边界反馈、抽屉与验收

**文件**　上述文件及同目录的 RecommendationEditor.tsx、DubbingAudioUpdates.tsx、相关测试和 scripts/admin-ui-baseline.json。

**接口**　使用现有 recommendationVoiceCounts、DubbingAudioUpdates 和分组版本校验，不更改请求协议。读取当前已持久化配置供冲突核对。

- [x] 增加目录失败重试、保存版本核对、只读、已移除草稿与批量选择反馈断言。执行 pnpm --filter @tsz/admin test src/features/voices，确认失败原因。
- [x] 实现本组反馈和抽屉，保留语音编辑器的参数约束、读法和 SSML 能力。检查旧请求、失败和权限变更后仍能恢复。
- [x] 运行语音用例、pnpm check:admin-ui:tighten、pnpm check:admin-ui、pnpm lint、pnpm typecheck、pnpm test 与构建，检查失败项。
- [x] 用内置浏览器在本地 /voices 验证明暗、1440px、1000px、窄窗口、定位、编辑和保存回读、错误与无权限。保留截图。审阅差异后通过原生 hooks 提交。
