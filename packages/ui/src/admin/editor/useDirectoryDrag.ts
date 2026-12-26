import {
  useLayoutEffect,
  useEffectEvent,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent
} from "react";

type Grip = HTMLButtonElement;
interface Grab {
  handle: Grip;
  footer?: Element | null;
  pointer?: number;
  source: number;
  target: number;
  top: number;
  startY: number;
  x: number;
  y: number;
  slots: DOMRect[];
  scroll: number;
  moving: boolean;
  frame?: number;
  lastFrame?: number;
  remainder: number;
}

// Hit-test fixed slots, never the animated faces of the rows.
function slotAt({ slots, source, target }: Grab, distance: number) {
  const center = (i: number) => slots[i]!.top + slots[i]!.height / 2;
  const y = center(source) + distance;
  let index = target < 0 ? source : target;
  // Hysteresis keeps a slow drag near the midpoint from oscillating.
  while (
    index < slots.length - 1 &&
    y > (center(index) + center(index + 1)) / 2 + 4
  )
    index++;
  while (index > 0 && y < (center(index) + center(index - 1)) / 2 - 4) index--;
  return index;
}

export function useDirectoryDrag(
  scope: string,
  enabled: boolean,
  move: (from: number, to: number) => void
) {
  const list = useRef<HTMLOListElement>(null);
  const grab = useRef<Grab | undefined>(undefined);
  const [preview, setPreview] = useState<{ source: number; target: number }>();
  function show(g: Grab, target: number, delta: number) {
    const face = list.current?.children[g.source]?.firstElementChild as
      HTMLElement | undefined;
    face?.style.setProperty("--drag-y", delta + "px");
    if (g.moving && g.target === target) return;
    g.moving = true;
    g.target = target;
    setPreview({ source: g.source, target });
  }
  function finish(commit = false) {
    const g = grab.current;
    if (!g) return;
    grab.current = undefined;
    if (g.frame !== undefined) cancelAnimationFrame(g.frame);
    if (g.pointer !== undefined && g.handle.hasPointerCapture?.(g.pointer))
      g.handle.releasePointerCapture(g.pointer);
    if (!g.moving) return;
    setPreview(undefined);
    const el = list.current?.children[g.source]?.firstElementChild as
      HTMLElement | undefined;
    el?.style.removeProperty("--drag-y");
    if (commit && enabled && g.target >= 0 && g.target !== g.source)
      move(g.source, g.target);
    else if (list.current) list.current.scrollTop = g.scroll;
  }
  const cancel = useEffectEvent(() => finish());
  useLayoutEffect(() => {
    const stop = () => cancel();
    const escape = (e: globalThis.KeyboardEvent) => {
      if (!grab.current) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        stop();
      } else if (e.key === "Tab") stop();
    };
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", stop);
    window.addEventListener("resize", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", stop);
      window.removeEventListener("resize", stop);
      document.removeEventListener("visibilitychange", stop);
      stop();
    };
  }, [scope, enabled]);
  function start(handle: Grip, index: number, event?: PointerEvent<Grip>) {
    const el = list.current!;
    const g: Grab = {
      handle,
      footer: el
        .closest("[data-directory-editor], .lexicon-meaning-editor")
        ?.querySelector("[data-directory-actions], .meaning-actions"),
      source: index,
      target: index,
      pointer: event?.pointerId,
      scroll: el.scrollTop,
      slots: Array.from(el.children, (row) => row.getBoundingClientRect()),
      top: el.getBoundingClientRect().top,
      x: event?.clientX ?? 0,
      startY: event?.clientY ?? 0,
      y: event?.clientY ?? 0,
      moving: false,
      remainder: 0
    };
    grab.current = g;
    return g;
  }
  // The sticky actions can cover part of the list before the page has scrolled.
  function visibleBottom(g: Grab, box: DOMRect) {
    return Math.min(
      box.bottom,
      g.footer?.getBoundingClientRect().top ?? window.innerHeight,
      window.innerHeight
    );
  }
  function point(g: Grab) {
    const el = list.current!;
    const box = el.getBoundingClientRect();
    const bottom = visibleBottom(g, box);
    const row = g.slots[g.source]!;
    const offset = el.scrollTop - g.scroll + g.top - box.top;
    const dy = g.y - g.startY + offset;
    const inside =
      g.x >= box.left && g.x <= box.right && g.y >= box.top && g.y <= bottom;
    let target = inside ? slotAt(g, dy) : -1;
    if (inside && g.y - box.top < 10 && el.scrollTop <= 1) target = 0;
    if (
      inside &&
      bottom === box.bottom &&
      box.bottom - g.y < 10 &&
      el.scrollHeight - el.clientHeight - el.scrollTop <= 1
    )
      target = g.slots.length - 1;
    const snap = target < 0 ? dy : g.slots[target]!.top - row.top;
    const min = g.top - row.top + el.scrollTop - g.scroll;
    show(
      g,
      target,
      Math.max(
        min,
        Math.min(min + bottom - box.top - row.height, dy + 0.18 * (snap - dy))
      )
    );
  }
  function scroll(now: number) {
    const g = grab.current,
      el = list.current;
    if (!g || !el || !g.moving) return;
    const r = el.getBoundingClientRect();
    const edge = Math.min(54, r.height / 5);
    const down = visibleBottom(g, r) - g.y,
      up = g.y - r.top;
    const dt = Math.min(32, now - (g.lastFrame ?? now));
    g.lastFrame = now;
    if (g.target !== -1 && Math.min(up, down) < edge) {
      g.remainder +=
        (down < up ? 1 : -1) * 0.66 * dt * (1 - Math.min(up, down) / edge) ** 2;
      const pixels = Math.trunc(g.remainder);
      g.remainder -= pixels;
      if (pixels) {
        el.scrollTop += pixels;
        point(g);
      }
    } else g.remainder = 0;
    g.frame = requestAnimationFrame(scroll);
  }
  function track(e: PointerEvent<Grip>) {
    const g = grab.current;
    if (!g || !ownsPointer(e)) return;
    g.x = e.clientX;
    g.y = e.clientY;
    if (!g.moving) {
      if (Math.abs(g.y - g.startY) < 5) return;
      g.frame = requestAnimationFrame(scroll);
    }
    point(g);
  }
  function keyboard(e: KeyboardEvent<Grip>, index: number) {
    const g = grab.current;
    if (!enabled || g?.pointer !== undefined) return;
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (!e.repeat) {
        if (g) finish(true);
        else show(start(e.currentTarget, index), index, 0);
      }
      return;
    }
    if (!g) return;
    const end = g.slots.length - 1;
    const to = (
      {
        Home: 0,
        End: end,
        ArrowUp: Math.max(g.target - 1, 0),
        ArrowDown: Math.min(g.target + 1, end)
      } as Record<string, number>
    )[e.key];
    if (to === undefined) return;
    e.preventDefault();
    show(g, to, g.slots[to]!.top - g.slots[g.source]!.top);
    list.current?.children[to]?.scrollIntoView?.({ block: "nearest" });
  }
  function ownsPointer(event: PointerEvent<Grip>) {
    const active = grab.current;
    return (
      active?.handle === event.currentTarget &&
      active.pointer === event.pointerId
    );
  }
  function cancelPointer(event: PointerEvent<Grip>) {
    if (ownsPointer(event)) finish();
  }
  function grip(index: number) {
    return {
      onPointerDown: (e: PointerEvent<Grip>) => {
        if (!enabled || e.button !== 0 || e.isPrimary === false || grab.current)
          return;
        start(e.currentTarget, index, e);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      },
      onPointerMove: track,
      onPointerUp: (e: PointerEvent<Grip>) => {
        if (ownsPointer(e)) {
          track(e);
          finish(true);
        }
      },
      onPointerCancel: cancelPointer,
      onLostPointerCapture: cancelPointer,
      onBlur: (event: FocusEvent<Grip>) => {
        // Pointerdown on the next handle can precede blur on the previous one.
        if (grab.current?.handle === event.currentTarget) finish();
      },
      onKeyDown: (e: KeyboardEvent<Grip>) => keyboard(e, index)
    };
  }
  function offset(index: number) {
    if (!preview || preview.target < 0) return 0;
    const { source, target } = preview;
    if (index > source && index <= target) return -1;
    if (index < source && index >= target) return 1;
    return 0;
  }
  return { list, grip, preview, offset };
}
