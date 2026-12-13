import type { LiaisonBowl } from "@tsz/types";
import type {
  BowlTarget,
  BowlView
} from "@nyaapet/tsz-frontend-core/voice/marks/liaisonBowl";

// 键入、步进、拖动都按排版引擎给出的上下余量换算，存储值仍是整数百分比。
export function bowlAdjustment(view: BowlView | undefined, target: BowlTarget) {
  const curve = target === "curve_pct";
  const tip =
    target === "left_tip_pct"
      ? view?.left
      : target === "right_tip_pct"
        ? view?.right
        : undefined;
  const apex = target === "apex_pct" ? view?.apex : undefined;
  const min = (tip?.down ?? apex?.left ?? 1) < 0.02 ? 0 : -100;
  const max = (tip?.up ?? apex?.right ?? 1) < 0.02 ? 0 : 100;
  const inputMin = tip && min < 0 ? Number((-tip.down).toFixed(8)) : min;
  const inputMax = tip && max > 0 ? Number(tip.up.toFixed(8)) : max;
  function percent(next: number) {
    const value = Math.min(inputMax, Math.max(inputMin, next));
    if (!tip || value === 0) return Math.round(value);
    const travel = value < 0 ? tip.down : tip.up;
    return (
      Math.sign(value) *
      Math.min(100, Math.round((Math.abs(value) / travel) * 100))
    );
  }
  return {
    tip,
    min,
    max,
    inputMin,
    inputMax,
    percent,
    blocked: !view || (curve ? view.blocked : min === max)
  };
}

// 新建和恢复推荐时按当前字号换算；保存后仍按字形可用空间等比缩放。
export function recommendedBowl(view?: BowlView): LiaisonBowl {
  if (!view) return {};
  const left_tip_pct = bowlAdjustment(view, "left_tip_pct").percent(-5);
  const right_tip_pct = bowlAdjustment(view, "right_tip_pct").percent(-5);
  return {
    ...(left_tip_pct && { left_tip_pct }),
    ...(right_tip_pct && { right_tip_pct })
  };
}
