import { PopoverAnchor } from "@nyaapet/ui/components";
import type { LiaisonBowl } from "@tsz/types";
import type { BowlTarget } from "@nyaapet/tsz-frontend-core/voice/marks/liaisonBowl";
import type { LiaisonArc } from "@nyaapet/tsz-frontend-core/voice/marks/liaisonGeometry";
import {
  useVoiceEditorTranslation,
  defaultVoiceEditorTranslation,
  type VoiceEditorTranslation
} from "../i18n";
import type {
  MouseEvent as ReactMouseEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  Ref
} from "react";
import { Tooltip } from "@nyaapet/ui/admin/overlays";
import { PronunciationHandles, type BowlDrag } from "./PronunciationHandles";
import { recommendedBowl } from "./bowlAdjustment";
import { SelectionPanel } from "./SelectionPanel";
import {
  copyFormattedText,
  readFormattedPaste,
  type FormattedPaste
} from "./clipboard";
import { associationWords } from "@nyaapet/tsz-frontend-core/voice/core/text-links";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useImperativeHandle,
  useRef,
  useState
} from "react";
import {
  LiaisonArcLayer,
  collectLiaisonGlyphs,
  buildLiaisonArcs,
  createGlyphMeasurer,
  useLiaisonArcs,
  type LiaisonLinkElements
} from "@nyaapet/tsz-frontend-core/voice/marks";
import { brushTarget, formatPauseLabel, type Brush } from "./roles";
import {
  pauseMarkerLabel,
  pauseMarkerWidth
} from "@nyaapet/tsz-frontend-core/voice/marks/pausePresentation";
import {
  graphemes,
  tokenize,
  unitAt,
  type LiaisonAnchor,
  type LiaisonDraft,
  type LiaisonLink,
  type MarkState
} from "./tokens";

/** 一个字母（字素簇）占的绝对码点区间。 */
interface CodeSpan {
  start: number;
  end: number;
}

/** 这个字母属于草稿的哪一端；都不属则为空。 */
function draftRole(
  draft: LiaisonDraft,
  start: number
): "start" | "end" | undefined {
  /*
   * 按字母起点落没落进锚点判，而不是要求整个字素簇被覆盖：选区入口造出来的是
   * 单码点锚点，而组合字符、ZWJ 序列的字母元素跨两个以上码点，按覆盖判会漏掉
   * 这类字母的端点色——数据里选中了，屏幕上却没上色。
   */
  const covered = (anchor?: LiaisonAnchor) =>
    anchor !== undefined && start >= anchor.start && start < anchor.end;
  if (covered(draft.start)) return "start";
  if (covered(draft.end)) return "end";
  return undefined;
}

export interface AnnotationStripProps {
  selectionPopover?: boolean;
  /** 在显示层按字素命中，避免居中短语的透明输入层与实际字形错位。 */
  selectOnStrip?: boolean;
  /** 停顿面板打开时显示词间插入位，不必预先拿起连续画笔。 */
  pausePlacement?: boolean;
  selectedPauseGap?: number;
  onCaretChange?: (position?: number) => void;
  onInspectPause?: (gap: number) => void;
  pausePopover?: { gap: number; content: ReactNode };
  onTextSelection?: (range?: { start: number; end: number }) => void;
  associationContent?: ReactNode;
  associationAnchor?: number;
  selectedLinkRanges?: CodeSpan[];
  linkedRanges?: CodeSpan[];
  onWordRange?: (range: CodeSpan) => void;
  text: string;
  marks: MarkState;
  brush: Brush;
  /** 正在拼的这条连读，两端各自可含多个连续字母。 */
  draft: LiaisonDraft;
  readOnly?: boolean;
  textReadOnly?: boolean;
  /** 文本框的无障碍名；同一页面上多个编辑器靠它区分。 */
  inputLabel: string;
  showSpeechMarks?: boolean;
  /** 宿主用于错误定位的 data-* 属性；必须落在可聚焦的输入框上。 */
  inputDataAttributes?: Record<string, string>;
  inputPlaceholder?: string;
  normalizeTabs?: boolean;
  formattedClipboard?: boolean;
  pasteCaret?: { offset: number };
  onTextChange: (
    value: string,
    coalesce?: boolean,
    caretAfterEdit?: number,
    paste?: FormattedPaste
  ) => void;
  /** 语法结构落笔：绝对码点区间 [start, end)；单击一个字母是 click，拖过一段是 drag。 */
  onRoleRange: (start: number, end: number, mode: "click" | "drag") => void;
  /** 语法结构画笔上一次单击上色的字母，标出来让人知道下一次同词单击会与它接上。 */
  roleAnchorStart?: number;
  onGapClick: (gapIndex: number) => void;
  onLetterClick: (anchor: LiaisonAnchor) => void;
  onLiaisonClick: (index: number, target?: BowlTarget) => void;
  directLiaison?: boolean;
  measureBowlRef?: Ref<(link: LiaisonLink) => LiaisonBowl>;
  onReturnToText?: () => void;
  bowlEdit?: {
    drag?: BowlDrag;
    target: BowlTarget;
    preview?: LiaisonBowl;
    onGeometry: (arc: LiaisonArc | undefined) => void;
  };
  selectedLiaisonIndex?: number;
}

