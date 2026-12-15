import type { LiaisonArc } from "@nyaapet/tsz-frontend-core/voice/marks/liaisonGeometry";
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
  const travel =
    target === "left_tip_x_pct"
      ? view?.left.travelX
      : target === "right_tip_x_pct"
        ? view?.right.travelX
        : undefined;
  const min = (tip?.down ?? apex?.left ?? travel ?? 1) < 0.02 ? 0 : -100;
  const max = (tip?.up ?? apex?.right ?? travel ?? 1) < 0.02 ? 0 : 100;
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

// 新建和恢复推荐先取同一组横向落点，再按该处的墨迹确定可下移范围。
export function recommendedBowl(
  arc?: Pick<LiaisonArc, "pose" | "recommendedTips">
): LiaisonBowl {
  const tips = arc?.recommendedTips ?? {};
  const view = arc?.pose?.(tips).view;
  if (!view) return {};
  const { min: left_tip_pct } = bowlAdjustment(view, "left_tip_pct");
  const { min: right_tip_pct } = bowlAdjustment(view, "right_tip_pct");
  return {
    ...tips,
    ...(left_tip_pct && { left_tip_pct }),
    ...(right_tip_pct && { right_tip_pct })
  };
}
