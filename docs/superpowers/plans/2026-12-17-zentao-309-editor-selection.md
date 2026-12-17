# 禅道 #309、#311 · 后台编辑器选区与复制格式方案

> 已在后台本地工作区实现。下文的复现记录来自修复前的测试后台，验收记录来自本地编辑器。

**目标**　#309 覆盖所有正文编辑器的 Shift 点击和实时拖选高亮。#311 覆盖释义和例句正文的格式复制。两项复用同一段选区，按各自验收条件独立验证。

**架构**　共用的 `VoiceEditor → MarkupPanel → AnnotationStrip` 负责选区。普通文字沿用原生 `textarea`。变宽格式和行内停顿由显示层命中实际字形，最终选区仍由当前实例的 `textarea` 持有。

**技术栈**　`tsz-admin` · React 19 · TypeScript · CSS · Vitest · Node 24.19.0 · pnpm 10.33.0。

**依据**　2026-12-17 在测试后台核对交互，首次核对 `tsz-admin` 源码的版本为 `cdbb439e`，提交前已同步到 `ae55dd8c`。[任务 #309](https://chan.tianshengzhi.com/zentao/index.php?m=task&f=view&taskID=309) · [原始截图](https://chan.tianshengzhi.com/zentao/index.php?m=file&f=read&t=png&fileID=433) · [测试词条 we](https://admin-test.tianshengzhi.com/lexicon-next/01a27920-591f-7171-927b-fc59199cc808?target_language=en&target_locale=en-GB&medium_locale=zh-Hans&step=meanings)

## #309 已复现的现象

在「词义与例句 → A2 我们 → 英式英语释义 3」中，原文共 259 个字符。下表用从 0 开始、包含起点且排除终点的区间表示选中文字。位置 105 在 `This is especially` 前，位置 202 在 `as we can see` 前。

| 操作                               | 修复前结果                                        | 修复后验收                                         |
| ---------------------------------- | ------------------------------------------------- | -------------------------------------------------- |
| 从段首 Shift 点击位置 202          | 选区为空                                          | 选中前 202 个字符                                  |
| 从 105 Shift 点击 202              | 选中前 105 个字符                                 | 选中 `[105, 202)` 共 97 个字符，与普通拖选一致     |
| 从 202 Shift 点击 105              | 选中前 202 个字符                                 | 反向选中同一段 97 个字符，锚点留在 202             |
| 按住左键从段首拖到 202             | 浏览器已选 202 个字符，屏幕看不到高亮，松手才出现 | 拖动中持续可见，松手前后范围一致                   |
| 从段首 Shift + →，再连续 Shift + ↓ | 字符数依次为 1、91、180、259                      | 沿实际换行扩选，末尾可以选中全文。中间值随宽度变化 |

同一词条的「语法结构 3」只有 `we` 两个字母，也能复现两项异常。无行内格式的「词形英美通用拼写」用 Shift 点击能选中两个字母。另核对了「实际发音」的普通样本，命中原生输入层。其余入口按源码列入回归范围。

## #311 已复现的现象

测试反馈要求复制释义语句和例句时保留“高亮加粗”、斜体和下划线，并在系统加粗与普通加粗之间建立映射。样本是同一词条 `we` 的 B1 词义「英式英语释义 3」，句首为 `A speaker or writer may use we to refer to people in general`。[任务 #311](https://chan.tianshengzhi.com/zentao/index.php?m=task&f=view&taskID=311) · [测试截图](https://chan.tianshengzhi.com/zentao/index.php?m=file&f=read&t=png&fileID=436)

| 测试路径        | 测试后台观察                                                                                                                           |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 释义 3 → 释义 1 | 准确选中 `[28, 30)` 的 `we`。源工具栏的加粗、斜体开启，下划线关闭。复制只产生 `text/plain`，粘贴后两个样式均丢失。                     |
| 同一释义内      | 在未提交的弹窗里给 `we` 叠加三种格式，复制到无格式的段尾。开头的三种格式仍在，末尾的三个按钮均未激活。                                 |
| 释义 → 多维例句 | 同一份三格式文本粘贴到新建例句，只有 `we` 两个字符。例句选中后可见斜体和语法分类工具。例句内给 `we` 加斜体再复制，剪贴板仍只有纯文本。 |

上述操作均在未提交的编辑器中完成。取消后重开目标释义，正文恢复到 `people in general`，例句已放弃修改。实际复制时选区正确，#309 的修复无法单独解决格式丢失。

## 共同约束与修复选择

- [AnnotationStrip.tsx](../../../packages/voice-editor/src/editor/next/AnnotationStrip.tsx) 的 `inlineLayout` 由行内停顿、非 `grammar` 层级的角色标注、加粗或斜体触发。单独的下划线或连读弧不触发该分支。按内容和当前工具判断，覆盖打开历史数据及编辑中途切换格式。
- **Shift 点击**。输入框持有锚点，用户点在另一层的可见字形上。实测鼠标刚按下时选区就已变为 `[0, 105)`，两端都在显示层之外。原来的 `selectInlineText` 在松手时要求起点位于显示层内部，因而跳过纠正。修复后在浏览器默认扩选前锁定原锚点。
- **拖选高亮**。实测显示层原生 `::selection` 和编辑区底色同为 `#EDF2FF`，程序绘制的 `.is-text-selected` 在松手后才出现。修复后由原生选区承担普通拖动预览，松手后沿用现有绘制。相比逐次监听鼠标移动、重算所有字形并刷新工具栏，这样可直接利用原生跨行拖动和滚动，也减少浮层挤动正文的机会。
- 变更集中于共享组件与其局部样式。业务弹窗继续负责各自的权限、工具和提交。选文只改变选区和焦点，正文、标注、撤销历史、自动保存和配音任务都应保持原值。

### #311 复制与粘贴的实际效果

[AnnotationStrip.tsx](../../../packages/voice-editor/src/editor/next/AnnotationStrip.tsx) 的输入框原先使用原生复制和粘贴，`insertFromPaste` 只负责分开撤销记录。[VoiceEditor.tsx](../../../packages/voice-editor/src/editor/next/VoiceEditor.tsx) 的 `changeText` 会重算目标原有标注，剪贴板中缺少来源格式的区间。现在由 [clipboard.ts](../../../packages/voice-editor/src/editor/next/clipboard.ts) 按实际选中的原文读写格式。

| 来源               | 进入编辑器                                                                    | 复制给外部富文本应用 |
| ------------------ | ----------------------------------------------------------------------------- | -------------------- |
| 系统加粗、普通粗体 | 按选中文字的 `bold` 区间映射。外部 `strong`、`b` 和明确的粗体字重转为系统加粗 | 输出 `strong`        |
| 斜体               | `em`、`i`、显式斜体转为 `italic`                                              | 输出 `em`            |
| 下划线             | `u`、显式下划线转为 `underline`                                               | 输出 `u`             |

**高亮加粗**　粘贴普通粗体后，文字应呈现编辑器自身的加粗效果。再次选中它，加粗按钮点亮，点击即可取消。斜体、下划线可以同时生效，也可以分别取消。临时选区底色、词条关联和语法分类各自跟随所在编辑器，不随文字复制。[关联与字形样式](../../../packages/voice-editor/src/styles.css)

**入口边界**　英文释义和多维例句原文均可复制和编辑这三种样式。旧版释义和句库遵循原有格式开关。语法结构与新版例句共用模式，按正文用途区分。拼写、音标、配音、译文和普通输入框沿用各自的工具集。

## 弹窗与入口清单

下列源码入口均相对 `apps/admin/src/features/`。每个入口按实际提供的功能验证，带格式的样本优先用现有数据或本地夹具。

| 入口                                                 | 代码与模式                                                                                            | 重点验证                                                                                            |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 英美共用、英式、美式英语释义，分析释义和整句释义     | `lexicon-next/DefinitionText.tsx` · `association`                                                     | #309 原文、格式叠加、特殊读法、关联单词与短语                                                       |
| 语法结构                                             | `lexicon-next/GrammarStructures.tsx` · `grammar`                                                      | 两字母短文本、角色颜色、跨词选区、语法画笔                                                          |
| 词义下的例句原文、句库独立例句、从词义打开的共享例句 | `lexicon-next/InlineSentenceExamples.tsx`、`lexicon-next/NextSentenceEditor.tsx` · `grammar`          | 长句换行、停顿、连读弧、关联和工具栏                                                                |
| 独立例句的译文子弹窗                                 | `NextSentenceEditor.tsx` 的 `TranslationField` · 默认 `pronunciation`                                 | 子弹窗独占选区，关闭后父层继续编辑，中文和混合文字可复制                                            |
| 词形拼写、实际发音                                   | `dictionary/word-creation-v3/components/V3VoiceTextField.tsx` · `spelling`、`actual-pron`             | 居中、斜体、IPA 组合字符、音标键替换选区、连读手柄                                                  |
| 旧版词条、旧句库                                     | `V3GrammarVoiceTextField.tsx`、`V3LinkedEnglishTextField.tsx`、`sentences/SentenceEditor.tsx`         | 共用选区与嵌入式正文，覆盖仅允许编辑关联的权限                                                      |
| 词形拼写配音设置、音素配音设置                       | `V3VoiceTextField.tsx`、`V3PhonemeSpeechSettings.tsx` · `spelling-settings`、`phoneme-settings`       | 正文只读时选中和复制遵守原权限，停顿按钮与词缝继续可用                                              |
| 音色试听正文                                         | `voices/VoiceTrialEditor.tsx` · `voice-trial`                                                         | 非弹窗复用入口，带停顿时仍可选取特殊读法范围                                                        |
| 普通文本框及纯音频操作                               | `DefinitionRows.tsx` 的非英文解释、行内例句译文、字典音标、Azure IPA/UPS、`audio-upload`、`synthesis` | 前四类沿用原生输入。当前字典音标入口为 `editingEnabled={false}`。纯音频模式跳过正文，检查焦点和按钮 |

## 审阅重点

1. 从已有反向选区继续 Shift 点击，跨过锚点后方向应翻转，原锚点仍固定（任务一）。
2. 跨停顿标签、换行、尾空格、组合音标或 emoji 时，复制内容须与原文切片一致（任务一）。
3. 保留旧选区时重新拖选，画布只能出现一段当前高亮，拖出编辑区松手仍能结束（任务二）。
4. 标注工具、停顿标签、连读弧和弹窗标题的拖动各自生效，避免误改正文选区（任务二）。
5. 父子弹窗、多实例、切换正文或关闭重开时，后续鼠标事件只作用于当前实例（任务三）。

## 实施与验证

### 任务一　保留 Shift 点击的原始起点

- [x] 在显示层按下左键时取输入框选区的固定端，根据点击字形定位另一端。键盘和鼠标共用选区写入逻辑，支持反向和越过起点。
- [x] [InlinePause.test.tsx](../../../packages/voice-editor/src/editor/next/InlinePause.test.tsx) 覆盖跨行、停顿、emoji 及方向切换。在浏览器中从 105 到 202 和反向都选中 97 个字符。

### 任务二　拖选时同步高亮

- [x] [interaction.css](../../../packages/voice-editor/src/editor/next/interaction.css) 用同一设计变量 `--ui-color-info-border` 绘制拖动中和松手后的选区。重新拖动时临时隐藏旧高亮、旧计数与工具栏，保留布局。
- [x] 内置浏览器用工单长句分别在窄窗口和 1440 像素宽度核对，松手前有可见背景，松手后选中 202 个字符。

### 任务三　按入口检查选区兼容性

- [x] 用本地真实 `VoiceEditorModal` 和 `VoiceEditor` 检查释义、例句、语法结构、拼写、实际发音、译文、拼写配音、音素配音和试听模式。带格式的短文本和带停顿的只读文本用 Shift 点击，普通文本用键盘扩选。
- [x] [DefinitionText.test.tsx](../../../apps/admin/src/features/lexicon-next/DefinitionText.test.tsx) 验证释义格式应用、撤销和回显。[NextSentenceEditor.test.tsx](../../../apps/admin/src/features/lexicon-next/NextSentenceEditor.test.tsx) 在例句保存请求中检查粘贴后的文字和三种格式范围。

### 任务四　格式随选中文字一起复制

- [x] [Italic.test.tsx](../../../packages/voice-editor/src/editor/next/Italic.test.tsx) 覆盖剪贴板往返、部分选中、同词覆盖、外部多段富文本、格式叠加及目标关联的变更确认。剪贴板同时提供普通文字与 HTML。只取文字和支持的样式，文字无法对齐时使用纯文本。
- [x] 本地浏览器验证释义与例句双向复制、同框粘贴、从普通网页复制、取消单个样式后再覆盖、一次撤销和重做、纯文本粘贴及本地重开。复制的 `we` 在目标位置仍有加粗、斜体、下划线。
- [ ] 发布后在测试后台使用隔离样本保存并重新读取，核对内嵌与独立例句、嵌套译文及线上构建号。外部来源已验证普通网页和模拟富文本，桌面 Word 需单独实测。
