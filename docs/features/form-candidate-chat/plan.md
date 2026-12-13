# 逐条核对词形与发音

首版覆盖词形与发音的逐条问答、修改和配置检查。四仓分支 `codex/form-candidate-chat`，无数据库迁移。交付基线 Admin `d1e4e363`、Rust `bf749788`、Agent `27994a8`、共享契约 `9b0a7a61`。React / Axum / FastAPI。使用候选副本，AI 不写草稿。对话和调整只留在本次编辑会话。

## 接口约定

POST /api/v1/admin/lexicon-next/entries/{id}/generation/assistant
请求 JSON 必填字段如下。generation 为现有 NextAgentInput（仅 forms，force_refresh 去掉），用于重新构造候选读取上下文。current 为完整 AssistantCandidateForm（form_type, is_regular, uk, us）。target 为 {pos:string,form_type:string,dialect?:"uk"|"us",field?:"spelling"|"dict_phonetic"}，字段与地区同时出现或同时省略。其他字段 request_id:UUID, source_run_id:UUID, candidate_revision:非负整数, question:1..2000字符, history:最多6个 {role:"user"|"assistant",content:1..2000字符}。自然语言判断意图。
Rust → Agent POST /v2/lexicon/form-assistant，替换 generation 为 generation:原有 supervisor lexicon.Input（含 scope 和 materials），传共享候选头，其他不变。Agent 从当前合法候选取原始行、关联词形和来源，核对 source_run_id。不可用或过期明确报错。Rust 和 Agent 响应一致，必填 request_id, candidate_revision, result_type:"answer"|"proposal"|"clarification"|"insufficient_evidence", answer:非空字符串, changes:数组 {dialect:"uk"|"us",field:"spelling"|"dict_phonetic",before:string,after:string}, sources:NextAgentSource[]（只用真实材料）。只允许 proposal 带非空 changes。禁止越界、重复、空值和旧值不符。服务端限流、幂等、校验权限和版本。不自动重试未知计费请求。

## 实施与验收

- [x] Agent 在 src/tsz_agent/supervisor/form_assistant.py 和 api/supervisor.py 实现服务间接口。先测无来源/错行/越界拒绝、重放和有效建议，再用 pytest 验证。
- [x] Rust 在 src/lexicon_next/generation.rs 及同域模块实现新接口，复用 prepare 和鉴权，测试错误、绑定与合法建议，导出 docs/openapi.json。
- [x] tsz 用 Rust 工作区 spec 同步 api-client 和 admin 发布契约，跑契约测试。Admin 使用现有本地 @tsz/api-client 适配，不发包。
- [x] Admin 在 GenerationPanel、GenerationResult 和新增行内组件实现逐条多轮对话、差异、采纳、放弃、手动修改、撤销和恢复。用 planFormCandidates 预览写入，明确确认后回填，保护共享内容、已配音和其他行。测试同拼写不同词形、只改美音、迟到结果、已有值冲突和恢复，跑 Vitest、类型、界面检查与构建。
- [x] 验收 make up 的过去分词单独提问、修改、配置，核对其余词形和英音保持原值，保存后重新读取。记录真实环境限制与兼容性。上线顺序 Agent、Rust、Admin。

## 本地验收结果

- 重开空白的原因是回填新增词性后，查询使用了变化后的 `existing_pos`，无法取回原候选。现先按当前范围查找，未命中再用本次回填前的词性列表，刷新后可以回查空词性初始范围。词条、版本和其他上下文始终使用当前值。仅当返回的词性都存在于当前草稿时才采用回查结果。
- 已配置且能唯一定位的词形以草稿拼写和词典音标为准，可展开原始结果。若没有可验证的候选来源，面板只展示当前草稿，可主动生成。重开不自动调用模型。完整对话和未配置调整不跨页面持久化。
- Codex 内置浏览器通过本地 Admin、Rust 与 Agent，在独立 PostgreSQL 和 Redis 上用 `make up` 验证生成、单改过去分词美音、预览、回填、关闭重开、继续提问、显式替换、保存和刷新重开。第三版草稿独立 GET 回读一致，过去式及过去分词英音均未改变。模型与外部词典使用受控响应，未验证真实模型回答质量。测试服务及独占资源已清理。
- Admin 28 个文件共 397 项通过，定向 ESLint、界面规范、类型检查与生产构建通过。Rust 10 项，Agent 681 项通过，4 项可选 OpenCode 测试跳过。共享客户端 825 项及发布契约 6 项通过。
- Rust 配套提交 `d52254d9e7432d62b48384641db510668b66ffeb` 导出的 OpenAPI SHA-256 为 `e9fe1efbd4125370145ac53dcc75cd2870826c5377a9046881f9c5e2d529753c`。Admin 锁定共享包 v0.3.10 的三份契约验证通过。后台 `deploy/api-target.json` 固定该提交供 CI 预检。旧 Rust 缺少新增接口，部署前应先发布 Agent 与 Rust，再核对实际运行版本。回退时反序进行。无需发布共享包。

## 交互优化

词形预览合并重复拼写，英美发音并排。点击相同拼写可选择询问英式或美式拼写。窄屏分行显示。Enter 发送，Shift+Enter 换行，中文输入法选词期间不提交。逐条采纳后点击「预览配置」，核对新增、保留、补全和替换结果，再点「确认写入草稿」。失败保留选择，成功后点「返回编辑器保存」关闭面板，仍需在编辑器保存草稿。

本轮在 Codex 内置浏览器用本地样例复核 1280 × 720 和 390 × 844 两种视口，覆盖字段选择、提问、采纳、配置预览和返回编辑器。服务端接口未变，保存和重读沿用上一轮联调证据。
