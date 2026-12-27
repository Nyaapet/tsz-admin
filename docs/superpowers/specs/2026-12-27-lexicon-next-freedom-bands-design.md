# 智能词库 v2 译文自由度五档设计

## 目标

智能词库 v2 的译文编辑、预览和审核界面按自由度展示五档标签，同时保持旧版 V3 译文 `band` 的三档契约不变。

## 范围

- `metadata.freedom` 继续使用 0–100、最多一位小数。
- 智能词库 v2 根据自由度展示五档。
- 无详情元数据的历史句子继续使用已有三档 `style` 选择器。
- 旧版 V3、句子库和共享 `band` 类型不变。
- 不修改 Rust wire enum、OpenAPI 或数据库存储格式。

## 五档映射

| 自由度 | 展示 key            | 中文     | 英文              |
| ------ | ------------------- | -------- | ----------------- |
| 0–30   | `metaphrase`        | 直译     | Metaphrase        |
| 31–60  | `paraphrase`        | 意译     | Paraphrase        |
| 61–80  | `transcreation`     | 创译     | Transcreation     |
| 81–94  | `transcreation_pro` | 创译 Pro | Transcreation Pro |
| 95–100 | `transcreation_max` | 创译 Max | Transcreation Max |

输入控件和接口仍允许一位小数，因此 30.1、60.1、80.1、94.1 分别进入下一档。

## 兼容策略

`metadata.freedom` 是详情模式下的五档展示依据。`style` 仍保留 `word_for_word`、`balanced_fluency`、`adapted_creation`，供历史数据和无详情模式使用。五档 key 只在智能词库 v2 的本地展示映射中使用，不扩展旧版 V3 的 `band`。

现有未评估自由度的行为保持不变。`metadata.freedom` 为 `null` 时沿用当前默认分类，避免引入额外的数据语义变更。

## 交互行为

详情模式的滑块、数字输入、标签、预览和审核定位都通过同一套五档分类。例句切换仍保留原有阅读等级偏好，低等级优先直译，高等级优先创译。高等级缺少基础创译时可从 Pro 或 Max 回退到已有创译类译文。

## 验收

- 五档边界和非法精度有单元测试。
- 详情编辑保存后的 `metadata.freedom` 不变，标签按边界展示。
- 预览和审核定位展示五档文案。
- 无详情历史句子仍只有三档选择项。
- 旧版 V3 测试和实现不发生变化。
