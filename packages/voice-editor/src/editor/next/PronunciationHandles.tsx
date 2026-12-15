import { useLayoutEffect, useRef } from "react";
import type { LiaisonBowl } from "@tsz/types";
import type { LiaisonArc } from "@nyaapet/tsz-frontend-core/voice/marks/liaisonGeometry";
import type { BowlTarget } from "@nyaapet/tsz-frontend-core/voice/marks/liaisonBowl";
import { bowlAdjustment } from "./bowlAdjustment";

export interface BowlDrag {
  bowl?: LiaisonBowl;
  onPreview: (next?: LiaisonBowl) => void;
  onCommit: (next: LiaisonBowl) => void;
}

export function PronunciationHandles({
  arc,
  bowl,
  preview,
  onPreview,
  onCommit,
  onPick
}: BowlDrag & {
  arc: LiaisonArc;
  preview?: LiaisonBowl;
  onPick: (target: BowlTarget) => void;
}) {
  const drag = useRef<
    | {
        pointer: number;
        startX: number;
        startY: number;
        startDelta: number;
        startOffset: number;
        axis?: "x" | "y";
        latest?: LiaisonBowl;
      }
    | undefined
  >(undefined);
  function cancel(pointer: number) {
    if (drag.current?.pointer !== pointer) return;
    drag.current = undefined;
    onPreview();
  }
  const middle = useRef<SVGGElement>(null);
  // 未转换的旧弧没有碗形弧顶，只在旧路径上量取中点。
  useLayoutEffect(() => {
    if (bowl || preview) return;
    const handle = middle.current;
    const path = handle
      ?.closest(".tsz-ve-strip")
      ?.querySelector<SVGPathElement>(".tsz-ve-arc.is-selected");
    if (!handle || !path?.getTotalLength || !arc.tips) return;
    const x = (arc.tips.left.x + arc.tips.right.x) / 2;
    let lo = 0,
      hi = path.getTotalLength();
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (path.getPointAtLength(mid).x < x) lo = mid;
      else hi = mid;
    }
    handle.setAttribute(
      "transform",
      `translate(${x},${path.getPointAtLength(hi).y})`
    );
  }, [arc, bowl, preview]);
  if (!arc.tips || !arc.pose || arc.split) return null;
  const view = arc.pose(preview ?? bowl ?? {}).view;
  const radius = Math.min(12, (view.right.x - view.left.x) / 3);
  return (
    <svg className="tsz-ve-arc-layer tsz-ve-ipa-handles" aria-hidden="true">
      {(
        [
          ["left_tip_pct", "left_tip_x_pct"],
          ["right_tip_pct", "right_tip_x_pct"],
          ["curve_pct", "apex_pct"]
        ] as const
      ).map(([target, horizontalField]) => {
        const { tip, blocked, percent } = bowlAdjustment(view, target);
        const horizontalRange = bowlAdjustment(view, horizontalField);
        if (blocked && horizontalRange.blocked) return null;
        const point = tip ?? (bowl || preview ? view.apex : undefined);
        return (
          <g
            key={target}
            ref={tip ? undefined : middle}
            transform={point ? `translate(${point.x},${point.y})` : undefined}
          >
            {(!tip || tip.touching) && (
              <circle className="tsz-ve-tip" r="3.5" />
            )}
            <circle
              r={radius}
              className="tsz-ve-ipa-grip"
              data-target={target}
              onPointerDown={(e) => {
                if (e.button !== 0 || drag.current) return;
                e.preventDefault();
                onPick(target);
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = {
                  pointer: e.pointerId,
                  startX: e.clientX,
                  startY: e.clientY,
                  startDelta: tip?.delta ?? 0,
                  startOffset: tip
                    ? ((bowl?.[horizontalField] ?? 0) / 100) * tip.travelX
                    : view.apex.x - (view.left.x + view.right.x) / 2,
                  axis: horizontalRange.blocked ? "y" : undefined
                };
              }}
              onPointerMove={(e) => {
                const gesture = drag.current;
                if (!gesture || gesture.pointer !== e.pointerId) return;
                const dx = e.clientX - gesture.startX;
                const dy = gesture.startY - e.clientY;
                // 锁定首个明显的拖动方向，避免横移时手抖改变整弧高度。
                if (!gesture.axis) {
                  if (Math.max(Math.abs(dx), Math.abs(dy)) < 2) return;
                  gesture.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
                }
                const horizontal = gesture.axis === "x";
                if (horizontal ? horizontalRange.blocked : blocked) return;
                const field = horizontal ? horizontalField : target;
                const initial = bowl?.[field] ?? 0;
                const offset = gesture.startOffset + dx;
                const travel = tip
                  ? tip.travelX
                  : offset < 0
                    ? view.apex.left
                    : view.apex.right;
                const pct = horizontal
                  ? horizontalRange.percent(
                      travel ? (offset / travel) * 100 : 0
                    )
                  : percent(tip ? gesture.startDelta + dy : initial + dy * 5);
                gesture.latest =
                  pct === initial ? undefined : { ...bowl, [field]: pct };
                onPreview(gesture.latest);
              }}
              onPointerUp={(e) => {
                if (drag.current?.pointer !== e.pointerId) return;
                const { latest } = drag.current;
                drag.current = undefined;
                if (latest) onCommit(latest);
                else onPreview();
              }}
              onPointerCancel={(e) => cancel(e.pointerId)}
              onLostPointerCapture={(e) => cancel(e.pointerId)}
            />
          </g>
        );
      })}
    </svg>
  );
}
