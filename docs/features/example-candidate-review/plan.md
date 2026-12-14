# 多维例句候选核对与逐句助手

目标为词义下的例句抽屉提供与词形与发音相同的生成、核对、预览、写入流程。依据本次对话已确认设计。任务分支 codex/example-candidate-review，整合基线为 Admin 3fd4455e、Rust 4da88f0、Agent 0b93113、共享契约 17461ddf。仅本地实施，无数据库迁移。

## 范围及验收

- [x] Admin 第一步。在 GenerationPanel、ExampleReview 和 LexiconNext 读取本词义和当前地区的草稿例句。先用 Vitest 覆盖重开查询、分级、去重、选择、编辑撤销、预览与确认。按候选原始索引关联译文，配置只新增已选行，保留其他词义、配音及共享资源，重试和草稿版本冲突不得覆盖编辑。
- [x] 第二步。Agent 与 Rust 先测来源失效、非法变更、幂等、偏好隔离和译文对应。按下列约定扩展 lexicon 生成、候选及独立逐句助手，分别运行 pytest 和 cargo test，生成并核对 OpenAPI。Admin 接入偏好和逐句对话，AI 只改候选副本，修改英文后须重新核对译文。共享仓生成契约快照并验证。
- [x] 验收。检查界面规范、类型、构建与受影响测试，在隔离环境用内置浏览器验证生成、选择单句改写、保存并回读。分别记录外部模型和本地服务验证范围。

## 契约

- Rust 对携带 x-tsz-next-example-review: v1 的能力查询返回可选 example_review 布尔值，取决于 Agent availability.example_review。旧端省略时仅开放基础核对。现有生成和候选查询 NextAgentInput 增加可选 example_options，映射为 Agent scope.example_options，仅 sections=["examples"]、单词义、空 examples。对象字段均必填 count 为 1–12，levels 为不重复 CEFR 数组（空代表自动），scene、requirements 各最多 500 字符，translate 布尔。偏好参与候选键。译文用已有 proposals.translations 按原始例句索引关联，目标为媒介语。
- POST /api/v1/admin/lexicon-next/entries/{id}/generation/example-assistant → Agent POST /v2/lexicon/example-assistant。沿用 form-assistant 的权限、限流、来源、幂等、历史、结果类别与错误规则，使用 x-tsz-next-section-candidates: v1。generation 为上述单词义输入（不强制刷新），Agent 侧为重建的 lexicon.Input。request_id、source_run_id、candidate_revision、question、history 同词形。target 为 {index:非负整数}（原始候选下标），current 为 {text,level,translation}，正文和译文最长 500 字符，空译文用空字符串。响应沿用词形助手结构，changes 元素为 {field:"text"|"level"|"translation",before:string,after:string}，不允许空新值、重复字段、旧值不符或无变化。仅 proposal 带非空变更。禁止自动重试不明计费请求。
- 服务上线顺序为 Agent、Rust、Admin。旧服务不开放新增选项，旧调用不发新字段。未授权发布、提交及推送。

## 本地验收记录

- Admin 的例句入口使用当前词义和目标地区，优先读取上次成功生成时的偏好。偏好只在当前编辑页面内记忆，重新加载页面按默认偏好查询，再尝试旧版候选。已有草稿始终独立展示。生成默认 6 条，数量是目标及上限。译文与英文同一次生成，修改英文而保留旧译文时需确认或修改译文。
- Codex 内置浏览器经本地 Vite 生产预览访问本次构建的 Rust 和 Agent，关闭后台 mock。隔离 PostgreSQL 和 Redis，登录使用本地测试验证码，外部模型使用受控 HTTP 响应。未测真实模型质量与计费。无 OSS 操作。
- 在 receive 的动词词义「收到；接到」勾选 A2、B1 和译文，得到 4 条双语候选，仅选择 1 条提问，采纳英文与译文变更后预览并写入。保存前明确显示尚未保存，保存后刷新页面及独立 GET 均确认第 3 版草稿只有 1 条 A2 例句，正文为 Did you receive my email yesterday?，译文为「你昨天收到我的邮件了吗？」。生成、候选查询、逐句问答和草稿读写均返回 200。
- 另测 6 条候选在刷新校验失败时保留选择，直接显示失败原因，修改场景后重试成功。重开复用候选，改成已配置句后已选数量从 6 降至 5，撤销恢复至 6。桌面 1440、1280 与窄屏 390 像素下核对布局。已退出专用账号，移除本批实例、数据、临时凭据及专用浏览器存储。
- Rust 工作树 OpenAPI SHA-256 为 `862e1c57d8216790496967081bc1c5368b07dc5ff6dc862a69d7acec8d8c07b8`。本地构建的共享包包含 233 项 Admin 操作和 152 项 Web 操作，均与该文档一致。

## 主线整合

保留校区管理的三项接口和班级任务契约。Admin 沿用主线锁定的共享包 0.3.10 与现有 pnpm 补丁，用原契约生成器按已安装版本的全部消费端点更新 Admin 契约，未变更校验逻辑。冻结安装通过，锁文件仅改变补丁哈希。后续正式升级共享包时核对并移除已包含的补丁。

整合后 Admin 定向测试 307 项、共享客户端测试 850 项通过，生产构建、界面规范与共享包一致性检查通过。Rust 主线仅更新部署演练脚本，Agent 和例句应用逻辑不变，沿用上次服务联调结果。后台三份契约对本地 Rust 工作树均通过，分别移除校区和例句助手端点时均能拒绝。当前 CI 固定的 Rust 4da88f0 尚无本次改动，校验不通过。Rust 配套提交推送后需更新 `deploy/api-target.json` 并复跑预检。未提交、推送或部署。
