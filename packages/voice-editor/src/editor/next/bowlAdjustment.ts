import type {
  BowlTarget,
  BowlView
} from "@nyaapet/tsz-frontend-core/voice/marks/liaisonBowl";

// 键入、步进、拖动都按排版引擎给出的上下余量换算，存储值仍是整数百分比。
export function bowlAdjustment(view: BowlView | undefined, target: BowlTarget) {
  const curve = target === "curve_pct";
  const tip = curve
    ? undefined
    : view?.[target === "left_tip_pct" ? "left" : "right"];
  const min = tip && tip.down < 0.02 ? 0 : -100;
  const max = tip && tip.up < 0.02 ? 0 : 100;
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
