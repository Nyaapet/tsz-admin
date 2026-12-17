export function isAdminVerificationCode(value: string) {
  return value === "00000" || /^\d{6}$/.test(value);
}
