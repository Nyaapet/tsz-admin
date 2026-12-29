import {
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type PointerEvent,
  type ReactNode
} from "react";

import { createPortal } from "react-dom";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  GripHorizontalIcon,
  GripVerticalIcon,
  XIcon
} from "lucide-react";
import { Button } from "../display";
import { OverlayLayer } from "../overlays";
import "./floating-panel.css";

type Point = { x: number; y: number };
const GAP = 16;
const VISIBLE_EDGE = 48;

/** 收起只隐藏内容，保持本地草稿、语音任务及嵌套弹窗的挂载。 */
export function FloatingPanel({
  title,
  hidden = false,
  centered = true,
  labels = {},
  className = "",
  children,
  footer,
  onClose,
  ...attributes
}: {
  title: string;
  [key: `data-${string}`]: string | boolean | undefined;
  hidden?: boolean;
  centered?: boolean;
  className?: string;
  labels?: Partial<Record<"drag" | "collapse" | "expand" | "close", string>>;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
}) {
  const hasFooter = Boolean(footer);
  const layer = useContext(OverlayLayer) + 10;

  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const scrollTop = useRef(0);
  const [collapsed, setCollapsed] = useState(false);
  const [scrollState, setScrollState] = useState<"top" | "middle" | "bottom">(
    "top"
  );
  const [horizontalEdge, setHorizontalEdge] = useState<"left" | "right">();
  const point = useRef<Point | undefined>(undefined);
  const moved = useRef(false);
  const drag = useRef<
    | {
        id: number;
        start: Point;
        origin: Point;
      }
    | undefined
  >(undefined);
  const syncScrollState = useCallback(() => {
    const node = body.current;
    if (!node || node.hidden) return;
    const maxScrollTop = Math.max(0, node.scrollHeight - node.clientHeight);
    const currentScrollTop = Math.min(node.scrollTop, maxScrollTop);
    if (node.scrollTop !== currentScrollTop) node.scrollTop = currentScrollTop;
    scrollTop.current = currentScrollTop;
    const next =
      currentScrollTop <= 1
        ? "top"
        : currentScrollTop >= maxScrollTop - 1
          ? "bottom"
          : "middle";
    setScrollState((previous) => (previous === next ? previous : next));
  }, []);
  const toggleCollapsed = useCallback(() => {
    if (!collapsed) scrollTop.current = body.current?.scrollTop ?? 0;
    setCollapsed((previous) => !previous);
  }, [collapsed]);
  const place = useCallback(
    (next?: Point) => {
      const node = panel.current;
      if (!node || node.hidden) return;
      const viewport = window.visualViewport;
      const left = (viewport?.offsetLeft ?? 0) + GAP;
      const top = (viewport?.offsetTop ?? 0) + GAP;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      node.style.setProperty(
        "--v3-content-window-viewport-height",
        `${height}px`
      );
      // 窄屏展开态由 CSS 全屏定位，不需要额外的拖回控件。
      if (
        window.innerWidth <= 767 &&
        !node.classList.contains("is-collapsed")
      ) {
        setHorizontalEdge(undefined);
        return;
      }
      const rect = node.getBoundingClientRect();
      // 展开 UPS、增加读法或缩小视口时，自动定位的窗口仍须完整可见。
      // 拖动或键盘移动过的窗口允许移出边界，沿用下方的拖回区域。
      if (next) moved.current = true;
      const requested = next ??
        (moved.current ? point.current : undefined) ?? {
          x: Math.max(
            left,
            Math.min(
              point.current?.x ?? left + (width - GAP * 2 - rect.width) / 2,
              left + width - GAP * 2 - rect.width
            )
          ),
          y: Math.max(
            top,
            Math.min(
              centered
                ? node.classList.contains("is-collapsed") && point.current
                  ? point.current.y
                  : top + Math.max(0, (height - GAP * 2 - rect.height) / 2)
                : (point.current?.y ?? top + 32),
              top + height - GAP * 2 - rect.height
            )
          )
        };
      const current = {
        x: Math.max(
          left - GAP - rect.width + VISIBLE_EDGE,
          Math.min(requested.x, left - GAP + width - VISIBLE_EDGE)
        ),
        y: Math.max(
          hasFooter ? top - GAP - rect.height + VISIBLE_EDGE : top - GAP,
          Math.min(requested.y, top - GAP + height - VISIBLE_EDGE)
        )
      };
      point.current = current;
      node.style.left = `${current.x}px`;
      node.style.top = `${current.y}px`;
      setHorizontalEdge(
        current.x < left - GAP
          ? "left"
          : current.x + rect.width > left - GAP + width
            ? "right"
            : undefined
      );
      const visibleTop = Math.max(0, top - GAP - current.y);
      const visibleBottom = Math.min(
        rect.height,
        top - GAP + height - current.y
      );
      node.style.setProperty(
        "--v3-content-window-edge-top",
        `${(visibleTop + visibleBottom - 32) / 2}px`
      );
    },
    [centered, hasFooter]
  );

  useLayoutEffect(() => {
    const previous = document.activeElement;
    const node = panel.current;
    handle.current?.focus({ preventScroll: true });
    return () => {
      if (
        previous instanceof HTMLElement &&
        previous.isConnected &&
        node?.contains(document.activeElement)
      )
        previous.focus({ preventScroll: true });
    };
  }, []);
  useLayoutEffect(() => {
    const refresh = () => {
      place();
      syncScrollState();
    };
    refresh();
    const observer = new ResizeObserver(refresh);
    if (panel.current) observer.observe(panel.current);
    if (body.current) observer.observe(body.current);
    window.addEventListener("resize", refresh);
    window.visualViewport?.addEventListener("resize", refresh);
    window.visualViewport?.addEventListener("scroll", refresh);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", refresh);
      window.visualViewport?.removeEventListener("resize", refresh);
      window.visualViewport?.removeEventListener("scroll", refresh);
    };
  }, [place, syncScrollState]);
  useLayoutEffect(() => {
    if (!collapsed && body.current) {
      body.current.scrollTop = scrollTop.current;
      syncScrollState();
    }
    place();
  }, [collapsed, place, syncScrollState]);

  const finishDrag = (event: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = undefined;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const dragHandlers: ButtonHTMLAttributes<HTMLButtonElement> = {
    onPointerDown: (event) => {
      if (event.button !== 0 || event.isPrimary === false || !point.current)
        return;
      if (!collapsed && window.innerWidth <= 767) return;
      drag.current = {
        id: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        origin: point.current
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event) => {
      const active = drag.current;
      if (!active || active.id !== event.pointerId) return;
      event.preventDefault();
      place({
        x: active.origin.x + event.clientX - active.start.x,
        y: active.origin.y + event.clientY - active.start.y
      });
    },
    onPointerUp: finishDrag,
    onPointerCancel: finishDrag,
    onLostPointerCapture: finishDrag,
    onKeyDown: (event) => {
      if (!collapsed && window.innerWidth <= 767) return;
      const step = event.shiftKey ? 24 : 8;
      const moves: Record<string, Point> = {
        ArrowLeft: { x: -step, y: 0 },
        ArrowRight: { x: step, y: 0 },
        ArrowUp: { x: 0, y: -step },
        ArrowDown: { x: 0, y: step }
      };
      const move = moves[event.key];
      if (!move || !point.current) return;
      event.preventDefault();
      place({
        x: point.current.x + move.x,
        y: point.current.y + move.y
      });
    }
  };

  return createPortal(
    <OverlayLayer.Provider value={layer}>
      <section
        {...attributes}
        ref={panel}
        inert={hidden}
        hidden={hidden}

        role="dialog"
        aria-modal="false"
        aria-labelledby={id}
        className={["v3-content-window", collapsed && "is-collapsed", className]
          .filter(Boolean)
          .join(" ")}
        style={{ zIndex: layer }}
        onKeyDown={(event) => {
          if (
            event.key === "Escape" &&
            event.target instanceof Element &&
            event.target.closest('[role="dialog"]') === panel.current
          ) {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <header className="v3-content-window-header">
          <button
            ref={handle}
            type="button"
            className="v3-content-window-handle"
            aria-label={labels.drag ?? "拖动" + title}
            {...dragHandlers}
          >
            <span id={id}>{title}</span>
          </button>
          <Button
            type="text"
            aria-label={
              collapsed
                ? (labels.expand ?? "展开")
                : (labels.collapse ?? "收起")
            }
            aria-expanded={!collapsed}
            aria-controls={`${id}-body`}
            icon={collapsed ? <ChevronDownIcon /> : <ChevronUpIcon />}
            onClick={toggleCollapsed}
          />
          <Button
            type="text"
            aria-label={labels.close ?? "关闭"}
            disabled={false}
            icon={<XIcon />}
            onClick={onClose}
          />
        </header>
        <div
          ref={body}
          id={`${id}-body`}
          className="v3-content-window-body"
          data-scroll-state={scrollState}
          hidden={collapsed}
          aria-hidden={collapsed}
          inert={collapsed}
          onScroll={syncScrollState}
        >
          {children}
        </div>
        {footer && (
          <footer hidden={collapsed} aria-hidden={collapsed} inert={collapsed}>
            <button
              type="button"
              className="v3-content-window-handle v3-content-window-footer-handle"
              aria-label={labels.drag ?? "拖动" + title}
              {...dragHandlers}
            >
              <GripHorizontalIcon size={20} aria-hidden="true" />
            </button>
            <div className="v3-content-window-footer-actions">{footer}</div>
          </footer>
        )}
        <button
          type="button"
          className="v3-content-window-handle v3-content-window-edge-handle"
          data-side={horizontalEdge}
          hidden={!horizontalEdge}
          aria-label={labels.drag ?? "拖动" + title}
          {...dragHandlers}
        >
          <GripVerticalIcon size={20} aria-hidden="true" />
        </button>
      </section>
    </OverlayLayer.Provider>,
    document.body
  );
}
