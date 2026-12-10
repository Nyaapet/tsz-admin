/** 天生币金额是十进制字符串；按三位分组，不经过 Number，避免精度损失。 */
export function formatAmount(value: string): string {
  if (!/^-?\d+$/.test(value)) return value;
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
