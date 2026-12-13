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
        start: number;
        toPercent: (dy: number) => number;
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
  // 直接在共享引擎绘制的路径上取中点。左右端点不等高时，弧长中点会偏离横向中心。
  useLayoutEffect(() => {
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
  }, [arc]);
  if (!arc.tips || !arc.pose || arc.split) return null;
  const view = arc.pose(preview ?? bowl ?? {}).view;
  const radius = Math.min(12, (view.right.x - view.left.x) / 3);
  return (
    <svg className="tsz-ve-arc-layer tsz-ve-ipa-handles" aria-hidden="true">
      {(["left_tip_pct", "right_tip_pct", "curve_pct"] as const).map(
        (target) => {
          const { tip, blocked, percent } = bowlAdjustment(view, target);
          if (blocked) return null;
          return (
            <g
              key={target}
              ref={tip ? undefined : middle}
              transform={tip ? `translate(${tip.x},${tip.y})` : undefined}
            >
              {!tip && <circle className="tsz-ve-tip" r="3.5" />}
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
                    start: e.clientY,
                    toPercent: (dy) =>
                      percent(
                        tip ? tip.delta + dy : (bowl?.curve_pct ?? 0) + dy * 5
                      )
                  };
                }}
                onPointerMove={(e) => {
                  const gesture = drag.current;
                  if (!gesture || gesture.pointer !== e.pointerId) return;
                  const pct = gesture.toPercent(gesture.start - e.clientY);
                  gesture.latest =
                    pct === (bowl?.[target] ?? 0)
                      ? undefined
                      : { ...bowl, [target]: pct };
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
        }
      )}
    </svg>
  );
}
