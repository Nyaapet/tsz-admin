import { useAdminDisabled } from "../context";
import { useState, type DragEvent, type KeyboardEvent } from "react";

/**
 * V3 编辑器共用的拖动排序内核。
 *
 * 词义步的语义区间／语法结构／释义／例句，以及词形步的基本词性标签，走的都是这一份：
 * 原生 HTML5 拖放，不引第三方 dnd 库。`dragType` 与 `scopeId` 一起把拖动限制在同一组内，
 * 避免两个可排序列表互相接管对方的 drop。
 */
export function moveItem<T>(items: T[], index: number, nextIndex: number) {
  const [item] = items.splice(index, 1);
  if (item !== undefined) items.splice(nextIndex, 0, item);
}

/** 只在参与排序的行之间换位，使用最新草稿中的行内容。 */
export function reorderVisibleRows<T extends { id: string }>(
  current: T[],
  ordered: readonly T[]
): T[] {
  const positions = new Map(ordered.map((row, index) => [row.id, index]));
  const sorted = current
    .filter((row) => positions.has(row.id))
    .sort((a, b) => positions.get(a.id)! - positions.get(b.id)!);
  let index = 0;
  return current.map((row) => (positions.has(row.id) ? sorted[index++]! : row));
}

export interface SortableRowsController {
  canReorder: boolean;
  draggingIndex?: number;
  dragOverIndex?: number;
  draggingTabWidth?: number;
  handleDragStart: (event: DragEvent<HTMLElement>, sourceIndex: number) => void;
  handleDragEnd: () => void;
  handleDragOver: (event: DragEvent<HTMLElement>, targetIndex: number) => void;
  handleDragLeave: (event?: DragEvent<HTMLElement>) => void;
  handleDrop: (event: DragEvent<HTMLElement>, targetIndex: number) => void;
  handleKeyDown: (
    event: KeyboardEvent<HTMLElement>,
    sourceIndex: number
  ) => void;
}

export function useSortableRows<T>({
  items,
  getKey,
  scopeId,
  dragType,
  onChange
}: {
  items: readonly T[];
  /** 外部可刷新列表应提供稳定键，拖动过程中顺序发生变化时取消本次放置。 */
  getKey?: (item: T) => string;
  scopeId: string;
  dragType: string;
  onChange: (next: T[]) => void;
}): SortableRowsController {
  const [drag, setDrag] = useState<{ index: number; order?: string[] }>();
  const draggingIndex = drag?.index;
  const [dragOverIndex, setDragOverIndex] = useState<number>();
  const [draggingTabWidth, setDraggingTabWidth] = useState<number>();
  const canReorder = !useAdminDisabled() && items.length > 1;
  const reorder = (sourceIndex: number, targetIndex: number) => {
    if (
      sourceIndex < 0 ||
      sourceIndex >= items.length ||
      targetIndex < 0 ||
      targetIndex >= items.length ||
      sourceIndex === targetIndex
    ) {
      return;
    }
    const next = [...items];
    moveItem(next, sourceIndex, targetIndex);
    onChange(next);
  };
  const handleDragStart = (
    event: DragEvent<HTMLElement>,
    sourceIndex: number
  ) => {
    if (!canReorder) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(
      dragType,
      JSON.stringify({ scopeId, index: sourceIndex })
    );
    setDrag({ index: sourceIndex, order: getKey && items.map(getKey) });
    const tab = event.currentTarget.closest<HTMLElement>(".ui-tabs-tab");
    const gap = tab?.parentElement
      ? Number.parseFloat(getComputedStyle(tab.parentElement).columnGap) || 0
      : 0;
    setDraggingTabWidth(tab ? tab.offsetWidth + gap : undefined);
  };
  const handleDragOver = (
    event: DragEvent<HTMLElement>,
    targetIndex: number
  ) => {
    if (!canReorder || !event.dataTransfer.types.includes(dragType)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverIndex(targetIndex);
  };
  const handleDrop = (event: DragEvent<HTMLElement>, targetIndex: number) => {
    event.preventDefault();
    setDrag(undefined);
    setDragOverIndex(undefined);
    setDraggingTabWidth(undefined);
    // 禁用或取消后，即使浏览器仍发出旧的 drop 也不能提交。
    if (!canReorder || draggingIndex === undefined) return;
    const order = drag?.order;
    if (
      order &&
      (!getKey ||
        order.length !== items.length ||
        items.some((item, i) => getKey(item) !== order[i]))
    )
      return;
    const raw = event.dataTransfer.getData(dragType);
    if (!raw) return;
    try {
      const source = JSON.parse(raw) as {
        scopeId?: string;
        index?: number;
      };
      if (source.scopeId === scopeId && source.index === draggingIndex) {
        reorder(source.index, targetIndex);
      }
    } catch {
      // Ignore drag data from outside this sortable editor.
    }
  };
  const handleKeyDown = (
    event: KeyboardEvent<HTMLElement>,
    sourceIndex: number
  ) => {
    if (!canReorder) return;
    if (event.key === "ArrowUp" && sourceIndex > 0) {
      event.preventDefault();
      reorder(sourceIndex, sourceIndex - 1);
    }
    if (event.key === "ArrowDown" && sourceIndex < items.length - 1) {
      event.preventDefault();
      reorder(sourceIndex, sourceIndex + 1);
    }
  };
  return {
    canReorder,
    ...(draggingIndex === undefined ? {} : { draggingIndex }),
    ...(dragOverIndex === undefined ? {} : { dragOverIndex }),
    ...(draggingTabWidth === undefined ? {} : { draggingTabWidth }),
    handleDragStart,
    handleDragEnd: () => {
      setDrag(undefined);
      setDragOverIndex(undefined);
      setDraggingTabWidth(undefined);
    },
    handleDragOver,
    handleDragLeave: (event) => {
      // 在同一行的输入框、选择器之间移动也会冒泡 dragleave。
      if (
        event?.relatedTarget instanceof Node &&
        event.currentTarget.contains(event.relatedTarget)
      )
        return;
      setDragOverIndex(undefined);
    },
    handleDrop,
    handleKeyDown
  };
}

export function sortableTabOffset(
  sorting: SortableRowsController,
  index: number
) {
  const { draggingIndex, dragOverIndex, draggingTabWidth } = sorting;
  if (
    draggingIndex === undefined ||
    dragOverIndex === undefined ||
    draggingTabWidth === undefined
  )
    return 0;
  if (draggingIndex < index && index <= dragOverIndex) return -draggingTabWidth;
  if (dragOverIndex <= index && index < draggingIndex) return draggingTabWidth;
  return 0;
}

/**
 * 拖动中／被拖过的行各自的状态类名。`is-drag-over-before|after` 按拖动方向给出插入侧，
 * 只标记本组内会改变顺序的落点，具体样式由各列表决定。
 */
export function sortableRowClass(
  baseClass: string,
  sorting: SortableRowsController,
  index: number
) {
  const { draggingIndex, dragOverIndex } = sorting;
  const dragging = draggingIndex === index;
  const dragOver =
    draggingIndex !== undefined && !dragging && dragOverIndex === index;
  const position = dragOver
    ? draggingIndex < index
      ? " is-drag-over-after"
      : " is-drag-over-before"
    : "";
  return `${baseClass}${dragging ? " is-dragging" : ""}${dragOver ? " is-drag-over" : ""}${position}`;
}
