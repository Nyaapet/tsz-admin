# Admin 界面规范

适用于 `apps/admin` 与 `packages/ui/src/admin`。本文是后台视觉与交互的唯一规则来源：变量值在 [tokens.css](../../packages/ui/src/admin/tokens.css)，组件行为在 `@tsz/ui/admin/*`，本文只写规则。

规则分两级：

- **必须 / 禁止**：没有例外。带「自动」标记的由 `pnpm check:admin-ui` 拦截，其余在审查中逐条核对。
- **默认**：没有业务理由时照做；偏离时在代码旁用一行注释写明原因。

### 使用顺序

1. 先确认页面所属路由、权限、数据请求和现有交互，保留提交、分页、退出和未保存保护。
2. 先选共享基础组件，再决定是否需要业务组件。页面样式只处理业务布局，不复制组件库的状态样式。
3. 先接入三种外观模式和主题变量，再补充加载、空、错误、无权限四类状态。
4. 用真实或脱敏的长文案、空数据、失败响应和窄桌面窗口检查布局。
5. 运行 UI 规范、受影响测试和格式检查。页面改动还要在浏览器中检查首屏、刷新、切页、弹层和键盘焦点。

## 0. 动手前

1. 读完本文，打开第 3 节对应页面类型的样板文件，按样板的结构写。
2. 先找共享组件（第 2 节）。只有共享组件确实不覆盖时，才在页面里写样式；样式值只能来自设计变量。
3. 只改任务涉及的页面。未改动的老页面不顺手迁移，但改到哪里，哪里就按本文收齐。
4. 通用设计技能、外部审美建议与本文冲突时，以本文为准。不引入新的配色、字体或营销式排版。除[词表审核筛选试点](#词表审核筛选试点)外，不引入其他组件库。

## 1. 硬性规则

| 编号 | 规则                                                                                                                                                    | 检查 |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| R1   | 颜色必须用 `--ui-color-*`。业务色（口音、图表、插画）先在组件根选择器声明为带语义的局部自定义属性，如 `--login-paper: #f9f5e9`，再引用。                | 自动 |
| R2   | 字号必须用 `--ui-font-size-*`，字重用 `--ui-font-weight-*`。                                                                                            | 自动 |
| R3   | 圆角必须用 `--ui-border-radius-*`；`0` 和 `50%` 除外。                                                                                                  | 自动 |
| R4   | 阴影必须用 `--ui-shadow-*`。                                                                                                                            | 自动 |
| R5   | 行内 `style` 只放运行时计算值（进度宽度、拖动位置、动态列数）。颜色、字号、间距、圆角写进样式文件。                                                     | 自动 |
| R6   | 禁止在页面中定义 `--ui-*` 变量，禁止重写品牌色值；变量只在 `tokens.css` 定义。                                                                          | 自动 |
| R7   | 页面标题必须用 `PageHeader`（唯一的 `h1`）。登录、改密、404 等整屏页面除外。                                                                            | 审查 |
| R8   | 内容分区必须用 `Card`；需要标题时放在 `title`，右侧链接或次要操作放在 `extra`。禁止用细线加留白自行拼分区。                                             | 审查 |
| R9   | 按钮必须用共享 `Button`。路由跳转的按钮外观用 `<Link className="ui-btn ui-btn-primary">`。禁止裸 `<button>` 加自定义样式模拟按钮；切换类控件见第 2 节。 | 审查 |
| R10  | 每个页面最多一个主按钮（`type="primary"`），放在 `PageHeader` 的 `actions` 最右侧。                                                                     | 审查 |
| R11  | 状态标签必须用 `Tag` 的语义色，映射见第 4 节；同一状态在全后台只用一种颜色。                                                                            | 审查 |
| R12  | 加载、空、错误是三种不同状态，必须分别表达（第 4 节）。请求失败禁止显示成「暂无数据」。                                                                 | 审查 |
| R13  | 禁止装饰性图标块、无信息量的插图和渐变。仅全局吸顶栏可用毛玻璃，须支持退回实底。图标只在帮助识别时使用（入口列表、状态、只含图标的按钮）。              | 审查 |
| R14  | 文案遵循根 AGENTS「去除 AI slop」：不写副标题式说明、操作提示、欢迎语。删掉后不影响理解的句子一律删掉。                                                 | 审查 |
| R15  | 只含图标的操作必须有可访问名称；键盘焦点必须可见；Tab 顺序跟随阅读顺序。                                                                                | 审查 |
| R16  | 样式改动不得改变业务行为：提交时机、接口、权限、分页（1 基）、持久化格式、弹窗退出规则保持原样。                                                        | 审查 |

## 2. 设计变量与组件

### 2.1 变量

页面只引用变量，不抄数值。下表列出角色；具体值以 `tokens.css` 为准。

| 类别     | 变量                                                                                                         | 用途                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| 品牌     | `--ui-color-primary` / `-hover` / `-active` / `-bg` / `-border`                                              | 主操作、当前选中、链接、焦点。禁止用于大面积背景                                       |
| 文字     | `--ui-color-text`、`--ui-color-text-secondary`、`--ui-color-text-disabled`                                   | 正文与数据；标签与说明；禁用                                                           |
| 背景     | `--ui-color-bg-layout`、`--ui-color-bg-container`、`--ui-color-fill-alter`、`-fill-secondary`                | 工作区底色；卡片与浮层；表头与轻分区；悬停与分段控件底                                 |
| 边框     | `--ui-color-border`、`--ui-color-border-secondary`                                                           | 可交互控件边框；卡片与分隔线                                                           |
| 语义     | `--ui-color-{success,warning,error,info}` 及 `-bg` / `-border`                                               | 状态，必须同时有文字或图标                                                             |
| 品牌整屏 | `--ui-color-brand-deep`、`--ui-color-brand-deep-text`                                                        | 仅登录等品牌整屏页                                                                     |
| 全局顶栏 | `--ui-color-bg-topbar`、`--ui-font-size-topbar-brand` / `-name`、`--ui-border-radius-topbar`                 | 磨砂底色、品牌文字与账户名、顶栏入口圆角；弹层沿用实底与 `lg` 圆角                     |
| 字号     | `display` 28 · `title` 24 · `heading` 20 · `subheading` 18 · `section` 16 · 正文 14 · `compact` 13 · `sm` 12 | 指标数字 · 页面标题 · — · 列表计数 · 卡片标题 · 正文与控件 · 次要链接与说明 · 辅助信息 |
| 字重     | `regular` 400 · `medium` 500 · `semibold` 600 · `bold` 650                                                   | 正文 · 字段标签与列表主文字 · 卡片标题 · 页面标题与指标数字                            |
| 行高     | `--ui-line-height` 1.57、`--ui-line-height-tight` 1.25                                                       | 正文；大号数字与标题                                                                   |
| 间距     | `--ui-space-1/2/3/4/5/6/8/10` = 4/8/12/16/20/24/32/40                                                        | 控件内 4–8；相关元素 8–12；卡片内边距 20–24；卡片之间 16；页面区块之间 24              |
| 控件高   | `--ui-control-height-sm/默认/comfortable/lg` = 24/32/36/40                                                   | 行内操作 / 默认 / 词库搜索 / 登录等宽松表单                                            |
| 圆角     | `--ui-border-radius-sm/默认/lg/xl/full` = 4/7/12/16/999                                                      | 标签与小块 / 控件 / 卡片 / 整屏表单卡片 / 胶囊与进度条                                 |
| 阴影     | `--ui-shadow-xs` / `-sm` / `-overlay`                                                                        | 分段控件选中项 / 悬浮提升 / 浮层与整屏表单卡片。普通卡片无阴影                         |
| 动效     | `--ui-motion-duration` / `-easing`；`--ui-motion-duration-enter` / `--ui-motion-easing-enter`                | 交互过渡；概览页入场与数字变化（见 5.6）。减少动态效果时自动归零                       |

智能词库 v2 的英文释义和例句正文使用 `--tsz-font-fallback`（系统字体），编辑与只读展示使用同一字体。放大的只读正文使用 `--ui-font-size-reading`（14pt）。词条拼写、词形、语法结构用 `--tsz-font-words`（Andika）。所有音标（输入、编辑、预览、列表、下拉选项）用 `.tsz-phonetics` / `--tsz-font-phonetics`。混排时只标记音标部分，中文标签保留界面字体。

数字统一 `font-variant-numeric: tabular-nums`。

### 2.2 组件选用

| 场景                     | 必须使用                                                             | 禁止                                     |
| ------------------------ | -------------------------------------------------------------------- | ---------------------------------------- |
| 页面标题、日期、页级操作 | `PageHeader`（`title` / `actions` / `children` 作元信息）            | 自写 `h1`、`Typography.Title` 当页面标题 |
| 内容分区                 | `Card`（`title` 内放 `h2`，`extra` 放链接或计数）                    | 自写带边框的 `div` / `section`           |
| 管理列表                 | `AdminTable`（含列设置、工具栏、窄屏处理）                           | 裸 `Table` 加自定义工具栏                |
| 筛选                     | 常显筛选用 `FilterForm`，展开式用 `SearchFilters`，沿用既有提交时机  | 改成逐键请求                             |
| 普通表单                 | `@tsz/ui/admin/forms` 的 `Form` 与控件                               | 原生 `input` / `select`                  |
| 连体控件                 | `Space.Compact`（输入 + 按钮、播放 + 输入）                          | 绝对定位把按钮叠进输入框                 |
| 视图切换（2–4 项）       | `Segmented`；需要开关语义（`aria-pressed`）时用分段按钮样式          | 各页自写胶囊                             |
| 页内分栏                 | 共享 `Tabs`，胶囊式用 `variant="pill"`，不覆盖其外观                 | 自写胶囊标签栏                           |
| 状态                     | `Tag`（语义色）或 `Badge status`（行内圆点）                         | 自写彩色 `span`                          |
| 简短独立编辑             | `Modal`                                                              | —                                        |
| 保留列表上下文的详情     | `Drawer`                                                             | —                                        |
| 长流程、多步骤、复杂草稿 | 独立页面                                                             | 塞进弹窗                                 |
| 破坏性确认               | `Modal.confirm` / `Popconfirm`，按钮写明动作（「删除词表」）         | 「确定」「OK」                           |
| 空状态                   | 表格内 `TableEmptyState`；其他位置 `Empty`（共用 `EmptyState` 模板） | 默认大插图                               |
| 首次加载                 | 卡片内 `Skeleton`；刷新时保留旧内容并在按钮上显示 loading            | 整页 `Spin`、刷新时清空内容              |
| 请求失败                 | 单次重试用 `RetryAlert`，复合操作用 `Alert`                          | 只弹 toast、显示为空数据                 |
| 无权限                   | `Result status="403"` 或 `BusinessPermissionGuard`                   | 静默隐藏整页                             |

`AdminTable` 用于页面级管理列表，包含筛选、列设置、批量操作、分页或固定列。详情抽屉内的关联结果、编辑器里的嵌入表格、审核内容中的专用对照表和需要独立布局的业务表可以继续使用基础 `Table` 或语义化 `<table>`。这类表格仍必须复用表格变量、空状态、加载状态和分页器，不得复制管理列表工具栏。

#### 词表审核筛选试点

仅 [Reviews.tsx](src/pages/Reviews.tsx) 的 `ReviewQueue` 筛选区可引入 `@nyaapet/ui` 和 `@nyaapet/ui/styles.css`。保留 `@tsz/ui/admin/editor` 的 `FilterForm` 和 `@tsz/ui/admin/forms` 的 `Form.Item`。关键词和审核状态分别使用试点包的 `Input` 和 `Select`，`Theme` 跟随控制台明暗偏好。

仅在该筛选区，R9 认可的共享按钮包括试点包的 `Button`，可用它代替 `FilterActions` 实现搜索和重置。搜索提交表单，重置恢复待审核列表，编辑筛选条件时不发请求。表格、详情和审核操作仍用原组件。

#### 认证表单试点

仅 AdminLoginForm.tsx 的手机号、登录密码、验证码输入和验证码/登录按钮可使用 @nyaapet/ui 的 TextInput、Button、Space 和样式入口。后台 Form、Alert 和鉴权逻辑仍使用现有后台实现。ChangePassword、个人设置和其他业务页面不在此例外内。

#### 账号设置按钮试点

仅 `ProfileSettings.tsx` 的偏好、安全卡片和页面标签页可使用 `@nyaapet/ui` 的 `Button`、`Card`、`Tabs` 和样式入口。AI 账号、模型、权限、鉴权和设置数据仍由现有业务组件负责。其他后台页面继续使用 `@tsz/ui/admin/*`。

#### 404 状态页试点

仅 `NotFound.tsx` 的通用 `Result` 展示可使用 `@nyaapet/ui` 的 `Result` 和样式入口。独立外观偏好、路由处理和返回首页的 `Link` 仍由现有后台实现负责。其他状态页和业务页面继续使用 `@tsz/ui/admin/*`。

#### 路由错误兜底试点

仅 `RouteError.tsx` 的通用 `Result` 和错误页操作按钮可使用 `@nyaapet/ui` 的 `Result`、`Button` 和样式入口。`useRouteError`、资源错误判断、刷新保护、首页整页跳转和错误详情截断仍由现有页面负责。其他错误页和业务页面继续使用 `@tsz/ui/admin/*`。

#### 连接状态按钮试点

仅 `AdminConnectionStatus.tsx` 的连接状态触发器和浮层重试按钮可使用 `@nyaapet/ui` 的 `Button` 和样式入口。断线判断、Popover、Escape 焦点回归、登录整页跳转和重试回调仍由现有组件负责。其他连接控件和业务页面继续使用 `@tsz/ui/admin/*`。

#### 启动连接卡片试点

仅 `AdminBootConnection.tsx` 的状态卡片和恢复按钮可使用 `@nyaapet/ui` 的 `Card`、`Button` 和样式入口。连接状态计算、三态文案、loading、重试回调和整页登录跳转仍由现有组件负责。其他启动控件和业务页面继续使用 `@tsz/ui/admin/*`。

#### 概览周选择按钮试点

仅 `ContentTrend.tsx` 的表格和图表周选择按钮可使用 `@nyaapet/ui` 的 `Button` 和样式入口。概览数据、选周回调、北京时间计算、图表、分段视图和路由链接仍由现有组件负责。其他后台列表和业务页面继续使用 `@tsz/ui/admin/*`。

#### 表格空态重置按钮试点

仅 `TableEmptyState.tsx` 的筛选重置按钮可使用 `@nyaapet/ui` 的 `Button` 和样式入口。Empty 展示、筛选状态判断和重置回调仍由现有共享组件负责。其他表格控件和业务页面继续使用 `@tsz/ui/admin/*`。

### 2.3 通用组件与独立预览

在后台仓库根目录运行 `pnpm ui:preview`，打开 [通用组件总览](http://127.0.0.1:4317/catalog.html#controls)。也可以通过已有开发服务的 `/catalog.html` 访问。按中文名称或组件名搜索，直接操作列表中的示例，点击组件名或代码图标查看可复制的独立 TSX。控件示例只依赖后台已有的组件、设计变量和 React 环境，无需复制示例 CSS、引入业务页面或提供后台账号。预览使用内存数据，不加入正式路由和生产构建。

基础组件只处理通用结构、状态、键盘和主题变量，不依赖业务字段、接口和页面选择器。业务组件可以组合基础组件，但必须把权限、请求、文案、数据映射和恢复策略留在业务层。

通用交互和布局从 [`@tsz/ui/admin/controls`](../../packages/ui/src/admin/controls/index.ts) 导入。按钮、表单、浮层和表格仍用第 2.2 节的原入口。优先扩展已有控件的变体。需要 shadcn/ui 时，复用 [仓库已有基础组件](../../packages/ui/src/components/ui/index.ts)，在后台 UI 包内统一禁用、焦点和主题。业务页面提供数据、文案、权限和回调。

| 控件                                                                                                                        | 使用约定                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [FilterChip](src/catalog/controls/FilterChip.tsx) · [RemovableTag](src/catalog/controls/RemovableTag.tsx)                   | 前者用 `pressed` 和 `onPressedChange` 表达独立开关，后者用 `label` 和 `onRemove` 移除已选条件。                                                                                                                          |
| [Segmented](src/catalog/controls/Segmented.tsx)                                                                             | 从 `@tsz/ui/admin/forms` 导入。新版分段选择使用 `variant="surface"`，沿用 shadcn RadioGroup 的单选和键盘行为。                                                                                                           |
| [NavItem](src/catalog/controls/NavItem.tsx) · [IndexBadge](src/catalog/controls/IndexBadge.tsx)                             | 单个目录项可传 `marker`、`description`、`badge`、`meta` 和 `active`。圆形序号直接传入要显示的值。                                                                                                                        |
| [StepNav](src/catalog/controls/StepNav.tsx) · [ItemPager](src/catalog/controls/ItemPager.tsx)                               | 步骤数量由 `items` 决定。翻页器用一基 `current`，0 表示无选中项。`compact` 仅显示箭头，`loop` 循环翻页。                                                                                                                 |
| [DisclosureButton](src/catalog/controls/DisclosureButton.tsx) · [DisclosurePanel](src/catalog/controls/DisclosurePanel.tsx) | 按钮与内容可分开放置。用同一状态控制 `expanded` 与 `open`，用 `controls` 和 `id` 关联。默认保留未提交的输入。                                                                                                            |
| [UndoRedo](src/catalog/controls/UndoRedo.tsx)                                                                               | 调用方管理历史。没有可撤销或重做的记录时省略对应回调。                                                                                                                                                                   |
| [SplitPane](src/catalog/controls/SplitPane.tsx) · [ResultGrid](src/catalog/controls/ResultGrid.tsx)                         | 双栏传 `aside` 与正文。辅助材料放在右侧时传 `side="end"`，窄屏和键盘顺序均为正文在前。省略侧栏即单栏。简短的嵌入式结果列表由 `rowKey`、`rows`、`columns` 决定行和列。带分页、列设置或批量操作的管理列表用 `AdminTable`。 |

```tsx
import { useState } from "react";
import { FilterChip } from "@tsz/ui/admin/controls";

export function FavoritesFilter() {
  const [selected, setSelected] = useState(false);
  return (
    <FilterChip pressed={selected} onPressedChange={setSelected}>
      已收藏
    </FilterChip>
  );
}
```

[可排序标签](src/catalog/controls/SortableTabs.tsx) 从 `@tsz/ui/admin/editor` 单独导入。普通标签使用 `Tabs`。

直接使用 `useSortableRows` 时，`getKey` 返回稳定且唯一的标识。拖动期间如果成员或顺序发生变化，放弃旧落点。仅内容更新时保留新内容。复选面板在选项不可用时关闭，恢复可用后由用户重新打开。通用编辑器的吸底操作按正文宽度定位，自定义侧栏无需绑定词库类名。

[设置行](src/catalog/controls/SettingRow.tsx) 用 `SettingRow` 接收标题、说明和右侧操作。输入控件的 `id` 与行的 `htmlFor` 一致时，点击标题即可聚焦。

**表格与分页**　[基础表格](src/catalog/controls/Table.tsx) 和 [分页器](src/catalog/controls/Pagination.tsx) 从 `@tsz/ui/admin/table` 导入。基础表格展示行选择、排序与翻页，分页器独立控制当前页和每页条数。完整管理页使用 [AdminTable](src/components/AdminTable.tsx)，参考 [管理表格示例](src/catalog/examples/AdminTable.tsx)。每张业务表使用独立的 `tableId`，示例专用 ID 不得沿用。列偏好在列设置中恢复默认。简单嵌入式结果仍用 `ResultGrid`。

固定列需要不透明底色，避免横向滚动时下层文字透出。公共表格和旧词库表头、悬停行共用 `--ui-color-table-fill`。当前试听行用 `ui-table-row-active` 显式标记。基本高亮在不支持 `:has()` 与 `color-mix()` 的环境下也要可见。

启用 Apple 外观的无边框表格，单层表头、悬停行和选中行只在整行两端使用 `--ui-border-radius`，中间各列保持连贯。行选择列的勾选和显式的 `ui-table-row-active`（如当前试听行）触发整行高亮，普通复选字段不影响行底色。固定列使用与整行一致的不透明底色，横向滚动时不得透出下层文字。合并行及带边框的表格保留原有网格。

同一外观下，分页器的页码和翻页箭头以 `--ui-control-height` 为最小边长，多位页码按内容加宽。选中和悬停共用同一外框和圆角。页码统一使用半粗等宽数字，切换时保持宽度稳定。当前页保留主题色描边和浅底，其他可用项悬停时使用中性底色。禁用项不响应悬停，键盘焦点框与相邻页码留出间隔。

新增通用控件时，把最小用法放在 [独立示例目录](src/catalog/controls)，在 [组件目录](src/catalog/inventory.ts) 登记同名 ID。示例不得导入业务模块或预览页的专用样式。交互行为和样式随控件发布。多个控件形成的工作区见第 3.5 节。

#### 列表和操作控件选用

| 需求           | 共享入口                                                                                                                             | 调用约定                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 常显筛选       | [FilterForm](src/catalog/controls/FilterForm.tsx) · [FilterActions](src/catalog/controls/FilterActions.tsx) · `@tsz/ui/admin/editor` | 表单提供卡片、纵向标签和自动换行。标准查询按钮提交所在表单，重置按钮仅回调 `onReset`。有特殊操作时传自己的 `actions`。                        |
| 请求失败后重试 | [RetryAlert](src/catalog/controls/RetryAlert.tsx) · `@tsz/ui/admin/display`                                                          | 传 `title`、`description`、`retryLabel` 和 `onRetry`。紧凑位置可设 `retrySize="small"`。请求、错误翻译和恢复策略由页面负责。                  |
| 禁用并说明原因 | [GatedButton](src/catalog/controls/GatedButton.tsx) · `@tsz/ui/admin/controls`                                                       | 页面先判断权限和业务状态，再传 `disabled` 与 `reason`。只有禁用时显示原因。敏感字段仍由页面决定是否渲染。                                     |
| 单行省略与复制 | [CopyableText](src/catalog/controls/CopyableText.tsx) · `@tsz/ui/admin/display`                                                      | `ellipsis` 跟随容器，数字指定像素上限。悬停与复制保留全文。空值展示 `placeholder`，不显示复制按钮。                                           |
| 提交时锁定退出 | [pendingModalProps](src/catalog/controls/PendingModal.tsx) · `@tsz/ui/admin/overlays`                                                | 在 `Modal` 上展开 `{...pendingModalProps(pending)}`，同步加载态、取消、关闭、遮罩和 Esc。提交校验、重复请求保护、未保存确认及权限仍在业务层。 |

头像和图片分别使用 [Avatar](src/catalog/controls/Avatar.tsx) 与 [Image](src/catalog/controls/Image.tsx)。同一内容组内可用 [Divider](src/catalog/controls/Divider.tsx) 分隔，指标使用 [Statistic](src/catalog/controls/Statistic.tsx)。没有列语义的短列表使用 [List](src/catalog/controls/List.tsx)。常驻选择菜单使用 [Menu](src/catalog/controls/Menu.tsx)，依附触发器的操作菜单使用 [Dropdown](src/catalog/controls/Dropdown.tsx)。

### 2.4 组件库外观与主题色

[组件库](http://127.0.0.1:4317/catalog.html#controls)按 macOS 设置页的习惯组织。基础组件按用途分组，名称、当前值和操作同一行。详情页把可调选项放在预览旁边，并同步更新调用代码。业务组件保留编辑上下文和执行结果。工作区使用系统字体、中性背景、分组面板和轻分隔线，图标继承所在控件的颜色。词形、音标和阅读正文沿用第 2.1 节。

| 模式     | 首次访问               | 已保存偏好                                   | 系统外观变化 |
| -------- | ---------------------- | -------------------------------------------- | ------------ |
| `system` | 默认模式，读取系统外观 | 写入 `tsz:admin:dashboard-theme` 的 `system` | 立即同步     |
| `light`  | 由外观菜单选择         | 保留 `light`                                 | 忽略         |
| `dark`   | 由外观菜单选择         | 保留 `dark`                                  | 忽略         |

启动脚本只把模式解析成实际的 `light` 或 `dark` 画布色。页面和浮层使用同一解析结果，组件预览使用独立的 `tsz:admin:catalog-appearance`。切换模式时保留当前路由、筛选值、草稿和滚动上下文。

后台顶栏使用[外观菜单](src/layouts/AppearanceMenu.tsx)。圆形按钮用太阳、月亮或显示器表示当前选择，展开后可选「浅色」「深色」「跟随系统」。单选菜单复用 `Dropdown`，用 `radioChecked` 标记当前项，各行预留相同的勾选位置。方向键移动，回车或空格确认，Esc 关闭并返回按钮。

偏好保存在本浏览器的 `tsz:admin:dashboard-theme`，同站点标签页同步。首次访问或无效偏好默认跟随系统，保留既有的 `light` 和 `dark`。选择 `system` 时，系统切换外观后立即同步。只把解析出的 `light` 或 `dark` 用于页面、根画布和浮层。存储受限时仍可切换当前页面。

在独立后台应用的根组件调用一次 [useAdminAppearance](../../packages/ui/src/admin/appearance.ts)。支持 `light`、`dark` 和 `system`。主题色接受六位十六进制颜色。宿主默认是 `body`，能覆盖下拉菜单、抽屉和提示。指定 `host` 时，浮层也应挂到该宿主内。后台的 [ConsoleLayout](src/layouts/ConsoleLayout.tsx) 按路由选择外观，所有业务入口共用工作台的明暗偏好。首页、新版智能词库列表、回收站和编辑器保留专用样式，其他已注册业务页启用 Apple 外观。页面和弹层同步切换，路由切换不重建表单。登录、改密及错误页通过 [独立页面外观](src/layouts/useStandaloneAppearance.ts) 读取相同偏好。组件预览的自定义主题色仅作用于预览。

```tsx
import { useAdminAppearance } from "@tsz/ui/admin/appearance";
import type { ReactNode } from "react";

export function Workspace({ children }: { children: ReactNode }) {
  useAdminAppearance({ mode: "system", accent: "#007aff" });
  return children;
}
```

- **主题色**　工具栏提供六个预设和自定义 HEX、RGB。恢复默认主题色只还原蓝色，保留明暗模式。切换外观或颜色不应重置已填写的内容。组件库偏好单独保存在 `tsz:admin:catalog-appearance`，不写入真实后台偏好。
- **颜色用途**　实底主操作用 `--ui-color-primary` 配白字，强调文字用 `--ui-color-primary-ink` 或 `--ui-color-link`，选中底用 `--ui-color-selected`。亮度极端时分开调整实底和文字亮度，保留原始选色。成功、警告、失败、信息状态和口音分类保留各自语义。深色模式同时检查悬浮、焦点、禁用、空态、下拉与抽屉。
- **复用**　基础组件不依赖词库字段、接口和页面选择器。批量禁用或统一尺寸使用 `@tsz/ui/admin/context` 的 `AdminControls`。只读场景可以浏览标签，排序手柄、键盘移动和拖放落点均不得修改数据。折叠区域的额外操作不能触发展开或收起。

#### 圆角与交互状态

- 卡片标题过长时优先让标题换行，操作区保留按钮所需宽度。窄屏用真实的长标题、带括号的状态和双语音色名核对，不让操作区挤出卡片或与相邻按钮重叠。
- 空列表与展开内容共用表格的单元格留白。验收时既要检查所有列都能放下时没有额外横滚，也要确认真实宽表仍能滚动到最右列。
- 原生数据表与管理表格都按整行绘制高亮，分隔线保留占位。对齐左右固定区域，不给每一格单独加圆角。首页和旧词库保留原有表头及翻页语义。
- [分组配音](src/features/voices/DubbingGroups.tsx)与新版词库共用 `--ui-color-accent-uk` 和 `--ui-color-accent-us`。口音分类色不跟随品牌主题色。自定义权限标签用 [PermissionLabel](src/features/permissions/PermissionLabel.tsx)，标签底色取用户选择的颜色，前景随主题切换。
- 常规按钮、下拉选项和高亮行使用 `--ui-border-radius`（9px），日期格和小图标操作使用 `--ui-border-radius-inner`（6px），分段轨道、页签轨道和选择浮层使用 `--ui-border-radius-group`（12px）。保留卡片、圆形开关和胶囊筛选的原有轮廓。紧凑输入组仅在最外侧留圆角。
- 同一项的默认、悬停、选中和键盘聚焦共用一个外框。选中后保持字重、间距和尺寸稳定。步进按钮预留位置，移入时数值和后缀保持不动。
- 有交互底色的图例行、折叠标题和文字操作，两端通常各留 `--ui-space-2` 至 `--ui-space-3`（8–12px）。从最外侧的圆点、箭头或文字量起。需要和正文对齐时可借用容器内侧留白，检查焦点环没有被裁切、相邻点击区没有重叠。
- 只有可操作项提供悬停反馈。当前页、选中日期、菜单和命令项保留选中色。已选分段和胶囊页签保持原来的底色与阴影。键盘焦点独立可见，避免被外层裁切。
- 验收时分别用鼠标和键盘切换相邻项，核对选中后再次移入、禁用、嵌套操作和弹层关闭后的焦点。浅色和深色下都要检查提示文字、日期范围端点、当前选项与相邻项的对比。

### 2.5 新版词库的可复用交互

在组件总览左侧展开分类，或按控件名称、API 名和用法关键词搜索。搜索时自动展开匹配分类。通用控件接收展示数据和回调，业务端保留词库查询、可用项与权限判断、保存、计费和错误恢复。

| 场景       | 入口与职责                                                                                                                                                                                                                                                                           | 词库调用方                                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| 关键词命中 | [HighlightedText](src/catalog/controls/HighlightedText.tsx) 按字面量高亮，长列表可用 `createHighlightPattern` 复用匹配器。                                                                                                                                                           | [词条列表](src/features/lexicon-next/EntryList.tsx)                                                                                  |
| 多项选择   | [CheckList](src/catalog/controls/CheckList.tsx) 支持全选、半选，批量变更仅作用于可见选项。[CheckListPicker](src/catalog/controls/CheckListPicker.tsx) 提供弹层、标签回显和关闭后的焦点返回。                                                                                         | [例句](src/features/lexicon-next/InlineSentenceExamples.tsx)、[译词](src/features/lexicon-next/EquivalentRows.tsx)                   |
| 计数筛选   | [ChoiceBar](src/catalog/controls/ChoiceBar.tsx) 用 `aria-pressed` 表示当前选项，可显示零值。单选表单用 `Radio.Group` 或 `Segmented`。                                                                                                                                                | [例句核对](src/features/lexicon-next/SentenceReadingPreview.tsx)                                                                     |
| 快捷命令   | [useCommandList](src/catalog/controls/CommandList.tsx) 让输入框持有焦点，处理上下键、回车、Tab 与 Esc。宿主决定命令和执行条件。                                                                                                                                                      | [助手菜单](src/features/lexicon-studio/SkillPicker.tsx)                                                                              |
| 文件和图片 | [FilePicker](src/catalog/controls/FilePicker.tsx) 支持重复选择，[FileDropZone](src/catalog/controls/FileDropZone.tsx) 区分拖放与粘贴，[ImageStrip](src/catalog/controls/ImageStrip.tsx) 按 ID 预览和移除缩略图。文件类型、数量、解析与上传由宿主负责。                               | [助手附件](src/features/lexicon-studio/References.tsx)、[文档导入](src/features/lexicon-next/EntryStudio.tsx)                        |
| 发音与标注 | [AudioPlayButton](src/catalog/controls/AudioPlayButton.tsx) 只触发播放回调，预览使用本地提示音。[VoiceDisplayName](src/catalog/controls/VoiceDisplayName.tsx) 显示音色名。[RichTextReadOnly](src/catalog/controls/RichTextReadOnly.tsx) 沿用 `@tsz/voice-editor/reader` 的只读标注。 | [发音预览](src/features/dictionary/word-creation/PronunciationPreview.tsx)、[释义正文](src/features/lexicon-next/DefinitionText.tsx) |
| 可移动窗口 | [FloatingPanel](src/catalog/controls/FloatingPanel.tsx) 可拖动标题或用方向键移动，Shift 加速，折叠保留输入。宿主控制关闭与保存，独立于阻塞式 Modal。                                                                                                                                 | [词形内容设置](src/features/dictionary/word-creation-v3/components/V3FormContentWindow.tsx)                                          |
| 分项进度   | [ProgressChecklist](src/catalog/controls/ProgressChecklist.tsx) 接收稳定 key、完成状态、计数和详情插槽。无明细行不提供折叠操作。                                                                                                                                                     | [完成情况](src/features/dictionary/word-creation-v3/components/V3ProductProgressList.tsx)                                            |

完整表单、弹层与反馈可直接搜索 `Form.List`、`DatePicker.RangePicker`、`Space.Compact`、`Cascader.Panel`、`Modal.confirm`、`Tooltip`、`Skeleton` 等。消息和确认 API 需要公共 `App` 上下文。嵌入式页头用 `PageHeader headingLevel={2}`，保留页面唯一一级标题。

[目录覆盖测试](src/catalog/catalog-coverage.test.ts) 核对示例文件、独立入口和新版词库入口沿本地静态导入使用的公共 UI。子控件和兼容导出可通过同一示例展示。动态加载、业务内联的交互与第三方内部实现仍需人工复核。

## 3. 页面模板

所有工具页的骨架相同：工作区灰底（`--ui-color-bg-layout`），内容由 `PageHeader` 和若干 `Card` 组成，区块间距 24，卡片间距 16。整屏页不套这个骨架。

| 类型     | 结构                                                                                                      | 样板                                                                                                                |
| -------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 概览     | `PageHeader` → 待处理与 340 px 工作入口 → 平台指标 → 词库建设与今日学习 → 折叠 AI 费用；可用第 5.6 节动效 | [Home](src/pages/Home.tsx)、[home.css](src/pages/home.css)                                                          |
| 设置     | `PageHeader` → 共享 `Tabs`（仅多分区时）→ `Card` 分区，内容最大宽度 880px → 设置项行                      | [ProfileSettings](src/pages/ProfileSettings.tsx)、[profile-settings.css](src/pages/profile-settings.css)            |
| 列表     | `PageHeader` → 筛选 `Card` → `AdminTable`（工具栏左：视图与批量；右：列设置）→ 分页                       | [UserManagement](src/features/users/UserManagement.tsx)、[AdminManagement](src/features/admins/AdminManagement.tsx) |
| 复杂列表 | 在列表基础上保留状态切换、展开筛选、统计、选中与批量操作                                                  | [SmartDictionary](src/features/dictionary/SmartDictionary.tsx)                                                      |
| 多步编辑 | 保留步骤、侧栏、正文与窄屏完成情况抽屉；不改成普通表单                                                    | [WordCreationLayout](src/features/dictionary/word-creation/WordCreationLayout.tsx)                                  |
| 整屏认证 | 品牌深色底 + 随主题切换的实底表单卡片（`xl` 圆角、`overlay` 阴影）+ 共享 `lg` 控件                        | [AdminLoginForm](src/features/auth/AdminLoginForm.tsx)、[admin-login.css](src/features/auth/admin-login.css)        |

### 3.1 页头

- 标题说明页面用途，不加副标题。面包屑只表示上层位置，不重复当前标题。
- `actions` 从左到右：元信息（更新时间）→ 次要按钮 → 主按钮。
- 页面有日期范围、生成时间等上下文时放在 `children`，用辅助字号。

### 3.2 卡片

- 卡片标题 16 / 600，用 `h2`，同时设置 `aria-labelledby`。卡片头 `extra` 放「管理词库 →」这类链接（`compact` 字号、品牌色）或计数（次要色）。
- 卡片内容的内边距由 `Card` 提供，页面只在模板需要时统一调整，例如设置页为 24。
- 指标卡：标签（`compact`、次要色）→ 数字（`display`、`bold`）+ 单位（`sm`）→ 变化量（`sm`，数值加粗）。不加图标和趋势装饰。

### 3.3 设置项行

优先使用 [SettingRow](src/catalog/controls/SettingRow.tsx)。左侧放名称（14 / 500），需要时在下方加一行说明；右侧放控件。行最小高度 40，上下内边距 16，行与行之间用 `--ui-color-border-secondary` 细线分隔。下拉框宽 220px。

### 3.4 入口与待办列表

图标块（32px，品牌浅底 + 品牌色图标）→ 主文字（14 / 500）→ 按需展示状态、队列首项、范围与计数（18 / 600）→ 箭头。整行打开相同筛选的列表，悬停用 `fill-alter` 底色，箭头变品牌色。工作台的待办、工作入口独立于平台概览加载，只读入口不计入待办。

双栏时按筛选后显示的队列行数排版，不按待办总数。右侧至少有 3 个入口、左侧不超过 2 行时，平台概览标题和指标移到待办下方，与右侧入口列表底部对齐。词库建设与今日学习仍占满整行。全部待办清空时保留空状态和横向入口；窄窗口仍按待办、入口、概览顺序单列排列。

工作台使用单色队列图标、状态点和文字，彩色应用图标仅用于区分工作入口。分段控件同时显示各个范围的数量。待办行高至少 56px，待办区宽度达到 740px 时展示同一查询返回的首项：查词问题保留问题类型，仅截断过长词面；词表显示名称；教师申请只显示北京时间的提交时间。计数失败显示「—」，单独重试，受影响的合计不当作零。

工作台与本页顶栏的浅深色变量只在 `data-dashboard-theme` 下生效。顶栏使用第 2.4 节的外观菜单。平台指标共用一张卡片，窄窗口分两列。今日学习的分段环按当日各状态的任务数绘制，图例保留数量和占比；悬停或聚焦分项时同步突出该项。

### 3.5 业务组件与智能词库样板

新版智能词库是后台多步编辑、目录与详情、分栏对照和发布前核对的样板。新页面从 [`@tsz/ui/admin/editor`](../../packages/ui/src/admin/editor/index.ts) 导入布局和交互控件，基础按钮、表单、浮层、表格继续使用第 2 节的入口。页面提供字段、翻译、权限、确认、保存、数据请求和路由。共享包不读取词库草稿或后台账号。

**以现有词库实页为设计基准。** 抽取控件时沿用词库的字号、行高、留白、分栏比例、表格密度与状态色。组件库的 Apple 外观由 `useAdminAppearance` 在宿主上显式启用，预览调色不得改写词库的主题或偏好。

改动共享控件时，用同一份词条数据、同一权限和滚动位置，对照接入前后的列表、新建页、基础信息、词形、词义和预览。在 1440px 与较窄桌面（如 1000px）分别检查浅色和深色，等字体、数据和过渡稳定后再比较。除默认画面外，还要检查筛选与选中、列设置、弹窗关闭和焦点返回、折叠摘要与独立操作、目录搜索和排序、预览切换及只读状态。刻意改善可用性时，说明原问题和变化，保留对应的行为测试。

在 [业务组件](http://127.0.0.1:4317/catalog.html#Directory) 查看完整的词库交互。这里的示例有独立的场景排版，可同时复制 TSX 与 `examples.css`。需要一个控件时直接使用第 2.3 节的入口。

| 场景               | 组件与使用约定                                                                                                                                                                                                                                  | 可运行示例                                                                                       | 实际页面                                                                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 多步编辑和底栏     | `EditorLayout` 接收标题、操作和步骤。`EditorSteps` 由 `current`、`items` 和 `onChange` 控制，页面决定禁用和完成状态。`EditorActions` 默认在最近的 `EditorShell` 内吸底，普通文档流传 `inline`。                                                 | [多步编辑](src/catalog/examples/Steps.tsx)                                                       | [编辑框架](src/features/dictionary/word-creation/WordCreationLayout.tsx)                                                                    |
| 目录与详情         | `DirectoryLayout` 左侧传 `SortableDirectory`，右侧传子内容。`describe` 返回标题、备注、搜索关键词和徽标。数据使用稳定的字符串 `id`，`onOrder` 只接收最新内容的新顺序。8 项起显示搜索，筛选时停用排序。                                          | [目录与折叠卡片](src/catalog/examples/Directory.tsx)                                             | [词义目录](src/features/lexicon-next/MeaningDirectory.tsx)                                                                                  |
| 词典与草稿对照     | `ComparisonReader` 接收候选项、详情、来源与对照内容。方向键、Home、End 切换条目。切换对照保留当前条目与目录滚动位置。                                                                                                                           | [分栏对照](src/catalog/examples/Reader.tsx)                                                      | [词典](src/features/lexicon-next/DictionaryReader.tsx)                                                                                      |
| 预览核对           | `ReviewLayout` 省略目录即单栏。`ReviewDirectory` 传筛选后的条目、原始零基序号、总数、当前 ID 和查询回调。`ReviewFilters` 收起时保留筛选控件。                                                                                                   | [核对与翻页](src/catalog/examples/Review.tsx)                                                    | [预览与发布](src/features/lexicon-next/ReviewWorkspace.tsx)                                                                                 |
| 分组与行内编辑     | `EditorGroup` 卸载收起的正文，字段值放在上层。`EditorSection` 用于收起后仍需保留输入和编辑状态的内容。`SortableTableRow` 自带首列手柄与行号。                                                                                                   | [词形组](src/catalog/examples/Groups.tsx)                                                        | [词形分组](src/features/dictionary/word-creation-v3/components/V3FormGroupCard.tsx)、[释义行](src/features/lexicon-next/DefinitionRows.tsx) |
| 可排序标签         | `SortableTabs` 传 `items` 与 `onReorder`，胶囊外观用 `variant="pill"`。复杂编辑页用 `useSortableRows` 创建控制器，改传 `sorting`。手柄支持上下方向键。无排序需求仍用 `Tabs`。                                                                   | [可排序标签](src/catalog/examples/Tabs.tsx)                                                      | [词性栏](src/features/dictionary/word-creation-v3/components/V3BasicPosTabs.tsx)                                                            |
| 组合筛选和批量操作 | `SearchFilters` 默认放两个常用条件与受控的展开区，收起不清空值。全部常显时用 `FilterForm`，按可用宽度换行。用 `SelectionBar` 显示选中总数、范围与操作。默认贴边，表格工具栏或抽屉内使用 `variant="inset"`。查询时机、跨页选择和权限由页面管理。 | [筛选与批量](src/catalog/examples/Filters.tsx)                                                   | [列表筛选](src/features/dictionary/WordListFilters.tsx)、[批量栏](src/features/lexicon-next/EntrySelection.tsx)                             |
| 查重结果           | [词库适配器](src/features/lexicon-next/MatchTable.tsx) 为 `ResultGrid` 指定查重所需的五列。用 `aria-labelledby` 关联标题，分页切换用页码作为组件 key。                                                                                          | [查重结果](src/catalog/examples/Matches.tsx)                                                     | [已有词条](src/features/lexicon-next/ExistingEntryMatches.tsx)                                                                              |
| 抽屉与状态         | 沿用公共 `Drawer`、`Skeleton`、`Empty`、`Alert`、`Tag`。应用与取消分开处理，失败提供恢复入口。                                                                                                                                                  | [抽屉编辑](src/catalog/examples/Drawer.tsx)、[加载、空态与错误](src/catalog/examples/States.tsx) | [编辑抽屉](src/features/lexicon-next/MeaningGroupEditor.tsx)                                                                                |

在新页面独立使用组合布局时，外层用 `EditorContainer` 提供桌面窄窗口的容器查询边界。已有编辑页保留原来的容器。明暗主题跟随后台的 `data-dashboard-theme`。应用文案通过现有 i18n 模块传入，示例中的中文只用于演示。

```tsx
import { EditorContainer, DirectoryLayout } from "@tsz/ui/admin/editor";

<EditorContainer>
  <DirectoryLayout directory={directory}>{detail}</DirectoryLayout>
</EditorContainer>;
```

演示核对时按条目记录进度，切换语言或筛选时保持核对状态。批量操作区分当前结果和筛选外的已选项。编辑折叠字段要先展开再聚焦，切换对象时按 ID 隔离未完成的输入。

目录手柄按空格或回车抓取，上下方向键或 Home、End 移动，再按空格或回车确认。Esc 取消。排序撤销和重做只改变顺序。业务层保留选中 ID、写入时机与并发检查。

增加组合示例时，在 [组合示例目录](src/catalog/examples) 新建默认导出的组件并在 [预览入口](src/catalog/examples.ts) 登记同名 ID。只使用本地数据，不导入业务路由、鉴权或请求模块。示例排版见 [examples.css](src/catalog/examples/examples.css)，预览导航见 [catalog.css](src/catalog/catalog.css)，公共控件的外观随组件发布。

### 3.6 后台模块复用清单

按 [实际路由](src/router.tsx) 和 [访问权限](src/lib/adminPageRoutes.ts) 查找对应的页面。表中的组件可在 [组件库](http://127.0.0.1:4317/catalog.html#controls) 按英文名检索。需要列设置的管理列表用 [AdminTable](src/components/AdminTable.tsx) 组合基础 `Table` 与 [TableEmptyState](src/components/TableEmptyState.tsx)。已有列偏好沿用原来的 `tableId` 和列标识。

| 接入方式   | 模块与样板                                                                                                                | 入口                                                                             | 组件示例                                            | 页面保留的行为与验收重点                                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 本批接入   | [权限管理](src/features/permissions/PermissionManagement.tsx)                                                             | `/permissions`                                                                   | `FilterForm`、`SelectionBar`、`Drawer`              | 即时筛选保留已选权限。批量抽屉跨页选人，限 1–100 人。先预览差异，再确认变更。标签移除保留独立按钮与二次确认。                        |
| 本批接入   | [原例句与回收站](src/features/sentences/SentenceLibrary.tsx)                                                              | `/sentences/legacy`、`/sentences/trash`                                          | `FilterForm`、`SelectionBar`、`Table`               | 选择仅作用于当页，切页清空，取消后焦点回到全选框。保留发布、恢复、清理、已发布引用限制和版本校验。                                   |
| 本批接入   | [多选题审核](src/features/multi-select-reviews/Reviews.tsx)                                                               | `/lexicon-next/multi-select-reviews`                                             | `DisclosureButton`、`DisclosurePanel`、`SplitPane`  | 推荐候选一次只展开一组，收起时卸载。依据与材料保持原有分栏比例，899px 及以下使用单列。原文按字位高亮，保留逐项核实、草稿和离开保护。 |
| 第二批接入 | [AI 账本](src/pages/AiLedger.tsx)                                                                                         | `/ai-ledger`                                                                     | `FilterForm`、`Table`、`EmptyState`                 | 管理表格使用稳定列标识，按 call_id 展开。保留用途能力判断、UUID 校验、列偏好、余额独立重试及降权卸载。                               |
| 第二批接入 | [词单管理](src/pages/WordLists.tsx)                                                                                       | `/wordlists`                                                                     | `FilterForm`、`Table`、`Tabs`                       | 五项筛选常显。保留日期边界、原有列偏好、两种重置规则、推荐权限和删除前的影响确认。详情使用胶囊页签。                                 |
| 第二批接入 | [新版例句库](src/features/lexicon-next/NextSentenceLibrary.tsx)                                                           | `/sentences`                                                                     | `FilterForm`、`Table`、`Drawer`                     | 仅有词库访问权限时显示引用词条条件和列。保留归档检索、口音和译文语言联动、翻页及编辑草稿。                                           |
| 首批接入   | [用户管理](src/features/users/UserManagement.tsx)                                                                         | `/users`                                                                         | `Segmented`                                         | 分类使用与词库一致的 `surface` 外观。无基本资料权限时隐藏，切换角色回第一页，方向键与点击结果相同。                                  |
| 首批接入   | [个人设置](src/pages/ProfileSettings.tsx)                                                                                 | `/settings/profile`                                                              | `SettingRow`                                        | 语言和密码使用同一设置行。语言选择关联标签，保留错误重试、改密跳转及管理员专属标签页。紧凑语言菜单保持独立。                         |
| 首批接入   | [查词问题](src/features/lookup-issues/LookupIssues.tsx)                                                                   | `/lexicon-next/lookup-issues`                                                    | `FilterChip`                                        | 「只看我的」同步网址中的 mine 条件。切换时回到第一页，保留问题类型、状态与原有处理权限。                                             |
| 首批接入   | [天生币发放记录](src/features/coins/OperationHistory.tsx)                                                                 | `/coins`                                                                         | `DisclosureButton`                                  | 账号、类型和时间常显。按钮关联高级条件，折叠保留操作人和账号类型，重置同时清空。金额、发放和撤销由业务控制。                         |
| 首批接入   | [听写补音](src/features/voices/DictationBatches.tsx)                                                                      | `/voices/dictation-batches`                                                      | `FilePicker`                                        | CSV 单选。读取失败或导入中禁用文件输入。重新选文件和失败重试分别沿用原有的请求编号规则。                                             |
| 首批接入   | [分组配音](src/features/voices/DubbingGroups.tsx)                                                                         | `/voices`                                                                        | `AudioPlayButton`                                   | 只替换英美音色的图标按钮。保留口音颜色、可访问名称、试听权限、参数校验、取消和计费逻辑。                                             |
| 已共用     | [智能词库](src/pages/LexiconNext.tsx)                                                                                     | `/lexicon-next`、`/lexicon-next/new`、`/lexicon-next/:entryId`                   | `EditorLayout`、`SelectionBar`、`SortableDirectory` | 作为表格、分栏编辑和预览的设计基准，按第 3.5 节对照。                                                                                |
| 已共用     | [原词库与回收站](src/features/dictionary/SmartDictionary.tsx)                                                             | `/words`、`/words/trash`                                                         | `SearchFilters`、`FilterChip`                       | 共享词条筛选与表格工具栏。保留常显字段、清空、批量选择和回收站权限差异。                                                             |
| 已共用     | [原词条编辑向导](src/pages/WordWizardV3.tsx)                                                                              | `/words/:wordId/v3/wizard/:step`                                                 | `EditorLayout`、`StepNav`、`EditorSection`          | 原向导继续使用步骤守卫、折叠区和离开确认。                                                                                           |
| 已共用     | [词库工作台](src/features/lexicon-studio/StudioPage.tsx)                                                                  | `/lexicon-next/studio`                                                           | `ImageStrip`、`FilePicker`                          | 保留附件校验、草稿、会话切换与命令执行条件。                                                                                         |
| 已共用     | [管理员](src/features/admins/AdminManagement.tsx)与[教师认证](src/features/teacher-certification/TeacherApplications.tsx) | `/admins`、`/teacher-applications`                                               | `Table`、`EmptyState`                               | 管理表格已统一。管理员操作、审核决定、材料访问与回收由页面负责。                                                                     |
| 已共用     | [词单审核](src/pages/Reviews.tsx)与[个人天生币](src/pages/MyCoins.tsx)                                                    | `/reviews`、`/account/coins`                                                     | `Table`、`EmptyState`                               | 使用管理表格及空状态，各自保留审核版本和账本快照分页。                                                                               |
| 已共用     | [语体、行业、标签](src/pages/LexiconTaxonomies.tsx)与[词性配置](src/pages/PartOfSpeechSettings.tsx)                       | `/words/registers`、`/words/domains`、`/words/tags`、`/settings/parts-of-speech` | `Table`、`Form`                                     | 使用管理表格、表单及弹层。保留分类权限、词性子项与版本联动。                                                                         |
| 保留专用   | [首页](src/pages/Home.tsx)与[后台导航](src/features/console/ConsoleNavigationPanel.tsx)                                   | `/`                                                                              | `Card`、`Segmented`                                 | 继续复用卡片与分段选择。保留趋势图联动、费用首次展开加载、导航链接语义与焦点返回。                                                   |
| 保留专用   | [音色库](src/features/voices/VoiceCatalogTable.tsx)                                                                       | `/voices/library`                                                                | `Table`、`VoiceDisplayName`                         | 保留固定列、表头排序、弹出筛选及带权限提示的试听。带文字的播放按钮和语音编辑器保持原交互。                                           |
| 保留专用   | [登录](src/pages/Login.tsx)与[强制改密](src/pages/ChangePassword.tsx)                                                     | `/login`、`/change-password`                                                     | `Form`、`Input`、`Button`                           | 复用表单控件，保留整屏布局、验证码、独立访问及会话恢复。                                                                             |
| 保留专用   | [找不到页面](src/pages/NotFound.tsx)与[路由错误](src/pages/RouteError.tsx)                                                | `*`、根路由错误边界                                                              | `Result`                                            | 保留同步加载、错误网址、资源恢复和未保存内容保护。                                                                                   |

[常显筛选示例](src/catalog/controls/FilterForm.tsx) 按键盘顺序放置字段。表单实例、初始值、日期边界和分页重置交给页面。标准提交与重置见[用户管理](src/features/users/UserFilters.tsx)。[权限管理](src/features/permissions/PermissionManagement.tsx)保留即时筛选，[原例句库](src/features/sentences/SentenceLibrary.tsx)保留手动搜索。词库的折叠筛选仍用 [SearchFilters](src/catalog/controls/SearchFilters.tsx)，收起保留原值。

`/words/new` 和 `/words/new/v3` 已转到新版创建入口。角色管理页尚未挂载，启用后再按实际权限核对。

## 4. 状态

### 4.1 状态色映射

| 语义                         | `Tag color`  | 示例                   |
| ---------------------------- | ------------ | ---------------------- |
| 待处理、待审核、草稿待提交   | `warning`    | 待审核、待核验         |
| 进行中、处理中、生成中       | `processing` | 审核中、生成中         |
| 成功、已通过、已启用         | `success`    | 已通过、已认证、已发布 |
| 失败、已拒绝、异常           | `error`      | 已拒绝、生成失败       |
| 中性、已禁用、已撤销、未设置 | `default`    | 已禁用、已撤销、未认证 |

角色、口音、词性等分类标签不是状态，可以使用业务色，但同一分类在全后台保持同一颜色。老页面中不符合此表的状态色，改到该页面时一并收齐。

### 4.2 加载、空、错误

**首屏和页面切换**　[入口主题脚本](src/layouts/initialTheme.ts) 在下载模块前读取偏好。优先沿用已选明暗模式，没有有效选择时跟随系统。后台和独立预览各用自己的偏好键。外部样式不可用时，[启动样式](src/layouts/initial-theme.css) 以系统画布色托底，加载后由 `--ui-color-bg-layout` 接管。切换路由时保留根节点 `data-admin-canvas`，页面继续管理 `data-dashboard-theme`。

骨架条和加载遮罩跟随 `data-dashboard-theme`。在共用深色作用域定义 `--ui-color-skeleton` 与 `--ui-color-busy-mask`，使智能词库和工作台在未启用额外外观时仍可继承。弹窗和抽屉的遮罩分别使用 `--ui-color-modal-mask` 与 `--ui-color-drawer-mask`。复查初次打开、刷新和筛选期间的画面，等数据返回后再核对列表。

- **首次加载**：在内容将出现的卡片内显示 `Skeleton`，保留页头。
- **刷新**：保留已有内容，在触发按钮上显示 loading。
- **空**：通过共享 `EmptyState` 模板展示，不加插画、不设最小高度。编辑区已有标题、计数和添加入口时只保留操作；没有可用操作时保留一行有意义的说明。筛选无结果可清除筛选。加载、失败、无权限、字段未填写均不是集合空态。
- **状态区分**：集合空态、筛选无结果、无权限、请求失败和字段未填写分别表达，不互相替代。
- **状态组件**：加载使用 `Skeleton` 或局部 loading，空数据使用 `TableEmptyState` 或 `Empty`，失败使用 `RetryAlert` 或 `Alert`，无权限使用 `Result status="403"` 或 `BusinessPermissionGuard`。
- **错误** 使用 `RetryAlert` 显示原因和恢复动作，重试不得丢失用户输入。需要多个动作、特殊禁用条件或二次确认时，使用 `Alert` 自定义 `action`。
- **Toast**：通过共享 `message` 区分成功、失败、警告、信息和加载；同一次操作的状态使用同一 `key` 更新。需要纠正或恢复的说明留在操作处，不只依赖临时提示。

#### 三种外观模式验收记录

2026-12-26 在测试站 1.1.324 上完成真实数据回归，基于合并提交 `da0ddc98`。后台顶栏支持浅色、深色和跟随系统，首次访问默认跟随系统，已选偏好在刷新、路由切换和同站点标签页之间保持一致。

| 验收范围     | 结果                                                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 三种模式切换 | 浅色、深色和跟随系统均保持根画布、页面壳、弹窗、抽屉和表格一致                                                                              |
| 刷新和首屏   | 手动浅色、手动深色和跟随系统深色刷新均未观察到整页闪白                                                                                      |
| 跨页面       | 23 个常规入口均保持当前模式，真实数据返回后没有残留加载层                                                                                   |
| 加载状态     | 骨架使用 `--ui-color-skeleton`，表格遮罩使用 `--ui-color-busy-mask`，弹窗和抽屉分别使用 `--ui-color-modal-mask` 与 `--ui-color-drawer-mask` |
| 独立页面     | 登录、改密、404 和路由错误页沿用根画布，不回退到白底                                                                                        |
| 组件边界     | 组件库预览继续使用独立偏好键 `tsz:admin:catalog-appearance`，不影响后台外观                                                                 |

本次验收采集 2,566 帧画面，其中应保持深色的 2,200 帧未出现白帧。验收标签页结束时恢复了原有外观偏好，没有执行审批、发布、删除、发币、上传或付费生成。

#### 主题一致性排查记录

本轮按模块检查了首页、用户与权限、词库、词表、例句、配音、审核、AI 账本、天生币、个人设置和独立页面。重点核对 `data-admin-canvas`、`data-dashboard-theme`、`data-admin-skin` 的作用域，以及 Skeleton、Table loading、Spin、Modal mask 和 Drawer mask 的主题变量。

- 发现并修复 2 类主题错配。词表编辑器的表头背景、行分隔线和弱文字原先使用浅色字面量，已改为 `--ui-color-fill-alter`、`--wordlist-line` 和 `--ui-color-text-tertiary`。语音编辑器基础样式中的浅色兼容值已由 `V3VoiceTextField` 宿主覆盖为主题变量，正文区、音色浮层、清除按钮和提示文字在深色模式保持一致。两处在深色模式都不再保留浅色底或低对比文字，浅色样式保持原有回退值。
- 未发现其他可确认的闪白或主题错配。
- 旧版新建向导的 `--wizard-surface`、`--wizard-us-panel` 等浅色回退值，在 Apple 深色作用域内由主题变量覆盖。业务色仍保留语义用途，不作为页面底色使用。
- 登录、改密、404 和路由错误页通过 `useStandaloneAppearance` 读取同一份偏好。全屏壳使用 `--ui-color-bg-layout`，资源恢复提示使用启动样式中的深色变量。
- 后台页面没有新增独立的白色骨架、白色忙碌遮罩或非主题全屏加载层。后续新增模块必须复用第 4.2 节的共享状态组件和变量。

## 5. 交互细则

### 5.1 按钮与操作

- 尺寸只改变高度，不改变字号。紧凑（24）用于表格行内操作；页面级操作用默认（32）；整屏表单用 `lg`（40）。
- 默认底部操作顺序为「取消」「主操作」，主操作在右。破坏性动作用 `danger`，按钮文案写明动作，确认文案说明实际影响。
- 提交中保持按钮宽度和文字，显示 loading 并阻止重复提交；失败时保留输入、选中项和当前步骤。
- 表格行内操作统一用 `type="link" size="small"`，破坏性操作加 `danger`，最多显示 3 个，其余收进「更多」。

### 5.2 弹窗与抽屉

有遮罩的弹层关闭后，焦点应回到仍在页面上的触发控件。条件渲染直接卸载时，共享层仅在焦点回落到页面主体后补偿。保留业务指定的焦点，嵌套弹层逐级返回。验收时用 Enter 打开、Esc 关闭，并单独检查关闭按钮。

仅在空闲时允许所有退出方式、提交中需要全部锁定的弹窗使用 `pendingModalProps`。始终禁止点击遮罩的敏感操作、允许后台运行的任务等场景保留明确的退出规则。

- 弹窗和抽屉优先使用 `480`、`640`、`800`、`960` 四档宽度。抽屉使用 [公共 Drawer](../../packages/ui/src/admin/overlays/dialog.tsx)，`size` 传数值，左右各 16px 的安全间距由公共样式处理。导航、文档和音色工作区可按实际内容指定宽度。
- 左右抽屉默认随内容增高，到达窗口可用高度后仅正文滚动。需要固定输入区或内部独立滚动的工作区使用 `fillHeight`，见 [权限配置](src/features/permissions/AdminPermissionEditor.tsx) 和 [词库助手](src/features/dictionary/assistant/LexiconAssistant.tsx)。`placement` 控制方向，`mask={false}` 保留背景操作。
- `title` 标明任务，`titleNote` 可补充作用范围。默认使用圆形关闭按钮。直接写入草稿的编辑可用 `closeText` 展示「完成」，仍只触发 `onClose`。详情内有独立暂存时，用 `closable={false}` 和 `extra` 提供取消与应用，见 [语义区间](src/features/lexicon-next/MeaningGroupEditor.tsx)。
- 取消、遮罩、Esc、关闭按钮、未保存内容和请求中的退出规则以业务状态为准，修改时核对所有退出入口。
- 提交、审核、分页等操作放在 `footer`，只读详情可省略。页面仅定制业务内容，抽屉外框、遮罩、标题栏、关闭按钮、圆角和动效由 [公共样式](../../packages/ui/src/admin/overlays/overlays.css) 统一维护。
- 隐藏面板用 `hidden` / `aria-hidden` / `inert`；浮层保持既有的焦点管理和焦点返回。

### 5.3 表单

- 字段标签放在控件附近，错误放在字段旁，错误时聚焦真实输入控件。
- 禁用和只读要能区分开；禁用原因影响操作时要提供可访问说明。
- 日期范围只在完整有效或明确清空时提交。
- 英美内容合并复用原编辑面板，两侧各提供「采用此侧」，标明选中侧并要求显式确认；确认前保留原值，取消不覆盖内容。如果合并会舍弃正文、标记、配音或关联，不得默认取某一侧。

### 5.4 控件细则（共享实现已处理，页面不要覆盖）

- `Select`：下拉最小宽度 128px，受视口宽度约束；选项单行省略并保留悬浮全文；只读触发区为手形光标，可搜索输入为文本光标。
- `Space.Compact`：统一外侧圆角、单线接缝与焦点层级。自定义输入包装层标记 `data-ui-compact-item`；`size` 统一组内控件尺寸。
- 搜索：输入即过滤用带图标的 `Input type="search"`；提交式用 `Input.Search` 加 `onSearch`。启用 `allowClear` 后只保留一个清除入口。
- `Checkbox`：使用 shadcn/Radix 复选框，半选为 `aria-checked="mixed"`；表格行选择复用同一控件。
- `Switch`：使用 shadcn/Radix 开关，保留键盘与表单语义；请求中保持禁用。
- `Segmented`：复用 shadcn/Radix 单选组，保留一个选中值；方向键跳过禁用项。
- `ColorPicker`：使用 shadcn 弹层和 RGB 滑块，HEX 输入完整有效后回调；Esc 只关闭颜色弹层并返回触发按钮。
- `Radio`：按钮式 Radio 整个外框可点击，方向键切换时跳过禁用项；业务色只作用于实际圆环。
- `Slider`：复用 shadcn/Radix 的轨道、进度与滑块，使用后台设计变量；保留键盘操作和禁用语义，不依赖原生 range 元素。
- `Tabs` 默认使用下划线。紧凑分栏可选 `variant="pill"`，见智能词库 Step 2 的词性栏。胶囊栏仅在仍有内容可横向滚动的一侧使用渐隐遮罩。两种外观都区分选中状态与键盘焦点，焦点框只在键盘导航时显示。
- `Card` 标题栏垂直居中；业务增加最小高度时沿用共享规则。

### 5.5 专用布局

智能词库第 3 步为「词义与例句」（Meanings and examples）。一个词义用 `meaning`，多个用 `meanings`。语义区间用 `meaning group`，释义用 `definition`，例句用 `example`。词典原文、词头和用户录入的英文保持原样。

- 配音中心工作区宽度随内容区变化，常规视图最大 1440px，音色库目录页占满内容区。窄窗口通过表格内部横向滚动访问；音色参数与推荐编辑区按各自宿主保持固定列布局。
- 音色名称复用 [VoiceDisplayName](../../packages/ui/src/admin/display/VoiceDisplayName.tsx)，依次显示性别标志、英文名和目录提供的中文名。性别标志与英文名视觉对齐，缺少性别或中文名时省略对应部分。
- 词义内的释义、译词、例句和拓展词通过 `MeaningSection` 复用公共 `EditorSection` 折叠卡片；收起仅保留标题栏，内容区不留空白，展开时保留已有编辑状态。
- 专业编辑网格、列宽、文本测量、拖动手柄按业务需要设定，不强制使用间距刻度。

### 5.6 动效

动效只用来说明「数据到了」「数据变了」「这里可以点」，不做装饰。

- **概览页（工作台类）允许**：
  - 卡片按阅读顺序依次淡入上移 8px，单个时长取 `--ui-motion-duration-enter`，整体错开不超过 300ms。
  - 指标数字用 [CountUp](src/features/dashboard/CountUp.tsx) 滚动（首次从 0，刷新或切换时从旧值）。
  - 进度条从左生长；图表首次渲染时生长。
  - 入口行悬停时图标块变为品牌实底，箭头右移 3px。
- **列表、表单、编辑、设置页禁止**入场动画和数字滚动，只保留 hover、focus、展开收起等交互过渡（`--ui-motion-duration`）。
- **必须**：
  - 时长、缓动只引用设计变量，减少动态效果偏好下直接显示最终状态。
  - 数字滚动只作用于可见文本，屏幕阅读器读到的始终是最终值。
  - 不能精确转成 `Number` 的值（如十进制金额字符串）不做滚动。
- **禁止**：循环动画、视差、弹跳，以及会让可点击元素位移的悬停效果；不得因为动画延迟操作或遮挡内容。

## 6. 响应式与文案

- 以 1440px 桌面和较窄的桌面窗口为准检查。窄屏时依次处理：工具栏换行、筛选纵向排列、侧栏落到主列下方、表格在内部横向滚动。禁止靠缩小字号塞下桌面布局。
- 中文、英文和较长的翻译都不能遮挡操作。使用已有 i18n 模块；文案 key 删除时一并删除未使用的翻译。
- 标题说用途，按钮说动作。只保留影响理解、决策、输入或纠错的说明。

## 7. 自动检查与基线

[组件目录检查](src/catalog/catalog-coverage.test.ts) 从 `router.tsx` 跟进本地模块、转导出与静态字符串的懒加载入口，检查引用的公共 UI 是否有独立示例。新增导出要同步检查目录、预览源码和消费者。组件示例中的禁用、加载和错误恢复应能在本地独立操作。

合并样式前核对相同声明的作用域、优先级、媒体查询和后加载规则。匹配结果表把基础表头、行布局与分隔线交给 `ResultGrid`，局部样式保留列宽、吸顶和紧凑密度。主题色在不支持 `color-mix()` 的环境中沿用可用的主色和明暗底色。

`pnpm check:admin-ui` 扫描 `apps/admin/src` 和 `packages/ui/src/admin` 下的全部 CSS 与 TSX（测试文件和 `tokens.css` 除外），随 `@tsz/ui` 的 lint 在 CI 中执行。

- **硬性错误**（任何文件都不允许）：R6，以及引用未定义的 `--ui-*` 变量。
- **偏差计数**（R1–R5）：`raw-color`、`raw-font-size`、`raw-font-weight`、`raw-font-shorthand`、`raw-radius`、`raw-shadow`、`inline-visual-style`。`font` 简写中的字号和字重同样检查，不能通过更换 CSS 写法绕过。
  - 存量记录在 [admin-ui-baseline.json](../../scripts/admin-ui-baseline.json)，**只降不升**：新文件必须为 0，老文件不得超过基线。
  - 新增检查规则首次接入时，只按固定 `origin/main` 提交中的存量建立该规则的初始计数，再按本轮修复结果收紧；既有规则计数不得调高。
  - 修复后运行 `pnpm check:admin-ui:tighten` 下调基线；存在超标时该命令拒绝写入。
  - 禁止手工调高基线，禁止为通过检查把字面量换成同值的无语义变量。确属业务配色时，按 R1 声明带语义的局部自定义属性。
- 自动检查不能证明视觉正确，页面改动仍需在浏览器中验收。

## 8. 交付前自查

逐条核对，任何一条不满足都不算完成：

- [ ] `pnpm check:admin-ui` 通过，改到的文件偏差已清零或下降，并已运行 tighten。
- [ ] 页面使用 `PageHeader` + `Card` 骨架，没有自写分区或标题。
- [ ] 每页最多一个主按钮，且在页头右侧。
- [ ] 状态颜色符合第 4 节映射。
- [ ] 加载、空、错误和无权限四种状态都实际看过，错误可以重试。
- [ ] 浅色、深色和跟随系统都检查过，系统切换、刷新、跨页和跨标签页没有闪白。
- [ ] 没有装饰性图标块、渐变或说明性副标题。毛玻璃仅用于全局吸顶栏，不支持模糊或偏好减少透明度时使用实底。
- [ ] 1440px 与较窄窗口下，没有整页横向滚动，没有遮挡操作。
- [ ] 键盘可以走完主要操作，焦点可见。
- [ ] 业务行为、接口、权限、持久化没有变化；受影响的测试通过。
- [ ] 公共规则变化时，本文、`tokens.css` 和受影响的样板已同步更新。
