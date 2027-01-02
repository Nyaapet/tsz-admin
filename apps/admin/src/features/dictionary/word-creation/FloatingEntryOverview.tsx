import {
  useEffect,
  useLayoutEffect,
  useCallback,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type PointerEvent
} from "react";
import { createPortal } from "react-dom";
import { PanelRightOpen, XIcon } from "lucide-react";
import { Button } from "@nyaapet/ui/admin/display";
import type { WordCreationStep } from "@tsz/types";
import { useWorkspaceTranslation } from "../i18n/workspace";

const POSITION_KEY = "tsz:entry-overview-position-v2";
const SIZE = 54;
const PANEL_WIDTH = 300;
const GAP = 16;
const FOOTER = ".word-step-actions";
const PORTAL_FOOTER = "body > .v3-step-actions > .word-step-actions";
type Point = { x: number; y: number };
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, Math.max(min, max)));

export function FloatingEntryOverview({
  children,
  pageRef,
  step,
  onOpen,
  detachWhenClosed = false
}: {
  children: ReactNode;
  pageRef: RefObject<HTMLDivElement | null>;
  step?: WordCreationStep;
  onOpen?: () => void;
  detachWhenClosed?: boolean;
}) {
  const { t } = useWorkspaceTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const contentNode = useRef<HTMLDivElement | null>(null);
  const point = useRef<Point | null>(null);
  const preferredPoint = useRef<Point | null>(null);
  const userPositioned = useRef(false);
  const drag = useRef<{
    id: number;
    start: Point;
    origin: Point;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  if (!contentNode.current) contentNode.current = document.createElement("div");

  const findHeader = useCallback(
    () =>
      pageRef.current
        ?.closest(".console-workspace")
        ?.querySelector(".console-topbar"),
    [pageRef]
  );
  const findFooters = useCallback(
    () => [
      ...(pageRef.current?.querySelectorAll(FOOTER) ?? []),
      ...document.querySelectorAll(PORTAL_FOOTER)
    ],
    [pageRef]
  );

  const place = useCallback(
    (next?: Point) => {
      const button = buttonRef.current;
      const panel = panelRef.current;
      if (!button || !panel) return;
      const viewport = window.visualViewport;
      if (next) userPositioned.current = true;
      const left = (viewport?.offsetLeft ?? 0) + GAP;
      let top = (viewport?.offsetTop ?? 0) + GAP;
      const right = left + (viewport?.width ?? window.innerWidth) - GAP * 2;
      let bottom = top + (viewport?.height ?? window.innerHeight) - GAP * 2;
      const header = findHeader()?.getBoundingClientRect();
      if (header && header.height > 0 && header.top <= top)
        top = clamp(header.bottom + GAP, top, bottom - SIZE);
      if (!userPositioned.current) {
        const footer = findFooters()
          .map((element) => element.getBoundingClientRect())
          .find(
            (rect) => rect.height > 0 && rect.top < bottom && rect.bottom > top
          );
        if (footer) {
          if (footer.top - GAP - top >= SIZE) bottom = footer.top - GAP;
          else if (bottom - footer.bottom - GAP >= SIZE)
            top = footer.bottom + GAP;
        }
      }
      const requested = next ??
        preferredPoint.current ?? { x: right - SIZE, y: bottom - SIZE };
      const current = {
        x: clamp(requested.x, left, right - SIZE),
        y: clamp(requested.y, top, bottom - SIZE)
      };
      point.current = current;
      if (next) {
        preferredPoint.current = current;
      }
      button.style.left = `${current.x}px`;
      button.style.top = `${current.y}px`;
      const width = Math.min(PANEL_WIDTH, right - left);
      const above = Math.max(0, current.y - top - 8);
      const below = Math.max(0, bottom - current.y - SIZE - 8);
      const showAbove = above >= below;
      panel.style.width = `${width}px`;
      panel.style.left = `${clamp(current.x + SIZE - width, left, right - width)}px`;
      panel.style.maxHeight = `${Math.min(560, showAbove ? above : below)}px`;
      panel.style.top = showAbove ? "auto" : `${current.y + SIZE + 8}px`;
      panel.style.bottom = showAbove
        ? `${window.innerHeight - current.y + 8}px`
        : "auto";
    },
    [findHeader, findFooters]
  );

  function remember() {
    try {
      localStorage.setItem(POSITION_KEY, JSON.stringify(point.current));
    } catch {
      /* 存储不可用时仍可拖动。 */
    }
  }

  useLayoutEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(POSITION_KEY) ?? "null");
      if (stored && Number.isFinite(stored.x) && Number.isFinite(stored.y)) {
        preferredPoint.current = stored;
        userPositioned.current = true;
      }
    } catch {
      /* 忽略损坏或不可访问的位置记录。 */
    }
  }, []);

  useEffect(() => {
    if (!detachWhenClosed) return;
    const node = contentNode.current;
    const panel = panelRef.current;
    if (!node || !panel) return;
    if (open) {
      if (node.parentElement !== panel) panel.appendChild(node);
    } else {
      node.remove();
    }
    return () => node.remove();
  }, [detachWhenClosed, open]);

  useEffect(() => {
    const refresh = () => place();
    refresh();
    window.addEventListener("resize", refresh);
    window.addEventListener("scroll", refresh, true);
    window.visualViewport?.addEventListener("resize", refresh);
    window.visualViewport?.addEventListener("scroll", refresh);
    const observer = new ResizeObserver(refresh);
    if (pageRef.current) observer.observe(pageRef.current);
    const header = findHeader();
    if (header) observer.observe(header);
    let footers = findFooters();
    footers.forEach((footer) => observer.observe(footer));
    // The step's action bar can move to a portal after its layout is measured.
    const portalObserver = new MutationObserver(() => {
      const next = findFooters();
      if (
        next.length === footers.length &&
        next.every((item, i) => item === footers[i])
      )
        return;
      footers.forEach((footer) => observer.unobserve(footer));
      next.forEach((footer) => observer.observe(footer));
      footers = next;
      refresh();
    });
    portalObserver.observe(document.body, { childList: true });
    return () => {
      observer.disconnect();
      portalObserver.disconnect();
      window.removeEventListener("resize", refresh);
      window.removeEventListener("scroll", refresh, true);
      window.visualViewport?.removeEventListener("resize", refresh);
      window.visualViewport?.removeEventListener("scroll", refresh);
    };
  }, [pageRef, place, findHeader, findFooters, step]);

  function finishDrag(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.id !== event.pointerId) return;
    suppressClick.current = drag.current.moved;
    if (drag.current.moved) remember();
    drag.current = null;
    event.currentTarget.classList.remove("is-dragging");
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  return createPortal(
    <div
      className="word-creation-floating"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          close();
        }
      }}
    >
      <Button
        ref={buttonRef}
        type="primary"
        shape="circle"
        className="word-summary-ball"
        disabled={false}
        icon={<PanelRightOpen aria-hidden="true" />}
        aria-label={t(open ? "overview_close" : "overview_open")}
        aria-expanded={open}
        aria-controls={id}
        aria-haspopup="dialog"
        onClick={(event) => {
          if (event.detail !== 0 && suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          suppressClick.current = false;
          place();
          if (!open) onOpen?.();
          setOpen(!open);
        }}
        onPointerDown={(event) => {
          if (
            drag.current ||
            event.isPrimary === false ||
            event.button !== 0 ||
            !point.current
          )
            return;
          suppressClick.current = false;
          drag.current = {
            id: event.pointerId,
            start: { x: event.clientX, y: event.clientY },
            origin: point.current,
            moved: false
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const active = drag.current;
          if (!active || active.id !== event.pointerId) return;
          const dx = event.clientX - active.start.x,
            dy = event.clientY - active.start.y;
          if (!active.moved && Math.hypot(dx, dy) < 5) return;
          active.moved = true;
          event.currentTarget.classList.add("is-dragging");
          event.preventDefault();
          place({ x: active.origin.x + dx, y: active.origin.y + dy });
        }}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onLostPointerCapture={finishDrag}
        onKeyDown={(event) => {
          const delta = event.shiftKey ? 24 : 8;
          const moves: Record<string, Point> = {
            ArrowLeft: { x: -delta, y: 0 },
            ArrowRight: { x: delta, y: 0 },
            ArrowUp: { x: 0, y: -delta },
            ArrowDown: { x: 0, y: delta }
          };
          const move = moves[event.key];
          if (!move || !point.current) return;
          event.preventDefault();
          place({ x: point.current.x + move.x, y: point.current.y + move.y });
          remember();
        }}
      />
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal="false"
        aria-labelledby={`${id}-title`}
        className="word-summary-popover word-creation-progress-drawer"
        hidden={!open}
        inert={!open}
      >
        <header className="word-summary-popover-header">
          <strong id={`${id}-title`}>{t("overview")}</strong>
          <Button
            type="text"
            disabled={false}
            icon={<XIcon aria-hidden="true" />}
            aria-label={t("overview_close")}
            onClick={close}
          />
        </header>
        {detachWhenClosed ? null : children}
      </div>
      {detachWhenClosed && createPortal(children, contentNode.current!)}
    </div>,
    document.body
  );
}