/**
 * 画布：文字和标注共用同一块地方，看到哪儿就在哪儿改。
 *
 * 两层共用原文——
 * - 下层 `.tsz-ve-strip` 渲染同一份文本，负责显色、连读弧、停顿记号和命中区；
 * - 上层是一个**文字透明**的原生 textarea，负责打字、光标、选区、IME、粘贴。
 *
 * 这样分工是因为：打字这件事原生控件做得又对又全（光标、输入法、撤销、
 * 双向文本都不用自己实现），而逐词上色、跨词画弧是它做不到的。让 textarea 只留
 * 光标和选区、把字交给下层画，两边就各做各最擅长的。
 *
 * 无变宽格式和停顿时，两层排版逐像素一致。加粗、斜体或行内停顿改变字宽时，鼠标在显示层
 * 原生选字后映射到文本框；键盘输入仍使用原文，显示层回显选区和光标。
 *
 * 鼠标归谁由当前画笔决定：空手时归 textarea（放光标），拿起笔时归标注层。
 */
export function AnnotationStrip({
  selectionPopover,
  selectOnStrip,
  associationContent,
  associationAnchor,
  selectedLinkRanges,
  linkedRanges,
  onWordRange,
  text,
  marks,
  brush,
  draft,
  readOnly,
  textReadOnly,
  inputLabel,
  showSpeechMarks = false,
  inputDataAttributes,
  normalizeTabs,
  formattedClipboard,
  pasteCaret,
  inputPlaceholder,
  onTextChange,
  onRoleRange,
  onTextSelection,
  onCaretChange,
  onInspectPause,
  pausePlacement,
  selectedPauseGap,
  pausePopover,
  roleAnchorStart,
  onGapClick,
  onLetterClick,
  onLiaisonClick,
  directLiaison,
  measureBowlRef,
  onReturnToText,
  bowlEdit,
  selectedLiaisonIndex
}: AnnotationStripProps) {
  const { t } = useVoiceEditorTranslation();
  const tokens = tokenize(text);
  const textPoints = Array.from(text);
  const target =
    readOnly || directLiaison
      ? "none"
      : pausePlacement
        ? "gap"
        : brushTarget(brush);
  const painting = target !== "none";
  const inlineLayout =
    selectOnStrip ||
    Object.keys(marks.pauses).length > 0 ||
    marks.roles.some((role) => role.level !== "grammar") ||
    marks.passthrough.some(
      (annotation) => annotation.type === "bold" || annotation.type === "italic"
    );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const selectingTextRef = useRef(false);
  const [textRange, setTextRange] = useState<CodeSpan>();
  const letterRefs = useRef(new Map<number, HTMLElement>());

  // 使用排版后的字素坐标，避免按字符数估算变宽字体、停顿和换行。
  const range =
    textRange && textRange.start !== textRange.end
      ? textRange
      : (draft.end ?? draft.start);
  const selectionAnchor = useMemo(
    () => ({
      current: {
        get contextElement() {
          return containerRef.current ?? undefined;
        },
        getBoundingClientRect() {
          const fallback = () =>
            containerRef.current?.getBoundingClientRect() ?? new DOMRect();
          if (!range) return fallback();
          // 跨行时从选区活动端向回量，只取同一行的文字。
          const backward = inputRef.current?.selectionDirection === "backward";
          let line: DOMRect | undefined;
          for (
            let i = backward ? range.start : range.end - 1;
            i >= range.start && i < range.end;
            i += backward ? 1 : -1
          ) {
            const rect = letterRefs.current.get(i)?.getBoundingClientRect();
            if (!rect?.width) continue;
            if (!line) {
              line = rect;
              continue;
            }
            if (rect.bottom <= line.top || rect.top >= line.bottom) break;
            const left = Math.min(line.left, rect.left);
            const top = Math.min(line.top, rect.top);
            line = new DOMRect(
              left,
              top,
              Math.max(line.right, rect.right) - left,
              Math.max(line.bottom, rect.bottom) - top
            );
          }
          return line ?? fallback();
        }
      }
    }),
    [range]
  );

  const registerLetter = useCallback(
    (key: number) => (node: HTMLElement | null) => {
      if (node) letterRefs.current.set(key, node);
      else letterRefs.current.delete(key);
    },
    []
  );

  /*
   * 每条连读两端的字母元素，按 marks.liaisons 的序号对位（缺元素的留空位，
   * 弧线序号才能继续指回原来那条连读，点弧线删除靠它）。
   *
   * target、text、roles 都要进依赖：改字、切画笔或字重变化都会影响位置和墨迹高度，
   * 而容器宽度不变、ResizeObserver 不会触发，弧线不重算就会错位。
   */
  const collectLink = useCallback((link: LiaisonLink) => {
    const elementsOf = (anchor: LiaisonAnchor) => {
      const letters: HTMLElement[] = [];
      for (let point = anchor.start; point < anchor.end; point += 1) {
        const letter = letterRefs.current.get(point);
        if (letter) letters.push(letter);
      }
      const glyphs = letters.flatMap(collectLiaisonGlyphs);
      return glyphs.length ? { glyphs } : undefined;
    };
    const start = elementsOf(link.start);
    const end = elementsOf(link.end);
    return start && end ? { ...link, start, end } : undefined;
  }, []);

  // 在新增提交前测量，避免先写入空弧再补一次端点，造成两次撤销。
  useImperativeHandle(
    measureBowlRef,
    () => (link) => {
      const container = containerRef.current;
      const elements = collectLink(link);
      if (!container || !elements) return {};
      const { arcs } = buildLiaisonArcs(
        container,
        [elements],
        createGlyphMeasurer(container),
        0
      );
      return recommendedBowl(arcs[0]);
    },
    [collectLink]
  );

  const collectLinks = useCallback((): Array<
    LiaisonLinkElements | undefined
  > => {
    return marks.liaisons.map(collectLink);
  }, [
    collectLink,
    marks.liaisons,
    marks.roles,
    marks.pauses,
    marks.passthrough,
    target,
    text
  ]);

  const editingIndex =
    brush.kind === "liaison-adjust" && !readOnly
      ? selectedLiaisonIndex
      : undefined;
  const { arcs, strokeWidth } = useLiaisonArcs(
    containerRef,
    collectLinks,
    editingIndex
  );
  const selectedArc = arcs.find((arc) => arc.index === editingIndex);
  const notifyGeometry = bowlEdit?.onGeometry;
  useEffect(() => {
    notifyGeometry?.(selectedArc);
  }, [notifyGeometry, selectedArc]);
  const displayArcs = useMemo(() => {
    if (!bowlEdit?.preview || !selectedArc?.pose) return arcs;
    const { d, view } = selectedArc.pose(bowlEdit.preview);
    return arcs.map((arc) =>
      arc === selectedArc ? { ...arc, d, tips: view } : arc
    );
  }, [arcs, bowlEdit?.preview, selectedArc]);

  /*
   * 语法结构按字母圈选：按下一个字母、拖过一段字母、松手落笔；只按一下就是
   * 那一个字母。anchor 是按下的字母、focus 是最后经过的字母，都记绝对码点区间。
   * 松手在 document 上收：拖到标注带外面松开也照常落笔，不留下悬着的圈选。
   */
  const [selecting, setSelecting] = useState<
    { anchor: CodeSpan; focus: CodeSpan } | undefined
  >();
  const selectedRange = useMemo<CodeSpan | undefined>(
    () =>
      selecting
        ? {
            start: Math.min(selecting.anchor.start, selecting.focus.start),
            end: Math.max(selecting.anchor.end, selecting.focus.end)
          }
        : undefined,
    [selecting]
  );

  // 圈选一变就重挂一次 mouseup 监听，闭包里永远是当前这段，不必另存 ref。
  useEffect(() => {
    if (!selecting || !selectedRange) return;
    const mode =
      selecting.anchor.start === selecting.focus.start ? "click" : "drag";
    const finish = () => {
      setSelecting(undefined);
      onRoleRange(selectedRange.start, selectedRange.end, mode);
    };
    document.addEventListener("mouseup", finish);
    return () => document.removeEventListener("mouseup", finish);
  }, [selecting, selectedRange, onRoleRange]);

  const activeArc =
    bowlEdit?.drag && displayArcs.find((arc) => arc.index === editingIndex);
  const covers = (range: CodeSpan | undefined, start: number, end: number) =>
    range !== undefined && range.start <= start && range.end >= end;

  /*
   * 落笔用 mousedown + preventDefault，不用 click：click 之前浏览器已经把光标
   * 挪到点击处、还可能起一段选区，等到 click 再拦就晚了。
   */
  const paint = (run: () => void) => (event: ReactMouseEvent) => {
    // 只认主键：右键要留给原生菜单，而且它的 mouseup 常常送不到页面，会留下悬着的圈选。
    if (!painting || event.button !== 0) return;
    event.preventDefault();
    run();
  };

  const syncTextSelection = (input: HTMLTextAreaElement) => {
    const start = Array.from(text.slice(0, input.selectionStart)).length;
    const end = Array.from(text.slice(0, input.selectionEnd)).length;
    setTextRange({ start, end });
    onTextSelection?.(end > start ? { start, end } : undefined);
    onCaretChange?.(end > start ? undefined : end);
  };

  const sourceOffset = (node: Node, boundary: number) => {
    const container = containerRef.current;
    if (!container?.contains(node)) return undefined;
    const prefix = document.createRange();
    prefix.setStart(container, 0);
    prefix.setEnd(node, boundary);
    const contents = prefix.cloneContents();
    contents
      .querySelectorAll(".tsz-ve-gap-pause")
      .forEach((label) => label.remove());
    return (contents.textContent ?? "").length;
  };

  const offsetAtPoint = (x: number, y: number) => {
    const position = document.caretPositionFromPoint?.(x, y);
    if (position) return sourceOffset(position.offsetNode, position.offset);
    const range = document.caretRangeFromPoint?.(x, y);
    return range && sourceOffset(range.startContainer, range.startOffset);
  };

  const applySelection = (
    input: HTMLTextAreaElement,
    anchor: number,
    focus: number
  ) => {
    input.focus({ preventScroll: true });
    input.setSelectionRange(
      Math.min(anchor, focus),
      Math.max(anchor, focus),
      focus < anchor ? "backward" : "forward"
    );
    syncTextSelection(input);
  };

  const beginInlineSelection = (event: ReactMouseEvent) => {
    const input = inputRef.current;
    if (
      !inlineLayout ||
      target !== "none" ||
      event.button !== 0 ||
      event.defaultPrevented ||
      !input
    )
      return;
    selectingTextRef.current = !event.shiftKey;
    if (!event.shiftKey) return;

    // 原生 Shift 点击无法跨越输入框和字形层，先保留输入框的固定端。
    event.preventDefault();
    const focus = offsetAtPoint(event.clientX, event.clientY);
    if (focus == null) return;
    const anchor =
      input.selectionDirection === "backward"
        ? input.selectionEnd
        : input.selectionStart;
    applySelection(input, anchor, focus);
  };

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (input && pasteCaret) {
      applySelection(input, pasteCaret.offset, pasteCaret.offset);
    }
  }, [pasteCaret]);

  // 格式与停顿按实际宽度排版。显示层定位选区，键盘、输入法和剪贴板仍交给原生文本框。
  const selectInlineText = (
    event: Pick<MouseEvent, "button" | "clientX" | "clientY">
  ) => {
    if (!inlineLayout || target !== "none" || event.button !== 0) return;
    const container = containerRef.current;
    const input = inputRef.current;
    const selection = window.getSelection();
    if (!container || !input || !selection?.rangeCount) return;
    if (!container.contains(selection.anchorNode)) return;
    if (selection.isCollapsed) {
      const caret =
        offsetAtPoint(event.clientX, event.clientY) ??
        sourceOffset(selection.anchorNode!, selection.anchorOffset);
      if (caret !== undefined) applySelection(input, caret, caret);
      return;
    }
    const bounds = document.createRange();
    bounds.selectNodeContents(container);
    const offsetOf = (node: Node, offset: number) =>
      sourceOffset(node, offset) ??
      (bounds.comparePoint(node, offset) < 0 ? 0 : text.length);
    const anchor = offsetOf(selection.anchorNode!, selection.anchorOffset);
    const focus = offsetOf(selection.focusNode!, selection.focusOffset);
    applySelection(input, anchor, focus);
  };

  // 拖选可以在画布外松手；仅接管始于当前正文的手势，不抢走其他控件的焦点。
  useEffect(() => {
    const cancel = () => {
      selectingTextRef.current = false;
    };
    const finish = (event: MouseEvent) => {
      if (!selectingTextRef.current || event.button !== 0) return;
      cancel();
      selectInlineText(event);
    };
    document.addEventListener("mouseup", finish);
    document.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    return () => {
      document.removeEventListener("mouseup", finish);
      document.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
    };
  });
  useEffect(() => {
    selectingTextRef.current = false;
  }, [text, inlineLayout, target]);

  const renderWhitespace = (value: string, from: number) =>
    !inlineLayout &&
    !(
      inputDataAttributes?.["aria-invalid"] === "true" && value.includes("\t")
    ) &&
    !marks.passthrough.some(
      (annotation) =>
        annotation.type === "underline" &&
        annotation.start < from + Array.from(value).length &&
        annotation.end > from
    )
      ? value
      : graphemes(value).map(({ text: space, offset }) => {
          const start = from + offset;
          const end = start + Array.from(space).length;
          const lineBreak = /[\r\n]/u.test(space);
          const collapsed = textRange?.start === textRange?.end;
          const caretBefore =
            collapsed &&
            textRange?.end === start &&
            (start === 0 || /\s/u.test(textPoints[start - 1]!));
          const caretAfter =
            collapsed &&
            textRange?.end === end &&
            end === textPoints.length &&
            !lineBreak;
          return (
            <Fragment key={start}>
              <span
                ref={registerLetter(start)}
                className={`tsz-ve-whitespace${marks.passthrough.some((annotation) => annotation.type === "underline" && annotation.start <= start && annotation.end >= end) ? " tsz-ve-underline" : ""}${lineBreak ? " is-caret-anchor" : ""}${target === "none" && covers(textRange, start, end) ? " is-text-selected" : ""}`}
                data-codepoint={start}
                data-letter={space}
              >
                {!lineBreak && space}
                {(caretBefore || caretAfter) && (
                  <span
                    className="tsz-ve-inline-caret"
                    data-edge={caretBefore ? "before" : "after"}
                    aria-hidden
                  />
                )}
              </span>
              {lineBreak && space}
            </Fragment>
          );
        });

  const navigateInlineText = (
    event: ReactKeyboardEvent<HTMLTextAreaElement>
  ) => {
    if (
      !inlineLayout ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)
    )
      return;
    const input = event.currentTarget;
    const container = containerRef.current;
    if (!container) return;
    const backward = input.selectionDirection === "backward";
    const focus = backward ? input.selectionStart : input.selectionEnd;
    const point = Array.from(text.slice(0, focus)).length;
    const letters = [...letterRefs.current.entries()].sort(
      (left, right) => left[0] - right[0]
    );
    const letter =
      letters.find(([start]) => start === point) ??
      letters.reverse().find(([start]) => start < point);
    if (!letter) return;
    const box = letter[1].getBoundingClientRect();
    const centerY = (box.top + box.bottom) / 2;
    let next: number | undefined;
    if (event.key === "Home" || event.key === "End") {
      // 在当前可见行内取真实字符边界，避免浏览器把行尾空白命中到上一行。
      const line = letters.filter(([, element]) => {
        const rect = element.getBoundingClientRect();
        return rect.top <= centerY && rect.bottom >= centerY;
      });
      if (!line.length) return;
      const boundary =
        event.key === "Home"
          ? Math.min(...line.map(([start]) => start))
          : Math.max(
              ...line.map(([start, element]) =>
                /[\r\n]/u.test(element.dataset.letter!)
                  ? start
                  : start + Array.from(element.dataset.letter!).length
              )
            );
      next = textPoints.slice(0, boundary).join("").length;
    } else {
      const x = point === letter[0] ? box.left : box.right;
      const y =
        centerY +
        (event.key === "ArrowUp" ? -1 : 1) *
          parseFloat(getComputedStyle(container).lineHeight);
      next = offsetAtPoint(x, y) ?? undefined;
    }
    if (next === undefined || next === null) return;
    event.preventDefault();
    const anchor = event.shiftKey
      ? backward
        ? input.selectionEnd
        : input.selectionStart
      : next;
    applySelection(input, anchor, next);
  };

  return (
    <div
      className={`tsz-ve-canvas${inlineLayout ? " has-inline-layout" : ""}`}
      data-target={target}
      data-brush={brush.kind}
    >
      {selectionPopover && <PopoverAnchor virtualRef={selectionAnchor} />}
      {/* 仅在选词模式提供可聚焦的词按钮，其他模式由正文输入框提供读屏内容。 */}
      <div
        className="tsz-ve-strip"
        ref={containerRef}
        data-target={target}
        onMouseDown={beginInlineSelection}
        aria-hidden={target !== "word"}
      >
        <LiaisonArcLayer
          arcs={displayArcs}
          editTarget={
            brush.kind === "liaison-adjust" ? bowlEdit?.target : undefined
          }
          strokeWidth={strokeWidth}
          selectedIndex={
            brush.kind === "liaison-adjust" ? selectedLiaisonIndex : undefined
          }
          onArcMouseDown={
            directLiaison
              ? (index, event, target) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  onLiaisonClick(index, target);
                }
              : // 只在连读或清除模式开放删除，避免语法画笔误删端点附近的弧线。
                brush.kind === "liaison" ||
                  brush.kind === "erase" ||
                  brush.kind === "liaison-adjust"
                ? (index, event, target) =>
                    paint(() => onLiaisonClick(index, target))(event)
                : undefined
          }
        />
        {activeArc && bowlEdit?.drag && (
          <PronunciationHandles
            key={activeArc.key}
            arc={activeArc}
            {...bowlEdit.drag}
            preview={bowlEdit.preview}
            onPick={(target) => onLiaisonClick(activeArc.index, target)}
          />
        )}

        {/*
         * 保留词间原始空白，输入和显示层选区映射使用同一份正文。
         */}
        {renderWhitespace(leadingSpace(text, tokens), 0)}
        {tokens.map((token, position) => {
          const hasNext = position < tokens.length - 1;
          const nextToken = tokens[position + 1];
          const pause = marks.pauses[position];
          // 按字素簇渲染，不按码点：否则组合字符与 emoji 会被拆开、整行错位。
          const letters = graphemes(token.text);
          const linkWords = associationWords(token.text).map((word) => ({
            ...word,
            start: token.start + word.start,
            end: token.start + word.end
          }));
          // and/or 等片段包含多个可独立关联的词，每个词在首字素提供一个键盘入口。
          const keyboardWord = (
            word: (typeof linkWords)[number],
            label: string
          ) => ({
            role: "button" as const,
            tabIndex: 0,
            "aria-label": t("link", { p0: label, p1: token.index + 1 }),
            onKeyDown: (event: ReactKeyboardEvent<HTMLSpanElement>) => {
              if (event.repeat || (event.key !== "Enter" && event.key !== " "))
                return;
              event.preventDefault();
              onWordRange?.(word);
            }
          });
          const singleWord =
            target === "word" && linkWords.length === 1
              ? linkWords[0]
              : undefined;
          // 拖选跨过词缝时，那段空白也描进预览里，看得出是连着的一段。
          const gapClass =
            nextToken && covers(selectedRange, token.end, nextToken.start)
              ? " is-selecting"
              : "";

          return (
            <Fragment key={token.index}>
              {/*
               * 词只是字母的容器：语法结构与连读都落在字母上，前者按码点区间上色
               * （可以只标一个词里的几个字母），后者把字母当锚点。
               */}
              <SelectionPanel
                content={associationContent}
                open={
                  brush.kind === "association" &&
                  associationAnchor !== undefined &&
                  associationAnchor >= token.start &&
                  associationAnchor < token.end &&
                  Boolean(associationContent)
                }
                placement="bottom-start"
              >
                <span
                  className={`tsz-ve-token is-letters${linkedRanges?.some((range) => covers(range, token.start, token.end)) ? " is-linked" : ""}${selectedLinkRanges?.some((range) => covers(range, token.start, token.end)) ? " is-link-selected" : ""}`}
                  onDoubleClick={() => {
                    const input = inputRef.current;
                    if (!inlineLayout || target !== "none" || !input) return;
                    input.focus({ preventScroll: true });
                    input.setSelectionRange(
                      textPoints.slice(0, token.start).join("").length,
                      textPoints.slice(0, token.end).join("").length
                    );
                    syncTextSelection(input);
                  }}
                  {...(singleWord && keyboardWord(singleWord, token.text))}
                  onMouseDown={(event) => {
                    if (target !== "word" || event.button !== 0) return;
                    event.preventDefault();
                    const point = (
                      event.target as HTMLElement
                    ).closest<HTMLElement>("[data-codepoint]")?.dataset
                      .codepoint;
                    const word =
                      point === undefined
                        ? linkWords[0]
                        : linkWords.find(
                            (item) =>
                              item.start <= Number(point) &&
                              Number(point) < item.end
                          );
                    if (word) onWordRange?.(word);
                  }}
                >
                  {letters.map(({ text: letter, offset }) => {
                    const start = token.start + offset;
                    const end = start + Array.from(letter).length;
                    const segment =
                      target === "word" && !singleWord
                        ? linkWords.find((w) => w.start === start)
                        : undefined;
                    const unit = unitAt(marks.roles, start);
                    const roleClass = unit ? ` is-${unit.level}` : "";
                    const formatClass = (
                      ["bold", "italic", "underline"] as const
                    )
                      .filter((type) =>
                        marks.passthrough.some(
                          (annotation) =>
                            annotation.type === type &&
                            annotation.start <= start &&
                            annotation.end >= end
                        )
                      )
                      .map((type) => ` is-${type}`)
                      .join("");
                    const speechClass =
                      showSpeechMarks &&
                      marks.passthrough.some(
                        (mark) =>
                          (mark.type === "phoneme" ||
                            mark.type === "say_as" ||
                            mark.type === "sub") &&
                          mark.start <= start &&
                          mark.end >= end
                      )
                        ? " is-speech-mark"
                        : "";
                    // 注意与 unit 的 level（语法分类）区分：这里是连读草稿的端别。
                    const anchorRole = draftRole(draft, start);
                    const selectedClass = covers(selectedRange, start, end)
                      ? " is-selecting"
                      : "";
                    const textSelectedClass =
                      inlineLayout &&
                      target === "none" &&
                      covers(textRange, start, end)
                        ? " is-text-selected"
                        : "";
                    const caretBefore =
                      inlineLayout &&
                      textRange?.start === textRange?.end &&
                      textRange?.end === start;
                    const caretAfter =
                      inlineLayout &&
                      textRange?.start === textRange?.end &&
                      textRange?.end === end &&
                      (end === textPoints.length ||
                        /\s/u.test(textPoints[end]!));
                    const anchorClass =
                      roleAnchorStart === start ? " is-role-anchor" : "";
                    return (
                      <span
                        key={offset}
                        ref={registerLetter(start)}
                        className={`tsz-ve-letter${roleClass}${formatClass}${speechClass}${textSelectedClass}${anchorRole ? ` is-anchor-${anchorRole}` : ""}${selectedClass}${anchorClass}${linkedRanges?.some((range) => covers(range, start, end)) ? " is-linked" : ""}${selectedLinkRanges?.some((range) => covers(range, start, end)) ? " is-link-selected" : ""}`}
                        {...(target === "word"
                          ? segment
                            ? keyboardWord(segment, segment.surface)
                            : { "aria-hidden": true }
                          : {
                              role: "button",
                              "aria-label": t("letter", {
                                p0: token.text,
                                p1: offset + 1,
                                p2: letter
                              }),
                              "aria-pressed": Boolean(anchorRole),
                              "aria-disabled": target !== "letter"
                            })}
                        data-codepoint={start}
                        data-level={unit?.level}
                        data-letter={letter}
                        onMouseDown={paint(() => {
                          if (brush.kind === "liaison") {
                            onLetterClick({ start, end });
                          } else if (brush.kind === "role") {
                            const span = { start, end };
                            setSelecting({ anchor: span, focus: span });
                          }
                        })}
                        onMouseEnter={(event) => {
                          // 主键没按着就说明上次的 mouseup 丢了（如右键菜单吞掉），圈选作废。
                          if (!(event.buttons & 1)) {
                            setSelecting(undefined);
                            return;
                          }
                          setSelecting(
                            (current) =>
                              current && {
                                anchor: current.anchor,
                                focus: { start, end }
                              }
                          );
                        }}
                      >
                        <span className="tsz-ve-letter-text">{letter}</span>
                        {(caretBefore || caretAfter) && (
                          <span
                            className="tsz-ve-inline-caret"
                            data-edge={caretBefore ? "before" : "after"}
                            aria-hidden
                          />
                        )}
                      </span>
                    );
                  })}
                </span>
              </SelectionPanel>

              {hasNext && (
                <span
                  className={`tsz-ve-gap${pause === undefined ? "" : " has-pause"}${gapClass}${pausePlacement && selectedPauseGap === position ? " is-pause-selected" : ""}`}
                  role="button"
                  aria-label={gapLabel(position, pause, t)}
                  aria-pressed={pause !== undefined}
                  aria-disabled={
                    pause !== undefined && brush.kind === "none"
                      ? undefined
                      : target !== "gap" &&
                        !(target === "mark" && pause !== undefined)
                  }
                  onMouseDown={paint(() => {
                    if (
                      target === "gap" ||
                      (target === "mark" && pause !== undefined)
                    )
                      onGapClick(position);
                  })}
                >
                  {/* 标签直接占据词缝宽度；原始空白仍保留，保存与复制不包含标签文字。 */}
                  {pause !== undefined && (
                    <span className="tsz-ve-gap-pause" aria-hidden>
                      <SelectionPanel
                        open={pausePopover?.gap === position}
                        content={
                          pausePopover?.gap === position
                            ? pausePopover.content
                            : undefined
                        }
                        placement="bottom-start"
                      >
                        <Tooltip
                          title={
                            pausePopover?.gap === position
                              ? null
                              : t("pause_seconds_click_to", {
                                  p0: pause / 1000,
                                  p1:
                                    brush.kind === "erase"
                                      ? t("cancel")
                                      : t("adjust")
                                })
                          }
                        >
                          <button
                            type="button"
                            className="tsz-ve-gap-pause-value tsz-ve-pause-chip"
                            data-duration-ms={pause}
                            style={{ minWidth: pauseMarkerWidth(pause) }}
                            aria-label={t("pause_seconds", {
                              p0:
                                brush.kind === "erase"
                                  ? t("clear")
                                  : t("edit_3"),
                              p1: position + 1,
                              p2: pause / 1000
                            })}
                            disabled={
                              readOnly ||
                              (brush.kind !== "none" &&
                                brush.kind !== "pause" &&
                                brush.kind !== "erase")
                            }
                            onMouseDown={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                            }}
                            onClick={(event) => {
                              event.stopPropagation();
                              onInspectPause?.(position);
                            }}
                          >
                            {pauseMarkerLabel(pause)}
                          </button>
                        </Tooltip>
                      </SelectionPanel>
                    </span>
                  )}
                  {renderWhitespace(
                    textBetween(text, token.end, tokens[position + 1]!.start),
                    token.end
                  )}
                </span>
              )}
            </Fragment>
          );
        })}
        {/* 末尾的空白也要渲染出来，否则光标停在行尾时两层会差一个字宽。 */}
        {renderWhitespace(trailingSpace(text, tokens), tokens.at(-1)?.end ?? 0)}
        {inlineLayout && /[\r\n]$/u.test(text) && (
          <span
            className="tsz-ve-whitespace is-caret-anchor"
            ref={registerLetter(textPoints.length)}
            data-codepoint={textPoints.length}
            data-letter=""
          >
            {textRange?.start === textPoints.length &&
              textRange.end === textPoints.length && (
                <span
                  className="tsz-ve-inline-caret"
                  data-edge="before"
                  aria-hidden
                />
              )}
          </span>
        )}
      </div>

      <textarea
        ref={inputRef}
        {...inputDataAttributes}
        className="tsz-ve-canvas-input"
        aria-label={inputLabel}
        value={text}
        readOnly={readOnly || textReadOnly}
        spellCheck={false}
        placeholder={
          inputPlaceholder ??
          t("enter_english_text_here_then_annotate_it_using_the_tools_above")
        }
        onPointerDown={() => {
          if (directLiaison && brush.kind === "liaison-adjust")
            onReturnToText?.();
        }}
        onSelect={(event) => {
          if (
            directLiaison &&
            brush.kind === "liaison-adjust" &&
            event.currentTarget.selectionStart !==
              event.currentTarget.selectionEnd
          )
            onReturnToText?.();
          syncTextSelection(event.currentTarget);
        }}
        onClick={(event) => syncTextSelection(event.currentTarget)}
        onCopy={(event) => {
          if (
            formattedClipboard &&
            copyFormattedText(event.clipboardData, event.currentTarget, marks)
          )
            event.preventDefault();
        }}
        onPaste={(event) => {
          if (
            !formattedClipboard ||
            event.currentTarget.readOnly ||
            event.defaultPrevented
          )
            return;
          const result = readFormattedPaste(
            event.clipboardData,
            event.currentTarget,
            Boolean(normalizeTabs)
          );
          if (!result) return;
          event.preventDefault();
          onTextChange(result.value, false, result.paste.caret, result.paste);
        }}
        onKeyDown={navigateInlineText}
        onKeyUp={(event) => {
          // 全选范围未变时浏览器不一定派发 select，仍需恢复撤销后清空的工具栏选区。
          if (
            (event.ctrlKey || event.metaKey) &&
            event.key.toLowerCase() === "a" &&
            !event.nativeEvent.isComposing
          )
            syncTextSelection(event.currentTarget);
        }}
        onChange={(event) => {
          const { inputType } = event.nativeEvent as InputEvent;
          const input = event.currentTarget;
          const { value, selectionStart, selectionEnd, selectionDirection } =
            input;
          const next = normalizeTabs ? value.replace(/\t/gu, " ") : value;
          // 在 React 同步受控值前做等长替换，避免原生文本框把选区移到文末。
          if (next !== value) {
            input.value = next;
            input.setSelectionRange(
              selectionStart,
              selectionEnd,
              selectionDirection
            );
          }
          const coalesce =
            inputType !== "insertFromPaste" && inputType !== "deleteByCut";
          onTextChange(
            next,
            coalesce,
            inputType && selectionStart === selectionEnd
              ? Array.from(next.slice(0, selectionEnd)).length
              : undefined
          );
        }}
      />
    </div>
  );
}

/** 首个词之前的空白，不渲染的话整行会左移一个字宽。 */
function leadingSpace(
  text: string,
  tokens: ReturnType<typeof tokenize>
): string {
  const first = tokens[0];
  return first ? Array.from(text).slice(0, first.start).join("") : text;
}

/** 两个词之间的原始空白，原样渲染以保证两层逐字对齐。 */
function textBetween(text: string, from: number, to: number): string {
  return Array.from(text).slice(from, to).join("");
}

function trailingSpace(
  text: string,
  tokens: ReturnType<typeof tokenize>
): string {
  const points = Array.from(text);
  const last = tokens[tokens.length - 1];
  // 没有词时整串已由 leadingSpace 渲染，这里不能重复一遍。
  if (!last) return "";
  return points.slice(last.end).join("");
}

function gapLabel(
  gap: number,
  pause: number | undefined,
  t: VoiceEditorTranslation = defaultVoiceEditorTranslation
): string {
  const suffix =
    pause === undefined ? "" : t("pause", { p0: formatPauseLabel(pause) });
  return t("word_gap", { p0: gap + 1, p1: suffix });
}
