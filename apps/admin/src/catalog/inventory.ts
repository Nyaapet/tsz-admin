import type { ComponentType } from "react";
const demos = import.meta.glob<ComponentType>("./controls/*.tsx", {
  eager: true,
  import: "default"
});

type Entry = {
  id: string;
  name: string;
  package:
    | "display"
    | "forms"
    | "controls"
    | "overlays"
    | "editor"
    | "table"
    | "context"
    | "reader";
  hint: string;
  component?: string;
  wide?: boolean;
  static?: boolean;
};
function section(group: string, items: Entry[]) {
  return items.map((item) => ({
    ...item,
    group,
    components: item.component ?? item.id,
    entryPoint:
      item.package === "reader"
        ? "@tsz/voice-editor/reader"
        : "@nyaapet/ui/admin/" + item.package,
    demo: demos["./controls/" + item.id + ".tsx"]!
  }));
}
export const inventory = [
  ...section("表格与分页", [
    {
      id: "Table",
      name: "基础表格",
      package: "table",
      wide: true,
      hint: "点击完成度排序，勾选项目后翻页可保留选择。使用 rowKey 指定稳定行标识，columns 定义列。",
      static: true
    },
    {
      id: "Pagination",
      name: "分页器",
      package: "table",
      wide: true,
      hint: "current 从 1 开始。修改每页条数时返回第一页。",
      static: true
    },
    {
      id: "ResultGrid",
      name: "结果列表",
      hint: "行数据由调用方定义。rowKey 指定稳定标识，columns 指定任意列和渲染内容。",
      package: "controls",
      wide: true,
      static: true
    }
  ]),
  ...section("按钮与标签", [
    {
      id: "GatedButton",
      name: "禁用原因按钮",
      package: "controls",
      hint: "页面传入 disabled 和 reason，启用时隐藏原因。"
    },
    {
      id: "FilterChip",
      name: "筛选开关",
      hint: "pressed 控制选中状态。onPressedChange 返回切换后的布尔值。",
      package: "controls"
    },
    {
      id: "RemovableTag",
      name: "可移除标签",
      hint: "label 指定内容。移除动作由 onRemove 处理，disabled 可锁定必选项。",
      package: "controls"
    },
    {
      id: "Button",
      name: "按钮",
      hint: "type 切换按钮样式，loading 会阻止重复操作。",
      package: "display"
    },
    {
      id: "Tag",
      name: "状态标签",
      hint: "使用 color 区分流程状态，标签文字说明实际含义。",
      package: "display",
      static: true
    },
    {
      id: "IndexBadge",
      name: "序号标记",
      hint: "传入实际显示的序号或简短字符。使用 label 补充可访问名称。",
      package: "controls",
      static: true
    },
    {
      id: "UndoRedo",
      name: "撤销与重做",
      hint: "省略 onUndo 或 onRedo 时对应按钮自动禁用，历史记录由调用方维护。",
      package: "controls"
    }
  ]),
  ...section("选择与输入", [
    {
      id: "Segmented",
      name: "分段选择",
      hint: "variant 传 surface 即可使用新版外观。单选值支持字符串与数字。",
      package: "forms"
    },
    {
      id: "Checkbox",
      name: "复选框",
      hint: "checked、indeterminate 分别表示选中和半选。",
      package: "forms"
    },
    {
      id: "Switch",
      name: "开关",
      hint: "onChange 返回开关状态。异步保存期间可以设置 loading。",
      package: "forms"
    },
    {
      id: "Slider",
      name: "滑块",
      hint: "min、max 与 step 控制范围和步长。方向键可微调数值。",
      package: "forms"
    },
    {
      id: "Input",
      name: "搜索输入",
      hint: "搜索图标用 prefix，allowClear 在有内容时显示清除入口。",
      package: "forms"
    },
    {
      id: "Select",
      name: "下拉选择",
      hint: "options 同时支持选项标签和禁用状态，allowClear 允许清空。",
      package: "forms"
    }
  ]),
  ...section("筛选与搜索", [
    {
      id: "FilterForm",
      name: "常显筛选表单",
      package: "editor",
      hint: "字段随宽度换行，提交和重置逻辑留在页面。",
      wide: true
    },
    {
      id: "FilterActions",
      name: "查询与重置",
      package: "editor",
      hint: "查询按钮提交所在表单，重置按钮仅执行 onReset。"
    },
    {
      id: "HighlightedText",
      name: "搜索高亮",
      package: "controls",
      hint: "按字面量高亮所有匹配，忽略大小写，保留原始文字。",
      wide: true
    },
    {
      id: "CheckList",
      name: "复选列表",
      package: "controls",
      hint: "支持全选和部分选中。用 value 管理选中的选项标识。",
      wide: true
    },
    {
      id: "CheckListPicker",
      name: "标签复选弹层",
      package: "controls",
      hint: "把可多选的标签收进弹层，完成后焦点返回触发按钮。",
      wide: true
    },
    {
      id: "ChoiceBar",
      name: "计数选项栏",
      package: "controls",
      hint: "选择单一筛选条件，可显示数量、零值和不可用状态。",
      wide: true
    },
    {
      id: "CommandList",
      name: "快捷命令列表",
      package: "controls",
      hint: "保留输入焦点，上下方向键移动，Enter 或 Tab 选择，Esc 关闭。输入法组合期间不抢键。",
      component: "useCommandList",
      static: true,
      wide: true
    }
  ]),
  ...section("表单输入", [
    {
      id: "TextInput",
      name: "单行输入",
      component: "Input",
      package: "forms",
      hint: "maxLength 限制输入长度，allowClear 在有内容时显示清除入口。"
    },
    {
      id: "TextArea",
      name: "多行文本",
      component: "Input.TextArea",
      package: "forms",
      hint: "autoSize 设置最小和最大行数，超出上限后在输入框内滚动。"
    },
    {
      id: "InputMigrationShowcase",
      name: "输入控件整合示例",
      component: "Input · Input.TextArea · Input.Password · Input.Search",
      package: "forms",
      hint: "集中查看 shadcn 输入适配层的前缀、后缀、清空、密码显隐、搜索、自动高度、字数统计、ref 和连体控件行为。",
      wide: true
    },
    {
      id: "InputNumber",
      name: "数字输入",
      package: "forms",
      hint: "min、max 和 step 限制范围与步长，suffix 标注单位。可使用上下方向键调整。"
    },
    {
      id: "SearchInput",
      name: "提交式搜索",
      component: "Input.Search",
      package: "forms",
      hint: "按回车或点击搜索才应用条件。清空输入时 onSearch 接收空字符串。"
    },
    {
      id: "AutoComplete",
      name: "自动补全",
      package: "forms",
      hint: "输入关键词可缩小建议范围，也可以保留列表以外的值。"
    }
  ]),
  ...section("选择与日期", [
    {
      id: "MultiSelect",
      name: "多选下拉",
      component: "Select",
      package: "forms",
      hint: "mode 设为 multiple，值为选项数组。可逐个移除或一次清空。"
    },
    {
      id: "RadioGroup",
      name: "单选组",
      component: "Radio.Group",
      package: "forms",
      hint: "用 options 定义候选值，方向键会切换选中项。",
      wide: true
    },
    {
      id: "RadioButton",
      name: "单选按钮组",
      component: "Radio.Button",
      package: "forms",
      hint: "Radio.Group 配合 optionType 和 Radio.Button，把互斥选项排成连体按钮。",
      wide: true
    },
    {
      id: "CheckboxGroup",
      name: "复选组",
      component: "Checkbox.Group",
      package: "forms",
      hint: "各项可独立勾选，onChange 返回全部已选值。",
      wide: true
    },
    {
      id: "DatePicker",
      name: "日期选择",
      package: "forms",
      hint: "可直接输入日期或在日历中选择，format 控制显示格式。"
    },
    {
      id: "RangePicker",
      name: "日期范围",
      component: "DatePicker.RangePicker",
      package: "forms",
      hint: "选择开始和结束日期。仅在范围完整或明确清空时调用 onChange。",
      wide: true
    },
    {
      id: "ColorPicker",
      name: "颜色选择",
      package: "forms",
      hint: "编辑 HEX 或拖动 RGB 滑块。示例色值独立于组件库主题色。"
    }
  ]),
  ...section("组合输入", [
    {
      id: "AdminControls",
      name: "控件尺寸与禁用",
      package: "context",
      static: true,
      wide: true,
      hint: "componentDisabled 和 componentSize 统一控制一组控件，切换只读不清空输入。"
    },
    {
      id: "Compact",
      name: "连体控件",
      component: "Space.Compact",
      package: "display",
      hint: "输入框与左右按钮共用接缝。block 占满父容器，size 统一内部控件尺寸。",
      wide: true
    },
    {
      id: "Cascader",
      name: "级联选择面板",
      component: "Cascader.Panel",
      package: "forms",
      hint: "先选左侧团队，再选岗位。默认选中末级后返回完整路径。",
      wide: true
    },
    {
      id: "Form",
      name: "表单校验",
      package: "forms",
      hint: "Form.Item 绑定字段与校验规则。空白名称会显示错误，通过校验才调用 onFinish。",
      wide: true
    },
    {
      id: "FormList",
      name: "动态表单列表",
      component: "Form.List",
      package: "forms",
      hint: "通过 add 和 remove 增减字段。使用 field.key 保留行身份，field.name 绑定当前值。",
      wide: true
    }
  ]),
  ...section("文件与媒体", [
    {
      id: "Image",
      name: "图片预览",
      package: "display",
      hint: "点击查看大图，使用 Esc 退出。",
      static: true
    },
    {
      id: "VoiceDisplayName",
      name: "音色名称",
      package: "display",
      static: true,
      hint: "从 displayName 分离中英文名称。传入 gender、genderLabel 和 secondary，补充可访问的性别标志和说明。"
    },
    {
      id: "FilePicker",
      name: "文件选择",
      package: "controls",
      hint: "传入 ref 触发选择，可重复选择同一文件。本示例只显示文件名，不上传。",
      wide: true
    },
    {
      id: "FileDropZone",
      name: "拖放与粘贴附件",
      package: "controls",
      hint: "从桌面拖入文件，或聚焦输入框后粘贴文件。本示例只读取名称。",
      static: true,
      wide: true
    },
    {
      id: "ImageStrip",
      name: "图片预览与移除",
      package: "controls",
      hint: "点击缩略图查看原图，移除和添加操作按稳定 ID 回调。",
      static: true,
      wide: true
    },
    {
      id: "AudioPlayButton",
      name: "音频播放按钮",
      package: "controls",
      hint: "发音、语音试听与提示音共用的播放入口。按下后播放本地短提示音，音源和播放逻辑由调用方提供。",
      wide: true
    }
  ]),
  ...section("展示与排版", [
    {
      id: "List",
      name: "简单列表",
      package: "display",
      hint: "用 List.Item 组织内容与独立操作，适合无需表头的短列表。",
      wide: true
    },
    {
      id: "Statistic",
      name: "统计值",
      package: "display",
      hint: "使用 title、value 和 suffix 组合指标与单位。",
      static: true
    },
    {
      id: "Divider",
      name: "分隔线",
      package: "display",
      hint: "用于分开同一容器内的内容组。",
      static: true,
      wide: true
    },
    {
      id: "Avatar",
      name: "头像",
      package: "display",
      hint: "可用图片、图标或首字展示身份。",
      static: true
    },
    {
      id: "Title",
      component: "Typography.Title",
      name: "内容标题",
      package: "display",
      static: true,
      hint: "level 指定标题层级。页面主标题请用 PageHeader。"
    },
    {
      id: "RichTextReadOnly",
      name: "只读富文本",
      package: "reader",
      static: true,
      wide: true,
      hint: "复用语音编辑器的只读展示，保留粗体、斜体、下划线和标注。"
    },
    {
      id: "CopyableText",
      name: "省略与复制",
      package: "display",
      static: true,
      hint: "ellipsis 在空间不足时截断文本，悬停可查看完整标题。复制操作始终使用完整内容。"
    },
    {
      id: "EditableText",
      name: "行内编辑",
      component: "Typography.Paragraph",
      package: "display",
      static: true,
      hint: "点击铅笔进入编辑，回车或移开焦点保存，Esc 取消，Shift + Enter 换行。"
    },
    {
      id: "Breadcrumb",
      name: "面包屑",
      package: "display",
      static: true,
      hint: "items 按层级排列。需要跳转时给上级条目设置 href，当前项用 aria-current 标识。"
    },
    {
      id: "Descriptions",
      name: "详情字段",
      package: "display",
      wide: true,
      static: true,
      hint: "用 column 控制列数，较长字段可通过 span 跨列，bordered 显示字段边框。"
    }
  ]),
  ...section("布局与容器", [
    {
      id: "PageHeader",
      name: "页头",
      package: "display",
      wide: true,
      hint: "title 指明当前页面，actions 放页级操作，子内容补充上下文。独立页面默认使用一级标题，嵌入时可指定 headingLevel。"
    },
    {
      id: "Card",
      name: "分区卡片",
      package: "display",
      wide: true,
      hint: "title 放标题，extra 放次级操作。用 aria-labelledby 将内容区关联到实际标题。"
    },
    {
      id: "Flex",
      name: "弹性布局",
      package: "display",
      wide: true,
      hint: "vertical 改变排列方向，gap 设间距，align 控制交叉轴对齐，wrap 允许空间不足时换行。"
    },
    {
      id: "Space",
      name: "间距组合",
      package: "display",
      hint: "size 控制子项之间的距离。点击按钮可比较 small 和 large 的实际间距。"
    },
    {
      id: "Row",
      name: "响应式栅格",
      component: "Row / Col",
      package: "display",
      wide: true,
      hint: "每行共 24 格，gutter 控制横纵间隔。示例在中等桌面宽度平分两列，宽屏改为 16 格和 8 格。"
    }
  ]),
  ...section("导航与布局", [
    {
      id: "ItemPager",
      name: "前后翻页",
      hint: "current 从 1 开始，0 表示无当前项。compact 仅显示箭头，loop 开启循环。",
      package: "controls"
    },
    {
      id: "NavItem",
      name: "目录项",
      hint: "标题之外可以独立提供序号、描述、徽标及补充信息。active 指示当前位置。",
      package: "controls"
    },
    {
      id: "StepNav",
      name: "步骤导航",
      hint: "步骤数量由 items 决定。每一步可单独设为已完成或禁用。",
      package: "controls"
    },
    {
      id: "Tabs",
      name: "胶囊标签栏",
      hint: "variant 传 pill 即可使用胶囊外观。内容溢出时支持横向滚动。",
      package: "display",
      static: true
    },
    {
      id: "SortableTabs",
      name: "可排序标签",
      hint: "拖动手柄或聚焦后用上下键调整顺序。onReorder 返回新列表，保留条目的自定义字段。",
      package: "editor",
      wide: true
    },
    {
      id: "SplitPane",
      name: "双栏布局",
      hint: 'aside 默认放在正文前，side="end" 时放在正文后。省略 aside 后恢复单栏。',
      package: "controls",
      wide: true,
      static: true
    },
    {
      id: "SettingRow",
      name: "设置行",
      hint: "通过 htmlFor 和 id 关联标签与控件。description 放补充信息，action 放独立操作。",
      package: "controls",
      wide: true
    }
  ]),
  ...section("折叠与浮层", [
    {
      id: "DisclosureButton",
      name: "展开按钮",
      hint: "expanded 传入当前状态，expandText 和 collapseText 可以使用不同文案。",
      package: "controls"
    },
    {
      id: "DisclosurePanel",
      name: "折叠区域",
      hint: "按钮和区域可分开放置。默认保留输入，设置 unmountOnClose 可在收起时卸载。",
      package: "controls"
    },
    {
      id: "Drawer",
      name: "抽屉",
      hint: "size 控制桌面宽度，onClose 处理关闭请求，footer 可放操作按钮。",
      package: "overlays"
    },
    {
      id: "Collapse",
      name: "折叠面板",
      hint: "items 提供标题与正文。开启 accordion 后，每次只展开一个面板。",
      package: "display",
      wide: true,
      static: true
    }
  ]),
  ...section("浮层与菜单", [
    {
      id: "PendingModal",
      name: "提交中的弹窗",
      package: "overlays",
      hint: "提交期间统一锁定取消、关闭、遮罩与 Esc。",
      component: "pendingModalProps"
    },
    {
      id: "Menu",
      name: "菜单",
      package: "overlays",
      hint: "selectedKeys 标记当前项，onClick 交由页面处理。",
      static: true,
      wide: true
    },
    {
      id: "Modal",
      name: "编辑对话框",
      hint: "用 open 控制对话框。应用时提交临时值，取消时保留原值。",
      package: "overlays"
    },
    {
      id: "ModalConfirm",
      name: "确认对话框",
      hint: "在 App 内通过 App.useApp() 获取 modal。用 modal.confirm 说明影响，在 onOk 中执行操作。",
      package: "overlays",
      component: "App.useApp().modal.confirm"
    },
    {
      id: "Popconfirm",
      name: "气泡确认",
      hint: "轻量确认紧邻触发按钮，确认后再更新状态，取消不改变当前值。",
      package: "overlays"
    },
    {
      id: "Popover",
      name: "信息气泡",
      hint: "点击按钮查看详情，点击外部或按 Esc 关闭。placement 设置浮层方向。",
      package: "overlays"
    },
    {
      id: "Tooltip",
      name: "文字提示",
      hint: "悬停或聚焦收藏按钮查看操作名称。只含图标的按钮还需提供 aria-label。",
      package: "overlays"
    },
    {
      id: "Dropdown",
      name: "下拉菜单",
      hint: "menu.items 定义选项，menu.onClick 接收选中项的 key。",
      package: "overlays"
    },
    {
      id: "FloatButton",
      name: "悬浮按钮",
      hint: "点击打开快捷键面板。默认固定在窗口右下角，组件库将按钮限制在预览区。",
      package: "overlays",
      static: true
    },
    {
      id: "Message",
      name: "全局消息",
      hint: "在 App 内调用 message.open。相同 key 会更新已有提示，避免连续操作堆叠。",
      package: "overlays",
      component: "App.useApp().message"
    },
    {
      id: "FloatingPanel",
      name: "可拖动浮窗",
      package: "editor",
      hint: "移动标题栏或用方向键微调，按 Shift 加速，折叠后保留输入，Esc 关闭。"
    }
  ]),
  ...section("反馈与状态", [
    {
      id: "RetryAlert",
      name: "失败重试",
      package: "display",
      hint: "保留错误原因与已有输入，点击重试调用 onRetry。",
      wide: true
    },
    {
      id: "Alert",
      name: "行内提示",
      hint: "使用 type 区分反馈状态。失败时保留输入，用 action 放置重试入口。",
      package: "display",
      wide: true
    },
    {
      id: "Badge",
      name: "状态徽标",
      hint: "用 status 和 text 同时标明状态。count 为 0 时隐藏数字。",
      package: "display"
    },
    {
      id: "Progress",
      name: "进度条",
      hint: "percent 取 0 到 100，设置 aria-label 说明正在推进的任务。",
      package: "display",
      wide: true
    },
    {
      id: "Spin",
      name: "加载指示",
      hint: "用 description 说明等待状态。点击开始加载后可手动停止。",
      package: "display"
    },
    {
      id: "Skeleton",
      name: "骨架屏",
      hint: "首次加载时放在内容原位，paragraph.rows 控制占位行数。",
      package: "display",
      wide: true
    },
    {
      id: "Empty",
      name: "空结果",
      hint: "description 解释为何没有结果。可将清除筛选操作放入子内容。",
      package: "display"
    },
    {
      id: "EmptyState",
      name: "空状态模板",
      hint: "empty 为真时展示说明，子内容始终保留。可用于空集合与已有内容之间的切换。",
      package: "display"
    },
    {
      id: "Result",
      name: "结果页",
      hint: "用 title 和 subTitle 说明结果与原因，extra 提供返回或恢复操作。",
      package: "display",
      wide: true
    }
  ]),
  ...section("编辑与排序", [
    {
      id: "SortableDragHandle",
      name: "拖动手柄",
      package: "editor",
      wide: true,
      hint: "用 useSortableRows 提供排序状态和回调，支持上下方向键。"
    },
    {
      id: "EditorSectionTitle",
      name: "折叠标题与正文",
      package: "editor",
      static: true,
      wide: true,
      hint: "可分开使用 EditorSectionTitle 与 EditorSectionBody，共享 collapsed 状态。"
    },
    {
      id: "EditorActions",
      name: "编辑操作栏",
      hint: "inline 让操作栏留在正文内。status 显示当前进度，步骤和可用操作由页面决定。",
      package: "editor",
      wide: true
    },
    {
      id: "EditorGroup",
      name: "编辑分组",
      hint: "收起后卸载正文。将输入值保存在上层，重新展开即可继续编辑。",
      package: "editor",
      wide: true,
      static: true
    },
    {
      id: "EditorSection",
      name: "折叠编辑区",
      hint: "收起时保留正文与未提交的输入，count 和 unit 标明内容数量。",
      package: "editor",
      wide: true,
      static: true
    },
    {
      id: "SearchFilters",
      name: "组合筛选",
      hint: '可用 layout="wrap" 常显全部条件，也可将低频条件放入 advanced。收起保留输入，点击应用后更新有效条件。',
      package: "editor",
      wide: true,
      static: true
    },
    {
      id: "SelectionBar",
      name: "批量操作栏",
      hint: 'count 和 scope 显示选择数量与范围。variant="inset" 适合表格工具栏和抽屉底部。',
      package: "editor",
      wide: true
    },
    {
      id: "SortableTableRow",
      name: "可排序表格行",
      hint: "配合 useSortableRows 使用。每行自带序号与手柄，支持拖动和上下方向键调序。",
      package: "editor",
      wide: true
    },
    {
      id: "ProgressChecklist",
      name: "完成情况清单",
      package: "editor",
      hint: "每项可独立展开并保留明细状态，支持序号、完成标记、数量和当前项。",
      static: true,
      wide: true
    }
  ]),
  ...section("目录与核对", [
    {
      id: "SortableDirectory",
      name: "可排序目录",
      hint: "选择条目或拖动序号排序。键盘按空格抓取，上下移动后按回车确认，Esc 取消。",
      package: "editor",
      wide: true,
      static: true
    },
    {
      id: "ReviewDirectory",
      name: "核对目录",
      hint: "传入筛选后的条目并保留原序号。总数达到 8 项时显示搜索，翻页只切换匹配项。",
      package: "editor",
      wide: true,
      static: true
    },
    {
      id: "ReviewFilters",
      name: "核对筛选栏",
      hint: "收起正文后保留 filters 控件，切换条件可同时展开新结果。",
      package: "editor",
      wide: true,
      static: true
    },
    {
      id: "ComparisonReader",
      name: "分栏对照",
      hint: "方向键选择条目，切换对照保留当前位置。comparison 提供固定参照内容。",
      package: "editor",
      wide: true,
      static: true
    },
    {
      id: "DirectoryBadge",
      name: "目录徽标",
      hint: "用简短文字区分条目类型，可通过 color 指定语义色。",
      package: "editor",
      static: true
    },
    {
      id: "EditorLayout",
      name: "多步编辑布局",
      package: "editor",
      hint: "把标题、工具、步骤和内容组织成同一个工作区。",
      static: true,
      wide: true
    },
    {
      id: "DirectoryLayout",
      name: "目录详情布局",
      package: "editor",
      hint: "在左栏选择，右栏展示相应内容，窄窗口自动纵向排列。",
      static: true,
      wide: true
    },
    {
      id: "ReviewLayout",
      name: "预览核对布局",
      package: "editor",
      hint: "目录可省略，显示或隐藏时保留主体区域。",
      static: true,
      wide: true
    }
  ])
];
