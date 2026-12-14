export const callPurposeLabels = {
  question_generation: "命题",
  assistant: "词库问答",
  form_candidates: "词形候选",
  reference_extract: "参考整理"
} as const;

/** Format decimal wire amounts without binary floating-point rounding or hiding tiny costs. */
export function formatEstimatedCost(value: string | null | undefined): string {
  if (value == null || !/^\d+(\.\d+)?$/.test(value)) return "未知";
  const [integer = "0", fraction = ""] = value.split(".");
  const yuan = BigInt(integer);
  const microDigits = fraction.slice(0, 6);
  if (yuan === 0n && !/[1-9]/.test(microDigits) && /[1-9]/.test(fraction))
    return "<¥0.000001";
  const micros =
    yuan * 1_000_000n +
    BigInt(microDigits.padEnd(6, "0")) +
    (Number(fraction[6] ?? "0") >= 5 ? 1n : 0n);
  const decimals = (micros % 1_000_000n)
    .toString()
    .padStart(6, "0")
    .replace(/0+$/, "")
    .padEnd(2, "0");
  return `¥${(micros / 1_000_000n).toLocaleString("zh-CN")}.${decimals}`;
}
