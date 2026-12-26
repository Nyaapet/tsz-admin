import {
  LayoutPanelLeft,
  ListFilter,
  PanelsTopLeft,
  TableProperties,
  SlidersHorizontal,
  PanelRight,
  Columns2,
  CircleCheck,
  Rows3,
  BookOpen
} from "lucide-react";
import { inventory } from "./inventory";
import AdminTable from "./examples/AdminTable";
import Directory from "./examples/Directory";
import Steps from "./examples/Steps";
import Reader from "./examples/Reader";
import Review from "./examples/Review";
import Filters from "./examples/Filters";
import Groups from "./examples/Groups";
import Tabs from "./examples/Tabs";
import Matches from "./examples/Matches";
import States from "./examples/States";
import Drawer from "./examples/Drawer";

const sources = import.meta.glob<string>("./examples/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true
});
const pages = [
  {
    id: "AdminTable",
    name: "管理表格",
    group: "表格与列表",
    icon: TableProperties,
    components: "AdminTable · Table · Pagination · ColumnSettings",
    demo: AdminTable,
    hint: "筛选词条、按例句数排序或打开详情。列设置支持显隐、调序与固定，单独保存在本机，可在面板内恢复默认。"
  },
  {
    id: "Directory",
    name: "目录与详情",
    group: "工作区布局",
    icon: LayoutPanelLeft,
    components: "DirectoryLayout · SortableDirectory · EditorSection",
    demo: Directory,
    hint: "搜索词义，拖动左侧序号排序，或在右侧修改释义。"
  },
  {
    id: "Steps",
    name: "多步编辑",
    group: "工作区布局",
    icon: PanelsTopLeft,
    components: "EditorLayout · EditorSteps · EditorActions",
    demo: Steps,
    hint: "切换步骤或使用底部操作栏，已填写的内容会保留在当前示例中。"
  },
  {
    id: "Reader",
    name: "分栏对照",
    group: "工作区布局",
    icon: Columns2,
    components: "ComparisonReader",
    demo: Reader,
    hint: "选择匹配项，切换到草稿对照后仍可翻页。"
  },
  {
    id: "Review",
    name: "预览核对",
    group: "工作区布局",
    icon: BookOpen,
    components: "ReviewLayout · ReviewDirectory · ReviewFilters",
    demo: Review,
    hint: "可逐条标记核对状态，只看待核对项，或切换英美拼写。"
  },
  {
    id: "Groups",
    name: "分组与行内编辑",
    group: "编辑控件",
    icon: Rows3,
    components: "EditorGroup · SortableTableRow · useSortableRows",
    demo: Groups,
    hint: "新增、编辑或删除词形。聚焦拖动手柄后也可以用上下方向键排序。"
  },
  {
    id: "Tabs",
    name: "可排序标签",
    group: "编辑控件",
    icon: SlidersHorizontal,
    components: "SortableTabs · useSortableRows",
    demo: Tabs,
    hint: "拖动手柄调整顺序，切换、删除或添加词性。"
  },
  {
    id: "Drawer",
    name: "抽屉编辑",
    group: "编辑控件",
    icon: PanelRight,
    components: "Drawer · Input.TextArea",
    demo: Drawer,
    hint: "编辑后选择应用，或取消改动并返回原文。"
  },
  {
    id: "Filters",
    name: "筛选与批量操作",
    group: "列表与反馈",
    icon: ListFilter,
    components: "SearchFilters · SelectionBar",
    demo: Filters,
    hint: "展开筛选、提交搜索或勾选词条，批量操作栏会随选择更新。"
  },
  {
    id: "Matches",
    name: "查重结果",
    group: "列表与反馈",
    icon: TableProperties,
    components: "ResultGrid · Drawer",
    demo: Matches,
    hint: "在同名结果中查看不同词性的详情。"
  },
  {
    id: "States",
    name: "加载、空态与错误",
    group: "列表与反馈",
    icon: CircleCheck,
    components: "Skeleton · Empty · Alert · Tag",
    demo: States,
    hint: "切换列表状态，在失败时重试。"
  }
];
const controlSources = import.meta.glob<string>("./controls/*.tsx", {
  eager: true,
  query: "?raw",
  import: "default"
});
export const controls = inventory.map((item) => ({
  ...item,
  hash: "#controls/" + item.id,
  source: controlSources["./controls/" + item.id + ".tsx"]!
}));
export const examples = pages.map((item) => ({
  ...item,
  hash: "#" + item.id,
  source: sources["./examples/" + item.id + ".tsx"]!
}));
